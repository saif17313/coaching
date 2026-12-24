-- Owner (2026-12-24): a Student's ID is the SSC exam year + a 3-digit serial, digits only.
--   SSC year = school year + (11 - class). Class 10 in 2026 sits SSC 2027, Class 9 in 2026 → 2028, Class 6 in 2026 → 2031.
--   ID = last two digits of the SSC year + serial within that year: Class 9 in 2026 → 28001, 28002 …
-- Each SSC year has its own serial from 001. The ID never changes: moving up a class (re-admission) is only a new
-- enrolment in the new class's batch, with the same ID. A Student who leaves keeps the ID; it is never given again.
-- The same number is used to sign in and on the OMR sheet and CQ strip.
--
-- How it is given: a new Student first gets an internal 10-digit number (as before 2026-12-15). On the first enrolment
-- in a batch, that number becomes the SSC-year ID, worked out from the batch: its class (Class 6–10, or a name with
-- "SSC 2027"), and its school year (a year in the batch's session, else its start date, else the current year in Dhaka).
-- If the batch's class can't be read, the centre-wide prefix ID is given as before.
-- IDs already given (1001, 1012 …) stay as they are.
--
-- Additive: one new table and new/replaced functions. No row is changed by this migration.
-- Undo (by hand): set the admission_roll default back to public.coaching__next_student_number() and re-create
-- public.coaching_enrollment_batch_id(), coaching_assign_batch_ids and coaching_batch_id_status from
-- 20261215140000_global_student_ids.sql. IDs already given stay valid.
begin;

create table if not exists public.student_ssc_id_counters(
 ssc_year integer primary key check(ssc_year between 2010 and 2099),
 next_serial integer not null default 1 check(next_serial between 1 and 1000),
 updated_at timestamptz not null default now()
);
alter table public.student_ssc_id_counters enable row level security;
revoke all on public.student_ssc_id_counters from public,anon,authenticated;

-- SSC exam year of a batch's Students, or null when the batch's class can't be read.
create or replace function public.coaching__batch_ssc_year(p_batch_id uuid) returns integer
language plpgsql stable security definer set search_path='' as $fn$
declare b record;m text[];v_class integer;v_year integer;v_ssc integer;
begin
 select academic_level,academic_session,starts_on into b from public.batches where id=p_batch_id;
 if not found then return null;end if;
 m:=pg_catalog.regexp_match(coalesce(b.academic_level,'')||' '||coalesce(b.academic_session,''),'ssc\s*[-/]?\s*(20[1-9][0-9])','i');
 if m is not null then
  v_ssc:=m[1]::integer;
 else
  m:=pg_catalog.regexp_match(coalesce(b.academic_level,''),'^\s*(?:class|grade)?\s*0*([0-9]{1,2})\s*$','i');
  if m is null then return null;end if;
  v_class:=m[1]::integer;
  if v_class not between 6 and 10 then return null;end if;
  m:=pg_catalog.regexp_match(coalesce(b.academic_session,''),'(20[1-9][0-9])');
  v_year:=coalesce(m[1]::integer,pg_catalog.date_part('year',b.starts_on)::integer,
   pg_catalog.date_part('year',pg_catalog.now() at time zone 'Asia/Dhaka')::integer);
  v_ssc:=v_year+11-v_class;
 end if;
 if v_ssc not between 2010 and 2099 then return null;end if;
 return v_ssc;
end;$fn$;
revoke all on function public.coaching__batch_ssc_year(uuid) from public,anon,authenticated;

-- First free ID of an SSC year (does not reserve it).
create or replace function public.coaching__ssc_id_free(p_num text) returns boolean
language sql stable security definer set search_path='' as $fn$
 select not exists(select 1 from public.student_admission_details where admission_roll=p_num)
  and not exists(select 1 from public.student_batch_ids where student_number=p_num)
  and not exists(select 1 from auth.users where lower(email)=p_num||'@'||public.coaching_internal_login_domain()) $fn$;
revoke all on function public.coaching__ssc_id_free(text) from public,anon,authenticated;

-- A Student who still has the internal 10-digit number gets the SSC-year ID of this batch. A real ID never changes.
create or replace function public.coaching__assign_ssc_id(p_student_id uuid,p_batch_id uuid,p_actor uuid) returns text
language plpgsql security definer set search_path='' as $fn$
declare v_old text;v_ssc integer;v_serial integer;v_num text;
begin
 select admission_roll into v_old from public.student_admission_details where student_id=p_student_id for update;
 if not found then return null;end if;
 if v_old !~ '^[1-9][0-9]{9}$' then return v_old;end if;
 v_ssc:=public.coaching__batch_ssc_year(p_batch_id);
 if v_ssc is null then return public.coaching__assign_global_id(p_student_id,p_actor);end if;
 insert into public.student_ssc_id_counters(ssc_year) values(v_ssc) on conflict(ssc_year) do nothing;
 select next_serial into v_serial from public.student_ssc_id_counters where ssc_year=v_ssc for update;
 loop
  if v_serial>999 then raise exception 'ID_SPACE_FULL';end if;
  v_num:=pg_catalog.lpad((v_ssc%100)::text,2,'0')||pg_catalog.lpad(v_serial::text,3,'0');
  exit when public.coaching__ssc_id_free(v_num);
  v_serial:=v_serial+1;
 end loop;
 update public.student_ssc_id_counters set next_serial=v_serial+1,updated_at=pg_catalog.now() where ssc_year=v_ssc;
 perform pg_catalog.set_config('coaching.number_change','on',true);
 update public.student_admission_details set admission_roll=v_num where student_id=p_student_id;
 perform pg_catalog.set_config('coaching.number_change','off',true);
 insert into public.audit_logs(actor_id,action,entity_id,details) values(p_actor,'student.id.changed',p_student_id,
  pg_catalog.jsonb_build_object('from',v_old,'to',v_num,'rule','ssc','sscYear',v_ssc,'batchId',p_batch_id));
 return v_num;
end;$fn$;
revoke all on function public.coaching__assign_ssc_id(uuid,uuid,uuid) from public,anon,authenticated;

-- New Students start with the internal 10-digit number until their first enrolment.
alter table public.student_admission_details alter column admission_roll set default (pg_catalog.nextval('public.student_number_seq')::text);

-- Enrolment (pending or active) gives the SSC-year ID once; later enrolments keep it.
create or replace function public.coaching_enrollment_batch_id() returns trigger language plpgsql security definer set search_path='' as $fn$
begin
 if new.status not in ('pending','active') or (tg_op='UPDATE' and old.status in ('pending','active')) then return new;end if;
 perform public.coaching__assign_ssc_id(new.student_id,new.batch_id,coalesce((select auth.uid()),new.student_id));
 return new;
end;$fn$;
revoke all on function public.coaching_enrollment_batch_id() from public,anon,authenticated;

-- Staff (batch page): give IDs to this batch's Students who still have a 10-digit number.
create or replace function public.coaching_assign_batch_ids(p_batch_id uuid,p_operation_id uuid) returns jsonb language plpgsql security definer set search_path='' as $fn$
declare a uuid:=(select auth.uid());s record;v_rows jsonb:='[]'::jsonb;v_num text;
begin
 if a is null or not public.current_user_is_teacher() or not public.coaching_current_user_is_active() then raise exception 'FORBIDDEN';end if;
 for s in select e.student_id,p.full_name from public.enrollments e join public.profiles p on p.id=e.student_id
  join public.student_admission_details d on d.student_id=e.student_id
  where e.batch_id=p_batch_id and e.status in ('pending','active') and d.admission_roll ~ '^[1-9][0-9]{9}$' order by e.requested_at,p.full_name loop
  v_num:=public.coaching__assign_ssc_id(s.student_id,p_batch_id,a);
  v_rows:=v_rows||pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('studentId',s.student_id,'name',s.full_name,'studentNumber',v_num));
 end loop;
 return pg_catalog.jsonb_build_object('students',v_rows,'prefix',coalesce((public.coaching_setting('admission')->>'studentIdPrefix')::integer,1),
  'sscYear',public.coaching__batch_ssc_year(p_batch_id));
