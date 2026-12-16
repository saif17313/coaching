-- Plan v3 phase 7: notices to one or several batches (class off, batch break, time change or any notice).
-- Every notice reaches the portal at once (a notification for each Student). WhatsApp and SMS are optional and go to
-- the guardian's number and, when ticked, the Student's own number too (the same number gets one message).
-- Students on a break on the notice's first day are left out. A class-off notice can also cancel the classes on those
-- days (classes already taken stay as they are); withdrawing the notice puts those classes back.
-- Sending WhatsApp/SMS happens on the server (POST /api/v1/teacher/notices/{id}/send): every attempt is one row here
-- and one row in sms_outbox (kind 'notice'), so failed ones can be sent again.

-- ---------- tables ----------
create table if not exists public.batch_notices(
 id uuid primary key default gen_random_uuid(),
 kind text not null check(kind in ('class_off','batch_off','time_change','notice')),
 from_date date not null,
 to_date date not null,
 title text not null check(char_length(pg_catalog.btrim(title)) between 2 and 120),
 body text not null check(char_length(pg_catalog.btrim(body)) between 2 and 700),
 send_portal boolean not null default true check(send_portal),
 send_whatsapp boolean not null default false,
 send_sms boolean not null default false,
 include_student_numbers boolean not null default false,
 cancel_classes boolean not null default false,
 status text not null default 'active' check(status in ('active','withdrawn')),
 students integer not null default 0,
 created_by uuid not null references public.profiles(id) on delete restrict,
 created_at timestamptz not null default now(),
 withdrawn_by uuid references public.profiles(id) on delete restrict,
 withdrawn_at timestamptz,
 check(to_date>=from_date and to_date-from_date<=92)
);
create index if not exists batch_notices_recent on public.batch_notices(created_at desc);
create index if not exists batch_notices_creator on public.batch_notices(created_by);
create index if not exists batch_notices_withdrawer on public.batch_notices(withdrawn_by);
alter table public.batch_notices enable row level security;
revoke all on public.batch_notices from public,anon,authenticated;

create table if not exists public.batch_notice_batches(
 notice_id uuid not null references public.batch_notices(id) on delete restrict,
 batch_id uuid not null references public.batches(id) on delete restrict,
 primary key(notice_id,batch_id)
);
create index if not exists batch_notice_batches_batch on public.batch_notice_batches(batch_id);
alter table public.batch_notice_batches enable row level security;
revoke all on public.batch_notice_batches from public,anon,authenticated;

-- Classes a notice cancelled, with what they were, so withdrawing the notice can put them back.
create table if not exists public.batch_notice_sessions(
 notice_id uuid not null references public.batch_notices(id) on delete restrict,
 session_id uuid not null references public.class_sessions(id) on delete restrict,
 old_status text not null,
 created boolean not null default false,
 primary key(notice_id,session_id)
);
create index if not exists batch_notice_sessions_session on public.batch_notice_sessions(session_id);
alter table public.batch_notice_sessions enable row level security;
revoke all on public.batch_notice_sessions from public,anon,authenticated;

create table if not exists public.notice_deliveries(
 id uuid primary key default gen_random_uuid(),
 notice_id uuid not null references public.batch_notices(id) on delete restrict,
 student_id uuid not null references public.profiles(id) on delete restrict,
 channel text not null check(channel in ('whatsapp','sms')),
 recipient text not null check(recipient in ('guardian','student')),
 to_number text not null default '' check(to_number='' or to_number ~ '^8801[3-9][0-9]{8}$'),
 status text not null default 'pending' check(status in ('pending','sending','sent','failed','skipped','no_number')),
 provider text not null default '' check(char_length(provider)<=40),
 provider_ref text not null default '' check(char_length(provider_ref)<=200),
 error text not null default '' check(char_length(error)<=120),
 attempts smallint not null default 0,
 updated_at timestamptz not null default now()
);
create unique index if not exists notice_deliveries_number on public.notice_deliveries(notice_id,channel,to_number) where to_number<>'';
create unique index if not exists notice_deliveries_missing on public.notice_deliveries(notice_id,channel,student_id) where to_number='';
create index if not exists notice_deliveries_notice on public.notice_deliveries(notice_id,status);
create index if not exists notice_deliveries_student on public.notice_deliveries(student_id);
alter table public.notice_deliveries enable row level security;
revoke all on public.notice_deliveries from public,anon,authenticated;

