-- Owner (2026-12-15): Student IDs are no longer batch-wise. Every Student gets one unique ID for life:
-- the centre's ID prefix (Settings → Admission rules, 1–999) followed by a 3-digit serial (prefix 1 → 1001, 1002 …).
-- The ID is given at admission and never changes when the Student moves to another batch.
-- IDs already issued (batch IDs such as 1203, or older 10-digit numbers) keep working; a Student who still has a
-- 10-digit number receives a short ID the next time they are enrolled (as before), and staff can convert a batch.
begin;

create or replace function public.coaching_is_student_number(p text) returns boolean language sql immutable set search_path='' as $fn$
 select p ~ '^[1-9][0-9]{3,5}$' or p ~ '^[1-9][0-9]{9}$' $fn$;
revoke all on function public.coaching_is_student_number(text) from public,anon;

create table if not exists public.student_id_counters(
 prefix integer primary key check(prefix between 1 and 999),
 next_serial integer not null default 1 check(next_serial between 1 and 1000),
 updated_at timestamptz not null default now()
);
alter table public.student_id_counters enable row level security;
revoke all on public.student_id_counters from public,anon,authenticated;

-- Next free ID for the current prefix. Skips any number already used (including earlier batch IDs).
create or replace function public.coaching__next_student_number() returns text
language plpgsql security definer set search_path='' as $fn$
declare v_prefix integer:=coalesce((public.coaching_setting('admission')->>'studentIdPrefix')::integer,1);v_serial integer;v_num text;
begin
 if v_prefix not between 1 and 999 then v_prefix:=1;end if;
 insert into public.student_id_counters(prefix) values(v_prefix) on conflict(prefix) do nothing;
 select next_serial into v_serial from public.student_id_counters where prefix=v_prefix for update;
 loop
  if v_serial>999 then raise exception 'ID_SPACE_FULL';end if;
  v_num:=v_prefix::text||pg_catalog.lpad(v_serial::text,3,'0');
  exit when not exists(select 1 from public.student_admission_details where admission_roll=v_num)
   and not exists(select 1 from public.student_batch_ids where student_number=v_num);
  v_serial:=v_serial+1;
 end loop;
 update public.student_id_counters set next_serial=v_serial+1,updated_at=pg_catalog.now() where prefix=v_prefix;
 return v_num;
end;$fn$;
revoke all on function public.coaching__next_student_number() from public,anon,authenticated;

-- Every new admission record gets the global ID immediately (all insert paths use the column default).
alter table public.student_admission_details alter column admission_roll set default public.coaching__next_student_number();

-- A Student who still has an old 10-digit number gets a global ID; short IDs are never changed.
create or replace function public.coaching__assign_global_id(p_student_id uuid,p_actor uuid) returns text
language plpgsql security definer set search_path='' as $fn$
declare v_old text;v_num text;
begin
 select admission_roll into v_old from public.student_admission_details where student_id=p_student_id for update;
 if not found then return null;end if;
 if v_old ~ '^[1-9][0-9]{3,5}$' then return v_old;end if;
 v_num:=public.coaching__next_student_number();
 perform pg_catalog.set_config('coaching.number_change','on',true);
 update public.student_admission_details set admission_roll=v_num where student_id=p_student_id;
 perform pg_catalog.set_config('coaching.number_change','off',true);
 insert into public.audit_logs(actor_id,action,entity_id,details) values(p_actor,'student.id.changed',p_student_id,pg_catalog.jsonb_build_object('from',v_old,'to',v_num,'rule','global'));
 return v_num;
end;$fn$;
revoke all on function public.coaching__assign_global_id(uuid,uuid) from public,anon,authenticated;

-- Enrolment no longer re-numbers Students by batch; it only upgrades an old 10-digit number.
create or replace function public.coaching_enrollment_batch_id() returns trigger language plpgsql security definer set search_path='' as $fn$
begin
 if new.status not in ('pending','active') or (tg_op='UPDATE' and old.status in ('pending','active')) then return new;end if;
 perform public.coaching__assign_global_id(new.student_id,coalesce((select auth.uid()),new.student_id));
 return new;
end;$fn$;
revoke all on function public.coaching_enrollment_batch_id() from public,anon,authenticated;