end;$fn$;
revoke all on function public.coaching_assign_batch_ids(uuid,uuid) from public,anon,authenticated;
grant execute on function public.coaching_assign_batch_ids(uuid,uuid) to authenticated;

-- Staff (batch page): the batch's SSC year and next ID, and how many of its Students still have a 10-digit number.
create or replace function public.coaching_batch_id_status(p_batch_id uuid) returns jsonb language plpgsql stable security definer set search_path='' as $fn$
declare v_prefix integer:=coalesce((public.coaching_setting('admission')->>'studentIdPrefix')::integer,1);v_ssc integer;v_next text;
begin
 if (select auth.uid()) is null or not public.current_user_is_teacher() then raise exception 'FORBIDDEN';end if;
 v_ssc:=public.coaching__batch_ssc_year(p_batch_id);
 if v_ssc is not null then
  select pg_catalog.lpad((v_ssc%100)::text,2,'0')||pg_catalog.lpad(g::text,3,'0') into v_next
  from pg_catalog.generate_series(coalesce((select next_serial from public.student_ssc_id_counters where ssc_year=v_ssc),1),999) g
  where public.coaching__ssc_id_free(pg_catalog.lpad((v_ssc%100)::text,2,'0')||pg_catalog.lpad(g::text,3,'0')) order by g limit 1;
 end if;
 return pg_catalog.jsonb_build_object('prefix',v_prefix,
  'nextRoll',(select min(g) from pg_catalog.generate_series(coalesce((select next_serial from public.student_id_counters where prefix=v_prefix),1),999) g
    where not exists(select 1 from public.student_admission_details d where d.admission_roll=v_prefix::text||pg_catalog.lpad(g::text,3,'0'))
      and not exists(select 1 from public.student_batch_ids i where i.student_number=v_prefix::text||pg_catalog.lpad(g::text,3,'0'))),
  'sscYear',v_ssc,'nextId',v_next,
  'withBatchId',(select count(*) from public.enrollments e join public.student_admission_details d on d.student_id=e.student_id where e.batch_id=p_batch_id and e.status in ('pending','active') and d.admission_roll ~ '^[1-9][0-9]{3,5}$'),
  'withoutBatchId',(select count(*) from public.enrollments e join public.student_admission_details d on d.student_id=e.student_id where e.batch_id=p_batch_id and e.status in ('pending','active') and d.admission_roll ~ '^[1-9][0-9]{9}$'),
  'global',true);
end;$fn$;
revoke all on function public.coaching_batch_id_status(uuid) from public,anon,authenticated;
grant execute on function public.coaching_batch_id_status(uuid) to authenticated;

commit;
notify pgrst,'reload schema';