-- The SMS/WhatsApp log also takes notices (same list of kinds plus 'notice').
alter table public.sms_outbox drop constraint if exists sms_outbox_kind_check;
alter table public.sms_outbox drop constraint if exists sms_outbox_kind_valid;
alter table public.sms_outbox add constraint sms_outbox_kind_valid check(kind in ('login','guardian_link','alert','test','notice'));

-- ---------- helpers ----------
-- Bangladesh mobile → 8801XXXXXXXXX, or '' when it is not a valid BD mobile (Bangla digits are accepted).
create or replace function public.coaching__bd_mobile(p_raw text) returns text language sql immutable set search_path='' as $fn$
 select case when d ~ '^01[3-9][0-9]{8}$' then '88'||d when d ~ '^8801[3-9][0-9]{8}$' then d when d ~ '^1[3-9][0-9]{8}$' then '880'||d else '' end
 from (select pg_catalog.regexp_replace(pg_catalog.translate(coalesce(p_raw,''),'০১২৩৪৫৬৭৮৯','0123456789'),'[^0-9]','','g') d) x $fn$;
revoke all on function public.coaching__bd_mobile(text) from public,anon,authenticated;

-- Who a notice reaches: active in one of the batches and not on a break on the first day; one row per Student.
create or replace function public.coaching__notice_recipients(p_batch_ids uuid[],p_on date)
returns table(student_id uuid,batch_id uuid,full_name text,guardian_mobile text,student_mobile text)
language sql stable security definer set search_path='' as $fn$
 select distinct on (e.student_id) e.student_id,e.batch_id,p.full_name,public.coaching__bd_mobile(g.mobile),public.coaching__bd_mobile(d.phone)
 from public.enrollments e join public.profiles p on p.id=e.student_id and p.role='student' and p.account_status='active'
  left join public.student_guardians g on g.student_id=e.student_id left join public.student_details d on d.student_id=e.student_id
 where e.batch_id=any(p_batch_ids) and e.status='active' and not public.coaching__student_paused(e.student_id,e.batch_id,pg_catalog.to_char(p_on,'YYYY-MM'))
 order by e.student_id,pg_catalog.array_position(p_batch_ids,e.batch_id) $fn$;
revoke all on function public.coaching__notice_recipients(uuid[],date) from public,anon,authenticated;