-- Staff (batch page): give global IDs to this batch's Students who still have an old 10-digit number.
create or replace function public.coaching_assign_batch_ids(p_batch_id uuid,p_operation_id uuid) returns jsonb language plpgsql security definer set search_path='' as $fn$
declare a uuid:=(select auth.uid());s record;v_rows jsonb:='[]'::jsonb;v_num text;
begin
 if a is null or not public.current_user_is_teacher() or not public.coaching_current_user_is_active() then raise exception 'FORBIDDEN';end if;
 for s in select e.student_id,p.full_name,d.admission_roll from public.enrollments e join public.profiles p on p.id=e.student_id
  join public.student_admission_details d on d.student_id=e.student_id
  where e.batch_id=p_batch_id and e.status in ('pending','active') and d.admission_roll ~ '^[1-9][0-9]{9}$' order by e.requested_at,p.full_name loop
  v_num:=public.coaching__assign_global_id(s.student_id,a);
  v_rows:=v_rows||pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('studentId',s.student_id,'name',s.full_name,'studentNumber',v_num));
 end loop;
 return pg_catalog.jsonb_build_object('students',v_rows,'prefix',coalesce((public.coaching_setting('admission')->>'studentIdPrefix')::integer,1));
end;$fn$;
revoke all on function public.coaching_assign_batch_ids(uuid,uuid) from public,anon,authenticated;
grant execute on function public.coaching_assign_batch_ids(uuid,uuid) to authenticated;

-- Staff (batch page): the global prefix, the next ID and how many of this batch's Students still have old numbers.
create or replace function public.coaching_batch_id_status(p_batch_id uuid) returns jsonb language plpgsql stable security definer set search_path='' as $fn$
declare v_prefix integer:=coalesce((public.coaching_setting('admission')->>'studentIdPrefix')::integer,1);
begin
 if (select auth.uid()) is null or not public.current_user_is_teacher() then raise exception 'FORBIDDEN';end if;
 return pg_catalog.jsonb_build_object('prefix',v_prefix,
  'nextRoll',(select min(g) from pg_catalog.generate_series(coalesce((select next_serial from public.student_id_counters where prefix=v_prefix),1),999) g
    where not exists(select 1 from public.student_admission_details d where d.admission_roll=v_prefix::text||pg_catalog.lpad(g::text,3,'0'))
      and not exists(select 1 from public.student_batch_ids i where i.student_number=v_prefix::text||pg_catalog.lpad(g::text,3,'0'))),
  'withBatchId',(select count(*) from public.enrollments e join public.student_admission_details d on d.student_id=e.student_id where e.batch_id=p_batch_id and e.status in ('pending','active') and d.admission_roll ~ '^[1-9][0-9]{3,5}$'),
  'withoutBatchId',(select count(*) from public.enrollments e join public.student_admission_details d on d.student_id=e.student_id where e.batch_id=p_batch_id and e.status in ('pending','active') and d.admission_roll ~ '^[1-9][0-9]{9}$'),
  'global',true);
end;$fn$;
revoke all on function public.coaching_batch_id_status(uuid) from public,anon,authenticated;
grant execute on function public.coaching_batch_id_status(uuid) to authenticated;

-- Batch prefixes are retired: setting one is refused with a clear code.
create or replace function public.coaching_batch_id_prefix(p_batch_id uuid,p_prefix smallint) returns jsonb language plpgsql security definer set search_path='' as $fn$
begin
 if (select auth.uid()) is null or not public.current_user_is_teacher() or not public.coaching_current_user_is_active() then raise exception 'FORBIDDEN';end if;
 raise exception 'GLOBAL_STUDENT_IDS';
end;$fn$;
revoke all on function public.coaching_batch_id_prefix(uuid,smallint) from public,anon,authenticated;
grant execute on function public.coaching_batch_id_prefix(uuid,smallint) to authenticated;

-- Settings: Admission rules gain "studentIdPrefix" (wraps the current defaults and schema; stored values stay valid).
alter function public.coaching_settings_defaults() rename to coaching_settings_defaults_20261215;
revoke all on function public.coaching_settings_defaults_20261215() from public,anon,authenticated;
create function public.coaching_settings_defaults() returns jsonb language sql immutable set search_path='' as $fn$
 select pg_catalog.jsonb_set(d,'{admission}',(d->'admission')||'{"studentIdPrefix":1,"batchStudentIds":false}'::jsonb) from (select public.coaching_settings_defaults_20261215() d) x $fn$;
revoke all on function public.coaching_settings_defaults() from public,anon,authenticated;

alter function public.coaching_settings_schema(text) rename to coaching_settings_schema_20261215;
revoke all on function public.coaching_settings_schema_20261215(text) from public,anon,authenticated;
create function public.coaching_settings_schema(p_key text) returns jsonb language sql immutable set search_path='' as $fn$
 select case when p_key='admission' then pg_catalog.jsonb_set(s,'{properties,studentIdPrefix}','{"type":"integer","minimum":1,"maximum":999}'::jsonb) else s end
 from (select public.coaching_settings_schema_20261215(p_key) s) x $fn$;
revoke all on function public.coaching_settings_schema(text) from public,anon,authenticated;

commit;
notify pgrst,'reload schema';
