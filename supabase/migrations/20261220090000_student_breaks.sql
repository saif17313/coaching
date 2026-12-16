-- Owner (2026-12-16), plan v3 phase 5: a Student's break in one batch (one Student or many at once), and resume.
--  * During a break month: no monthly fee and no exam fee (a toggle keeps only the exam fee). The admission fee is
--    never touched. Bills not made yet are lowered when they are made; bills already made are lowered at once.
--  * Money already paid for a break month: the operator picks a credit (taken off a chosen month's bill or later) or
--    a refund (recorded as a refund, so it comes off collections and the day's cash).
--  * During a break: the Student is not on attendance rosters, exam sheets of that time take no new result, exams of
--    that time are hidden from the Student, all materials of the batch are locked, and auto alerts skip that batch.
--  * Resume from a month: the break ends the month before. Months before the break keep their results and attendance.
-- Additive only: new tables, columns and functions; existing functions are redefined with the same signatures.
begin;

create table if not exists public.enrollment_pauses(
 id uuid primary key default gen_random_uuid(),
 student_id uuid not null references public.profiles(id) on delete restrict,
 batch_id uuid not null references public.batches(id) on delete restrict,
 from_period char(7) not null check(from_period ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
 to_period char(7) check(to_period ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
 keep_exam_fee boolean not null default false,
 reason text not null check(char_length(pg_catalog.btrim(reason)) between 3 and 300),
 paid_handling text not null default 'none' check(paid_handling in ('credit','refund','none')),
 credit_period char(7) check(credit_period ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
 refund_method text check(refund_method in ('cash','bank','mobile_banking')),
 status text not null default 'active' check(status in ('active','cancelled')),
 resumed_period char(7),
 created_by uuid not null references public.profiles(id) on delete restrict,
 created_at timestamptz not null default now(),
 ended_by uuid references public.profiles(id) on delete restrict,
 ended_at timestamptz,
 check(to_period is null or to_period>=from_period)
);
create index if not exists enrollment_pauses_lookup on public.enrollment_pauses(student_id,batch_id) where status='active';
create index if not exists enrollment_pauses_batch on public.enrollment_pauses(batch_id) where status='active';
create index if not exists enrollment_pauses_creator on public.enrollment_pauses(created_by);
create index if not exists enrollment_pauses_ender on public.enrollment_pauses(ended_by);
alter table public.enrollment_pauses enable row level security;
revoke all on public.enrollment_pauses from public,anon,authenticated;

-- A credit can name the first month it may be used in (empty = the next billed month, as before).
alter table public.student_fee_credits add column if not exists target_period char(7) check(target_period ~ '^[0-9]{4}-(0[1-9]|1[0-2])$');

-- ---------- helpers ----------
create or replace function public.coaching__period_add(p_period text,p_months int) returns text language sql immutable set search_path='' as $fn$
 select pg_catalog.to_char((p_period||'-01')::date+pg_catalog.make_interval(months=>p_months),'YYYY-MM') $fn$;
revoke all on function public.coaching__period_add(text,int) from public,anon,authenticated;

create or replace function public.coaching__pause_on(p_student_id uuid,p_batch_id uuid,p_period text) returns uuid language sql stable security definer set search_path='' as $fn$
 select p.id from public.enrollment_pauses p where p.student_id=p_student_id and p.batch_id=p_batch_id and p.status='active'
  and p.from_period<=p_period and (p.to_period is null or p.to_period>=p_period) order by p.created_at desc limit 1 $fn$;
revoke all on function public.coaching__pause_on(uuid,uuid,text) from public,anon,authenticated;

create or replace function public.coaching__student_paused(p_student_id uuid,p_batch_id uuid,p_period text) returns boolean language sql stable security definer set search_path='' as $fn$
 select public.coaching__pause_on(p_student_id,p_batch_id,p_period) is not null $fn$;
revoke all on function public.coaching__student_paused(uuid,uuid,text) from public,anon,authenticated;

-- Active in the batch on a Dhaka date and not on a break then (used for rosters, notices and alerts).
create or replace function public.coaching_enrollment_live(p_student_id uuid,p_batch_id uuid,p_on date) returns boolean language sql stable security definer set search_path='' as $fn$
 select exists(select 1 from public.enrollments e where e.student_id=p_student_id and e.batch_id=p_batch_id and e.status='active')
  and not public.coaching__student_paused(p_student_id,p_batch_id,pg_catalog.to_char(p_on,'YYYY-MM')) $fn$;
revoke all on function public.coaching_enrollment_live(uuid,uuid,date) from public,anon,authenticated;

-- What a break does to one bill: how much monthly and exam fee is still charged, how much of it is unpaid
-- (to waive) and how much was already paid (to credit or refund).
create or replace function public.coaching__pause_due_calc(p_due_id uuid,p_keep_exam boolean,
 out monthly_cut bigint,out exam_cut bigint,out paid_back bigint) language plpgsql stable security definer set search_path='' as $fn$
declare d record;v_monthly bigint;v_exam bigint;v_out bigint;v_paid bigint;v_waived bigint;
begin
 monthly_cut:=0;exam_cut:=0;paid_back:=0;
 select md.id,md.amount_minor,coalesce(x.tuition_minor,f.amount_minor) tuition into d
  from public.monthly_dues md left join public.student_due_breakdowns x on x.due_id=md.id left join public.fee_plans f on f.id=md.fee_plan_id where md.id=p_due_id;
 if not found then return;end if;
 v_monthly:=greatest(0,coalesce(d.tuition,0)-coalesce((select sum(w.amount_minor) from public.payment_adjustments w where w.due_id=d.id and w.kind='waiver' and w.reason like 'Monthly fee %'),0));
 v_exam:=case when p_keep_exam then 0 else greatest(0,public.coaching__due_exam(d.id)-coalesce((select sum(w.amount_minor) from public.payment_adjustments w where w.due_id=d.id and w.kind='waiver' and w.reason like 'Exam fee %'),0)) end;
 v_out:=greatest(0,coalesce(public.coaching_due_outstanding(d.id),0));
 select coalesce(sum(w.amount_minor),0) into v_waived from public.payment_adjustments w where w.due_id=d.id and w.kind='waiver';
 v_paid:=greatest(0,d.amount_minor-v_waived-v_out);
 monthly_cut:=least(v_monthly,v_out);v_out:=v_out-monthly_cut;
 exam_cut:=least(v_exam,v_out);
 paid_back:=least(v_paid,(v_monthly-monthly_cut)+(v_exam-exam_cut));
end;$fn$;
revoke all on function public.coaching__pause_due_calc(uuid,boolean) from public,anon,authenticated;

-- Lower one bill for a break (unpaid part only). Returns what was waived.
create or replace function public.coaching__apply_pause(p_due_id uuid,p_pause_id uuid) returns bigint
language plpgsql security definer set search_path='' as $fn$
declare p record;d record;c record;v_total bigint:=0;
begin
 select * into p from public.enrollment_pauses where id=p_pause_id;
 select * into d from public.monthly_dues where id=p_due_id;
 if p.id is null or d.id is null then return 0;end if;
 select * into c from public.coaching__pause_due_calc(p_due_id,p.keep_exam_fee);
 if c.monthly_cut>0 then v_total:=v_total+public.coaching__waive_internal(d.id,c.monthly_cut,pg_catalog.left('Monthly fee '||d.bill_period||' off (student break): '||pg_catalog.btrim(p.reason),500),
  pg_catalog.md5('pause:m:'||p.id::text||':'||d.id::text)::uuid,p.created_by);end if;
 if c.exam_cut>0 then v_total:=v_total+public.coaching__waive_internal(d.id,c.exam_cut,pg_catalog.left('Exam fee '||d.bill_period||' off (student break): '||pg_catalog.btrim(p.reason),500),
  pg_catalog.md5('pause:e:'||p.id::text||':'||d.id::text)::uuid,p.created_by);end if;
 return v_total;
end;$fn$;
revoke all on function public.coaching__apply_pause(uuid,uuid) from public,anon,authenticated;

-- New bills in a break month (runs after the batch-month and Student month settings, before credits).
create or replace function public.coaching_due_student_pause() returns trigger language plpgsql security definer set search_path='' as $fn$
declare v_pause uuid;
begin
 v_pause:=public.coaching__pause_on(new.student_id,new.batch_id,new.bill_period);
 if v_pause is not null then perform public.coaching__apply_pause(new.id,v_pause);end if;
 return null;
end;$fn$;
revoke all on function public.coaching_due_student_pause() from public,anon,authenticated;
drop trigger if exists due_0p_student_pause on public.monthly_dues;
create trigger due_0p_student_pause after insert on public.monthly_dues for each row execute function public.coaching_due_student_pause();

-- Credits: a credit with a first month waits for that month; no credit is used on a break month.
create or replace function public.coaching__apply_fee_credits(p_due_id uuid) returns bigint
language plpgsql security definer set search_path='' as $fn$
declare d record;c record;v_left bigint;v_take bigint;v_total bigint:=0;
begin
 select * into d from public.monthly_dues where id=p_due_id;
 if not found or not public.coaching_billing_on(d.batch_id,d.bill_period) then return 0;end if;
 if public.coaching__student_paused(d.student_id,d.batch_id,d.bill_period) then return 0;end if;
 for c in select * from public.student_fee_credits where student_id=d.student_id and batch_id=d.batch_id and remaining_minor>0
  and ((target_period is null and source_period<d.bill_period) or (target_period is not null and target_period<=d.bill_period))
  order by source_period,created_at for update loop
  v_left:=public.coaching_due_outstanding(d.id);
  exit when v_left is null or v_left<=0;
  v_take:=least(v_left,c.remaining_minor);
  perform public.coaching__waive_internal(d.id,v_take,'Credit from '||c.source_period||' carried to '||d.bill_period,pg_catalog.md5('credit:'||c.id::text||':'||d.id::text)::uuid,c.created_by);
  update public.student_fee_credits set remaining_minor=remaining_minor-v_take where id=c.id;
  insert into public.student_fee_credit_uses(credit_id,due_id,amount_minor) values(c.id,d.id,v_take);
  v_total:=v_total+v_take;
 end loop;
 return v_total;
end;$fn$;
revoke all on function public.coaching__apply_fee_credits(uuid) from public,anon,authenticated;

-- ---------- reads ----------
-- Preview a break for Students of one batch: who can take it, and what was already paid for those months.
create or replace function public.coaching_pause_preview(p_student_ids uuid[],p_batch_id uuid,p_from text,p_to text,p_keep_exam boolean) returns jsonb
language plpgsql stable security definer set search_path='' as $fn$
declare v_to text:=coalesce(p_to,'9999-12');
begin
 if (select auth.uid()) is null or not public.current_user_is_teacher() or not public.coaching_current_user_is_active() then raise exception 'FORBIDDEN';end if;
 if p_batch_id is null or p_student_ids is null or cardinality(p_student_ids) not between 1 and 200 or coalesce(p_from,'') !~ '^[0-9]{4}-(0[1-9]|1[0-2])$'
  or (p_to is not null and (p_to !~ '^[0-9]{4}-(0[1-9]|1[0-2])$' or p_to<p_from)) then raise exception 'INVALID_INPUT';end if;
 if not exists(select 1 from public.batches where id=p_batch_id) then raise exception 'BATCH_NOT_FOUND';end if;
 return (with s as (
   select p.id,p.full_name,a.admission_roll,
    exists(select 1 from public.enrollments e where e.student_id=p.id and e.batch_id=p_batch_id and e.status='active') enrolled,
    exists(select 1 from public.enrollment_pauses q where q.student_id=p.id and q.batch_id=p_batch_id and q.status='active'
     and q.from_period<=v_to and coalesce(q.to_period,'9999-12')>=p_from) overlap,
    coalesce((select sum((public.coaching__pause_due_calc(md.id,coalesce(p_keep_exam,false))).paid_back) from public.monthly_dues md
     where md.student_id=p.id and md.batch_id=p_batch_id and md.bill_period between p_from and v_to),0) paid,
    coalesce((select sum((public.coaching__pause_due_calc(md.id,coalesce(p_keep_exam,false))).monthly_cut+(public.coaching__pause_due_calc(md.id,coalesce(p_keep_exam,false))).exam_cut) from public.monthly_dues md
     where md.student_id=p.id and md.batch_id=p_batch_id and md.bill_period between p_from and v_to),0) unpaid
   from public.profiles p left join public.student_admission_details a on a.student_id=p.id where p.id=any(p_student_ids))
  select pg_catalog.jsonb_build_object(
   'students',coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('studentId',s.id,'name',s.full_name,'studentNumber',coalesce(s.admission_roll,''),
     'enrolled',s.enrolled,'overlap',s.overlap,'paidMinor',s.paid::text,'unpaidMinor',s.unpaid::text) order by s.full_name),'[]'::jsonb),
   'paidMinor',coalesce(sum(s.paid) filter(where s.enrolled and not s.overlap),0)::text,
   'unpaidMinor',coalesce(sum(s.unpaid) filter(where s.enrolled and not s.overlap),0)::text,
   'ready',count(*) filter(where s.enrolled and not s.overlap),
   'exams',(select count(*) from public.exams x where x.batch_id=p_batch_id and x.status in ('draft','published')
     and pg_catalog.to_char(pg_catalog.timezone('Asia/Dhaka',x.scheduled_at),'YYYY-MM') between p_from and v_to))
  from s);
end;$fn$;
revoke all on function public.coaching_pause_preview(uuid[],uuid,text,text,boolean) from public,anon,authenticated;
grant execute on function public.coaching_pause_preview(uuid[],uuid,text,text,boolean) to authenticated;

-- Breaks now running or still to come, for one batch and/or one Student.
-- Earliest month a break can end: bills already made in the break had their fee taken off (the ledger only adds),
-- so the Student comes back from the month after the last such bill, and never before this month.
create or replace function public.coaching__pause_earliest_resume(p_pause_id uuid) returns text
language sql stable security definer set search_path='' as $fn$
 select greatest(pg_catalog.to_char(public.coaching_dhaka_now(),'YYYY-MM'),
  coalesce((select public.coaching__period_add(max(d.bill_period),1) from public.monthly_dues d join public.enrollment_pauses q on q.id=p_pause_id
   where d.student_id=q.student_id and d.batch_id=q.batch_id and d.bill_period between q.from_period and coalesce(q.to_period,'9999-12')
    and exists(select 1 from public.payment_adjustments x where x.due_id=d.id and x.kind='waiver' and x.reason like '%(student break)%')),'0000-00'));
$fn$;
revoke all on function public.coaching__pause_earliest_resume(uuid) from public,anon,authenticated;

create or replace function public.coaching_enrollment_pauses(p_batch_id uuid,p_student_id uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $fn$
declare v_now text:=pg_catalog.to_char(public.coaching_dhaka_now(),'YYYY-MM');
begin
 if (select auth.uid()) is null or not public.current_user_is_teacher() or not public.coaching_current_user_is_active() then raise exception 'FORBIDDEN';end if;
 if p_batch_id is null and p_student_id is null then raise exception 'INVALID_INPUT';end if;
 return pg_catalog.jsonb_build_object('now',v_now,'pauses',coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id',q.id,'studentId',q.student_id,'name',p.full_name,
   'studentNumber',coalesce(a.admission_roll,''),'batchId',q.batch_id,'batchName',b.name,'fromPeriod',q.from_period,'toPeriod',q.to_period,'keepExamFee',q.keep_exam_fee,
   'reason',q.reason,'paidHandling',q.paid_handling,'creditPeriod',q.credit_period,'current',q.from_period<=v_now,'earliestResume',public.coaching__pause_earliest_resume(q.id)) order by q.from_period,p.full_name)
  from public.enrollment_pauses q join public.profiles p on p.id=q.student_id join public.batches b on b.id=q.batch_id
  left join public.student_admission_details a on a.student_id=q.student_id
  where q.status='active' and coalesce(q.to_period,'9999-12')>=v_now
   and (p_batch_id is null or q.batch_id=p_batch_id) and (p_student_id is null or q.student_id=p_student_id)),'[]'::jsonb));