-- Classes of a batch in a date range that a class-off notice would cancel: dated classes not taken yet, and planned
-- classes (weekly routine, the batch's own days, a time change) with no dated class yet. Past days are never touched.
create or replace function public.coaching__notice_class_plan(p_batch_id uuid,p_from date,p_to date)
returns table(session_id uuid,slot_id uuid,day date,start_minute smallint,end_minute smallint,subject_id uuid,room text,taken boolean)
language sql stable security definer set search_path='' as $fn$
 with b as (select * from public.batches where id=p_batch_id),
 days as (select d::date as day from pg_catalog.generate_series(greatest(p_from,(public.coaching_dhaka_now())::date)::timestamp,p_to::timestamp,interval '1 day') d),
 ov as (select o.* from public.batch_schedule_overrides o where o.batch_id=p_batch_id and o.status='active' and o.from_date<=p_to and o.to_date>=p_from),
 planned as (
  select s.id slot_id,dd.day,s.start_minute,least(s.end_minute,1440)::smallint end_minute,s.subject_id,s.room
  from public.routine_slots s cross join b join days dd on extract(dow from dd.day)::int=s.day_of_week
  where s.batch_id=p_batch_id and s.status='active' and (b.starts_on is null or b.starts_on<=dd.day) and (b.ends_on is null or b.ends_on>=dd.day)
   and not exists(select 1 from ov o where dd.day between o.from_date and o.to_date)
  union all
  select null,dd.day,b.class_start_minute::smallint,b.class_end_minute::smallint,null,''
  from b join days dd on extract(dow from dd.day)::smallint=any(b.schedule_days)
  where b.class_start_minute is not null and (b.starts_on is null or b.starts_on<=dd.day) and (b.ends_on is null or b.ends_on>=dd.day)
   and not exists(select 1 from public.routine_slots s2 where s2.batch_id=p_batch_id and s2.status='active')
   and not exists(select 1 from ov o where dd.day between o.from_date and o.to_date)
  union all
  select null,dd.day,o.start_minute,o.end_minute,null,''
  from ov o cross join b join days dd on dd.day between o.from_date and o.to_date
  where extract(dow from dd.day)::smallint=any(coalesce(o.schedule_days,
   coalesce((select pg_catalog.array_agg(distinct r.day_of_week::smallint) from public.routine_slots r where r.batch_id=p_batch_id and r.status='active'),b.schedule_days))))
 select c.id,c.routine_slot_id,c.session_date,c.start_minute,c.end_minute,c.subject_id,c.location,not public.coaching__session_untouched(c.id)
 from public.class_sessions c join days dd on dd.day=c.session_date where c.batch_id=p_batch_id and c.status='scheduled'
 union all
 select null,p.slot_id,p.day,p.start_minute,p.end_minute,p.subject_id,p.room,false from planned p
 where not exists(select 1 from public.class_sessions c where c.batch_id=p_batch_id and c.session_date=p.day
  and ((p.slot_id is not null and c.routine_slot_id=p.slot_id) or (p.slot_id is null and c.routine_slot_id is null and c.start_minute=p.start_minute))) $fn$;
revoke all on function public.coaching__notice_class_plan(uuid,date,date) from public,anon,authenticated;

create or replace function public.coaching__notice_counts(p_notice_id uuid) returns jsonb language sql stable security definer set search_path='' as $fn$
 select pg_catalog.jsonb_build_object(
  'whatsapp',pg_catalog.jsonb_build_object('total',count(*) filter (where channel='whatsapp' and status<>'no_number'),
   'sent',count(*) filter (where channel='whatsapp' and status='sent'),'failed',count(*) filter (where channel='whatsapp' and status='failed'),
   'skipped',count(*) filter (where channel='whatsapp' and status='skipped'),'pending',count(*) filter (where channel='whatsapp' and status in ('pending','sending'))),
  'sms',pg_catalog.jsonb_build_object('total',count(*) filter (where channel='sms' and status<>'no_number'),
   'sent',count(*) filter (where channel='sms' and status='sent'),'failed',count(*) filter (where channel='sms' and status='failed'),
   'skipped',count(*) filter (where channel='sms' and status='skipped'),'pending',count(*) filter (where channel='sms' and status in ('pending','sending'))),
  'noNumber',(select count(distinct student_id) from public.notice_deliveries x where x.notice_id=p_notice_id and x.status='no_number'))
 from public.notice_deliveries where notice_id=p_notice_id $fn$;
revoke all on function public.coaching__notice_counts(uuid) from public,anon,authenticated;

create or replace function public.coaching__notice_json(n public.batch_notices) returns jsonb language sql stable security definer set search_path='' as $fn$
 select pg_catalog.jsonb_build_object('id',n.id,'kind',n.kind,'from',n.from_date,'to',n.to_date,'title',n.title,'body',n.body,
  'whatsapp',n.send_whatsapp,'sms',n.send_sms,'includeStudentNumbers',n.include_student_numbers,'cancelClasses',n.cancel_classes,
  'status',n.status,'students',n.students,'createdAt',n.created_at,'withdrawnAt',n.withdrawn_at,
  'batches',coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id',b.id,'name',b.name,'code',b.code) order by b.name)
   from public.batch_notice_batches x join public.batches b on b.id=x.batch_id where x.notice_id=n.id),'[]'::jsonb),
  'classesCancelled',(select count(*) from public.batch_notice_sessions s where s.notice_id=n.id),
  'delivery',public.coaching__notice_counts(n.id)) $fn$;
