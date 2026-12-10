-- Owner (2026-12-10): alert rules per batch and per Student. Effective rule = Settings → Alerts, then the Student's
-- batch override, then the Student's own override (each key only when set). "enabled": false switches alerts off.
create table if not exists public.alert_rule_overrides(
 id uuid primary key default gen_random_uuid(),
 batch_id uuid references public.batches(id) on delete restrict,
 student_id uuid references public.profiles(id) on delete restrict,
 settings jsonb not null default '{}'::jsonb,
 updated_by uuid not null references public.profiles(id) on delete restrict,
 updated_at timestamptz not null default now(),
 check((batch_id is null)<>(student_id is null)),
 check(pg_catalog.jsonb_typeof(settings)='object')
);
create unique index if not exists alert_rule_overrides_batch on public.alert_rule_overrides(batch_id) where batch_id is not null;
create unique index if not exists alert_rule_overrides_student on public.alert_rule_overrides(student_id) where student_id is not null;
create index if not exists alert_rule_overrides_actor on public.alert_rule_overrides(updated_by);
alter table public.alert_rule_overrides enable row level security;
revoke all on public.alert_rule_overrides from public,anon,authenticated;

create or replace function public.coaching_alert_override_valid(p jsonb) returns boolean language sql immutable set search_path='' as $fn$
 select pg_catalog.jsonb_typeof(p)='object'
  and not exists(select 1 from pg_catalog.jsonb_object_keys(p) k where k not in ('enabled','absenceStreak','missedExamStreak','lowResultStreak','lowResultPercent','lowAttendancePercent','feeOverdue','smsGuardian','smsStudent'))
  and (not p?'enabled' or pg_catalog.jsonb_typeof(p->'enabled')='boolean') and (not p?'feeOverdue' or pg_catalog.jsonb_typeof(p->'feeOverdue')='boolean')
  and (not p?'smsGuardian' or pg_catalog.jsonb_typeof(p->'smsGuardian')='boolean') and (not p?'smsStudent' or pg_catalog.jsonb_typeof(p->'smsStudent')='boolean')
  and (not p?'absenceStreak' or (pg_catalog.jsonb_typeof(p->'absenceStreak')='number' and (p->>'absenceStreak')::numeric between 1 and 30))
  and (not p?'missedExamStreak' or (pg_catalog.jsonb_typeof(p->'missedExamStreak')='number' and (p->>'missedExamStreak')::numeric between 1 and 10))
  and (not p?'lowResultStreak' or (pg_catalog.jsonb_typeof(p->'lowResultStreak')='number' and (p->>'lowResultStreak')::numeric between 1 and 10))
  and (not p?'lowResultPercent' or (pg_catalog.jsonb_typeof(p->'lowResultPercent')='number' and (p->>'lowResultPercent')::numeric between 1 and 99))
  and (not p?'lowAttendancePercent' or (pg_catalog.jsonb_typeof(p->'lowAttendancePercent')='number' and (p->>'lowAttendancePercent')::numeric between 1 and 99));
$fn$;
revoke all on function public.coaching_alert_override_valid(jsonb) from public,anon;
alter table public.alert_rule_overrides drop constraint if exists alert_rule_overrides_settings_valid;
alter table public.alert_rule_overrides add constraint alert_rule_overrides_settings_valid check(public.coaching_alert_override_valid(settings));

create or replace function public.coaching_alert_effective(p_student_id uuid) returns jsonb language sql stable security definer set search_path='' as $fn$
 select pg_catalog.jsonb_build_object('enabled',true)||public.coaching_setting('alerts')
  ||coalesce((select o.settings from public.alert_rule_overrides o join public.enrollments e on e.batch_id=o.batch_id and e.student_id=p_student_id and e.status='active' order by o.updated_at desc limit 1),'{}'::jsonb)
  ||coalesce((select o.settings from public.alert_rule_overrides o where o.student_id=p_student_id),'{}'::jsonb);
$fn$;
revoke all on function public.coaching_alert_effective(uuid) from public,anon,authenticated;