end;$fn$;
revoke all on function public.coaching_enrollment_pauses(uuid,uuid) from public,anon,authenticated;
grant execute on function public.coaching_enrollment_pauses(uuid,uuid) to authenticated;

-- ---------- writes ----------
-- Start a break for one or more Students of a batch.
create or replace function public.coaching_pause_enrollments(p_student_ids uuid[],p_batch_id uuid,p_from text,p_to text,p_keep_exam boolean,p_reason text,
 p_paid_handling text,p_credit_period text,p_refund_method text,p_operation_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $fn$
declare a uuid:=(select auth.uid());prior record;payload jsonb;result jsonb;v_reason text:=pg_catalog.btrim(coalesce(p_reason,''));v_now text:=pg_catalog.to_char(public.coaching_dhaka_now(),'YYYY-MM');
 v_to text:=coalesce(p_to,'9999-12');sid uuid;v_pause uuid;d record;c record;pay record;v_left bigint;v_take bigint;v_refunded bigint;v_credit uuid;n record;
 v_count int:=0;v_waived bigint:=0;v_credited bigint:=0;v_refund bigint:=0;v_bills int:=0;v_op uuid;
begin
 if a is null or not public.current_user_is_teacher() or not public.coaching_current_user_is_active() then raise exception 'FORBIDDEN';end if;
 if p_operation_id is null or p_batch_id is null or p_student_ids is null or cardinality(p_student_ids) not between 1 and 200
  or coalesce(p_from,'') !~ '^[0-9]{4}-(0[1-9]|1[0-2])$' or (p_to is not null and (p_to !~ '^[0-9]{4}-(0[1-9]|1[0-2])$' or p_to<p_from))
  or p_from<v_now or char_length(v_reason) not between 3 and 300 or p_keep_exam is null
  or coalesce(p_paid_handling,'') not in ('credit','refund','none')
  or (p_credit_period is not null and (p_paid_handling<>'credit' or p_credit_period !~ '^[0-9]{4}-(0[1-9]|1[0-2])$' or p_credit_period<p_from))
  or (p_paid_handling='refund') is distinct from (p_refund_method is not null)
  or (p_refund_method is not null and p_refund_method not in ('cash','bank','mobile_banking')) then raise exception 'INVALID_INPUT';end if;
 payload:=pg_catalog.jsonb_build_object('studentIds',to_jsonb(p_student_ids),'batchId',p_batch_id,'from',p_from,'to',p_to,'keepExamFee',p_keep_exam,'reason',v_reason,
  'paidHandling',p_paid_handling,'creditPeriod',p_credit_period,'refundMethod',p_refund_method);
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(a::text),pg_catalog.hashtext(p_operation_id::text));
 select m.operation_type,m.payload,m.result into prior from public.coaching_mutation_receipts m where m.actor_id=a and m.operation_id=p_operation_id for update;
 if found then if prior.operation_type<>'enrollment.pause' or prior.payload<>payload then raise exception 'IDEMPOTENCY_CONFLICT';end if;return prior.result;end if;
 perform 1 from public.batches where id=p_batch_id and not is_archived for update;
 if not found then raise exception 'BATCH_UNAVAILABLE';end if;
 foreach sid in array (select array(select distinct x from pg_catalog.unnest(p_student_ids) x)) loop
  if not exists(select 1 from public.enrollments e where e.student_id=sid and e.batch_id=p_batch_id and e.status='active') then raise exception 'STUDENT_NOT_ENROLLED';end if;
  if exists(select 1 from public.enrollment_pauses q where q.student_id=sid and q.batch_id=p_batch_id and q.status='active' and q.from_period<=v_to and coalesce(q.to_period,'9999-12')>=p_from)
   then raise exception 'PAUSE_OVERLAP';end if;
  insert into public.enrollment_pauses(student_id,batch_id,from_period,to_period,keep_exam_fee,reason,paid_handling,credit_period,refund_method,created_by)
   values(sid,p_batch_id,p_from,p_to,p_keep_exam,v_reason,p_paid_handling,p_credit_period,p_refund_method,a) returning id into v_pause;
  v_count:=v_count+1;
  for d in select * from public.monthly_dues where student_id=sid and batch_id=p_batch_id and bill_period between p_from and v_to order by bill_period for update loop
   select * into c from public.coaching__pause_due_calc(d.id,p_keep_exam);
   v_waived:=v_waived+public.coaching__apply_pause(d.id,v_pause);
   if c.monthly_cut>0 or c.exam_cut>0 or c.paid_back>0 then v_bills:=v_bills+1;end if;
   if c.paid_back>0 then
    if p_paid_handling='none' then raise exception 'PAID_HANDLING_REQUIRED';end if;
    if p_paid_handling='credit' then
     if exists(select 1 from public.student_fee_credits where source_due_id=d.id) then raise exception 'CREDIT_ALREADY_EXISTS';end if;
     insert into public.student_fee_credits(student_id,batch_id,source_due_id,source_period,amount_minor,remaining_minor,created_by,target_period)
      values(sid,p_batch_id,d.id,d.bill_period,c.paid_back,c.paid_back,a,p_credit_period) returning id into v_credit;
     v_credited:=v_credited+c.paid_back;
     insert into public.audit_logs(actor_id,action,entity_id,details) values(a,'finance.pause.credit',d.id,pg_catalog.jsonb_build_object('pauseId',v_pause,'creditId',v_credit,'amountMinor',c.paid_back::text,'firstPeriod',p_credit_period));
     for n in select md.id from public.monthly_dues md where md.student_id=sid and md.batch_id=p_batch_id and md.bill_period>d.bill_period
      and md.bill_period>=coalesce(p_credit_period,'0000-00') and not (md.bill_period between p_from and v_to) order by md.bill_period loop
      perform public.coaching__apply_fee_credits(n.id);
      exit when not exists(select 1 from public.student_fee_credits where id=v_credit and remaining_minor>0);
     end loop;
    else
     v_left:=c.paid_back;
     for pay in select * from public.payments where due_id=d.id order by created_at desc,id for update loop
      exit when v_left<=0;
      select coalesce(sum(amount_minor),0) into v_refunded from public.payment_adjustments where payment_id=pay.id and kind='refund';
      v_take:=least(v_left,pay.amount_minor-v_refunded);
      continue when v_take<=0;
      v_op:=pg_catalog.md5('pause:r:'||v_pause::text||':'||pay.id::text)::uuid;
      insert into public.financial_operations(operation_id,action,target_id,actor_id,response_data) values(v_op,'finance.payment.refunded',pay.id,a,pg_catalog.jsonb_build_object('amountMinor',v_take::text,'pauseId',v_pause));
      insert into public.payment_adjustments(due_id,payment_id,kind,amount_minor,reason,operation_id,created_by)
       values(d.id,pay.id,'refund',v_take,pg_catalog.left('Refund ('||p_refund_method||') for student break '||d.bill_period||': '||v_reason,500),v_op,a);
      insert into public.audit_logs(actor_id,action,entity_id,details) values(a,'finance.payment.refunded',pay.id,pg_catalog.jsonb_build_object('amountMinor',v_take::text,'method',p_refund_method,'pauseId',v_pause,'reason',v_reason));
      perform public.coaching__waive_internal(d.id,v_take,pg_catalog.left('Monthly fee '||d.bill_period||' refunded (student break): '||v_reason,500),pg_catalog.md5('pause:rw:'||v_pause::text||':'||pay.id::text)::uuid,a);
      v_left:=v_left-v_take;v_refund:=v_refund+v_take;
     end loop;
    end if;
   end if;
  end loop;
  insert into public.audit_logs(actor_id,action,entity_id,details) values(a,'enrollment.pause',sid,pg_catalog.jsonb_build_object('pauseId',v_pause,'batchId',p_batch_id,'from',p_from,'to',p_to,'keepExamFee',p_keep_exam,'reason',v_reason));
 end loop;
 result:=pg_catalog.jsonb_build_object('students',v_count,'bills',v_bills,'waivedMinor',v_waived::text,'creditedMinor',v_credited::text,'refundedMinor',v_refund::text,'from',p_from,'to',p_to);
 insert into public.coaching_mutation_receipts(actor_id,operation_id,operation_type,payload,result) values(a,p_operation_id,'enrollment.pause',payload,result);
 return result;