revoke all on function public.coaching__notice_json(public.batch_notices) from public,anon,authenticated;

create or replace function public.coaching__notice_batch_ids(p_batch_ids uuid[]) returns uuid[] language plpgsql stable security definer set search_path='' as $fn$
declare v uuid[];
begin
 v:=(select pg_catalog.array_agg(distinct x) from pg_catalog.unnest(coalesce(p_batch_ids,'{}')) x where x is not null);
 if v is null or pg_catalog.cardinality(v) not between 1 and 40 then raise exception 'INVALID_INPUT';end if;
 if exists(select 1 from pg_catalog.unnest(v) x where not exists(select 1 from public.batches b where b.id=x and not b.is_archived and b.lifecycle_status not in ('cancelled','archived'))) then raise exception 'BATCH_NOT_FOUND';end if;
 -- Keep the order the office picked them in (a Student in two of them is counted with the first).
 return (select pg_catalog.array_agg(x order by pg_catalog.array_position(p_batch_ids,x)) from pg_catalog.unnest(v) x);
end;$fn$;
revoke all on function public.coaching__notice_batch_ids(uuid[]) from public,anon,authenticated;

-- ---------- read: preview ----------
create or replace function public.coaching_notice_preview(p_batch_ids uuid[],p_from date,p_to date,p_include_students boolean,p_cancel_classes boolean)
returns jsonb language plpgsql stable security definer set search_path='' as $fn$
declare v uuid[];
begin
 if (select auth.uid()) is null or not public.current_user_is_teacher() then raise exception 'FORBIDDEN';end if;
 if p_from is null or p_to is null or p_to<p_from or p_to-p_from>92 then raise exception 'INVALID_INPUT';end if;
 v:=public.coaching__notice_batch_ids(p_batch_ids);
 return (with r as (select * from public.coaching__notice_recipients(v,p_from)),
  nums as (select r.student_id,'guardian' who,r.guardian_mobile n from r where r.guardian_mobile<>''
   union all select r.student_id,'student',r.student_mobile from r where coalesce(p_include_students,false) and r.student_mobile<>'')
  select pg_catalog.jsonb_build_object('from',p_from,'to',p_to,
   'batches',(select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id',b.id,'name',b.name,'code',b.code,'className',coalesce(b.academic_level,''),
     'students',(select count(*) from r where r.batch_id=b.id),
     'active',(select count(*) from public.enrollments e where e.batch_id=b.id and e.status='active'),
     'onBreak',(select count(*) from public.enrollments e where e.batch_id=b.id and e.status='active' and public.coaching__student_paused(e.student_id,b.id,pg_catalog.to_char(p_from,'YYYY-MM'))),
     'classes',case when coalesce(p_cancel_classes,false) then (select count(*) from public.coaching__notice_class_plan(b.id,p_from,p_to) c where not c.taken) else 0 end,
     'taken',case when coalesce(p_cancel_classes,false) then (select count(*) from public.coaching__notice_class_plan(b.id,p_from,p_to) c where c.taken) else 0 end)
    order by pg_catalog.array_position(v,b.id)) from public.batches b where b.id=any(v)),
   'students',(select count(*) from r),
   'guardianNumbers',(select count(distinct n) from nums where who='guardian'),
   'studentNumbers',(select count(distinct n) from nums where who='student' and n not in (select n from nums where who='guardian')),
   'numbers',(select count(distinct n) from nums),
   'noNumber',(select count(*) from r where not exists(select 1 from nums where nums.student_id=r.student_id))));
end;$fn$;
revoke all on function public.coaching_notice_preview(uuid[],date,date,boolean,boolean) from public,anon,authenticated;
grant execute on function public.coaching_notice_preview(uuid[],date,date,boolean,boolean) to authenticated;

