-- Owner (2026-12-15): choose per batch which months are billed. Every month is ON by default (from the batch's first
-- month). Switching a month OFF:
--  * waives that month's unpaid tuition (the admission-fee part of a bill is never touched);
--  * tuition a Student already paid for that month is not lost: it becomes a credit that is taken off the Student's
--    next billed (ON) month of the same batch, at once if that bill exists, otherwise when it is created.
-- An OFF month cannot be billed. Payments and receipts are never changed; credits are recorded as clearly labelled
-- waivers on the later bill, so cash reports stay true to what was received.
begin;

create table if not exists public.batch_billing_months(
 batch_id uuid not null references public.batches(id) on delete restrict,
 period char(7) not null check(period ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
 billing boolean not null,
 reason text not null default '' check(char_length(reason)<=300),
 updated_by uuid not null references public.profiles(id) on delete restrict,
 updated_at timestamptz not null default now(),
 primary key(batch_id,period)
);
alter table public.batch_billing_months enable row level security;
revoke all on public.batch_billing_months from public,anon,authenticated;

create table if not exists public.student_fee_credits(
 id uuid primary key default gen_random_uuid(),
 student_id uuid not null references public.profiles(id) on delete restrict,
 batch_id uuid not null references public.batches(id) on delete restrict,
 source_due_id uuid not null unique references public.monthly_dues(id) on delete restrict,
 source_period char(7) not null,
 amount_minor bigint not null check(amount_minor>0),
 remaining_minor bigint not null check(remaining_minor>=0),
 created_by uuid not null references public.profiles(id) on delete restrict,
 created_at timestamptz not null default now(),
 check(remaining_minor<=amount_minor)
);
create index if not exists student_fee_credits_open on public.student_fee_credits(student_id,batch_id) where remaining_minor>0;
create index if not exists student_fee_credits_batch on public.student_fee_credits(batch_id);
alter table public.student_fee_credits enable row level security;
revoke all on public.student_fee_credits from public,anon,authenticated;

create table if not exists public.student_fee_credit_uses(
 credit_id uuid not null references public.student_fee_credits(id) on delete restrict,
 due_id uuid not null references public.monthly_dues(id) on delete restrict,
 amount_minor bigint not null check(amount_minor>0),
 created_at timestamptz not null default now(),
 primary key(credit_id,due_id)
);
create index if not exists student_fee_credit_uses_due on public.student_fee_credit_uses(due_id);
alter table public.student_fee_credit_uses enable row level security;
revoke all on public.student_fee_credit_uses from public,anon,authenticated;

create or replace function public.coaching_billing_on(p_batch_id uuid,p_period text) returns boolean language sql stable security definer set search_path='' as $fn$
 select coalesce((select m.billing from public.batch_billing_months m where m.batch_id=p_batch_id and m.period=p_period),true) $fn$;
revoke all on function public.coaching_billing_on(uuid,text) from public,anon,authenticated;

-- Take open credits (oldest first) off one bill.
create or replace function public.coaching__apply_fee_credits(p_due_id uuid) returns bigint
language plpgsql security definer set search_path='' as $fn$
declare d record;c record;v_left bigint;v_take bigint;v_total bigint:=0;
begin
 select * into d from public.monthly_dues where id=p_due_id;
 if not found or not public.coaching_billing_on(d.batch_id,d.bill_period) then return 0;end if;
 for c in select * from public.student_fee_credits where student_id=d.student_id and batch_id=d.batch_id and remaining_minor>0 and source_period<d.bill_period
  order by source_period,created_at for update loop
  v_left:=public.coaching_due_outstanding(d.id);
  exit when v_left is null or v_left<=0;
  v_take:=least(v_left,c.remaining_minor);
  perform public.coaching_waive_due(d.id,v_take,'Credit from '||c.source_period||' (billing off) carried to '||d.bill_period,pg_catalog.md5('credit:'||c.id::text||':'||d.id::text)::uuid);
  update public.student_fee_credits set remaining_minor=remaining_minor-v_take where id=c.id;
  insert into public.student_fee_credit_uses(credit_id,due_id,amount_minor) values(c.id,d.id,v_take);
  v_total:=v_total+v_take;
 end loop;
 return v_total;
end;$fn$;
revoke all on function public.coaching__apply_fee_credits(uuid) from public,anon,authenticated;

-- New bills: an OFF month cannot be billed; open credits are applied right away.
create or replace function public.coaching_due_billing_guard() returns trigger language plpgsql security definer set search_path='' as $fn$
begin
 if not public.coaching_billing_on(new.batch_id,new.bill_period) then raise exception 'MONTH_BILLING_OFF';end if;
 return new;
end;$fn$;
revoke all on function public.coaching_due_billing_guard() from public,anon,authenticated;
drop trigger if exists due_billing_guard on public.monthly_dues;
create trigger due_billing_guard before insert on public.monthly_dues for each row execute function public.coaching_due_billing_guard();

create or replace function public.coaching_due_apply_credits() returns trigger language plpgsql security definer set search_path='' as $fn$
begin
 if exists(select 1 from public.student_fee_credits c where c.student_id=new.student_id and c.batch_id=new.batch_id and c.remaining_minor>0) then
  perform public.coaching__apply_fee_credits(new.id);
 end if;
 return null;
end;$fn$;
revoke all on function public.coaching_due_apply_credits() from public,anon,authenticated;
drop trigger if exists due_apply_credits on public.monthly_dues;
create trigger due_apply_credits after insert on public.monthly_dues for each row execute function public.coaching_due_apply_credits();

-- Staff: switch one month of a batch ON or OFF.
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
  -- A month already settled as OFF keeps its waivers and credits; it cannot simply be switched back on.
  if exists(select 1 from public.student_fee_credits where batch_id=p_batch_id and source_period=p_period)
   or exists(select 1 from public.payment_adjustments x join public.monthly_dues md on md.id=x.due_id where md.batch_id=p_batch_id and md.bill_period=p_period and x.kind='waiver' and x.reason like 'Monthly fee '||p_period||' off: billing off%')
  then raise exception 'MONTH_ALREADY_SETTLED';end if;
  insert into public.batch_billing_months(batch_id,period,billing,reason,updated_by) values(p_batch_id,p_period,true,pg_catalog.btrim(coalesce(p_reason,'')),a)
   on conflict(batch_id,period) do update set billing=true,reason=excluded.reason,updated_by=a,updated_at=pg_catalog.now();
 else
  insert into public.batch_billing_months(batch_id,period,billing,reason,updated_by) values(p_batch_id,p_period,false,pg_catalog.btrim(p_reason),a)
   on conflict(batch_id,period) do update set billing=false,reason=excluded.reason,updated_by=a,updated_at=pg_catalog.now();
  for d in select md.id,md.student_id,md.amount_minor,coalesce(x.tuition_minor,md.amount_minor-coalesce(x.admission_minor,0)) tuition,coalesce(x.admission_minor,0) admission
   from public.monthly_dues md left join public.student_due_breakdowns x on x.due_id=md.id where md.batch_id=p_batch_id and md.bill_period=p_period order by md.id loop
   v_bills:=v_bills+1;
   -- Tuition still charged after earlier month-fee reductions.
   v_tuition:=greatest(0,d.tuition-coalesce((select sum(w.amount_minor) from public.payment_adjustments w where w.due_id=d.id and w.kind='waiver' and w.reason like 'Monthly fee %'),0));
   select coalesce(sum(case when kind='waiver' then amount_minor else 0 end),0) into v_waived from public.payment_adjustments where due_id=d.id;
   v_left:=coalesce(public.coaching_due_outstanding(d.id),0);
   v_paid:=greatest(0,d.amount_minor-v_waived-v_left);
   -- Money received pays the admission part first, then tuition.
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
    -- Carry to the next billed month at once when that bill already exists.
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

-- Staff: a batch's billing calendar for one year, plus the next billed month from today.
create or replace function public.coaching_billing_months(p_batch_id uuid,p_year integer) returns jsonb
language plpgsql stable security definer set search_path='' as $fn$
declare b record;v_start text;v_now text:=pg_catalog.to_char(pg_catalog.timezone('Asia/Dhaka',pg_catalog.now()),'YYYY-MM');v_next text;i integer;p text;
begin
 if (select auth.uid()) is null or not public.current_user_is_teacher() then raise exception 'FORBIDDEN';end if;
 if p_batch_id is null or p_year is null or p_year not between 2000 and 2100 then raise exception 'INVALID_INPUT';end if;
 select * into b from public.batches where id=p_batch_id;
 if not found then raise exception 'BATCH_NOT_FOUND';end if;
 v_start:=coalesce(pg_catalog.to_char(b.starts_on,'YYYY-MM'),(select min(effective_from) from public.batch_fee_rules where batch_id=p_batch_id),pg_catalog.to_char(b.created_at,'YYYY-MM'));
 p:=greatest(v_now,v_start);
 for i in 0..36 loop
  if public.coaching_billing_on(p_batch_id,p) then v_next:=p;exit;end if;
  p:=pg_catalog.to_char((p||'-01')::date+pg_catalog.make_interval(months=>1),'YYYY-MM');
 end loop;
 return pg_catalog.jsonb_build_object('batchId',p_batch_id,'year',p_year,'startPeriod',v_start,'currentPeriod',v_now,'nextBillingPeriod',v_next,
  'months',(select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('period',m.period,'billing',public.coaching_billing_on(p_batch_id,m.period),
    'reason',coalesce((select r.reason from public.batch_billing_months r where r.batch_id=p_batch_id and r.period=m.period),''),
    'billed',exists(select 1 from public.fee_plans f where f.batch_id=p_batch_id and f.bill_period=m.period),
    'bills',(select count(*) from public.monthly_dues md where md.batch_id=p_batch_id and md.bill_period=m.period),
    'beforeStart',m.period<v_start,
    'creditMinor',coalesce((select sum(c.amount_minor) from public.student_fee_credits c where c.batch_id=p_batch_id and c.source_period=m.period),0)::text) order by m.period)
   from (select p_year::text||'-'||pg_catalog.lpad(g::text,2,'0') as period from pg_catalog.generate_series(1,12) g) m));
end;$fn$;
revoke all on function public.coaching_billing_months(uuid,integer) from public,anon,authenticated;
grant execute on function public.coaching_billing_months(uuid,integer) to authenticated;

commit;
notify pgrst,'reload schema';