end;$fn$;
revoke all on function public.coaching_pause_enrollments(uuid[],uuid,text,text,boolean,text,text,text,text,uuid) from public,anon,authenticated;
grant execute on function public.coaching_pause_enrollments(uuid[],uuid,text,text,boolean,text,text,text,text,uuid) to authenticated;

-- Resume Students from a month: their break ends the month before (or is called off if it had not started).
-- Bills already lowered for a break month stay lowered.
create or replace function public.coaching_resume_enrollments(p_student_ids uuid[],p_batch_id uuid,p_resume_period text,p_operation_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $fn$
declare a uuid:=(select auth.uid());prior record;payload jsonb;result jsonb;q record;v_now text:=pg_catalog.to_char(public.coaching_dhaka_now(),'YYYY-MM');v_ended int:=0;v_cancelled int:=0;
begin
 if a is null or not public.current_user_is_teacher() or not public.coaching_current_user_is_active() then raise exception 'FORBIDDEN';end if;
 if p_operation_id is null or p_batch_id is null or p_student_ids is null or cardinality(p_student_ids) not between 1 and 200
  or coalesce(p_resume_period,'') !~ '^[0-9]{4}-(0[1-9]|1[0-2])$' or p_resume_period<v_now then raise exception 'INVALID_INPUT';end if;
 payload:=pg_catalog.jsonb_build_object('studentIds',to_jsonb(p_student_ids),'batchId',p_batch_id,'resumePeriod',p_resume_period);
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(a::text),pg_catalog.hashtext(p_operation_id::text));
 select m.operation_type,m.payload,m.result into prior from public.coaching_mutation_receipts m where m.actor_id=a and m.operation_id=p_operation_id for update;
 if found then if prior.operation_type<>'enrollment.resume' or prior.payload<>payload then raise exception 'IDEMPOTENCY_CONFLICT';end if;return prior.result;end if;
 for q in select * from public.enrollment_pauses where student_id=any(p_student_ids) and batch_id=p_batch_id and status='active'
  and coalesce(to_period,'9999-12')>=p_resume_period for update loop
  if p_resume_period<public.coaching__pause_earliest_resume(q.id) then raise exception 'RESUME_MONTH_BILLED';end if;
  if q.from_period>=p_resume_period then
   update public.enrollment_pauses set status='cancelled',resumed_period=p_resume_period,ended_by=a,ended_at=pg_catalog.now() where id=q.id;v_cancelled:=v_cancelled+1;
  else
   update public.enrollment_pauses set to_period=public.coaching__period_add(p_resume_period,-1),resumed_period=p_resume_period,ended_by=a,ended_at=pg_catalog.now() where id=q.id;v_ended:=v_ended+1;
  end if;
  insert into public.audit_logs(actor_id,action,entity_id,details) values(a,'enrollment.resume',q.student_id,pg_catalog.jsonb_build_object('pauseId',q.id,'batchId',p_batch_id,'resumePeriod',p_resume_period));
 end loop;
 if v_ended+v_cancelled=0 then raise exception 'PAUSE_NOT_FOUND';end if;
 result:=pg_catalog.jsonb_build_object('resumed',v_ended+v_cancelled,'ended',v_ended,'cancelled',v_cancelled,'resumePeriod',p_resume_period);
 insert into public.coaching_mutation_receipts(actor_id,operation_id,operation_type,payload,result) values(a,p_operation_id,'enrollment.resume',payload,result);
 return result;