-- ---------- write: create ----------
create or replace function public.coaching_notice_create(p_batch_ids uuid[],p_kind text,p_from date,p_to date,p_title text,p_body text,
 p_whatsapp boolean,p_sms boolean,p_include_students boolean,p_cancel_classes boolean,p_operation_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $fn$
declare a uuid:=(select auth.uid());prior record;payload jsonb;result jsonb;v uuid[];n public.batch_notices;x uuid;c record;sid uuid;ev uuid;
 v_title text:=pg_catalog.btrim(coalesce(p_title,''));v_body text:=pg_catalog.btrim(coalesce(p_body,''));v_cancel boolean:=coalesce(p_cancel_classes,false);v_cancelled int:=0;v_kept int:=0;
begin
 if a is null or not public.current_user_is_teacher() or not public.coaching_current_user_is_active() then raise exception 'FORBIDDEN';end if;
 if p_operation_id is null or p_kind is null or p_kind not in ('class_off','batch_off','time_change','notice') or p_from is null or p_to is null or p_to<p_from or p_to-p_from>92
  or char_length(v_title) not between 2 and 120 or char_length(v_body) not between 2 and 700 then raise exception 'INVALID_INPUT';end if;
 if v_cancel and p_kind not in ('class_off','batch_off') then raise exception 'INVALID_INPUT';end if;
 payload:=pg_catalog.jsonb_build_object('batchIds',pg_catalog.to_jsonb(p_batch_ids),'kind',p_kind,'from',p_from,'to',p_to,'title',v_title,'body',v_body,
  'whatsapp',coalesce(p_whatsapp,false),'sms',coalesce(p_sms,false),'includeStudents',coalesce(p_include_students,false),'cancelClasses',v_cancel);
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(a::text),pg_catalog.hashtext(p_operation_id::text));
 select m.operation_type,m.payload,m.result into prior from public.coaching_mutation_receipts m where m.actor_id=a and m.operation_id=p_operation_id for update;
 if found then if prior.operation_type<>'notice.create' or prior.payload<>payload then raise exception 'IDEMPOTENCY_CONFLICT';end if;return prior.result;end if;
 v:=public.coaching__notice_batch_ids(p_batch_ids);
 perform 1 from public.batches where id=any(v) order by id for update;
 insert into public.batch_notices(kind,from_date,to_date,title,body,send_whatsapp,send_sms,include_student_numbers,cancel_classes,created_by)
  values(p_kind,p_from,p_to,v_title,v_body,coalesce(p_whatsapp,false),coalesce(p_sms,false),coalesce(p_include_students,false),v_cancel,a) returning * into n;
 insert into public.batch_notice_batches(notice_id,batch_id) select n.id,x2 from pg_catalog.unnest(v) x2;

 -- Classes on those days: cancel the ones not taken yet; plan-only classes get a cancelled dated class.
 if v_cancel then
  foreach x in array v loop
   for c in select * from public.coaching__notice_class_plan(x,p_from,p_to) loop
    if c.taken then v_kept:=v_kept+1;continue;end if;
    if c.session_id is not null then
     perform 1 from public.class_sessions where id=c.session_id and status='scheduled' for update;
     if not found then continue;end if;
     update public.class_sessions set status='cancelled',updated_at=pg_catalog.now() where id=c.session_id;
     insert into public.batch_notice_sessions(notice_id,session_id,old_status,created) values(n.id,c.session_id,'scheduled',false);
    else
     sid:=null;
     insert into public.class_sessions(batch_id,subject_id,routine_slot_id,session_date,start_minute,end_minute,location,status,created_by)
      values(x,c.subject_id,c.slot_id,c.day,c.start_minute,c.end_minute,coalesce(c.room,''),'cancelled',a)
      on conflict (routine_slot_id,session_date) where routine_slot_id is not null do nothing returning id into sid;
     if sid is null then continue;end if;
     insert into public.batch_notice_sessions(notice_id,session_id,old_status,created) values(n.id,sid,'scheduled',true);
    end if;
    v_cancelled:=v_cancelled+1;
   end loop;
  end loop;
 end if;

 -- Portal: one notification per Student (in the first of the batches they are in).
 for x in select distinct r.batch_id from public.coaching__notice_recipients(v,p_from) r loop
  ev:=pg_catalog.gen_random_uuid();
  insert into public.notification_dispatches(event_id,batch_id,created_by) values(ev,x,a);
  insert into public.notifications(event_id,recipient_id,title,body)
   select ev,r.student_id,v_title,v_body from public.coaching__notice_recipients(v,p_from) r where r.batch_id=x;
 end loop;
 update public.batch_notices set students=(select count(*) from public.coaching__notice_recipients(v,p_from)) where id=n.id returning * into n;

 -- WhatsApp / SMS: one row per number and channel (sent by the server afterwards).
 insert into public.notice_deliveries(notice_id,student_id,channel,recipient,to_number,status)
  select distinct on (ch,num.n) n.id,num.student_id,ch,num.who,num.n,'pending'
  from (select r.student_id,'guardian' who,r.guardian_mobile n,1 o from public.coaching__notice_recipients(v,p_from) r where r.guardian_mobile<>''
   union all select r.student_id,'student',r.student_mobile,2 from public.coaching__notice_recipients(v,p_from) r where coalesce(p_include_students,false) and r.student_mobile<>'') num
  cross join (select 'whatsapp' ch where coalesce(p_whatsapp,false) union all select 'sms' where coalesce(p_sms,false)) chs
  order by ch,num.n,num.o,num.student_id;
 insert into public.notice_deliveries(notice_id,student_id,channel,recipient,to_number,status)
  select n.id,r.student_id,ch,'guardian','','no_number'
  from public.coaching__notice_recipients(v,p_from) r
  cross join (select 'whatsapp' ch where coalesce(p_whatsapp,false) union all select 'sms' where coalesce(p_sms,false)) chs
  where r.guardian_mobile='' and (not coalesce(p_include_students,false) or r.student_mobile='');

 result:=public.coaching__notice_json(n)||pg_catalog.jsonb_build_object('kept',v_kept);
 insert into public.audit_logs(actor_id,action,entity_id,details) values(a,'notice.create',n.id,payload||pg_catalog.jsonb_build_object('students',n.students,'classesCancelled',v_cancelled,'kept',v_kept));
 insert into public.coaching_mutation_receipts(actor_id,operation_id,operation_type,payload,result) values(a,p_operation_id,'notice.create',payload,result);
 return result;
