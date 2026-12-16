-- Owner (2026-12-16), plan v3 phase 2: exam fee on the monthly bill, and per-Student month fees.
--  * Batch exam fee: a monthly exam fee per batch, "from month X" (like the monthly fee). It is added to each new
--    monthly bill as its own part (shown separately from the monthly fee and the admission fee).
--  * Per-Student month fee: for one Student (or many at once) and one or more months of a batch, the monthly fee
--    or the exam fee can be switched off, set to ৳X, or discounted (৳ or %).
--      - For a month not billed yet it is applied when the bill is created.
--      - For a month already billed it is applied at once as an audited waiver (it can lower the bill, not raise it).
--  * One order for every bill: billing month off → nothing; otherwise the batch fee, then the Student's own
--    month setting replaces it (a concession is not applied on top of a Student's own monthly setting).
-- Additive only: new tables and functions; existing functions are redefined with the same signatures.
-- Payments and receipts are never changed; every reduction is a waiver on the ledger.
begin;

-- ---------- tables ----------
create table if not exists public.batch_exam_fees(
 batch_id uuid not null references public.batches(id) on delete restrict,
 effective_from char(7) not null check(effective_from ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
 exam_fee_minor bigint not null check(exam_fee_minor between 0 and 100000000000),
 reason text not null default '' check(char_length(reason)<=300),
 updated_by uuid not null references public.profiles(id) on delete restrict,
 updated_at timestamptz not null default now(),
 primary key(batch_id,effective_from)
);
create index if not exists batch_exam_fees_updater on public.batch_exam_fees(updated_by);
alter table public.batch_exam_fees enable row level security;
revoke all on public.batch_exam_fees from public,anon,authenticated;

create table if not exists public.student_month_fees(
 id uuid primary key default gen_random_uuid(),
 student_id uuid not null references public.profiles(id) on delete restrict,
 batch_id uuid not null references public.batches(id) on delete restrict,
 period char(7) not null check(period ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
 fee_kind text not null check(fee_kind in ('monthly','exam')),
 mode text not null check(mode in ('off','set','discount')),
 value_kind text check(value_kind in ('amount','percent')),
 value_minor bigint,
 reason text not null check(char_length(pg_catalog.btrim(reason)) between 3 and 300),
 status text not null default 'active' check(status in ('active','replaced','cancelled')),
 created_by uuid not null references public.profiles(id) on delete restrict,
 created_at timestamptz not null default now(),
 ended_by uuid references public.profiles(id) on delete restrict,
 ended_at timestamptz,
 check((mode='off' and value_kind is null and value_minor is null)
  or (mode='set' and value_kind='amount' and value_minor between 0 and 100000000000)
  or (mode='discount' and ((value_kind='amount' and value_minor between 1 and 100000000000) or (value_kind='percent' and value_minor between 1 and 100))))
);
create unique index if not exists student_month_fees_active on public.student_month_fees(student_id,batch_id,period,fee_kind) where status='active';
create index if not exists student_month_fees_batch on public.student_month_fees(batch_id,period);
create index if not exists student_month_fees_creator on public.student_month_fees(created_by);
create index if not exists student_month_fees_ender on public.student_month_fees(ended_by);
alter table public.student_month_fees enable row level security;
revoke all on public.student_month_fees from public,anon,authenticated;

-- The exam-fee part of a bill: the batch exam fee at billing time and what was charged after the Student's setting.
create table if not exists public.due_exam_fees(
 due_id uuid primary key references public.monthly_dues(id) on delete restrict,
 base_minor bigint not null check(base_minor>=0),
 exam_minor bigint not null check(exam_minor>=0),
 override_id uuid references public.student_month_fees(id) on delete restrict,
 created_at timestamptz not null default now()
);
create index if not exists due_exam_fees_override on public.due_exam_fees(override_id);
alter table public.due_exam_fees enable row level security;
revoke all on public.due_exam_fees from public,anon,authenticated;

-- ---------- helpers ----------
create or replace function public.coaching_batch_exam_fee_for(p_batch_id uuid,p_period text) returns bigint language sql stable security definer set search_path='' as $fn$
 select coalesce((select f.exam_fee_minor from public.batch_exam_fees f where f.batch_id=p_batch_id and f.effective_from<=p_period order by f.effective_from desc limit 1),0) $fn$;
revoke all on function public.coaching_batch_exam_fee_for(uuid,text) from public,anon,authenticated;

-- Monthly fee for a batch month: the month's fee plan if it exists, otherwise the fee rule in force.
create or replace function public.coaching_batch_month_fee_for(p_batch_id uuid,p_period text) returns bigint language sql stable security definer set search_path='' as $fn$
 select coalesce((select f.amount_minor from public.fee_plans f where f.batch_id=p_batch_id and f.bill_period=p_period),
  (select r.monthly_fee_minor from public.batch_fee_rules r where r.batch_id=p_batch_id and r.effective_from<=p_period order by r.effective_from desc limit 1)) $fn$;
revoke all on function public.coaching_batch_month_fee_for(uuid,text) from public,anon,authenticated;

-- The fee after a Student's month setting.
create or replace function public.coaching__fee_after(p_base bigint,p_mode text,p_value_kind text,p_value bigint) returns bigint language sql immutable set search_path='' as $fn$
 select case p_mode when 'off' then 0::bigint when 'set' then p_value
  when 'discount' then case when p_value_kind='percent' then greatest(0,p_base-(p_base*p_value)/100) else greatest(0,p_base-p_value) end
  else p_base end $fn$;
revoke all on function public.coaching__fee_after(bigint,text,text,bigint) from public,anon,authenticated;

create or replace function public.coaching__month_fee_label(p_kind text,p_period text,p_mode text,p_value_kind text,p_value bigint,p_reason text) returns text language sql immutable set search_path='' as $fn$
 select pg_catalog.left(case p_kind when 'exam' then 'Exam fee ' else 'Monthly fee ' end||p_period||' '||case p_mode when 'off' then 'off'
  when 'set' then 'set to '||(p_value/100)::text||' BDT' else 'discount '||case when p_value_kind='percent' then p_value::text||'%' else (p_value/100)::text||' BDT' end end
  ||' (student): '||pg_catalog.btrim(p_reason),500) $fn$;
revoke all on function public.coaching__month_fee_label(text,text,text,text,bigint,text) from public,anon,authenticated;

create or replace function public.coaching__due_exam(p_due_id uuid) returns bigint language sql stable security definer set search_path='' as $fn$
 select coalesce((select e.exam_minor from public.due_exam_fees e where e.due_id=p_due_id),0) $fn$;
revoke all on function public.coaching__due_exam(uuid) from public,anon,authenticated;

-- A waiver written by the system for a Student's month setting (also when the bill is created by a Student's own
-- enrollment, where the staff-only waiver function cannot be used). Same ledger rows as a concession waiver.
create or replace function public.coaching__waive_internal(p_due_id uuid,p_amount bigint,p_reason text,p_operation_id uuid,p_actor uuid) returns bigint
language plpgsql security definer set search_path='' as $fn$
declare v_adj uuid;
begin
 if p_amount is null or p_amount<=0 then return 0;end if;
 if exists(select 1 from public.financial_operations where operation_id=p_operation_id) then return 0;end if;
 insert into public.financial_operations(operation_id,action,target_id,actor_id,response_data) values(p_operation_id,'finance.month_fee.waiver',p_due_id,p_actor,pg_catalog.jsonb_build_object('amountMinor',p_amount::text));
 insert into public.payment_adjustments(due_id,payment_id,kind,amount_minor,reason,operation_id,created_by) values(p_due_id,null,'waiver',p_amount,pg_catalog.left(p_reason,500),p_operation_id,p_actor) returning id into v_adj;
 insert into public.audit_logs(actor_id,action,entity_id,details) values(p_actor,'finance.month_fee.waiver',p_due_id,pg_catalog.jsonb_build_object('amountMinor',p_amount::text,'adjustmentId',v_adj,'reason',pg_catalog.left(p_reason,500)));
 return p_amount;
end;$fn$;
revoke all on function public.coaching__waive_internal(uuid,bigint,text,uuid,uuid) from public,anon,authenticated;

-- ---------- new bills ----------
-- Before a bill is stored: add the exam fee (after the Student's own exam setting for that month).
create or replace function public.coaching_due_exam_fee() returns trigger language plpgsql security definer set search_path='' as $fn$
declare v_base bigint;o record;v_exam bigint;
begin
 v_base:=public.coaching_batch_exam_fee_for(new.batch_id,new.bill_period);
 select * into o from public.student_month_fees where student_id=new.student_id and batch_id=new.batch_id and period=new.bill_period and fee_kind='exam' and status='active';
 v_exam:=case when found then public.coaching__fee_after(v_base,o.mode,o.value_kind,o.value_minor) else v_base end;
 if v_exam>0 then new.amount_minor:=new.amount_minor+v_exam;end if;
 return new;
end;$fn$;
revoke all on function public.coaching_due_exam_fee() from public,anon,authenticated;
drop trigger if exists due_exam_fee on public.monthly_dues;
create trigger due_exam_fee before insert on public.monthly_dues for each row execute function public.coaching_due_exam_fee();

-- After a bill is stored: record its exam part, then apply the Student's own monthly-fee setting as a waiver.
-- (Named to run before the credit trigger, so a carried credit is not used up by a fee that is then switched off.)
create or replace function public.coaching_due_month_fees() returns trigger language plpgsql security definer set search_path='' as $fn$
declare v_base bigint;o record;v_exam bigint;v_monthly bigint;v_target bigint;v_cut bigint;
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
  v_target:=public.coaching__fee_after(coalesce(v_monthly,0),o.mode,o.value_kind,o.value_minor);
  v_cut:=least(greatest(0,coalesce(v_monthly,0)-v_target),coalesce(public.coaching_due_outstanding(new.id),0));
  if v_cut>0 then
   perform public.coaching__waive_internal(new.id,v_cut,public.coaching__month_fee_label('monthly',new.bill_period,o.mode,o.value_kind,o.value_minor,o.reason),
    pg_catalog.md5('smf:'||o.id::text||':'||new.id::text)::uuid,o.created_by);
  end if;
 end if;
 return null;
end;$fn$;
revoke all on function public.coaching_due_month_fees() from public,anon,authenticated;
drop trigger if exists due_0_month_fees on public.monthly_dues;
create trigger due_0_month_fees after insert on public.monthly_dues for each row execute function public.coaching_due_month_fees();

-- ---------- existing functions, exam part kept apart ----------
-- Concessions: a percent concession is taken from the bill without its exam part; a Student who has their own
-- monthly-fee setting for that month gets that setting instead of the concession.
create or replace function public.coaching_apply_concessions_internal(p_plan_id uuid,p_actor uuid,p_operation_id uuid)
returns integer language plpgsql security definer set search_path='' as $function$
declare d record;c record;amount bigint;remaining bigint;op uuid;adj uuid;applied integer:=0;
begin
 for d in select * from public.monthly_dues where fee_plan_id=p_plan_id and not exists(select 1 from public.concession_applications x where x.due_id=monthly_dues.id) order by id for update loop
  if exists(select 1 from public.student_month_fees o where o.student_id=d.student_id and o.batch_id=d.batch_id and o.period=d.bill_period and o.fee_kind='monthly' and o.status='active') then continue;end if;
  select * into c from public.student_fee_concessions where student_id=d.student_id and batch_id=d.batch_id and status='active'
   and starts_period<=d.bill_period and coalesce(ends_period,'9999-12')>=d.bill_period order by created_at limit 1;
  if not found then continue;end if;
  select d.amount_minor-coalesce((select sum(amount_minor) from public.payments where due_id=d.id),0)
   +coalesce((select sum(amount_minor) from public.payment_adjustments where due_id=d.id and kind='refund'),0)
   -coalesce((select sum(amount_minor) from public.payment_adjustments where due_id=d.id and kind in ('waiver','correction')),0) into remaining;
  amount:=least(remaining,case when c.kind='percent' then ((d.amount_minor-public.coaching__due_exam(d.id))*c.value)/100 else c.value end);
  if amount<=0 then continue;end if;
  op:=(pg_catalog.md5(p_operation_id::text||':'||d.id::text))::uuid;
  insert into public.financial_operations(operation_id,action,target_id,actor_id,response_data) values(op,'finance.concession.waiver',d.id,p_actor,pg_catalog.jsonb_build_object('concessionId',c.id,'amountMinor',amount::text));
  insert into public.payment_adjustments(due_id,payment_id,kind,amount_minor,reason,operation_id,created_by)
   values(d.id,null,'waiver',amount,pg_catalog.left('Concession: '||c.reason,500),op,p_actor) returning id into adj;
  insert into public.concession_applications(due_id,concession_id,adjustment_id) values(d.id,c.id,adj);
  insert into public.audit_logs(actor_id,action,entity_id,details) values(p_actor,'finance.concession.applied',d.id,pg_catalog.jsonb_build_object('concessionId',c.id,'amountMinor',amount::text,'adjustmentId',adj));
  applied:=applied+1;
 end loop;
 return applied;
end;$function$;
revoke all on function public.coaching_apply_concessions_internal(uuid,uuid,uuid) from public,anon,authenticated;

-- Admission fee added to an existing bill: the bill's monthly part excludes its exam part.
create or replace function public.coaching__charge_admission_fee(p_student_id uuid,p_batch_id uuid,p_actor uuid) returns jsonb
language plpgsql security definer set search_path='' as $fn$
declare v_period text:=pg_catalog.to_char(public.coaching_dhaka_now(),'YYYY-MM');r record;plan record;d record;v_fee bigint;v_due uuid;
begin
 if not exists(select 1 from public.enrollments e where e.student_id=p_student_id and e.batch_id=p_batch_id and e.status in ('pending','active')) then raise exception 'STUDENT_NOT_ENROLLED';end if;
 select * into r from public.batch_fee_rules where batch_id=p_batch_id and effective_from<=v_period order by effective_from desc limit 1;
 if not found or coalesce(r.admission_fee_minor,0)<=0 then raise exception 'NO_ADMISSION_FEE';end if;
 v_fee:=r.admission_fee_minor;
 if exists(select 1 from public.monthly_dues md join public.student_due_breakdowns x on x.due_id=md.id where md.student_id=p_student_id and md.batch_id=p_batch_id and x.admission_minor>0)
  then raise exception 'ADMISSION_FEE_ALREADY_CHARGED';end if;
 select * into d from public.monthly_dues where student_id=p_student_id and batch_id=p_batch_id and bill_period=v_period for update;
 if found then
  update public.monthly_dues set amount_minor=amount_minor+v_fee where id=d.id;
  insert into public.student_due_breakdowns(due_id,admission_minor,tuition_minor,other_minor,created_by) values(d.id,v_fee,greatest(0,d.amount_minor-public.coaching__due_exam(d.id)),0,p_actor)
   on conflict(due_id) do update set admission_minor=public.student_due_breakdowns.admission_minor+v_fee;
  v_due:=d.id;
 else
  select * into plan from public.fee_plans where batch_id=p_batch_id and bill_period=v_period for update;
  if not found then
   insert into public.fee_plans(batch_id,bill_period,amount_minor,due_on,label,created_by)
    values(p_batch_id,v_period,r.monthly_fee_minor,pg_catalog.make_date(split_part(v_period,'-',1)::integer,split_part(v_period,'-',2)::integer,r.due_day),'Monthly tuition '||v_period,p_actor) returning * into plan;
  end if;
  insert into public.monthly_dues(fee_plan_id,student_id,batch_id,bill_period,amount_minor) values(plan.id,p_student_id,p_batch_id,v_period,plan.amount_minor+v_fee) returning id into v_due;
  insert into public.student_due_breakdowns(due_id,admission_minor,tuition_minor,other_minor,created_by) values(v_due,v_fee,plan.amount_minor,0,p_actor);
 end if;
 update public.student_admission_details set admission_due_id=v_due where student_id=p_student_id and admission_due_id is null;
 insert into public.audit_logs(actor_id,action,entity_id,details) values(p_actor,'admission.fee.added',p_student_id,pg_catalog.jsonb_build_object('batchId',p_batch_id,'dueId',v_due,'admissionMinor',v_fee,'period',v_period));
 return pg_catalog.jsonb_build_object('studentId',p_student_id,'dueId',v_due,'admissionMinor',v_fee::text,'period',v_period);
end;$fn$;
revoke all on function public.coaching__charge_admission_fee(uuid,uuid,uuid) from public,anon,authenticated;

create or replace function public.coaching_existing_charge(p_student_id uuid,p_batch_id uuid,p_period text) returns jsonb language sql stable security definer set search_path='' as $fn$
 select pg_catalog.jsonb_build_object('dueId',d.id,'planId',d.fee_plan_id,'period',d.bill_period,
  'tuitionMinor',coalesce(x.tuition_minor,d.amount_minor-coalesce(x.admission_minor,0)-public.coaching__due_exam(d.id))::text,
  'admissionMinor',coalesce(x.admission_minor,0)::text,'examMinor',public.coaching__due_exam(d.id)::text,'amountMinor',d.amount_minor::text,'existing',true)
 from public.monthly_dues d left join public.student_due_breakdowns x on x.due_id=d.id where d.student_id=p_student_id and d.batch_id=p_batch_id and d.bill_period=p_period;
$fn$;
revoke all on function public.coaching_existing_charge(uuid,uuid,text) from public,anon,authenticated;

-- Quick admission's charge: the result shows the bill as stored (monthly + exam + admission).
create or replace function public.coaching_admission_charge(p_student_id uuid,p_batch_id uuid,p_period text,p_include_admission boolean,p_operation_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $fn$
declare a uuid:=(select auth.uid());prior record;payload jsonb;result jsonb;b record;r record;plan record;v_due uuid;v_adm bigint;v_amount bigint;
begin
 if a is null or not public.current_user_is_teacher() or not public.coaching_current_user_is_active() then raise exception 'FORBIDDEN';end if;
 if p_operation_id is null or p_student_id is null or p_batch_id is null or p_include_admission is null or coalesce(p_period,'') !~ '^[0-9]{4}-(0[1-9]|1[0-2])$' then raise exception 'INVALID_INPUT';end if;
 payload:=pg_catalog.jsonb_build_object('studentId',p_student_id,'batchId',p_batch_id,'period',p_period,'includeAdmission',p_include_admission);
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(a::text),pg_catalog.hashtext(p_operation_id::text));
 select m.operation_type,m.payload,m.result into prior from public.coaching_mutation_receipts m where m.actor_id=a and m.operation_id=p_operation_id for update;
 if found then if prior.operation_type<>'admission.charge' or prior.payload<>payload then raise exception 'IDEMPOTENCY_CONFLICT';end if;return prior.result;end if;
 select * into b from public.batches where id=p_batch_id for update;
 if not found then raise exception 'BATCH_NOT_FOUND';end if;
 if b.is_archived or b.lifecycle_status not in ('open','running') then raise exception 'BATCH_NOT_BILLABLE';end if;
 if not exists(select 1 from public.profiles where id=p_student_id and role='student' and account_status='active') then raise exception 'STUDENT_NOT_ACTIVE';end if;
 if exists(select 1 from public.student_lifecycle l where l.student_id=p_student_id and l.status<>'active') then raise exception 'STUDENT_NOT_ACTIVE';end if;
 if not exists(select 1 from public.enrollments e where e.student_id=p_student_id and e.batch_id=p_batch_id and e.status in ('pending','active')) then raise exception 'STUDENT_NOT_ENROLLED';end if;
 select * into r from public.batch_fee_rules where batch_id=p_batch_id and effective_from<=p_period order by effective_from desc limit 1;
 if not found then raise exception 'NO_FEE_RULE';end if;
 select * into plan from public.fee_plans where batch_id=p_batch_id and bill_period=p_period for update;
 if not found then
  insert into public.fee_plans(batch_id,bill_period,amount_minor,due_on,label,created_by)
   values(p_batch_id,p_period,r.monthly_fee_minor,pg_catalog.make_date(split_part(p_period,'-',1)::integer,split_part(p_period,'-',2)::integer,r.due_day),'Monthly tuition '||p_period,a)
   returning * into plan;
 end if;
 if exists(select 1 from public.monthly_dues where student_id=p_student_id and batch_id=p_batch_id and bill_period=p_period) then return public.coaching_existing_charge(p_student_id,p_batch_id,p_period);end if;
 v_adm:=case when p_include_admission then r.admission_fee_minor else 0 end;
 insert into public.monthly_dues(fee_plan_id,student_id,batch_id,bill_period,amount_minor) values(plan.id,p_student_id,p_batch_id,p_period,plan.amount_minor+v_adm) returning id,amount_minor into v_due,v_amount;
 insert into public.student_due_breakdowns(due_id,admission_minor,tuition_minor,other_minor,created_by) values(v_due,v_adm,plan.amount_minor,0,a);
 if v_adm>0 then update public.student_admission_details set admission_due_id=v_due where student_id=p_student_id and admission_due_id is null;end if;
 result:=pg_catalog.jsonb_build_object('dueId',v_due,'planId',plan.id,'period',p_period,'tuitionMinor',plan.amount_minor::text,'admissionMinor',v_adm::text,
  'examMinor',public.coaching__due_exam(v_due)::text,'amountMinor',v_amount::text);
 insert into public.audit_logs(actor_id,action,entity_id,details) values(a,'admission.charge',p_student_id,payload||result);
 insert into public.coaching_mutation_receipts(actor_id,operation_id,operation_type,payload,result) values(a,p_operation_id,'admission.charge',payload,result);
 return result;
end;$fn$;
revoke all on function public.coaching_admission_charge(uuid,uuid,text,boolean,uuid) from public,anon,authenticated;
grant execute on function public.coaching_admission_charge(uuid,uuid,text,boolean,uuid) to authenticated;

-- Month fee adjustment (batch page) changes the monthly part only; the exam part is left as it is.
create or replace function public.coaching_month_fee_adjust(p_batch_id uuid,p_period text,p_student_id uuid,p_mode text,p_amount_minor bigint,p_reason text,p_operation_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $fn$
declare a uuid:=(select auth.uid());d record;v_tuition bigint;v_cut bigint;v_left bigint;v_count int:=0;v_total bigint:=0;v_skipped int:=0;v_bills int:=0;
begin
 if a is null or not public.current_user_is_teacher() or not public.coaching_current_user_is_active() then raise exception 'FORBIDDEN';end if;
 if p_batch_id is null or p_operation_id is null or coalesce(p_period,'') !~ '^[0-9]{4}-(0[1-9]|1[0-2])$' or p_mode not in ('off','set','discount')
  or (p_mode<>'off' and (p_amount_minor is null or p_amount_minor<0 or p_amount_minor>100000000000)) or char_length(pg_catalog.btrim(coalesce(p_reason,''))) not between 5 and 300 then raise exception 'INVALID_INPUT';end if;
 for d in select md.id,md.amount_minor,coalesce(x.tuition_minor,md.amount_minor-coalesce(x.admission_minor,0)-public.coaching__due_exam(md.id)) tuition from public.monthly_dues md left join public.student_due_breakdowns x on x.due_id=md.id
  where md.batch_id=p_batch_id and md.bill_period=p_period and (p_student_id is null or md.student_id=p_student_id) order by md.id loop
  v_bills:=v_bills+1;
  v_tuition:=greatest(0,d.tuition-coalesce((select sum(x.amount_minor) from public.payment_adjustments x where x.due_id=d.id and x.kind='waiver' and x.reason like 'Monthly fee %'),0));
  v_cut:=case p_mode when 'off' then v_tuition when 'set' then greatest(0,v_tuition-p_amount_minor) else least(v_tuition,p_amount_minor) end;
  v_left:=public.coaching_due_outstanding(d.id);v_cut:=least(v_cut,v_left);
  if v_cut<=0 then v_skipped:=v_skipped+1;continue;end if;
  perform public.coaching_waive_due(d.id,v_cut,'Monthly fee '||p_period||' '||case p_mode when 'off' then 'off' when 'set' then 'set to '||(p_amount_minor/100)::text||' BDT' else 'discount' end||': '||pg_catalog.btrim(p_reason),
   pg_catalog.md5(p_operation_id::text||':'||d.id::text)::uuid);
  v_count:=v_count+1;v_total:=v_total+v_cut;
 end loop;
 if v_bills=0 then raise exception 'MONTH_NOT_BILLED';end if;
 insert into public.audit_logs(actor_id,action,entity_id,details) values(a,'finance.month.adjust',p_batch_id,pg_catalog.jsonb_build_object('period',p_period,'studentId',p_student_id,'mode',p_mode,'amountMinor',p_amount_minor,'adjusted',v_count,'totalMinor',v_total));
 return pg_catalog.jsonb_build_object('bills',v_bills,'adjusted',v_count,'skipped',v_skipped,'totalMinor',v_total::text);
end;$fn$;
revoke all on function public.coaching_month_fee_adjust(uuid,text,uuid,text,bigint,text,uuid) from public,anon,authenticated;
grant execute on function public.coaching_month_fee_adjust(uuid,text,uuid,text,bigint,text,uuid) to authenticated;

-- Billing month OFF now also takes off the exam part (unpaid → waived, paid → credit), like the monthly part.
create or replace function public.coaching_set_billing_month(p_batch_id uuid,p_period text,p_billing boolean,p_reason text,p_operation_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $fn$
declare a uuid:=(select auth.uid());d record;v_tuition bigint;v_adm bigint;v_waived bigint;v_paid bigint;v_paid_tuition bigint;v_cut bigint;v_left bigint;
 v_bills int:=0;v_waived_total bigint:=0;v_credit_total bigint:=0;v_credits int:=0;v_applied bigint:=0;n record;
begin
 if a is null or not public.current_user_is_teacher() or not public.coaching_current_user_is_active() then raise exception 'FORBIDDEN';end if;
 if p_batch_id is null or p_operation_id is null or p_billing is null or coalesce(p_period,'') !~ '^[0-9]{4}-(0[1-9]|1[0-2])$'
  or char_length(pg_catalog.btrim(coalesce(p_reason,'')))>300 or (not p_billing and char_length(pg_catalog.btrim(coalesce(p_reason,'')))<3) then raise exception 'INVALID_INPUT';end if;
 perform 1 from public.batches where id=p_batch_id and not is_archived for update;
 if not found then raise exception 'BATCH_NOT_FOUND';end if;
 if p_billing then
  if exists(select 1 from public.student_fee_credits where batch_id=p_batch_id and source_period=p_period)
   or exists(select 1 from public.payment_adjustments x join public.monthly_dues md on md.id=x.due_id where md.batch_id=p_batch_id and md.bill_period=p_period and x.kind='waiver' and x.reason like 'Monthly fee '||p_period||' off: billing off%')
  then raise exception 'MONTH_ALREADY_SETTLED';end if;
  insert into public.batch_billing_months(batch_id,period,billing,reason,updated_by) values(p_batch_id,p_period,true,pg_catalog.btrim(coalesce(p_reason,'')),a)
   on conflict(batch_id,period) do update set billing=true,reason=excluded.reason,updated_by=a,updated_at=pg_catalog.now();
 else
  insert into public.batch_billing_months(batch_id,period,billing,reason,updated_by) values(p_batch_id,p_period,false,pg_catalog.btrim(p_reason),a)
   on conflict(batch_id,period) do update set billing=false,reason=excluded.reason,updated_by=a,updated_at=pg_catalog.now();
  for d in select md.id,md.student_id,md.amount_minor,coalesce(x.tuition_minor,md.amount_minor-coalesce(x.admission_minor,0)-public.coaching__due_exam(md.id)) tuition,
    coalesce(x.admission_minor,0) admission,public.coaching__due_exam(md.id) exam
   from public.monthly_dues md left join public.student_due_breakdowns x on x.due_id=md.id where md.batch_id=p_batch_id and md.bill_period=p_period order by md.id loop
   v_bills:=v_bills+1;
   -- Monthly + exam fee still charged after earlier reductions (the admission part is never touched).
   v_tuition:=greatest(0,d.tuition-coalesce((select sum(w.amount_minor) from public.payment_adjustments w where w.due_id=d.id and w.kind='waiver' and w.reason like 'Monthly fee %'),0))
    +greatest(0,d.exam-coalesce((select sum(w.amount_minor) from public.payment_adjustments w where w.due_id=d.id and w.kind='waiver' and w.reason like 'Exam fee %'),0));
   select coalesce(sum(case when kind='waiver' then amount_minor else 0 end),0) into v_waived from public.payment_adjustments where due_id=d.id;
   v_left:=coalesce(public.coaching_due_outstanding(d.id),0);
   v_paid:=greatest(0,d.amount_minor-v_waived-v_left);
   v_paid_tuition:=least(v_tuition,greatest(0,v_paid-d.admission));
   v_cut:=least(greatest(0,v_tuition-v_paid_tuition),v_left);
   if v_cut>0 then
    perform public.coaching_waive_due(d.id,v_cut,'Monthly fee '||p_period||' off: billing off ('||pg_catalog.btrim(p_reason)||')',pg_catalog.md5('off:'||p_operation_id::text||':'||d.id::text)::uuid);
    v_waived_total:=v_waived_total+v_cut;
   end if;
   if v_paid_tuition>0 and not exists(select 1 from public.student_fee_credits where source_due_id=d.id) then
    insert into public.student_fee_credits(student_id,batch_id,source_due_id,source_period,amount_minor,remaining_minor,created_by)
     values(d.student_id,p_batch_id,d.id,p_period,v_paid_tuition,v_paid_tuition,a);
    v_credits:=v_credits+1;v_credit_total:=v_credit_total+v_paid_tuition;
    for n in select md2.id from public.monthly_dues md2 where md2.student_id=d.student_id and md2.batch_id=p_batch_id and md2.bill_period>p_period
     and public.coaching_billing_on(p_batch_id,md2.bill_period) order by md2.bill_period loop
     v_applied:=v_applied+public.coaching__apply_fee_credits(n.id);
     exit when not exists(select 1 from public.student_fee_credits where source_due_id=d.id and remaining_minor>0);
    end loop;
   end if;
  end loop;
 end if;
 insert into public.audit_logs(actor_id,action,entity_id,details) values(a,'finance.billing.month',p_batch_id,pg_catalog.jsonb_build_object('period',p_period,'billing',p_billing,'reason',p_reason,
  'bills',v_bills,'waivedMinor',v_waived_total,'credits',v_credits,'creditMinor',v_credit_total,'appliedMinor',v_applied));
 return pg_catalog.jsonb_build_object('period',p_period,'billing',p_billing,'bills',v_bills,'waivedMinor',v_waived_total::text,'credits',v_credits,'creditMinor',v_credit_total::text,'appliedMinor',v_applied::text);
end;$fn$;
revoke all on function public.coaching_set_billing_month(uuid,text,boolean,text,uuid) from public,anon,authenticated;
grant execute on function public.coaching_set_billing_month(uuid,text,boolean,text,uuid) to authenticated;

-- ---------- staff: batch exam fee ----------
create or replace function public.coaching_set_batch_exam_fee(p_batch_id uuid,p_effective_from text,p_exam_fee_minor bigint,p_reason text,p_operation_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $fn$
declare a uuid:=(select auth.uid());v_billed int;
begin
 if a is null or not public.current_user_is_teacher() or not public.coaching_current_user_is_active() then raise exception 'FORBIDDEN';end if;
 if p_batch_id is null or p_operation_id is null or coalesce(p_effective_from,'') !~ '^[0-9]{4}-(0[1-9]|1[0-2])$' or p_exam_fee_minor is null or p_exam_fee_minor not between 0 and 100000000000
  or char_length(pg_catalog.btrim(coalesce(p_reason,'')))>300 then raise exception 'INVALID_INPUT';end if;
 perform 1 from public.batches where id=p_batch_id and not is_archived for update;
 if not found then raise exception 'BATCH_UNAVAILABLE';end if;
 insert into public.batch_exam_fees(batch_id,effective_from,exam_fee_minor,reason,updated_by) values(p_batch_id,p_effective_from,p_exam_fee_minor,pg_catalog.btrim(coalesce(p_reason,'')),a)
  on conflict(batch_id,effective_from) do update set exam_fee_minor=excluded.exam_fee_minor,reason=excluded.reason,updated_by=a,updated_at=pg_catalog.now();
 select count(*) into v_billed from public.fee_plans where batch_id=p_batch_id and bill_period>=p_effective_from;
 insert into public.audit_logs(actor_id,action,entity_id,details) values(a,'finance.exam_fee.set',p_batch_id,pg_catalog.jsonb_build_object('effectiveFrom',p_effective_from,'examFeeMinor',p_exam_fee_minor,'reason',p_reason));
 return pg_catalog.jsonb_build_object('batchId',p_batch_id,'effectiveFrom',p_effective_from,'examFeeMinor',p_exam_fee_minor::text,'billedMonthsUnchanged',v_billed);
end;$fn$;
revoke all on function public.coaching_set_batch_exam_fee(uuid,text,bigint,text,uuid) from public,anon,authenticated;
grant execute on function public.coaching_set_batch_exam_fee(uuid,text,bigint,text,uuid) to authenticated;

create or replace function public.coaching_batch_exam_fee(p_batch_id uuid) returns jsonb language plpgsql stable security definer set search_path='' as $fn$
declare v_now text:=pg_catalog.to_char(public.coaching_dhaka_now(),'YYYY-MM');
begin
 if (select auth.uid()) is null or not public.current_user_is_teacher() then raise exception 'FORBIDDEN';end if;
 if p_batch_id is null then raise exception 'INVALID_INPUT';end if;
 if not exists(select 1 from public.batches where id=p_batch_id) then raise exception 'BATCH_NOT_FOUND';end if;
 return pg_catalog.jsonb_build_object('batchId',p_batch_id,'currentPeriod',v_now,'currentMinor',public.coaching_batch_exam_fee_for(p_batch_id,v_now)::text,
  'history',coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('effectiveFrom',f.effective_from,'examFeeMinor',f.exam_fee_minor::text,'reason',f.reason) order by f.effective_from)
   from public.batch_exam_fees f where f.batch_id=p_batch_id),'[]'::jsonb));
end;$fn$;
revoke all on function public.coaching_batch_exam_fee(uuid) from public,anon,authenticated;
grant execute on function public.coaching_batch_exam_fee(uuid) to authenticated;

-- ---------- staff: a Student's own month fees ----------
-- One or many Students × one or many months. Months already billed are changed at once (lower only).
create or replace function public.coaching_set_student_month_fee(p_student_ids uuid[],p_batch_id uuid,p_periods text[],p_fee_kind text,p_mode text,p_value_kind text,p_value_minor bigint,p_reason text,p_operation_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $fn$
declare a uuid:=(select auth.uid());prior record;payload jsonb;result jsonb;s uuid;p text;v_due uuid;v_plan uuid;o uuid;v_base bigint;v_current bigint;v_target bigint;v_need bigint;v_cut bigint;
 v_saved int:=0;v_billed int:=0;v_waived bigint:=0;v_paid_over bigint:=0;
begin
 if a is null or not public.current_user_is_teacher() or not public.coaching_current_user_is_active() then raise exception 'FORBIDDEN';end if;
 if p_batch_id is null or p_operation_id is null or p_student_ids is null or p_periods is null
  or coalesce(pg_catalog.cardinality(p_student_ids),0) not between 1 and 200 or coalesce(pg_catalog.cardinality(p_periods),0) not between 1 and 24
  or (select count(distinct x) from pg_catalog.unnest(p_student_ids) x)<>pg_catalog.cardinality(p_student_ids)
  or (select count(distinct x) from pg_catalog.unnest(p_periods) x)<>pg_catalog.cardinality(p_periods)
  or exists(select 1 from pg_catalog.unnest(p_student_ids) x where x is null)
  or exists(select 1 from pg_catalog.unnest(p_periods) x where coalesce(x,'') !~ '^[0-9]{4}-(0[1-9]|1[0-2])$')
  or p_fee_kind not in ('monthly','exam') or p_mode not in ('off','set','discount')
  or not ((p_mode='off' and p_value_kind is null and p_value_minor is null)
   or (p_mode='set' and p_value_kind='amount' and p_value_minor between 0 and 100000000000)
   or (p_mode='discount' and ((p_value_kind='amount' and p_value_minor between 1 and 100000000000) or (p_value_kind='percent' and p_value_minor between 1 and 100))))
  or char_length(pg_catalog.btrim(coalesce(p_reason,''))) not between 3 and 300 then raise exception 'INVALID_INPUT';end if;
 payload:=pg_catalog.jsonb_build_object('studentIds',to_jsonb(p_student_ids),'batchId',p_batch_id,'periods',to_jsonb(p_periods),'feeKind',p_fee_kind,'mode',p_mode,
  'valueKind',p_value_kind,'valueMinor',p_value_minor,'reason',pg_catalog.btrim(p_reason));
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(a::text),pg_catalog.hashtext(p_operation_id::text));
 select m.operation_type,m.payload,m.result into prior from public.coaching_mutation_receipts m where m.actor_id=a and m.operation_id=p_operation_id for update;
 if found then if prior.operation_type<>'finance.student_month_fee' or prior.payload<>payload then raise exception 'IDEMPOTENCY_CONFLICT';end if;return prior.result;end if;
 perform 1 from public.batches where id=p_batch_id and not is_archived for update;
 if not found then raise exception 'BATCH_UNAVAILABLE';end if;
 foreach s in array p_student_ids loop
  if not exists(select 1 from public.enrollments e where e.student_id=s and e.batch_id=p_batch_id and e.status in ('pending','active')) then raise exception 'STUDENT_NOT_ENROLLED';end if;
 end loop;
 foreach s in array p_student_ids loop
  foreach p in array p_periods loop
   -- A monthly fee can only be lowered (it is applied as a waiver); an exam fee can be set higher before the month is billed.
   if p_fee_kind='monthly' and p_mode='set' then
    v_base:=public.coaching_batch_month_fee_for(p_batch_id,p);
    if v_base is null then raise exception 'NO_FEE_RULE';end if;
    if p_value_minor>v_base then raise exception 'FEE_ABOVE_BATCH_FEE';end if;
   end if;
   v_due:=null;v_cut:=0;v_need:=0;
   select md.id,md.fee_plan_id into v_due,v_plan from public.monthly_dues md where md.student_id=s and md.batch_id=p_batch_id and md.bill_period=p for update;
   if v_due is not null then
    if p_fee_kind='monthly' then
     select f.amount_minor into v_base from public.fee_plans f where f.id=v_plan;
     v_current:=greatest(0,coalesce(v_base,0)-coalesce((select sum(w.amount_minor) from public.payment_adjustments w where w.due_id=v_due and w.kind='waiver' and w.reason like 'Monthly fee %'),0));
    else
     v_base:=coalesce((select e.base_minor from public.due_exam_fees e where e.due_id=v_due),public.coaching_batch_exam_fee_for(p_batch_id,p));
     v_current:=greatest(0,public.coaching__due_exam(v_due)-coalesce((select sum(w.amount_minor) from public.payment_adjustments w where w.due_id=v_due and w.kind='waiver' and w.reason like 'Exam fee %'),0));
    end if;
    v_target:=public.coaching__fee_after(coalesce(v_base,0),p_mode,p_value_kind,p_value_minor);
    if v_target>v_current then raise exception 'CANNOT_RAISE_BILLED_FEE';end if;
    v_need:=v_current-v_target;
    v_cut:=least(v_need,greatest(0,coalesce(public.coaching_due_outstanding(v_due),0)));
    v_billed:=v_billed+1;
   end if;
   update public.student_month_fees set status='replaced',ended_by=a,ended_at=pg_catalog.now()
    where student_id=s and batch_id=p_batch_id and period=p and fee_kind=p_fee_kind and status='active';
   insert into public.student_month_fees(student_id,batch_id,period,fee_kind,mode,value_kind,value_minor,reason,created_by)
    values(s,p_batch_id,p,p_fee_kind,p_mode,p_value_kind,p_value_minor,pg_catalog.btrim(p_reason),a) returning id into o;
   v_saved:=v_saved+1;
   if v_due is not null then
    if v_cut>0 then
     v_waived:=v_waived+public.coaching__waive_internal(v_due,v_cut,public.coaching__month_fee_label(p_fee_kind,p,p_mode,p_value_kind,p_value_minor,p_reason),
      pg_catalog.md5('smf:'||o::text||':'||v_due::text)::uuid,a);
    end if;
    v_paid_over:=v_paid_over+greatest(0,v_need-v_cut);
    if p_fee_kind='exam' then update public.due_exam_fees set override_id=o where due_id=v_due;end if;
   end if;
  end loop;
 end loop;
 result:=pg_catalog.jsonb_build_object('saved',v_saved,'billedChanged',v_billed,'waivedMinor',v_waived::text,'alreadyPaidMinor',v_paid_over::text);
 insert into public.audit_logs(actor_id,action,entity_id,details) values(a,'finance.student_month_fee',p_batch_id,payload||result);
 insert into public.coaching_mutation_receipts(actor_id,operation_id,operation_type,payload,result) values(a,p_operation_id,'finance.student_month_fee',payload,result);
 return result;
end;$fn$;
revoke all on function public.coaching_set_student_month_fee(uuid[],uuid,text[],text,text,text,bigint,text,uuid) from public,anon,authenticated;
grant execute on function public.coaching_set_student_month_fee(uuid[],uuid,text[],text,text,text,bigint,text,uuid) to authenticated;

-- Remove a Student's month setting. Only before the month is billed (after that the waiver is on the ledger).
create or replace function public.coaching_cancel_student_month_fee(p_id uuid,p_operation_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $fn$
declare a uuid:=(select auth.uid());o record;
begin
 if a is null or not public.current_user_is_teacher() or not public.coaching_current_user_is_active() then raise exception 'FORBIDDEN';end if;
 if p_id is null or p_operation_id is null then raise exception 'INVALID_INPUT';end if;
 select * into o from public.student_month_fees where id=p_id for update;
 if not found then raise exception 'NOT_FOUND';end if;
 if o.status<>'active' then return pg_catalog.jsonb_build_object('id',p_id,'cancelled',true);end if;
 if exists(select 1 from public.monthly_dues md where md.student_id=o.student_id and md.batch_id=o.batch_id and md.bill_period=o.period) then raise exception 'MONTH_ALREADY_BILLED';end if;
 update public.student_month_fees set status='cancelled',ended_by=a,ended_at=pg_catalog.now() where id=p_id;
 insert into public.audit_logs(actor_id,action,entity_id,details) values(a,'finance.student_month_fee.cancel',o.student_id,pg_catalog.jsonb_build_object('id',p_id,'batchId',o.batch_id,'period',o.period,'feeKind',o.fee_kind));
 return pg_catalog.jsonb_build_object('id',p_id,'cancelled',true);
end;$fn$;
revoke all on function public.coaching_cancel_student_month_fee(uuid,uuid) from public,anon,authenticated;
grant execute on function public.coaching_cancel_student_month_fee(uuid,uuid) to authenticated;

-- One Student's fees for a year: per batch × 12 months, the batch fee, the Student's own setting and the bill.
create or replace function public.coaching_student_fee_grid(p_student_id uuid,p_year integer) returns jsonb language plpgsql stable security definer set search_path='' as $fn$
declare v_now text:=pg_catalog.to_char(public.coaching_dhaka_now(),'YYYY-MM');b record;g integer;p text;v_months jsonb;v_batches jsonb:='[]'::jsonb;
 v_mb bigint;v_eb bigint;om record;oe record;d record;v_exam bigint;v_left bigint;v_start text;v_end text;
begin
 if (select auth.uid()) is null or not public.current_user_is_teacher() then raise exception 'FORBIDDEN';end if;
 if p_student_id is null or p_year is null or p_year not between 2000 and 2100 then raise exception 'INVALID_INPUT';end if;
 if not exists(select 1 from public.profiles where id=p_student_id and role='student') then raise exception 'STUDENT_NOT_FOUND';end if;
 for b in select distinct on (bt.id) bt.id,bt.name,bt.code,bt.starts_on,bt.ends_on,bt.created_at,e.status enrollment_status
  from public.enrollments e join public.batches bt on bt.id=e.batch_id where e.student_id=p_student_id and e.status<>'rejected'
  order by bt.id,e.requested_at desc loop
  v_start:=coalesce(pg_catalog.to_char(b.starts_on,'YYYY-MM'),pg_catalog.to_char(b.created_at,'YYYY-MM'));
  v_end:=pg_catalog.to_char(b.ends_on,'YYYY-MM');
  v_months:='[]'::jsonb;
  for g in 1..12 loop
   p:=p_year::text||'-'||pg_catalog.lpad(g::text,2,'0');
   v_mb:=public.coaching_batch_month_fee_for(b.id,p);
   v_eb:=public.coaching_batch_exam_fee_for(b.id,p);
   select * into om from public.student_month_fees where student_id=p_student_id and batch_id=b.id and period=p and fee_kind='monthly' and status='active';
   select * into oe from public.student_month_fees where student_id=p_student_id and batch_id=b.id and period=p and fee_kind='exam' and status='active';
   select * into d from public.monthly_dues where student_id=p_student_id and batch_id=b.id and bill_period=p;
   if d.id is not null then v_exam:=public.coaching__due_exam(d.id);v_left:=greatest(0,coalesce(public.coaching_due_outstanding(d.id),0));end if;
   v_months:=v_months||pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('period',p,'billingOn',public.coaching_billing_on(b.id,p),
    'beforeStart',p<v_start,'afterEnd',v_end is not null and p>v_end,'current',p=v_now,
    'monthlyBaseMinor',v_mb::text,'examBaseMinor',v_eb::text,
    'monthly',case when om.id is null then null else pg_catalog.jsonb_build_object('id',om.id,'mode',om.mode,'valueKind',om.value_kind,'valueMinor',om.value_minor::text,'reason',om.reason) end,
    'exam',case when oe.id is null then null else pg_catalog.jsonb_build_object('id',oe.id,'mode',oe.mode,'valueKind',oe.value_kind,'valueMinor',oe.value_minor::text,'reason',oe.reason) end,
    'expectedMonthlyMinor',case when v_mb is null then null when om.id is null then v_mb else public.coaching__fee_after(v_mb,om.mode,om.value_kind,om.value_minor) end::text,
    'expectedExamMinor',(case when oe.id is null then v_eb else public.coaching__fee_after(v_eb,oe.mode,oe.value_kind,oe.value_minor) end)::text,
    'due',case when d.id is null then null else pg_catalog.jsonb_build_object('dueId',d.id,'amountMinor',d.amount_minor::text,'examMinor',v_exam::text,'outstandingMinor',v_left::text,
      'status',case when v_left<=0 then 'clear' when v_left<d.amount_minor then 'partial' else 'unpaid' end) end));
  end loop;
  v_batches:=v_batches||pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('batchId',b.id,'name',b.name,'code',b.code,'enrollmentStatus',b.enrollment_status,
   'startPeriod',v_start,'endPeriod',v_end,'months',v_months));
 end loop;
 return pg_catalog.jsonb_build_object('studentId',p_student_id,'year',p_year,'currentPeriod',v_now,'batches',v_batches);
end;$fn$;
revoke all on function public.coaching_student_fee_grid(uuid,integer) from public,anon,authenticated;
grant execute on function public.coaching_student_fee_grid(uuid,integer) to authenticated;

commit;
notify pgrst,'reload schema';