create or replace function public.coaching_alert_overrides_read() returns jsonb language plpgsql stable security definer set search_path='' as $fn$
begin
 if (select auth.uid()) is null or not public.current_user_is_teacher() then raise exception 'FORBIDDEN';end if;
 return pg_catalog.jsonb_build_object('defaults',public.coaching_setting('alerts'),
  'overrides',coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id',o.id,'scope',case when o.batch_id is null then 'student' else 'batch' end,
    'targetId',coalesce(o.batch_id,o.student_id),'name',coalesce(b.name,p.full_name),'settings',o.settings,'updatedAt',o.updated_at) order by (o.batch_id is null),coalesce(b.name,p.full_name))
   from public.alert_rule_overrides o left join public.batches b on b.id=o.batch_id left join public.profiles p on p.id=o.student_id where o.settings<>'{}'::jsonb),'[]'::jsonb));
end;$fn$;
revoke all on function public.coaching_alert_overrides_read() from public,anon,authenticated;
grant execute on function public.coaching_alert_overrides_read() to authenticated;

-- Write (empty object = back to the defaults). Upsert; nothing is deleted.
create or replace function public.coaching_alert_override_write(p_scope text,p_target_id uuid,p_settings jsonb,p_operation_id uuid) returns jsonb language plpgsql security definer set search_path='' as $fn$
declare a uuid:=(select auth.uid());
begin
 if a is null or not public.current_user_is_teacher() or not public.coaching_current_user_is_active() then raise exception 'FORBIDDEN';end if;
 if p_scope not in ('batch','student') or p_target_id is null or p_operation_id is null or not public.coaching_alert_override_valid(coalesce(p_settings,'{}')) then raise exception 'INVALID_INPUT';end if;
 if p_scope='batch' and not exists(select 1 from public.batches where id=p_target_id) then raise exception 'BATCH_NOT_FOUND';end if;
 if p_scope='student' and not exists(select 1 from public.profiles where id=p_target_id and role='student') then raise exception 'STUDENT_NOT_FOUND';end if;
 if p_scope='batch' then
  insert into public.alert_rule_overrides(batch_id,settings,updated_by) values(p_target_id,coalesce(p_settings,'{}'),a)
   on conflict(batch_id) where batch_id is not null do update set settings=excluded.settings,updated_by=a,updated_at=pg_catalog.now();
 else
  insert into public.alert_rule_overrides(student_id,settings,updated_by) values(p_target_id,coalesce(p_settings,'{}'),a)
   on conflict(student_id) where student_id is not null do update set settings=excluded.settings,updated_by=a,updated_at=pg_catalog.now();
 end if;
 insert into public.audit_logs(actor_id,action,entity_id,details) values(a,'alert.rules.'||p_scope,p_target_id,coalesce(p_settings,'{}'));
 return pg_catalog.jsonb_build_object('scope',p_scope,'targetId',p_target_id,'settings',coalesce(p_settings,'{}'));
end;$fn$;
revoke all on function public.coaching_alert_override_write(text,uuid,jsonb,uuid) from public,anon,authenticated;
grant execute on function public.coaching_alert_override_write(text,uuid,jsonb,uuid) to authenticated;