end;$fn$;
revoke all on function public.coaching_notice_create(uuid[],text,date,date,text,text,boolean,boolean,boolean,boolean,uuid) from public,anon,authenticated;
grant execute on function public.coaching_notice_create(uuid[],text,date,date,text,text,boolean,boolean,boolean,boolean,uuid) to authenticated;

-- ---------- write: withdraw ----------
-- Classes the notice cancelled come back (if not taken and not past). Messages already sent cannot be taken back;
-- messages not sent yet are not sent any more.
create or replace function public.coaching_notice_withdraw(p_id uuid,p_operation_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $fn$
declare a uuid:=(select auth.uid());prior record;payload jsonb;result jsonb;n public.batch_notices;x record;v_restored int:=0;v_kept int:=0;
begin
 if a is null or not public.current_user_is_teacher() or not public.coaching_current_user_is_active() then raise exception 'FORBIDDEN';end if;
 if p_id is null or p_operation_id is null then raise exception 'INVALID_INPUT';end if;
 payload:=pg_catalog.jsonb_build_object('id',p_id);
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(a::text),pg_catalog.hashtext(p_operation_id::text));
 select m.operation_type,m.payload,m.result into prior from public.coaching_mutation_receipts m where m.actor_id=a and m.operation_id=p_operation_id for update;
 if found then if prior.operation_type<>'notice.withdraw' or prior.payload<>payload then raise exception 'IDEMPOTENCY_CONFLICT';end if;return prior.result;end if;
 select * into n from public.batch_notices where id=p_id for update;
 if not found then raise exception 'NOTICE_NOT_FOUND';end if;
 if n.status<>'active' then raise exception 'NOTICE_NOT_ACTIVE';end if;
 update public.batch_notices set status='withdrawn',withdrawn_by=a,withdrawn_at=pg_catalog.now() where id=p_id returning * into n;
 for x in select r.*,s.session_date,s.status cur from public.batch_notice_sessions r join public.class_sessions s on s.id=r.session_id where r.notice_id=p_id for update of s loop
  if x.cur<>'cancelled' or not public.coaching__session_untouched(x.session_id) or x.session_date<(public.coaching_dhaka_now())::date then v_kept:=v_kept+1;continue;end if;
  update public.class_sessions set status=x.old_status,updated_at=pg_catalog.now() where id=x.session_id;
  v_restored:=v_restored+1;
 end loop;
 update public.notice_deliveries set status='skipped',error='WITHDRAWN',updated_at=pg_catalog.now() where notice_id=p_id and status in ('pending','sending');
 result:=public.coaching__notice_json(n)||pg_catalog.jsonb_build_object('restored',v_restored,'kept',v_kept);
 insert into public.audit_logs(actor_id,action,entity_id,details) values(a,'notice.withdraw',p_id,payload||pg_catalog.jsonb_build_object('restored',v_restored,'kept',v_kept));
 insert into public.coaching_mutation_receipts(actor_id,operation_id,operation_type,payload,result) values(a,p_operation_id,'notice.withdraw',payload,result);
 return result;