end;$fn$;
revoke all on function public.coaching_resume_enrollments(uuid[],uuid,text,uuid) from public,anon,authenticated;
grant execute on function public.coaching_resume_enrollments(uuid[],uuid,text,uuid) to authenticated;

-- ---------- what a break switches off ----------
-- Attendance: not on the roster of a class in a break month, and cannot be marked or scanned in.
create or replace function public.coaching_attendance_eligible(p_session_id uuid,p_student_id uuid) returns boolean
language sql stable security definer set search_path='' as $fn$
 select exists(select 1 from public.class_sessions c join public.enrollments e on e.batch_id=c.batch_id and e.student_id=p_student_id
  where c.id=p_session_id and e.status='active' and (e.decided_at is null or (e.decided_at at time zone 'Asia/Dhaka')::date<=c.session_date)
   and not public.coaching__student_paused(p_student_id,c.batch_id,pg_catalog.to_char(c.session_date,'YYYY-MM')))
  and public.coaching_student_lifecycle_status(p_student_id)='active';
$fn$;
revoke all on function public.coaching_attendance_eligible(uuid,uuid) from public,anon,authenticated;

-- The roster also says how many Students of the batch are on a break that month.
create or replace function public.coaching_attendance_roster(p_session_id uuid) returns jsonb language plpgsql stable security definer set search_path='' as $fn$
declare c record;
begin
 if (select auth.uid()) is null or not public.current_user_is_teacher() then raise exception 'FORBIDDEN';end if;
 select * into c from public.class_sessions where id=p_session_id;
 if not found then raise exception 'SESSION_NOT_FOUND';end if;
 return pg_catalog.jsonb_build_object('session',public.coaching_session_json(p_session_id),'now',public.coaching_dhaka_now(),'settings',public.coaching_setting('attendance'),
  'pausedCount',(select count(*) from public.enrollments e where e.batch_id=c.batch_id and e.status='active' and public.coaching__student_paused(e.student_id,c.batch_id,pg_catalog.to_char(c.session_date,'YYYY-MM'))),
  'students',coalesce((select pg_catalog.jsonb_agg(x order by x->>'name') from (
   select pg_catalog.jsonb_build_object('studentId',p.id,'name',p.full_name,'studentNumber',coalesce(ad.admission_roll,''),'photoMediaId',d.photo_media_id,
    'status',r.status,'source',r.source,'checkedAt',r.checked_at,'revision',coalesce(r.revision,0),'note',coalesce(r.note,''),
    'eligible',public.coaching_attendance_eligible(p_session_id,p.id),
    'onLeave',exists(select 1 from public.attendance_leaves l where l.student_id=p.id and l.status='active' and c.session_date between l.starts_on and l.ends_on)) x
   from public.profiles p left join public.attendance_records r on r.student_id=p.id and r.class_session_id=p_session_id
   left join public.student_admission_details ad on ad.student_id=p.id left join public.student_details d on d.student_id=p.id
   where p.role='student' and (r.id is not null or public.coaching_attendance_eligible(p_session_id,p.id))) y),'[]'::jsonb));