-- Alerts and SMS use each Student's effective rule.
create or replace function public.coaching_student_alert_list(p_student_id uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $fn$
declare cfg jsonb:=public.coaching_alert_effective(p_student_id);today date:=(public.coaching_dhaka_now())::date;out jsonb:='[]'::jsonb;
 n_abs int:=coalesce((cfg->>'absenceStreak')::int,3);n_miss int:=coalesce((cfg->>'missedExamStreak')::int,2);
 n_low int:=coalesce((cfg->>'lowResultStreak')::int,2);low_pct numeric:=coalesce((cfg->>'lowResultPercent')::numeric,40);
 att_pct numeric:=coalesce((cfg->>'lowAttendancePercent')::numeric,75);v_marks text[];v_n int;v_pl int;v_ab int;v_over bigint;v_last date;
begin
 if coalesce((cfg->>'enabled')::boolean,true) is false then return '[]'::jsonb;end if;
 -- absence streak
 select pg_catalog.array_agg(st order by d desc),count(*),max(d) into v_marks,v_n,v_last from (
  select r.status st,c.session_date d from public.attendance_records r join public.class_sessions c on c.id=r.class_session_id
  where r.student_id=p_student_id and c.status<>'cancelled' order by c.session_date desc,c.start_minute desc limit n_abs) x;
 if v_n=n_abs and v_marks<@array['absent'] then
  out:=out||pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('kind','absence','count',n_abs,'since',v_last));end if;
 -- missed exams (exam results released for the batch, no mark for this Student)
 select count(*) filter(where missed),count(*) into v_pl,v_n from (
  select not exists(select 1 from public.exam_results r where r.exam_id=e.id and r.student_id=p_student_id and r.marks is not null and r.result_status='published') missed
  from public.exams e where e.status='published' and e.scheduled_at<pg_catalog.now()
   and exists(select 1 from public.enrollments en where en.student_id=p_student_id and en.batch_id=e.batch_id and en.status='active')
   and exists(select 1 from public.exam_results r2 where r2.exam_id=e.id and r2.result_status='published')
  order by e.scheduled_at desc limit n_miss) x;
 if v_n=n_miss and v_pl=n_miss then out:=out||pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('kind','missed_exam','count',n_miss));end if;
 -- low results streak
 select count(*) filter(where pct<low_pct),count(*),min(pct) into v_pl,v_n,v_over from (
  select 100.0*r.marks/e.max_marks pct from public.exam_results r join public.exams e on e.id=r.exam_id
  where r.student_id=p_student_id and r.result_status='published' and r.marks is not null order by e.scheduled_at desc limit n_low) x;
 if v_n=n_low and v_pl=n_low then out:=out||pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('kind','low_result','count',n_low,'belowPercent',low_pct,'lowestPercent',v_over));end if;
 -- attendance rate
 select count(*) filter(where r.status in ('present','late')),count(*) filter(where r.status='absent') into v_pl,v_ab
  from public.attendance_records r join public.class_sessions c on c.id=r.class_session_id where r.student_id=p_student_id and c.status<>'cancelled';
 if v_pl+v_ab>=5 and 100.0*v_pl/(v_pl+v_ab)<att_pct then
  out:=out||pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('kind','low_attendance','ratePct',pg_catalog.round(100.0*v_pl/(v_pl+v_ab),1),'belowPercent',att_pct,'counted',v_pl+v_ab));end if;
 -- overdue fees: payment day passed
 if coalesce((cfg->>'feeOverdue')::boolean,true) then
  select coalesce(sum(greatest(0,public.coaching_due_outstanding(d.id))),0),min(f.due_on) into v_over,v_last
   from public.monthly_dues d join public.fee_plans f on f.id=d.fee_plan_id where d.student_id=p_student_id and f.due_on<today and public.coaching_due_outstanding(d.id)>0;
  if v_over>0 then out:=out||pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('kind','overdue_fees','overdueMinor',v_over::text,'dueSince',v_last));end if;
 end if;
 return (select coalesce(pg_catalog.jsonb_agg(a||pg_catalog.jsonb_build_object('paused',public.coaching_alert_paused(p_student_id,a->>'kind',today))),'[]'::jsonb) from pg_catalog.jsonb_array_elements(out) a);
end;$fn$;
revoke all on function public.coaching_student_alert_list(uuid) from public,anon,authenticated;

create or replace function public.coaching_alert_sms_candidates() returns jsonb language plpgsql stable security definer set search_path='' as $fn$
declare cfg jsonb:=public.coaching_setting('alerts');-- global switch only gates the early exit; each Student's own rule decides below
begin
 if (select auth.jwt()->>'role') is distinct from 'service_role' then raise exception 'FORBIDDEN';end if;
 return coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('studentId',s.id,'name',s.full_name,'alert',x-'paused',
   'guardianMobile',case when coalesce((public.coaching_alert_effective(s.id)->>'smsGuardian')::boolean,true) then coalesce(g.mobile,'') else '' end,
   'studentMobile',case when coalesce((public.coaching_alert_effective(s.id)->>'smsStudent')::boolean,false) then coalesce(d.phone,'') else '' end))
  from public.profiles s join lateral pg_catalog.jsonb_array_elements(public.coaching_student_alert_list(s.id)) x on true
  left join public.student_guardians g on g.student_id=s.id left join public.student_details d on d.student_id=s.id
  where s.role='student' and s.account_status='active' and exists(select 1 from public.enrollments e where e.student_id=s.id and e.status='active')
   and not (x->>'paused')::boolean
   and not exists(select 1 from public.sms_outbox o where o.student_id=s.id and o.kind='alert' and o.alert_kind=x->>'kind' and o.status='sent' and o.created_at>pg_catalog.now()-interval '7 days')),'[]'::jsonb);
end;$fn$;
revoke all on function public.coaching_alert_sms_candidates() from public,anon,authenticated;
grant execute on function public.coaching_alert_sms_candidates() to service_role;
