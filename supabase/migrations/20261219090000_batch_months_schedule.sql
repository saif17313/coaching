-- Owner (2026-12-16), plan v3 phase 4: one batch month at a time, and class time changes for a date range.
--  * Batch month setting (batch_month_settings): for one month of a batch the monthly fee and the exam fee can be
--    set to another amount (exam fee 0 = no exam fee that month), and the automatic alerts can be switched on or
--    off per channel (WhatsApp, SMS). A month with billing OFF is the batch's break month: its alerts are off by
--    default and either channel can be switched back on.
--      - New bills for that month use the month's amounts.
--      - Bills already added for that month are lowered at once with audited waivers (a billed month cannot be
--        raised). A Student's own month setting (phase 2) still wins over the batch month.
--  * Class time change for a date range (batch_schedule_overrides): new start/end time and, optionally, other class
--    days. The calendar shows the new time; dated classes in the range that have no attendance yet are moved (or
--    cancelled when their day is no longer a class day); cancelling the change puts them back. Two changes of one
--    batch cannot overlap.
-- Additive only: new tables and functions; existing functions are redefined with the same signatures.
-- Payments and receipts are never changed; every reduction is a waiver on the ledger.
begin;

-- ---------- batch month ----------
create table if not exists public.batch_month_settings(
 batch_id uuid not null references public.batches(id) on delete restrict,
 period char(7) not null check(period ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
 monthly_fee_minor bigint check(monthly_fee_minor between 0 and 100000000000),
 exam_fee_minor bigint check(exam_fee_minor between 0 and 100000000000),
 alerts_whatsapp boolean,
 alerts_sms boolean,
 reason text not null default '' check(char_length(reason)<=300),
 updated_by uuid not null references public.profiles(id) on delete restrict,
 updated_at timestamptz not null default now(),
 primary key(batch_id,period)
);
create index if not exists batch_month_settings_updater on public.batch_month_settings(updated_by);
alter table public.batch_month_settings enable row level security;
revoke all on public.batch_month_settings from public,anon,authenticated;

-- The exam fee rule in force ("from month X"), without the month setting.
create or replace function public.coaching__batch_exam_rule_for(p_batch_id uuid,p_period text) returns bigint language sql stable security definer set search_path='' as $fn$
 select coalesce((select f.exam_fee_minor from public.batch_exam_fees f where f.batch_id=p_batch_id and f.effective_from<=p_period order by f.effective_from desc limit 1),0) $fn$;
revoke all on function public.coaching__batch_exam_rule_for(uuid,text) from public,anon,authenticated;

-- The exam fee for a batch month: the month's own amount, otherwise the rule. (Used by every new bill.)
create or replace function public.coaching_batch_exam_fee_for(p_batch_id uuid,p_period text) returns bigint language sql stable security definer set search_path='' as $fn$
 select coalesce((select s.exam_fee_minor from public.batch_month_settings s where s.batch_id=p_batch_id and s.period=p_period),
  public.coaching__batch_exam_rule_for(p_batch_id,p_period)) $fn$;
revoke all on function public.coaching_batch_exam_fee_for(uuid,text) from public,anon,authenticated;

create or replace function public.coaching__batch_month_fee_setting(p_batch_id uuid,p_period text) returns bigint language sql stable security definer set search_path='' as $fn$
 select s.monthly_fee_minor from public.batch_month_settings s where s.batch_id=p_batch_id and s.period=p_period $fn$;
revoke all on function public.coaching__batch_month_fee_setting(uuid,text) from public,anon,authenticated;

-- A month's fee plan created after the month setting uses the month's monthly fee (every billing path creates plans).
create or replace function public.coaching_fee_plan_month_setting() returns trigger language plpgsql security definer set search_path='' as $fn$
declare v bigint;
begin
 v:=public.coaching__batch_month_fee_setting(new.batch_id,new.bill_period);
 -- A plan is never 0 (table rule): a month set to 0 keeps the plan amount and its bills are waived in full.
 if v is not null and v>=1 then new.amount_minor:=v;end if;
 return new;
end;$fn$;
revoke all on function public.coaching_fee_plan_month_setting() from public,anon,authenticated;
drop trigger if exists fee_plan_month_setting on public.fee_plans;
create trigger fee_plan_month_setting before insert on public.fee_plans for each row execute function public.coaching_fee_plan_month_setting();

-- Lower one bill to the batch month's amounts (monthly part and/or exam part). Never raises a bill.
create or replace function public.coaching__apply_batch_month(p_due_id uuid,p_actor uuid,p_key text) returns bigint
language plpgsql security definer set search_path='' as $fn$
declare d record;s record;v_tuition bigint;v_exam bigint;v_cut bigint;v_total bigint:=0;
begin
 select md.id,md.student_id,md.batch_id,md.bill_period,coalesce(x.tuition_minor,f.amount_minor) tuition into d
  from public.monthly_dues md left join public.student_due_breakdowns x on x.due_id=md.id left join public.fee_plans f on f.id=md.fee_plan_id where md.id=p_due_id;
 if not found then return 0;end if;
 select * into s from public.batch_month_settings where batch_id=d.batch_id and period=d.bill_period;
 if not found then return 0;end if;
 if s.monthly_fee_minor is not null and not exists(select 1 from public.student_month_fees o where o.student_id=d.student_id and o.batch_id=d.batch_id and o.period=d.bill_period and o.fee_kind='monthly' and o.status='active') then
  v_tuition:=greatest(0,coalesce(d.tuition,0)-coalesce((select sum(w.amount_minor) from public.payment_adjustments w where w.due_id=d.id and w.kind='waiver' and w.reason like 'Monthly fee %'),0));
  v_cut:=least(greatest(0,v_tuition-s.monthly_fee_minor),greatest(0,coalesce(public.coaching_due_outstanding(d.id),0)));
  if v_cut>0 then
   v_total:=v_total+public.coaching__waive_internal(d.id,v_cut,pg_catalog.left('Monthly fee '||d.bill_period||' set to '||(s.monthly_fee_minor/100)::text||' BDT (batch month): '||pg_catalog.btrim(s.reason),500),
    pg_catalog.md5('bm:m:'||p_key||':'||d.id::text)::uuid,p_actor);
  end if;
 end if;
 if s.exam_fee_minor is not null and not exists(select 1 from public.student_month_fees o where o.student_id=d.student_id and o.batch_id=d.batch_id and o.period=d.bill_period and o.fee_kind='exam' and o.status='active') then
  v_exam:=greatest(0,public.coaching__due_exam(d.id)-coalesce((select sum(w.amount_minor) from public.payment_adjustments w where w.due_id=d.id and w.kind='waiver' and w.reason like 'Exam fee %'),0));
  v_cut:=least(greatest(0,v_exam-s.exam_fee_minor),greatest(0,coalesce(public.coaching_due_outstanding(d.id),0)));
  if v_cut>0 then
   v_total:=v_total+public.coaching__waive_internal(d.id,v_cut,pg_catalog.left('Exam fee '||d.bill_period||' set to '||(s.exam_fee_minor/100)::text||' BDT (batch month): '||pg_catalog.btrim(s.reason),500),
    pg_catalog.md5('bm:e:'||p_key||':'||d.id::text)::uuid,p_actor);
  end if;
 end if;
 return v_total;
end;$fn$;
revoke all on function public.coaching__apply_batch_month(uuid,uuid,text) from public,anon,authenticated;

-- A bill added later to a month whose plan was made before the month setting (runs before the Student's own setting).
create or replace function public.coaching_due_batch_month() returns trigger language plpgsql security definer set search_path='' as $fn$
declare s record;
begin
 select * into s from public.batch_month_settings where batch_id=new.batch_id and period=new.bill_period;
 if found and s.monthly_fee_minor is not null then perform public.coaching__apply_batch_month(new.id,s.updated_by,'new');end if;
 return null;
end;$fn$;
revoke all on function public.coaching_due_batch_month() from public,anon,authenticated;
drop trigger if exists due_00_batch_month on public.monthly_dues;
create trigger due_00_batch_month after insert on public.monthly_dues for each row execute function public.coaching_due_batch_month();

-- The Student's own monthly setting starts from the batch month's monthly fee (when one is set), not the plan.
create or replace function public.coaching_due_month_fees() returns trigger language plpgsql security definer set search_path='' as $fn$
declare v_base bigint;o record;v_exam bigint;v_monthly bigint;v_target bigint;v_cut bigint;v_month bigint;
begin
 v_base:=public.coaching_batch_exam_fee_for(new.batch_id,new.bill_period);
 select * into o from public.student_month_fees where student_id=new.student_id and batch_id=new.batch_id and period=new.bill_period and fee_kind='exam' and status='active';
 if found then v_exam:=public.coaching__fee_after(v_base,o.mode,o.value_kind,o.value_minor);
  insert into public.due_exam_fees(due_id,base_minor,exam_minor,override_id) values(new.id,v_base,greatest(0,v_exam),o.id) on conflict(due_id) do nothing;
 elsif v_base>0 then
  insert into public.due_exam_fees(due_id,base_minor,exam_minor,override_id) values(new.id,v_base,v_base,null) on conflict(due_id) do nothing;
 end if;
 select * into o from public.student_month_fees where student_id=new.student_id and batch_id=new.batch_id and period=new.bill_period and fee_kind='monthly' and status='active';
 if found then
  select f.amount_minor into v_monthly from public.fee_plans f where f.id=new.fee_plan_id;
  v_month:=public.coaching__batch_month_fee_setting(new.batch_id,new.bill_period);
  v_target:=public.coaching__fee_after(least(coalesce(v_monthly,0),coalesce(v_month,coalesce(v_monthly,0))),o.mode,o.value_kind,o.value_minor);
  v_cut:=least(greatest(0,coalesce(v_monthly,0)-v_target),coalesce(public.coaching_due_outstanding(new.id),0));
  if v_cut>0 then
   perform public.coaching__waive_internal(new.id,v_cut,public.coaching__month_fee_label('monthly',new.bill_period,o.mode,o.value_kind,o.value_minor,o.reason),
    pg_catalog.md5('smf:'||o.id::text||':'||new.id::text)::uuid,o.created_by);
  end if;
 end if;
 return null;
end;$fn$;
revoke all on function public.coaching_due_month_fees() from public,anon,authenticated;

-- Alerts per channel for one batch month: the month's own switch, otherwise on unless billing is off (break month).
create or replace function public.coaching__batch_alert_on(p_batch_id uuid,p_period text,p_channel text) returns boolean language sql stable security definer set search_path='' as $fn$
 select coalesce((select case when p_channel='whatsapp' then s.alerts_whatsapp else s.alerts_sms end from public.batch_month_settings s where s.batch_id=p_batch_id and s.period=p_period),
  public.coaching_billing_on(p_batch_id,p_period)) $fn$;
revoke all on function public.coaching__batch_alert_on(uuid,text,text) from public,anon,authenticated;

-- Staff: save one batch month. Null = batch default. Returns how many bills were lowered.
create or replace function public.coaching_set_batch_month(p_batch_id uuid,p_period text,p_monthly_fee_minor bigint,p_exam_fee_minor bigint,p_alerts_whatsapp boolean,p_alerts_sms boolean,p_reason text,p_operation_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $fn$
declare a uuid:=(select auth.uid());v_reason text:=pg_catalog.btrim(coalesce(p_reason,''));plan record;r record;d record;old record;v_rule bigint;v_bills int:=0;v_lowered int:=0;v_total bigint:=0;v_cut bigint;v_dues boolean;
begin
 if a is null or not public.current_user_is_teacher() or not public.coaching_current_user_is_active() then raise exception 'FORBIDDEN';end if;
 if p_batch_id is null or p_operation_id is null or coalesce(p_period,'') !~ '^[0-9]{4}-(0[1-9]|1[0-2])$' or char_length(v_reason)>300
  or (p_monthly_fee_minor is not null and p_monthly_fee_minor not between 0 and 100000000000) or (p_exam_fee_minor is not null and p_exam_fee_minor not between 0 and 100000000000)
  or ((p_monthly_fee_minor is not null or p_exam_fee_minor is not null) and char_length(v_reason)<3) then raise exception 'INVALID_INPUT';end if;
 perform 1 from public.batches where id=p_batch_id and not is_archived for update;
 if not found then raise exception 'BATCH_NOT_FOUND';end if;
 if exists(select 1 from public.financial_operations where operation_id=p_operation_id) then
  return (select response_data from public.financial_operations where operation_id=p_operation_id);
 end if;
 select * into plan from public.fee_plans where batch_id=p_batch_id and bill_period=p_period for update;
 select * into old from public.batch_month_settings where batch_id=p_batch_id and period=p_period for update;
 v_rule:=public.coaching__batch_exam_rule_for(p_batch_id,p_period);
 v_dues:=exists(select 1 from public.monthly_dues where batch_id=p_batch_id and bill_period=p_period);
 if v_dues then
  -- Bills already added can only go down: a waiver cannot be taken back here.
  if plan.id is not null and coalesce(p_monthly_fee_minor,plan.amount_minor)>least(plan.amount_minor,coalesce(old.monthly_fee_minor,plan.amount_minor)) then raise exception 'CANNOT_RAISE_BILLED_FEE';end if;
  if coalesce(p_exam_fee_minor,v_rule)>coalesce(old.exam_fee_minor,v_rule) or (p_exam_fee_minor is not null and exists(select 1 from public.monthly_dues md where md.batch_id=p_batch_id and md.bill_period=p_period
   and p_exam_fee_minor>coalesce((select e.base_minor from public.due_exam_fees e where e.due_id=md.id),0))) then raise exception 'CANNOT_RAISE_BILLED_FEE';end if;
 elsif plan.id is not null then
  -- A plan with no bills yet simply takes the new amount (or the rule in force again).
  select * into r from public.batch_fee_rules where batch_id=p_batch_id and effective_from<=p_period order by effective_from desc limit 1;
  update public.fee_plans set amount_minor=case when p_monthly_fee_minor>=1 then p_monthly_fee_minor else coalesce(r.monthly_fee_minor,plan.amount_minor) end where id=plan.id;
 end if;
 insert into public.batch_month_settings(batch_id,period,monthly_fee_minor,exam_fee_minor,alerts_whatsapp,alerts_sms,reason,updated_by)
  values(p_batch_id,p_period,p_monthly_fee_minor,p_exam_fee_minor,p_alerts_whatsapp,p_alerts_sms,v_reason,a)
  on conflict(batch_id,period) do update set monthly_fee_minor=excluded.monthly_fee_minor,exam_fee_minor=excluded.exam_fee_minor,alerts_whatsapp=excluded.alerts_whatsapp,
   alerts_sms=excluded.alerts_sms,reason=excluded.reason,updated_by=a,updated_at=pg_catalog.now();
 for d in select md.id from public.monthly_dues md where md.batch_id=p_batch_id and md.bill_period=p_period order by md.id loop
  v_bills:=v_bills+1;
  v_cut:=public.coaching__apply_batch_month(d.id,a,p_operation_id::text);
  if v_cut>0 then v_lowered:=v_lowered+1;v_total:=v_total+v_cut;end if;
 end loop;
 insert into public.financial_operations(operation_id,action,target_id,actor_id,response_data) values(p_operation_id,'finance.batch.month',p_batch_id,a,
  pg_catalog.jsonb_build_object('period',p_period,'bills',v_bills,'lowered',v_lowered,'waivedMinor',v_total::text));
 insert into public.audit_logs(actor_id,action,entity_id,details) values(a,'finance.batch.month',p_batch_id,pg_catalog.jsonb_build_object('period',p_period,'monthlyFeeMinor',p_monthly_fee_minor,
  'examFeeMinor',p_exam_fee_minor,'alertsWhatsapp',p_alerts_whatsapp,'alertsSms',p_alerts_sms,'reason',v_reason,'bills',v_bills,'lowered',v_lowered,'waivedMinor',v_total));
 return pg_catalog.jsonb_build_object('period',p_period,'bills',v_bills,'lowered',v_lowered,'waivedMinor',v_total::text);
end;$fn$;
revoke all on function public.coaching_set_batch_month(uuid,text,bigint,bigint,boolean,boolean,text,uuid) from public,anon,authenticated;
grant execute on function public.coaching_set_batch_month(uuid,text,bigint,bigint,boolean,boolean,text,uuid) to authenticated;

-- Staff: one year of a batch's month settings, with the defaults they replace.
create or replace function public.coaching_batch_month_settings(p_batch_id uuid,p_year integer) returns jsonb
language plpgsql stable security definer set search_path='' as $fn$
begin
 if (select auth.uid()) is null or not public.current_user_is_teacher() then raise exception 'FORBIDDEN';end if;
 if p_batch_id is null or p_year is null or p_year not between 2000 and 2100 then raise exception 'INVALID_INPUT';end if;
 if not exists(select 1 from public.batches where id=p_batch_id) then raise exception 'BATCH_NOT_FOUND';end if;
 return pg_catalog.jsonb_build_object('batchId',p_batch_id,'year',p_year,'months',(select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('period',m.period,
   'monthlyDefaultMinor',coalesce((select r.monthly_fee_minor from public.batch_fee_rules r where r.batch_id=p_batch_id and r.effective_from<=m.period order by r.effective_from desc limit 1),0)::text,
   'monthlyMinor',s.monthly_fee_minor::text,
   'examDefaultMinor',public.coaching__batch_exam_rule_for(p_batch_id,m.period)::text,'examMinor',s.exam_fee_minor::text,
   'billing',public.coaching_billing_on(p_batch_id,m.period),
   'alertsWhatsapp',public.coaching__batch_alert_on(p_batch_id,m.period,'whatsapp'),'alertsSms',public.coaching__batch_alert_on(p_batch_id,m.period,'sms'),
   'alertsWhatsappSet',s.alerts_whatsapp is not null,'alertsSmsSet',s.alerts_sms is not null,
   'reason',coalesce(s.reason,''),'billed',exists(select 1 from public.monthly_dues md where md.batch_id=p_batch_id and md.bill_period=m.period)) order by m.period)
  from (select p_year::text||'-'||pg_catalog.lpad(g::text,2,'0') as period from pg_catalog.generate_series(1,12) g) m
  left join public.batch_month_settings s on s.batch_id=p_batch_id and s.period=m.period));
end;$fn$;
revoke all on function public.coaching_batch_month_settings(uuid,integer) from public,anon,authenticated;
grant execute on function public.coaching_batch_month_settings(uuid,integer) to authenticated;

-- Automatic alerts: per channel, a Student is reached when at least one active batch has that channel on this month.
create or replace function public.coaching_alert_sms_candidates() returns jsonb language plpgsql stable security definer set search_path='' as $fn$
declare v_now text:=pg_catalog.to_char(pg_catalog.timezone('Asia/Dhaka',pg_catalog.now()),'YYYY-MM');
begin
 if (select auth.jwt()->>'role') is distinct from 'service_role' then raise exception 'FORBIDDEN';end if;
 return coalesce((with targets as (
   select s.id,s.full_name,
    coalesce(bool_or(public.coaching__batch_alert_on(e.batch_id,v_now,'sms')),false) sms_on,
    coalesce(bool_or(public.coaching__batch_alert_on(e.batch_id,v_now,'whatsapp')),false) wa_on
   from public.profiles s join public.enrollments e on e.student_id=s.id and e.status='active'
   where s.role='student' and s.account_status='active' group by s.id,s.full_name)
  select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('studentId',t.id,'name',t.full_name,'alert',x-'paused','sms',t.sms_on,'whatsapp',t.wa_on,
   'guardianMobile',case when coalesce((c.cfg->>'smsGuardian')::boolean,true) then coalesce(g.mobile,'') else '' end,
   'studentMobile',case when coalesce((c.cfg->>'smsStudent')::boolean,false) then coalesce(d.phone,'') else '' end))
  from public.coaching__alerts_for(array(select id from targets where sms_on or wa_on)) l join targets t on t.id=l.student_id
  cross join lateral pg_catalog.jsonb_array_elements(l.alerts) x cross join lateral (select public.coaching_alert_effective(t.id) cfg) c
  left join public.student_guardians g on g.student_id=t.id left join public.student_details d on d.student_id=t.id
  where not (x->>'paused')::boolean
   and not exists(select 1 from public.sms_outbox o where o.student_id=t.id and o.kind='alert' and o.alert_kind=x->>'kind' and o.status='sent' and o.created_at>pg_catalog.now()-interval '7 days')),'[]'::jsonb);
end;$fn$;
revoke all on function public.coaching_alert_sms_candidates() from public,anon,authenticated;
grant execute on function public.coaching_alert_sms_candidates() to service_role;

-- ---------- class time change for a date range ----------
create table if not exists public.batch_schedule_overrides(
 id uuid primary key default gen_random_uuid(),
 batch_id uuid not null references public.batches(id) on delete restrict,
 from_date date not null,
 to_date date not null,
 schedule_days smallint[],
 start_minute smallint not null check(start_minute between 0 and 1439),
 end_minute smallint not null check(end_minute between 1 and 1440),
 reason text not null check(char_length(pg_catalog.btrim(reason)) between 3 and 300),
 status text not null default 'active' check(status in ('active','cancelled')),
 created_by uuid not null references public.profiles(id) on delete restrict,
 created_at timestamptz not null default now(),
 cancelled_by uuid references public.profiles(id) on delete restrict,
 cancelled_at timestamptz,
 check(to_date>=from_date and to_date-from_date<=366),
 check(end_minute>start_minute),
 check(schedule_days is null or (cardinality(schedule_days) between 1 and 7 and schedule_days<@'{0,1,2,3,4,5,6}'::smallint[]))
);
create index if not exists batch_schedule_overrides_batch on public.batch_schedule_overrides(batch_id,from_date) where status='active';
create index if not exists batch_schedule_overrides_creator on public.batch_schedule_overrides(created_by);
create index if not exists batch_schedule_overrides_canceller on public.batch_schedule_overrides(cancelled_by);
alter table public.batch_schedule_overrides enable row level security;
revoke all on public.batch_schedule_overrides from public,anon,authenticated;

-- Dated classes changed by a time change, with what they were, so cancelling the change can put them back.
create table if not exists public.batch_schedule_override_sessions(
 override_id uuid not null references public.batch_schedule_overrides(id) on delete restrict,
 session_id uuid not null references public.class_sessions(id) on delete restrict,
 action text not null check(action in ('moved','cancelled')),
 old_start_minute smallint not null,
 old_end_minute smallint not null,
 old_status text not null,
 old_routine_slot_id uuid,
 primary key(override_id,session_id)
);
create index if not exists batch_schedule_override_sessions_session on public.batch_schedule_override_sessions(session_id);
alter table public.batch_schedule_override_sessions enable row level security;
revoke all on public.batch_schedule_override_sessions from public,anon,authenticated;

create or replace function public.coaching__session_untouched(p_session_id uuid) returns boolean language sql stable security definer set search_path='' as $fn$
 select not exists(select 1 from public.attendance_records r where r.class_session_id=p_session_id)
  and not exists(select 1 from public.attendance_session_states st where st.class_session_id=p_session_id) $fn$;
revoke all on function public.coaching__session_untouched(uuid) from public,anon,authenticated;

create or replace function public.coaching__override_json(o public.batch_schedule_overrides) returns jsonb language sql stable set search_path='' as $fn$
 select pg_catalog.jsonb_build_object('id',o.id,'batchId',o.batch_id,'from',o.from_date,'to',o.to_date,'days',o.schedule_days,'startMinute',o.start_minute,'endMinute',o.end_minute,
  'reason',o.reason,'status',o.status,'createdAt',o.created_at) $fn$;
revoke all on function public.coaching__override_json(public.batch_schedule_overrides) from public,anon,authenticated;

create or replace function public.coaching_set_schedule_override(p_batch_id uuid,p_from date,p_to date,p_days smallint[],p_start_minute integer,p_end_minute integer,p_reason text,p_operation_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $fn$
declare a uuid:=(select auth.uid());prior record;payload jsonb;result jsonb;o public.batch_schedule_overrides;c record;v_moved int:=0;v_cancelled int:=0;v_kept int:=0;v_days smallint[];
begin
 if a is null or not public.current_user_is_teacher() or not public.coaching_current_user_is_active() then raise exception 'FORBIDDEN';end if;
 v_days:=case when p_days is null then null else (select pg_catalog.array_agg(distinct x order by x) from pg_catalog.unnest(p_days) x) end;
 if p_batch_id is null or p_operation_id is null or p_from is null or p_to is null or p_to<p_from or p_to-p_from>366 or p_start_minute is null or p_end_minute is null
  or p_start_minute not between 0 and 1439 or p_end_minute not between 1 and 1440 or p_end_minute<=p_start_minute
  or (v_days is not null and (cardinality(v_days) not between 1 and 7 or not v_days<@'{0,1,2,3,4,5,6}'::smallint[]))
  or char_length(pg_catalog.btrim(coalesce(p_reason,''))) not between 3 and 300 then raise exception 'INVALID_INPUT';end if;
 payload:=pg_catalog.jsonb_build_object('batchId',p_batch_id,'from',p_from,'to',p_to,'days',v_days,'start',p_start_minute,'end',p_end_minute,'reason',pg_catalog.btrim(p_reason));
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(a::text),pg_catalog.hashtext(p_operation_id::text));
 select m.operation_type,m.payload,m.result into prior from public.coaching_mutation_receipts m where m.actor_id=a and m.operation_id=p_operation_id for update;
 if found then if prior.operation_type<>'schedule.override' or prior.payload<>payload then raise exception 'IDEMPOTENCY_CONFLICT';end if;return prior.result;end if;
 perform 1 from public.batches where id=p_batch_id and not is_archived and lifecycle_status not in ('cancelled','archived') for update;
 if not found then raise exception 'BATCH_NOT_FOUND';end if;
 if exists(select 1 from public.batch_schedule_overrides x where x.batch_id=p_batch_id and x.status='active' and x.from_date<=p_to and x.to_date>=p_from) then raise exception 'SCHEDULE_OVERLAP';end if;
 insert into public.batch_schedule_overrides(batch_id,from_date,to_date,schedule_days,start_minute,end_minute,reason,created_by)
  values(p_batch_id,p_from,p_to,v_days,p_start_minute,p_end_minute,pg_catalog.btrim(p_reason),a) returning * into o;
 -- Dated classes in the range: classes not taken yet get the new time; a class on a day that is no longer a class day is cancelled.
 for c in select * from public.class_sessions s where s.batch_id=p_batch_id and s.session_date between p_from and p_to and s.status='scheduled' order by s.session_date,s.start_minute for update loop
  if not public.coaching__session_untouched(c.id) or c.session_date<(public.coaching_dhaka_now())::date then v_kept:=v_kept+1;continue;end if;
  insert into public.batch_schedule_override_sessions(override_id,session_id,action,old_start_minute,old_end_minute,old_status,old_routine_slot_id)
   values(o.id,c.id,case when v_days is not null and not (extract(dow from c.session_date)::smallint=any(v_days)) then 'cancelled' else 'moved' end,c.start_minute,c.end_minute,c.status,c.routine_slot_id);
  if v_days is not null and not (extract(dow from c.session_date)::smallint=any(v_days)) then
   update public.class_sessions set status='cancelled',updated_at=pg_catalog.now() where id=c.id;v_cancelled:=v_cancelled+1;
  else
   update public.class_sessions set start_minute=p_start_minute,end_minute=p_end_minute,routine_slot_id=null,updated_at=pg_catalog.now() where id=c.id;v_moved:=v_moved+1;
  end if;
 end loop;
 result:=public.coaching__override_json(o)||pg_catalog.jsonb_build_object('moved',v_moved,'cancelled',v_cancelled,'kept',v_kept);
 insert into public.audit_logs(actor_id,action,entity_id,details) values(a,'schedule.override',p_batch_id,payload||pg_catalog.jsonb_build_object('overrideId',o.id,'moved',v_moved,'cancelled',v_cancelled,'kept',v_kept));
 insert into public.coaching_mutation_receipts(actor_id,operation_id,operation_type,payload,result) values(a,p_operation_id,'schedule.override',payload,result);
 return result;
end;$fn$;
revoke all on function public.coaching_set_schedule_override(uuid,date,date,smallint[],integer,integer,text,uuid) from public,anon,authenticated;
grant execute on function public.coaching_set_schedule_override(uuid,date,date,smallint[],integer,integer,text,uuid) to authenticated;

create or replace function public.coaching_cancel_schedule_override(p_id uuid,p_operation_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $fn$
declare a uuid:=(select auth.uid());prior record;payload jsonb;result jsonb;o public.batch_schedule_overrides;x record;v_restored int:=0;v_kept int:=0;
begin
 if a is null or not public.current_user_is_teacher() or not public.coaching_current_user_is_active() then raise exception 'FORBIDDEN';end if;
 if p_id is null or p_operation_id is null then raise exception 'INVALID_INPUT';end if;
 payload:=pg_catalog.jsonb_build_object('id',p_id);
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(a::text),pg_catalog.hashtext(p_operation_id::text));
 select m.operation_type,m.payload,m.result into prior from public.coaching_mutation_receipts m where m.actor_id=a and m.operation_id=p_operation_id for update;
 if found then if prior.operation_type<>'schedule.override.cancel' or prior.payload<>payload then raise exception 'IDEMPOTENCY_CONFLICT';end if;return prior.result;end if;
 select * into o from public.batch_schedule_overrides where id=p_id for update;
 if not found then raise exception 'OVERRIDE_NOT_FOUND';end if;
 if o.status<>'active' then raise exception 'OVERRIDE_NOT_ACTIVE';end if;
 update public.batch_schedule_overrides set status='cancelled',cancelled_by=a,cancelled_at=pg_catalog.now() where id=p_id returning * into o;
 for x in select r.*,s.session_date,s.status cur_status from public.batch_schedule_override_sessions r join public.class_sessions s on s.id=r.session_id where r.override_id=p_id for update of s loop
  if not public.coaching__session_untouched(x.session_id) or x.session_date<(public.coaching_dhaka_now())::date
   or (x.old_routine_slot_id is not null and exists(select 1 from public.class_sessions s2 where s2.routine_slot_id=x.old_routine_slot_id and s2.session_date=x.session_date and s2.id<>x.session_id)) then v_kept:=v_kept+1;continue;end if;
  update public.class_sessions set start_minute=x.old_start_minute,end_minute=x.old_end_minute,status=x.old_status,routine_slot_id=x.old_routine_slot_id,updated_at=pg_catalog.now() where id=x.session_id;
  v_restored:=v_restored+1;
 end loop;
 result:=public.coaching__override_json(o)||pg_catalog.jsonb_build_object('restored',v_restored,'kept',v_kept);
 insert into public.audit_logs(actor_id,action,entity_id,details) values(a,'schedule.override.cancel',o.batch_id,payload||pg_catalog.jsonb_build_object('restored',v_restored,'kept',v_kept));
 insert into public.coaching_mutation_receipts(actor_id,operation_id,operation_type,payload,result) values(a,p_operation_id,'schedule.override.cancel',payload,result);
 return result;
end;$fn$;
revoke all on function public.coaching_cancel_schedule_override(uuid,uuid) from public,anon,authenticated;
grant execute on function public.coaching_cancel_schedule_override(uuid,uuid) to authenticated;

create or replace function public.coaching_batch_schedule_overrides(p_batch_id uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $fn$
begin
 if (select auth.uid()) is null or not public.current_user_is_teacher() then raise exception 'FORBIDDEN';end if;
 if p_batch_id is null then raise exception 'INVALID_INPUT';end if;
 return pg_catalog.jsonb_build_object('batchId',p_batch_id,
  'default',(select pg_catalog.jsonb_build_object('days',b.schedule_days,'startMinute',b.class_start_minute,'endMinute',b.class_end_minute) from public.batches b where b.id=p_batch_id),
  'overrides',coalesce((select pg_catalog.jsonb_agg(public.coaching__override_json(o)||pg_catalog.jsonb_build_object(
    'moved',(select count(*) from public.batch_schedule_override_sessions r where r.override_id=o.id and r.action='moved'),
    'cancelled',(select count(*) from public.batch_schedule_override_sessions r where r.override_id=o.id and r.action='cancelled')) order by o.from_date desc)
   from public.batch_schedule_overrides o where o.batch_id=p_batch_id and (o.status='active' or o.cancelled_at>pg_catalog.now()-interval '60 days')),'[]'::jsonb));
end;$fn$;
revoke all on function public.coaching_batch_schedule_overrides(uuid) from public,anon,authenticated;
grant execute on function public.coaching_batch_schedule_overrides(uuid) to authenticated;

-- Generating classes from the weekly routine: days inside a time change get the changed time (and days) instead.
create or replace function public.coaching_generate_class_sessions(p_batch_id uuid,p_from date,p_to date,p_operation_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $function$
declare a uuid:=(select auth.uid());prior record;payload jsonb;result jsonb;created integer;extra integer;
begin
 if a is null or not public.current_user_is_teacher() or not public.coaching_current_user_is_active() then raise exception 'FORBIDDEN';end if;
 if p_batch_id is null or p_from is null or p_to is null or p_operation_id is null or p_to<p_from or p_to-p_from>61 then raise exception 'INVALID_SESSION';end if;
 payload:=pg_catalog.jsonb_build_object('batchId',p_batch_id,'from',p_from,'to',p_to);
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(a::text),pg_catalog.hashtext(p_operation_id::text));
 select m.operation_type,m.payload,m.result into prior from public.coaching_mutation_receipts m where m.actor_id=a and m.operation_id=p_operation_id for update;
 if found then
  if prior.operation_type<>'academic.session.generate' or prior.payload<>payload then raise exception 'IDEMPOTENCY_CONFLICT';end if;
  return prior.result;
 end if;
 perform 1 from public.batches where id=p_batch_id and lifecycle_status not in ('cancelled','archived') for update;
 if not found then raise exception 'BATCH_UNAVAILABLE';end if;
 insert into public.class_sessions(batch_id,subject_id,routine_slot_id,session_date,start_minute,end_minute,location,created_by)
  select r.batch_id,r.subject_id,r.id,d::date,r.start_minute,least(r.end_minute,1440),r.room,a
  from public.routine_slots r cross join pg_catalog.generate_series(p_from::timestamp,p_to::timestamp,interval '1 day') d
  where r.batch_id=p_batch_id and r.status='active' and extract(dow from d)::integer=r.day_of_week
   and not exists(select 1 from public.batch_schedule_overrides o where o.batch_id=p_batch_id and o.status='active' and d::date between o.from_date and o.to_date)
  on conflict (routine_slot_id,session_date) where routine_slot_id is not null do nothing;
 get diagnostics created=row_count;
 -- One class per changed day, at the changed time (days of the change, otherwise the routine's days).
 insert into public.class_sessions(batch_id,session_date,start_minute,end_minute,created_by)
  select p_batch_id,d::date,o.start_minute,o.end_minute,a
  from public.batch_schedule_overrides o cross join pg_catalog.generate_series(greatest(p_from,o.from_date)::timestamp,least(p_to,o.to_date)::timestamp,interval '1 day') d
  where o.batch_id=p_batch_id and o.status='active' and o.from_date<=p_to and o.to_date>=p_from
   and extract(dow from d)::smallint=any(coalesce(o.schedule_days,(select pg_catalog.array_agg(distinct r.day_of_week::smallint) from public.routine_slots r where r.batch_id=p_batch_id and r.status='active')))
   and not exists(select 1 from public.class_sessions s where s.batch_id=p_batch_id and s.session_date=d::date and s.start_minute=o.start_minute);
 get diagnostics extra=row_count;
 result:=pg_catalog.jsonb_build_object('batchId',p_batch_id,'created',created+extra);
 insert into public.audit_logs(actor_id,action,entity_id,details) values(a,'academic.session.generate',p_batch_id,payload||pg_catalog.jsonb_build_object('created',created+extra));
 insert into public.coaching_mutation_receipts(actor_id,operation_id,operation_type,payload,result) values(a,p_operation_id,'academic.session.generate',payload,result);
 return result;
end;$function$;
revoke all on function public.coaching_generate_class_sessions(uuid,date,date,uuid) from public,anon,authenticated;
grant execute on function public.coaching_generate_class_sessions(uuid,date,date,uuid) to authenticated;

-- Calendar: inside a time change, the batch's planned classes are on the changed days at the changed time.
create or replace function public.coaching_calendar_feed(p_from date,p_to date) returns jsonb
language plpgsql stable security definer set search_path='' as $fn$
declare
 a uuid:=(select auth.uid());
 v_staff boolean:=false;v_student boolean:=false;
begin
 if p_from is null or p_to is null or p_from>p_to or p_to-p_from>62 then raise exception 'INVALID_WINDOW';end if;
 if a is not null then
  v_staff:=public.current_user_is_teacher() and public.coaching_current_user_is_active();
  v_student:=not v_staff and exists(select 1 from public.profiles where id=a and role='student' and account_status='active');
 end if;
 return (with
  scope as (
   select b.id,b.name,b.code,b.starts_on,b.ends_on,b.schedule_days,b.class_start_minute,b.class_end_minute from public.batches b
   where not b.is_archived and b.lifecycle_status in ('open','running')
    and (not v_student or exists(select 1 from public.enrollments e where e.batch_id=b.id and e.student_id=a and e.status='active'))),
  days as (select d::date as day from pg_catalog.generate_series(p_from::timestamp,p_to::timestamp,interval '1 day') d),
  ov as (select o.* from public.batch_schedule_overrides o join scope b on b.id=o.batch_id where o.status='active' and o.from_date<=p_to and o.to_date>=p_from),
  base as (
   select s.id slot_id,s.batch_id,s.subject_id,dd.day,s.start_minute,s.end_minute,s.room
   from public.routine_slots s join scope b on b.id=s.batch_id
   join days dd on extract(dow from dd.day)::int=s.day_of_week
   where s.status='active' and (b.starts_on is null or b.starts_on<=dd.day) and (b.ends_on is null or b.ends_on>=dd.day)
   union all
   select null::uuid,b.id,null::uuid,dd.day,b.class_start_minute::smallint,b.class_end_minute::smallint,''
   from scope b join days dd on extract(dow from dd.day)::smallint=any(b.schedule_days)
   where b.class_start_minute is not null and (b.starts_on is null or b.starts_on<=dd.day) and (b.ends_on is null or b.ends_on>=dd.day)
    and not exists(select 1 from public.routine_slots s2 where s2.batch_id=b.id and s2.status='active')),
  planned as (
   select p.* from base p where not exists(select 1 from ov o where o.batch_id=p.batch_id and p.day between o.from_date and o.to_date)
   union all
   select null::uuid,o.batch_id,null::uuid,dd.day,o.start_minute,o.end_minute,''
   from ov o join scope b on b.id=o.batch_id join days dd on dd.day between o.from_date and o.to_date
   where extract(dow from dd.day)::smallint=any(coalesce(o.schedule_days,
     coalesce((select pg_catalog.array_agg(distinct r.day_of_week::smallint) from public.routine_slots r where r.batch_id=o.batch_id and r.status='active'),b.schedule_days)))),
  occ as (
   select p.batch_id,p.subject_id,p.day,coalesce(c.start_minute,p.start_minute) start_minute,coalesce(c.end_minute,p.end_minute) end_minute,
    coalesce(nullif(c.location,''),p.room) room,coalesce(c.status,'scheduled') status,c.id session_id,coalesce(c.topic,'') topic,
    exists(select 1 from ov o where o.batch_id=p.batch_id and p.day between o.from_date and o.to_date) changed
   from planned p left join lateral (select c1.* from public.class_sessions c1 where c1.session_date=p.day and (c1.routine_slot_id=p.slot_id or (p.slot_id is null and c1.batch_id=p.batch_id and c1.routine_slot_id is null and c1.start_minute=p.start_minute))
    order by c1.created_at limit 1) c on true
   union all
   select c.batch_id,c.subject_id,c.session_date,c.start_minute,c.end_minute,c.location,c.status,c.id,c.topic,
    exists(select 1 from ov o where o.batch_id=c.batch_id and c.session_date between o.from_date and o.to_date)
   from public.class_sessions c join scope b on b.id=c.batch_id
   where c.session_date between p_from and p_to and not exists(select 1 from planned p2 where p2.slot_id is null and p2.batch_id=c.batch_id and p2.day=c.session_date and c.routine_slot_id is null and p2.start_minute=c.start_minute) and (c.routine_slot_id is null or not exists(
    select 1 from public.routine_slots s join planned p3 on p3.slot_id=s.id and p3.day=c.session_date where s.id=c.routine_slot_id and s.status='active' and s.day_of_week=extract(dow from c.session_date)::int))),
  classes as (
   select o.*,b.name batch_name,coalesce(sub.title,'') subject,
    case when v_student and o.session_id is not null then (select r.status from public.attendance_records r where r.class_session_id=o.session_id and r.student_id=a) end mark
   from occ o join scope b on b.id=o.batch_id left join public.academic_subjects sub on sub.id=o.subject_id),
  ex as (
   select x.id,x.batch_id,b.name batch_name,x.title,coalesce(sub.title,'') subject,x.status,x.duration_minutes,
    (x.scheduled_at at time zone 'Asia/Dhaka') local_at
   from public.exams x join scope b on b.id=x.batch_id left join public.academic_subjects sub on sub.id=x.subject_id
   where (x.status='published' or (v_staff and x.status='draft'))
    and (x.scheduled_at at time zone 'Asia/Dhaka')::date between p_from and p_to)
 select pg_catalog.jsonb_build_object(
  'from',p_from,'to',p_to,'scope',case when v_staff then 'staff' when v_student then 'student' else 'public' end,
  'batches',coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id',id,'name',name,'code',code) order by name) from scope),'[]'::jsonb),
  'classes',coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
    'date',day,'batchId',batch_id,'batchName',batch_name,'subject',subject,
    'start',pg_catalog.to_char(pg_catalog.make_interval(mins=>start_minute),'HH24:MI'),
    'end',pg_catalog.to_char(pg_catalog.make_interval(mins=>least(end_minute,1439)),'HH24:MI'),
    'room',room,'status',status,'changed',changed,'topic',case when v_staff or v_student then topic else '' end,'mark',mark)
    order by day,start_minute,batch_name) from classes),'[]'::jsonb),
  'exams',coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
    'id',id,'date',local_at::date,'start',pg_catalog.to_char(local_at,'HH24:MI'),
    'end',case when duration_minutes is null then '' else pg_catalog.to_char(local_at+pg_catalog.make_interval(mins=>duration_minutes),'HH24:MI') end,
    'batchId',batch_id,'batchName',batch_name,'title',title,'subject',subject,'draft',status='draft')
    order by local_at,batch_name) from ex),'[]'::jsonb)));
end;$fn$;
revoke all on function public.coaching_calendar_feed(date,date) from public;
grant execute on function public.coaching_calendar_feed(date,date) to anon,authenticated;

commit;
notify pgrst,'reload schema';