end;$fn$;
revoke all on function public.coaching_attendance_roster(uuid) from public,anon,authenticated;
grant execute on function public.coaching_attendance_roster(uuid) to authenticated;

-- Exams: no new result for a Student on a break in the exam's month (an existing result can still be corrected).
create or replace function public.coaching_exam_result_pause_guard() returns trigger language plpgsql security definer set search_path='' as $fn$
declare x record;
begin
 select batch_id,scheduled_at into x from public.exams where id=new.exam_id;
 if found and not exists(select 1 from public.exam_results r where r.exam_id=new.exam_id and r.student_id=new.student_id)
  and public.coaching__student_paused(new.student_id,x.batch_id,pg_catalog.to_char(pg_catalog.timezone('Asia/Dhaka',x.scheduled_at),'YYYY-MM')) then
  raise exception 'STUDENT_ON_BREAK';
 end if;
 return new;
end;$fn$;
revoke all on function public.coaching_exam_result_pause_guard() from public,anon,authenticated;
drop trigger if exists exam_result_pause_guard on public.exam_results;
create trigger exam_result_pause_guard before insert on public.exam_results for each row execute function public.coaching_exam_result_pause_guard();

-- Exam sheet: Students on a break in the exam's month are left out (unless a result exists), and counted.
create or replace function public.coaching_teacher_exam_sheet(p_exam_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $function$
declare x record;v_period text;
begin
 if (select auth.uid()) is null or not public.current_user_is_teacher() then raise exception 'FORBIDDEN';end if;
 select e.*,b.name batch_name,b.code batch_code,s.title subject into x from public.exams e join public.batches b on b.id=e.batch_id join public.academic_subjects s on s.id=e.subject_id where e.id=p_exam_id;
 if not found then raise exception 'EXAM_NOT_FOUND';end if;
 v_period:=pg_catalog.to_char(pg_catalog.timezone('Asia/Dhaka',x.scheduled_at),'YYYY-MM');
 return pg_catalog.jsonb_build_object('exam',pg_catalog.jsonb_build_object('id',x.id,'batchId',x.batch_id,'batchName',x.batch_name,'batchCode',x.batch_code,'subject',x.subject,'title',x.title,
   'scheduledAt',x.scheduled_at,'maxMarks',x.max_marks,'passMarks',x.pass_marks,'examType',x.exam_type,'durationMinutes',x.duration_minutes,'instructions',x.instructions,'coverageUnitIds',to_jsonb(x.coverage_unit_ids),
   'status',x.status,'lifecycle',public.coaching_exam_lifecycle(x.status,x.scheduled_at,x.id)),
  'pausedCount',(select count(*) from public.enrollments en where en.batch_id=x.batch_id and en.status='active' and public.coaching__student_paused(en.student_id,x.batch_id,v_period)
    and not exists(select 1 from public.exam_results r where r.exam_id=x.id and r.student_id=en.student_id)),
  'rows',coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('studentId',p.id,'fullName',p.full_name,'admissionRoll',ad.admission_roll,
    'participation',coalesce(r.attendance,'not_recorded'),'marks',r.marks,'rank',r.rank,'remarks',coalesce(r.remarks,''),'resultStatus',r.result_status) order by p.full_name,p.id)
   from public.enrollments en join public.profiles p on p.id=en.student_id
   left join public.student_admission_details ad on ad.student_id=p.id
   left join public.exam_results r on r.exam_id=x.id and r.student_id=p.id
   where en.batch_id=x.batch_id and en.status='active' and (r.id is not null or (public.coaching_student_lifecycle_status(p.id)='active' and not public.coaching__student_paused(p.id,x.batch_id,v_period)))),'[]'::jsonb));