end;$fn$;
revoke all on function public.coaching_notice_withdraw(uuid,uuid) from public,anon,authenticated;
grant execute on function public.coaching_notice_withdraw(uuid,uuid) to authenticated;

-- ---------- reads: list and delivery report ----------
create or replace function public.coaching_notices(p_limit integer default 30) returns jsonb language plpgsql stable security definer set search_path='' as $fn$
begin
 if (select auth.uid()) is null or not public.current_user_is_teacher() then raise exception 'FORBIDDEN';end if;
 return pg_catalog.jsonb_build_object('items',coalesce((select pg_catalog.jsonb_agg(public.coaching__notice_json(n) order by n.created_at desc)
  from (select * from public.batch_notices order by created_at desc limit least(greatest(coalesce(p_limit,30),1),100)) n),'[]'::jsonb));
end;$fn$;
revoke all on function public.coaching_notices(integer) from public,anon,authenticated;
grant execute on function public.coaching_notices(integer) to authenticated;

-- Only the last 4 digits of a number are shown.
create or replace function public.coaching_notice_deliveries(p_notice_id uuid) returns jsonb language plpgsql stable security definer set search_path='' as $fn$
declare n public.batch_notices;
begin
 if (select auth.uid()) is null or not public.current_user_is_teacher() then raise exception 'FORBIDDEN';end if;
 select * into n from public.batch_notices where id=p_notice_id;
 if not found then raise exception 'NOTICE_NOT_FOUND';end if;
 return public.coaching__notice_json(n)||pg_catalog.jsonb_build_object('items',coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
   'id',d.id,'studentId',d.student_id,'student',coalesce(p.full_name,''),'channel',d.channel,'recipient',d.recipient,
   'to',case when d.to_number='' then '' else pg_catalog.right(d.to_number,4) end,'status',d.status,'error',d.error,'attempts',d.attempts,'updatedAt',d.updated_at)
   order by case d.status when 'failed' then 0 when 'no_number' then 1 when 'skipped' then 2 when 'pending' then 3 when 'sending' then 3 else 4 end,p.full_name,d.channel)
  from public.notice_deliveries d left join public.profiles p on p.id=d.student_id where d.notice_id=p_notice_id),'[]'::jsonb));
end;$fn$;
revoke all on function public.coaching_notice_deliveries(uuid) from public,anon,authenticated;
grant execute on function public.coaching_notice_deliveries(uuid) to authenticated;