end;$function$;
revoke all on function public.coaching_teacher_exam_sheet(uuid) from public,anon,authenticated;
grant execute on function public.coaching_teacher_exam_sheet(uuid) to authenticated;

-- Student's exams: exams in a break month are hidden (results before the break stay).
create or replace function public.coaching_student_exam_history()
returns jsonb language plpgsql stable security definer set search_path='' as $function$
declare a uuid:=(select auth.uid());
begin
 if a is null or not exists(select 1 from public.profiles where id=a and role='student' and account_status='active') then raise exception 'FORBIDDEN';end if;
 return pg_catalog.jsonb_build_object('exams',coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
   'id',x.id,'batchId',x.batch_id,'batchName',b.name,'subjectId',x.subject_id,'subject',s.title,'title',x.title,'scheduledAt',x.scheduled_at,
   'maxMarks',x.max_marks,'passMarks',x.pass_marks,'examType',x.exam_type,'durationMinutes',x.duration_minutes,'instructions',x.instructions,
   'coverage',coalesce((select pg_catalog.jsonb_agg(u.title order by u.position) from public.syllabus_units u where u.id=any(x.coverage_unit_ids)),'[]'::jsonb),
   'upcoming',x.scheduled_at>pg_catalog.now(),
   'resultPublished',r.result_status='published',
   'participation',case when x.scheduled_at>pg_catalog.now() then 'upcoming' when r.result_status='published' then r.attendance else 'not_recorded' end,
   'marks',case when r.result_status='published' then r.marks end,
   'rank',case when r.result_status='published' then r.rank end,
   'remarks',case when r.result_status='published' then r.remarks else '' end,
   'participants',case when r.result_status='published' then (select count(*) from public.exam_results q where q.exam_id=x.id and q.result_status='published' and q.attendance='attempted') end
  ) order by x.scheduled_at desc)
  from public.exams x join public.batches b on b.id=x.batch_id join public.academic_subjects s on s.id=x.subject_id
  join public.enrollments e on e.batch_id=x.batch_id and e.student_id=a and e.status='active'
  left join public.exam_results r on r.exam_id=x.id and r.student_id=a
  where x.status='published' and not public.coaching__student_paused(a,x.batch_id,pg_catalog.to_char(pg_catalog.timezone('Asia/Dhaka',x.scheduled_at),'YYYY-MM'))),'[]'::jsonb));
end;$function$;
revoke all on function public.coaching_student_exam_history() from public,anon,authenticated;
grant execute on function public.coaching_student_exam_history() to authenticated;

-- Materials: all of the batch's materials are locked while the Student is on a break this month.
create or replace function public.coaching_content_student_visible(p_content_id uuid,p_student_id uuid) returns boolean
language sql stable security definer set search_path='' as $fn$
 select exists(select 1 from public.batch_contents c join public.batches b on b.id=c.batch_id and not b.is_archived
  join public.enrollments e on e.batch_id=c.batch_id and e.student_id=p_student_id and e.status='active'
  where c.id=p_content_id and c.status='published' and (c.release_at is null or c.release_at<=pg_catalog.now())
   and (c.available_until is null or c.available_until>pg_catalog.now())
   and not (p_student_id=any(c.excluded_student_ids))
   and not public.coaching__student_paused(p_student_id,c.batch_id,pg_catalog.to_char(public.coaching_dhaka_now(),'YYYY-MM')));
$fn$;
revoke all on function public.coaching_content_student_visible(uuid,uuid) from public,anon,authenticated;
grant execute on function public.coaching_content_student_visible(uuid,uuid) to authenticated;

-- Auto alerts: a batch where the Student is on a break this month does not count; no live batch, no alert.
create or replace function public.coaching_alert_sms_candidates() returns jsonb language plpgsql stable security definer set search_path='' as $fn$
declare v_now text:=pg_catalog.to_char(pg_catalog.timezone('Asia/Dhaka',pg_catalog.now()),'YYYY-MM');
begin
 if (select auth.jwt()->>'role') is distinct from 'service_role' then raise exception 'FORBIDDEN';end if;
 return coalesce((with targets as (
   select s.id,s.full_name,
    coalesce(bool_or(public.coaching__batch_alert_on(e.batch_id,v_now,'sms')),false) sms_on,
    coalesce(bool_or(public.coaching__batch_alert_on(e.batch_id,v_now,'whatsapp')),false) wa_on
   from public.profiles s join public.enrollments e on e.student_id=s.id and e.status='active'
    and not public.coaching__student_paused(s.id,e.batch_id,v_now)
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

-- Batch roster: who is on a break this month, and until when.
create or replace function public.coaching_batch_roster(p_batch_id uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $fn$
declare v_now text:=pg_catalog.to_char(public.coaching_dhaka_now(),'YYYY-MM');
begin
 if (select auth.uid()) is null or not public.current_user_is_teacher() or not public.coaching_current_user_is_active() then raise exception 'FORBIDDEN';end if;
 if p_batch_id is null or not exists(select 1 from public.batches where id=p_batch_id) then raise exception 'BATCH_NOT_FOUND';end if;
 return pg_catalog.jsonb_build_object('students',coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
   'studentId',p.id,'fullName',p.full_name,'admissionRoll',a.admission_roll,'enrollmentStatus',e.status,'requestedAt',e.requested_at,
   'present',x.present,'late',x.late,'absent',x.absent,'excused',x.excused,
   'outstandingMinor',coalesce((select sum(greatest(public.coaching_due_outstanding(d.id),0)) from public.monthly_dues d where d.student_id=p.id and d.batch_id=p_batch_id),0)::text,
   'onBreak',pz.id is not null,'breakUntil',pz.to_period)
  order by (e.status='active') desc,(e.status='pending') desc,p.full_name)
  from public.enrollments e join public.profiles p on p.id=e.student_id left join public.student_admission_details a on a.student_id=p.id
  cross join lateral (select count(*) filter(where r.status='present')::int present,count(*) filter(where r.status='late')::int late,
    count(*) filter(where r.status='absent')::int absent,count(*) filter(where r.status='excused')::int excused
    from public.attendance_records r join public.class_sessions s on s.id=r.class_session_id
    where r.student_id=p.id and s.batch_id=p_batch_id and s.status<>'cancelled') x
  left join public.enrollment_pauses pz on pz.id=public.coaching__pause_on(p.id,p_batch_id,v_now)
  where e.batch_id=p_batch_id),'[]'::jsonb));
end;$fn$;
revoke all on function public.coaching_batch_roster(uuid) from public,anon,authenticated;
grant execute on function public.coaching_batch_roster(uuid) to authenticated;

commit;
notify pgrst,'reload schema';