-- ---------- server: claim messages to send, then record what happened ----------
-- Claims up to p_limit pending messages (and stuck "sending" ones after 10 minutes). With p_retry, failed and
-- skipped messages are first put back as pending (each number is tried at most 5 times).
create or replace function public.coaching_notice_claim(p_notice_id uuid,p_retry boolean,p_limit integer) returns jsonb
language plpgsql security definer set search_path='' as $fn$
declare a uuid:=(select auth.uid());n public.batch_notices;v_items jsonb;v_reset int:=0;
begin
 if a is null or not public.current_user_is_teacher() or not public.coaching_current_user_is_active() then raise exception 'FORBIDDEN';end if;
 select * into n from public.batch_notices where id=p_notice_id;
 if not found then raise exception 'NOTICE_NOT_FOUND';end if;
 if n.status<>'active' then raise exception 'NOTICE_NOT_ACTIVE';end if;
 if coalesce(p_retry,false) then
  update public.notice_deliveries set status='pending',updated_at=pg_catalog.now() where notice_id=p_notice_id and status in ('failed','skipped') and to_number<>'' and attempts<5;
  get diagnostics v_reset=row_count;
 end if;
 with picked as (
   select d.id from public.notice_deliveries d where d.notice_id=p_notice_id and d.to_number<>'' and d.attempts<5
    and (d.status='pending' or (d.status='sending' and d.updated_at<pg_catalog.now()-interval '10 minutes'))
   order by d.channel,d.id limit least(greatest(coalesce(p_limit,40),1),60) for update skip locked),
  upd as (update public.notice_deliveries d set status='sending',attempts=d.attempts+1,updated_at=pg_catalog.now() from picked where d.id=picked.id returning d.id,d.channel,d.to_number,d.student_id)
 select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id',u.id,'channel',u.channel,'to',u.to_number,'studentId',u.student_id)),'[]'::jsonb) into v_items from upd u;
 return pg_catalog.jsonb_build_object('title',n.title,'body',n.body,'whatsapp',n.send_whatsapp,'sms',n.send_sms,'items',v_items,'requeued',v_reset,
  'remaining',(select count(*) from public.notice_deliveries d where d.notice_id=p_notice_id and d.status='pending' and d.to_number<>'' and d.attempts<5));
end;$fn$;
revoke all on function public.coaching_notice_claim(uuid,boolean,integer) from public,anon,authenticated;
grant execute on function public.coaching_notice_claim(uuid,boolean,integer) to authenticated;

-- p_results: [{id,status:'sent'|'failed'|'skipped',provider,ref,error}]. Also logs each attempt in sms_outbox.
create or replace function public.coaching_notice_record(p_notice_id uuid,p_results jsonb) returns jsonb
language plpgsql security definer set search_path='' as $fn$
declare a uuid:=(select auth.uid());r jsonb;d public.notice_deliveries;n public.batch_notices;v_done int:=0;
begin
 if a is null or not public.current_user_is_teacher() or not public.coaching_current_user_is_active() then raise exception 'FORBIDDEN';end if;
 if p_results is null or pg_catalog.jsonb_typeof(p_results)<>'array' or pg_catalog.jsonb_array_length(p_results)>60 then raise exception 'INVALID_INPUT';end if;
 select * into n from public.batch_notices where id=p_notice_id;
 if not found then raise exception 'NOTICE_NOT_FOUND';end if;
 for r in select * from pg_catalog.jsonb_array_elements(p_results) loop
  if coalesce(r->>'status','') not in ('sent','failed','skipped') or coalesce(r->>'id','') !~ '^[0-9a-f-]{36}$' then raise exception 'INVALID_INPUT';end if;
  update public.notice_deliveries set status=r->>'status',provider=left(coalesce(r->>'provider',''),40),provider_ref=left(coalesce(r->>'ref',''),200),
   error=left(coalesce(r->>'error',''),120),updated_at=pg_catalog.now()
   where id=(r->>'id')::uuid and notice_id=p_notice_id and status='sending' returning * into d;
  if not found then continue;end if;
  insert into public.sms_outbox(kind,student_id,alert_kind,to_number,body_redacted,status,provider,provider_ref,error,created_by)
   values('notice',d.student_id,'',d.to_number,left('Basic Math: '||n.body,1000),d.status,d.provider,d.provider_ref,left(d.error,300),a);
  v_done:=v_done+1;
 end loop;
 return pg_catalog.jsonb_build_object('recorded',v_done,'delivery',public.coaching__notice_counts(p_notice_id));
end;$fn$;
revoke all on function public.coaching_notice_record(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.coaching_notice_record(uuid,jsonb) to authenticated;

notify pgrst,'reload schema';
