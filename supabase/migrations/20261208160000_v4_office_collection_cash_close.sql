-- V4 U09 quick collection counter, A10 combined multi-due payment, U10 payment verification inbox, U13 daily cash closing.
-- Additive. Reuses the existing ledger (monthly_dues, payments, payment_adjustments, office_expenses, receipts): no second ledger.
-- RLS on, no client table grants; SECURITY DEFINER functions re-check the teacher role and active account.

------------------------------------------------------------------------------------------------------
-- Combined payments: one counter interaction posts one payments row per due, all in one transaction.
-- A group shares one method + reference, so the duplicate-reference guard allows rows of the same group.
------------------------------------------------------------------------------------------------------
create table public.payment_groups(
 id uuid primary key default gen_random_uuid(),
 student_id uuid not null references public.profiles(id) on delete restrict,
 total_minor bigint not null check(total_minor between 1 and 100000000000),
 method text not null check(method in ('cash','bank','mobile_banking')),
 reference text not null default '' check(char_length(reference)<=120),
 note text not null default '' check(char_length(note)<=300),
 operation_id uuid not null unique,
 created_by uuid not null references public.profiles(id) on delete restrict,
 created_at timestamptz not null default now()
);
create index payment_groups_student on public.payment_groups(student_id,created_at desc);
create index payment_groups_creator on public.payment_groups(created_by);
alter table public.payment_groups enable row level security;
revoke all on public.payment_groups from public,anon,authenticated;

alter table public.payments add column payment_group_id uuid references public.payment_groups(id) on delete restrict;
create index payments_group_idx on public.payments(payment_group_id) where payment_group_id is not null;
create index payments_created_method_idx on public.payments(created_at,method);

create or replace function public.coaching_guard_payment_reference() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if btrim(new.reference)<>'' then
  perform pg_advisory_xact_lock(hashtext('verified.payment.reference'),hashtext(new.method||lower(btrim(new.reference))));
  if exists(select 1 from public.payments where method=new.method and lower(btrim(reference))=lower(btrim(new.reference))
            and (new.payment_group_id is null or payment_group_id is distinct from new.payment_group_id)) then raise exception 'PAYMENT_REFERENCE_EXISTS';end if;
 end if;return new;
end;$$;
revoke all on function public.coaching_guard_payment_reference() from public,anon,authenticated;

-- Outstanding for one due, same formula as coaching_post_payment / coaching_student_outstanding.
create function public.coaching_due_outstanding(p_due_id uuid) returns bigint language sql stable security definer set search_path='' as $fn$
 select (d.amount_minor
  -coalesce((select sum(p.amount_minor) from public.payments p where p.due_id=d.id),0)
  -coalesce((select sum(case when x.kind='refund' then -x.amount_minor else x.amount_minor end) from public.payment_adjustments x where x.due_id=d.id),0))::bigint
 from public.monthly_dues d where d.id=p_due_id;
$fn$;
revoke all on function public.coaching_due_outstanding(uuid) from public,anon,authenticated;

------------------------------------------------------------------------------------------------------
-- Counter reads
------------------------------------------------------------------------------------------------------
create function public.coaching_collection_search(p_q text) returns jsonb language plpgsql stable security definer set search_path='' as $fn$
declare v_q text:=pg_catalog.btrim(coalesce(p_q,''));v_like text;
begin
 if (select auth.uid()) is null or not public.current_user_is_teacher() or not public.coaching_current_user_is_active() then raise exception 'FORBIDDEN';end if;
 if char_length(v_q)>100 or v_q ~ '[[:cntrl:]]' then raise exception 'INVALID_FILTER';end if;
 if char_length(v_q)<2 then return '[]'::jsonb;end if;
 v_like:='%'||replace(replace(replace(lower(v_q),'\','\\'),'%','\%'),'_','\_')||'%';
 return coalesce((select pg_catalog.jsonb_agg(r order by r->>'name') from (
  select pg_catalog.jsonb_build_object('studentId',p.id,'name',p.full_name,'studentNumber',coalesce(ad.admission_roll,''),'className',coalesce(sd.class_name,''),
   'accountStatus',p.account_status,
   'outstandingMinor',coalesce((select sum(greatest(0,public.coaching_due_outstanding(d.id))) from public.monthly_dues d where d.student_id=p.id),0)::bigint::text,
   'pendingClaims',(select count(*) from public.student_payment_claims c where c.student_id=p.id and c.status='pending')) r
  from public.profiles p left join public.student_admission_details ad on ad.student_id=p.id left join public.student_details sd on sd.student_id=p.id
  left join public.student_guardians g on g.student_id=p.id
  where p.role='student' and (lower(p.full_name) like v_like escape '\' or lower(coalesce(ad.admission_roll,'')) like v_like escape '\'
   or (char_length(regexp_replace(v_q,'[^0-9]','','g'))>=5 and (regexp_replace(coalesce(sd.phone,''),'[^0-9]','','g') like '%'||regexp_replace(v_q,'[^0-9]','','g')||'%'
      or regexp_replace(coalesce(g.mobile,''),'[^0-9]','','g') like '%'||regexp_replace(v_q,'[^0-9]','','g')||'%')))
  order by p.full_name limit 20) s),'[]'::jsonb);
end;$fn$;
revoke all on function public.coaching_collection_search(text) from public,anon,authenticated;
grant execute on function public.coaching_collection_search(text) to authenticated;

create function public.coaching_collection_student(p_student_id uuid) returns jsonb language plpgsql stable security definer set search_path='' as $fn$
declare s record;v_today text:=pg_catalog.to_char(public.coaching_dhaka_now(),'YYYY-MM');
begin
 if (select auth.uid()) is null or not public.current_user_is_teacher() or not public.coaching_current_user_is_active() then raise exception 'FORBIDDEN';end if;
 select p.id,p.full_name,p.account_status,coalesce(ad.admission_roll,'') roll,coalesce(sd.class_name,'') class_name into s
  from public.profiles p left join public.student_admission_details ad on ad.student_id=p.id left join public.student_details sd on sd.student_id=p.id
  where p.id=p_student_id and p.role='student';
 if not found then raise exception 'STUDENT_NOT_FOUND';end if;
 return pg_catalog.jsonb_build_object('studentId',s.id,'name',s.full_name,'studentNumber',s.roll,'className',s.class_name,'accountStatus',s.account_status,
  'dues',coalesce((select pg_catalog.jsonb_agg(x order by x->>'billPeriod',x->>'batchName') from (
    select pg_catalog.jsonb_build_object('dueId',d.id,'batchId',d.batch_id,'batchName',b.name,'billPeriod',pg_catalog.btrim(d.bill_period),'label',f.label,'dueOn',f.due_on,
     'amountMinor',d.amount_minor::text,'outstandingMinor',o.v::text,'paidMinor',coalesce((select sum(p.amount_minor) from public.payments p where p.due_id=d.id),0)::text,
     'pendingClaimMinor',coalesce((select sum(c.amount_minor) from public.student_payment_claims c where c.due_id=d.id and c.status='pending'),0)::text,
     'batchArchived',b.is_archived,
     'state',case when o.v<=0 then 'paid' when o.v<d.amount_minor and (f.due_on<public.coaching_dhaka_now()::date or pg_catalog.btrim(d.bill_period)<v_today) then 'partial-overdue'
      when o.v<d.amount_minor then 'partial' when f.due_on<public.coaching_dhaka_now()::date or pg_catalog.btrim(d.bill_period)<v_today then 'overdue' else 'unpaid' end) x
    from public.monthly_dues d join public.batches b on b.id=d.batch_id join public.fee_plans f on f.id=d.fee_plan_id
    cross join lateral (select public.coaching_due_outstanding(d.id) v) o
    where d.student_id=s.id and o.v>0) y),'[]'::jsonb),
  'recent',coalesce((select pg_catalog.jsonb_agg(z order by z->>'createdAt' desc) from (
    select pg_catalog.jsonb_build_object('paymentId',p.id,'groupId',p.payment_group_id,'amountMinor',p.amount_minor::text,'method',p.method,'reference',p.reference,'createdAt',p.created_at,
     'batchName',b.name,'billPeriod',pg_catalog.btrim(d.bill_period)) z
    from public.payments p join public.monthly_dues d on d.id=p.due_id join public.batches b on b.id=d.batch_id where p.student_id=s.id order by p.created_at desc limit 8) w),'[]'::jsonb));
end;$fn$;
revoke all on function public.coaching_collection_student(uuid) from public,anon,authenticated;
grant execute on function public.coaching_collection_student(uuid) to authenticated;

------------------------------------------------------------------------------------------------------
-- Combined payment command. All-or-nothing: any invalid allocation raises and nothing is posted.
------------------------------------------------------------------------------------------------------
create function public.coaching_collect_payment(p_student_id uuid,p_allocations jsonb,p_total_minor bigint,p_method text,p_reference text,p_note text,p_operation_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $fn$
declare a uuid:=(select auth.uid());prior record;payload jsonb;result jsonb;v_ref text:=pg_catalog.btrim(coalesce(p_reference,''));v_note text:=pg_catalog.btrim(coalesce(p_note,''));
 v_item jsonb;v_due record;v_amount bigint;v_sum bigint:=0;v_left bigint;v_gid uuid;v_pid uuid;v_op uuid;v_idx integer:=0;v_rows jsonb:='[]'::jsonb;v_seen uuid[]:='{}';
begin
 if a is null or not public.current_user_is_teacher() or not public.coaching_current_user_is_active() then raise exception 'FORBIDDEN';end if;
 if p_operation_id is null or p_student_id is null or p_total_minor is null or p_total_minor not between 1 and 100000000000
   or p_method is null or p_method not in ('cash','bank','mobile_banking') or char_length(v_ref)>120 or v_ref ~ '[[:cntrl:]]' or char_length(v_note)>300 or v_note ~ '[[:cntrl:]]'
   or (p_method<>'cash' and char_length(v_ref)<3)
   or pg_catalog.jsonb_typeof(p_allocations)<>'array' or pg_catalog.jsonb_array_length(p_allocations) not between 1 and 24 then raise exception 'INVALID_PAYMENT';end if;
 payload:=pg_catalog.jsonb_build_object('studentId',p_student_id,'allocations',p_allocations,'totalMinor',p_total_minor,'method',p_method,'reference',v_ref,'note',v_note);
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(a::text),pg_catalog.hashtext(p_operation_id::text));
 select m.operation_type,m.payload,m.result into prior from public.coaching_mutation_receipts m where m.actor_id=a and m.operation_id=p_operation_id for update;
 if found then if prior.operation_type<>'finance.collection' or prior.payload<>payload then raise exception 'IDEMPOTENCY_CONFLICT';end if;return prior.result;end if;
 if not exists(select 1 from public.profiles where id=p_student_id and role='student') then raise exception 'STUDENT_NOT_FOUND';end if;
 -- Validate shape and the total before touching any row.
 for v_item in select * from pg_catalog.jsonb_array_elements(p_allocations) loop
  if pg_catalog.jsonb_typeof(v_item)<>'object' or (select pg_catalog.array_agg(k order by k) from pg_catalog.jsonb_object_keys(v_item) k) is distinct from array['amountMinor','dueId']
    or pg_catalog.jsonb_typeof(v_item->'amountMinor')<>'number' or (v_item->>'dueId') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then raise exception 'INVALID_PAYMENT';end if;
  v_amount:=(v_item->>'amountMinor')::bigint;
  if v_amount not between 1 and 100000000000 or (v_item->>'dueId')::uuid=any(v_seen) then raise exception 'INVALID_PAYMENT';end if;
  v_seen:=v_seen||(v_item->>'dueId')::uuid;v_sum:=v_sum+v_amount;
 end loop;
 if v_sum<>p_total_minor then raise exception 'ALLOCATION_TOTAL_MISMATCH';end if;
 -- Lock batches then dues in a stable order (same order as coaching_post_payment: batch before due).
 perform 1 from public.batches b where b.id in (select d.batch_id from public.monthly_dues d where d.id=any(v_seen)) order by b.id for update;
 perform 1 from public.monthly_dues d where d.id=any(v_seen) order by d.id for update;
 for v_due in select d.id,d.student_id,b.is_archived from public.monthly_dues d join public.batches b on b.id=d.batch_id where d.id=any(v_seen) loop
  if v_due.student_id<>p_student_id then raise exception 'DUE_NOT_FOUND';end if;
  if v_due.is_archived then raise exception 'BATCH_UNAVAILABLE';end if;
 end loop;
 if (select count(*) from public.monthly_dues where id=any(v_seen))<>pg_catalog.cardinality(v_seen) then raise exception 'DUE_NOT_FOUND';end if;
 insert into public.payment_groups(student_id,total_minor,method,reference,note,operation_id,created_by) values(p_student_id,p_total_minor,p_method,v_ref,v_note,p_operation_id,a) returning id into v_gid;
 for v_item in select * from pg_catalog.jsonb_array_elements(p_allocations) loop
  v_idx:=v_idx+1;v_amount:=(v_item->>'amountMinor')::bigint;
  v_left:=public.coaching_due_outstanding((v_item->>'dueId')::uuid);
  if v_left<=0 or v_amount>v_left then raise exception 'PAYMENT_EXCEEDS_BALANCE';end if;
  v_op:=md5(p_operation_id::text||':collection:'||v_idx)::uuid;v_pid:=pg_catalog.gen_random_uuid();
  insert into public.financial_operations(operation_id,action,target_id,actor_id,response_data) values(v_op,'finance.payment.posted',(v_item->>'dueId')::uuid,a,null);
  insert into public.payments(id,due_id,student_id,amount_minor,method,reference,operation_id,created_by,payment_group_id)
   values(v_pid,(v_item->>'dueId')::uuid,p_student_id,v_amount,p_method,v_ref,v_op,a,v_gid);
  update public.financial_operations set response_data=pg_catalog.jsonb_build_object('id',v_pid,'dueId',v_item->>'dueId','groupId',v_gid,'amountMinor',v_amount) where operation_id=v_op;
  v_rows:=v_rows||pg_catalog.jsonb_build_object('paymentId',v_pid,'dueId',v_item->>'dueId','amountMinor',v_amount::text,'balanceAfterMinor',(v_left-v_amount)::text);
 end loop;
 result:=pg_catalog.jsonb_build_object('groupId',v_gid,'studentId',p_student_id,'totalMinor',p_total_minor::text,'method',p_method,'payments',v_rows);
 insert into public.audit_logs(actor_id,action,entity_id,details) values(a,'finance.collection.posted',p_student_id,payload||pg_catalog.jsonb_build_object('groupId',v_gid));
 insert into public.coaching_mutation_receipts(actor_id,operation_id,operation_type,payload,result) values(a,p_operation_id,'finance.collection',payload,result);
 return result;
end;$fn$;
revoke all on function public.coaching_collect_payment(uuid,jsonb,bigint,text,text,text,uuid) from public,anon,authenticated;
grant execute on function public.coaching_collect_payment(uuid,jsonb,bigint,text,text,text,uuid) to authenticated;

-- Combined receipt: issues (once) and returns the immutable per-payment receipts of a group.
create function public.coaching_payment_group_receipt(p_group_id uuid) returns jsonb language plpgsql security definer set search_path='' as $fn$
declare g record;v_items jsonb:='[]'::jsonb;v_pid uuid;
begin
 if (select auth.uid()) is null or not public.current_user_is_teacher() or not public.coaching_current_user_is_active() then raise exception 'FORBIDDEN';end if;
 select pg.*,pr.full_name,coalesce(ad.admission_roll,'') roll into g from public.payment_groups pg join public.profiles pr on pr.id=pg.student_id
  left join public.student_admission_details ad on ad.student_id=pg.student_id where pg.id=p_group_id;
 if not found then raise exception 'NOT_FOUND';end if;
 for v_pid in select id from public.payments where payment_group_id=g.id order by created_at,id loop
  v_items:=v_items||pg_catalog.jsonb_build_array(public.coaching_payment_receipt(v_pid,true)->'snapshot');
 end loop;
 return pg_catalog.jsonb_build_object('groupId',g.id,'studentId',g.student_id,'studentName',g.full_name,'studentNumber',g.roll,'totalMinor',g.total_minor::text,
  'method',g.method,'reference',g.reference,'note',g.note,'createdAt',g.created_at,'receipts',v_items);
end;$fn$;
revoke all on function public.coaching_payment_group_receipt(uuid) from public,anon,authenticated;
grant execute on function public.coaching_payment_group_receipt(uuid) to authenticated;

------------------------------------------------------------------------------------------------------
-- U10 verification inbox: every Student's payment claims in one list, with balance and duplicate hints.
-- Approve/reject reuses coaching_student_workflow_command('payment.review') and its ledger guards.
------------------------------------------------------------------------------------------------------
create function public.coaching_payment_claims_inbox(p_status text,p_method text,p_q text,p_limit integer,p_offset integer) returns jsonb
language plpgsql stable security definer set search_path='' as $fn$
declare v_q text:=lower(pg_catalog.btrim(coalesce(p_q,'')));v_like text;
begin
 if (select auth.uid()) is null or not public.current_user_is_teacher() or not public.coaching_current_user_is_active() then raise exception 'FORBIDDEN';end if;
 if coalesce(p_status,'') not in ('pending','verified','rejected') or coalesce(p_method,'') not in ('','cash','bank','mobile_banking') or char_length(v_q)>100 or v_q ~ '[[:cntrl:]]'
   or p_limit not between 1 and 50 or p_offset not between 0 and 100000 then raise exception 'INVALID_FILTER';end if;
 v_like:='%'||replace(replace(replace(v_q,'\','\\'),'%','\%'),'_','\_')||'%';
 return pg_catalog.jsonb_build_object(
  'counts',(select pg_catalog.jsonb_build_object('pending',count(*) filter(where status='pending'),'verified',count(*) filter(where status='verified'),'rejected',count(*) filter(where status='rejected')) from public.student_payment_claims),
  'items',coalesce((select pg_catalog.jsonb_agg(x order by rn) from (
   select row_number() over (order by case when p_status='pending' then c.created_at end asc, c.reviewed_at desc nulls last, c.id) rn,pg_catalog.jsonb_build_object('claimId',c.id,'studentId',c.student_id,'studentName',p.full_name,'studentNumber',coalesce(ad.admission_roll,''),'dueId',c.due_id,'batchName',b.name,'billPeriod',pg_catalog.btrim(d.bill_period),
    'label',f.label,'amountMinor',c.amount_minor::text,'method',c.method,'reference',c.reference,'paidOn',c.paid_on,'status',c.status,'submittedAt',c.created_at,
    'reviewReason',c.review_reason,'reviewedAt',c.reviewed_at,'reviewerName',coalesce(rv.full_name,''),
    'chargeMinor',d.amount_minor::text,'outstandingMinor',public.coaching_due_outstanding(d.id)::text,
    'otherPendingMinor',coalesce((select sum(o.amount_minor) from public.student_payment_claims o where o.due_id=c.due_id and o.status='pending' and o.id<>c.id),0)::text,
    'exceedsBalance',c.status='pending' and c.amount_minor>public.coaching_due_outstanding(d.id),
    'referenceInLedger',c.reference<>'' and exists(select 1 from public.payments q where q.method=c.method and lower(pg_catalog.btrim(q.reference))=lower(pg_catalog.btrim(c.reference)) and q.id is distinct from c.payment_id),
    'referenceOnOtherClaims',c.reference<>'' and exists(select 1 from public.student_payment_claims o where o.id<>c.id and o.method=c.method and lower(pg_catalog.btrim(o.reference))=lower(pg_catalog.btrim(c.reference)))) x
   from public.student_payment_claims c join public.profiles p on p.id=c.student_id join public.monthly_dues d on d.id=c.due_id join public.batches b on b.id=d.batch_id
   join public.fee_plans f on f.id=d.fee_plan_id left join public.student_admission_details ad on ad.student_id=c.student_id left join public.profiles rv on rv.id=c.reviewed_by
   where c.status=p_status and (p_method='' or c.method=p_method)
    and (v_q='' or lower(p.full_name) like v_like escape '\' or lower(coalesce(ad.admission_roll,'')) like v_like escape '\' or lower(c.reference) like v_like escape '\')
   order by case when p_status='pending' then c.created_at end asc, c.reviewed_at desc nulls last, c.id
   limit p_limit offset p_offset) y),'[]'::jsonb));
end;$fn$;
revoke all on function public.coaching_payment_claims_inbox(text,text,text,integer,integer) from public,anon,authenticated;
grant execute on function public.coaching_payment_claims_inbox(text,text,text,integer,integer) to authenticated;

------------------------------------------------------------------------------------------------------
-- U13 daily cash closing (Asia/Dhaka business date, by posting time). Cash and digital are separate.
-- Cash in: cash payments + reversals of cash expenses. Cash out: cash expenses + refunds of cash payments.
------------------------------------------------------------------------------------------------------
create table public.cash_closings(
 business_date date primary key check(business_date>=date '2020-01-01'),
 status text not null check(status in ('closed','reopened')),
 opening_minor bigint not null check(opening_minor between 0 and 100000000000),
 cash_in_minor bigint not null check(cash_in_minor>=0),
 cash_out_minor bigint not null check(cash_out_minor>=0),
 expected_minor bigint not null,
 counted_minor bigint not null check(counted_minor between 0 and 100000000000),
 discrepancy_minor bigint not null,
 digital_in_minor bigint not null check(digital_in_minor>=0),
 reason text not null default '' check(char_length(reason)<=500),
 revision integer not null default 1 check(revision>=1),
 closed_by uuid not null references public.profiles(id) on delete restrict,
 closed_at timestamptz not null default now(),
 check(expected_minor=opening_minor+cash_in_minor-cash_out_minor and discrepancy_minor=counted_minor-expected_minor)
);
create index cash_closings_closer on public.cash_closings(closed_by);
create table public.cash_closing_events(
 id uuid primary key default gen_random_uuid(),
 business_date date not null references public.cash_closings(business_date) on delete restrict,
 action text not null check(action in ('close','reopen')),
 snapshot jsonb not null check(pg_catalog.jsonb_typeof(snapshot)='object'),
 reason text not null default '' check(char_length(reason)<=500),
 actor_id uuid not null references public.profiles(id) on delete restrict,
 created_at timestamptz not null default now()
);
create index cash_closing_events_date on public.cash_closing_events(business_date,created_at);
create index cash_closing_events_actor on public.cash_closing_events(actor_id);
alter table public.cash_closings enable row level security;
alter table public.cash_closing_events enable row level security;
revoke all on public.cash_closings,public.cash_closing_events from public,anon,authenticated;
create function public.coaching_cash_closing_events_immutable() returns trigger language plpgsql set search_path='' as $$begin raise exception 'IMMUTABLE_RECORD';end;$$;
revoke all on function public.coaching_cash_closing_events_immutable() from public,anon,authenticated;
create trigger cash_closing_events_immutable before update or delete on public.cash_closing_events for each row execute function public.coaching_cash_closing_events_immutable();

-- Live figures for one business date (no authorization: internal helper, not granted to clients).
create function public.coaching_cash_figures(p_date date) returns jsonb language sql stable security definer set search_path='' as $fn$
 with bounds as (select (p_date::timestamp at time zone 'Asia/Dhaka') t0,((p_date+1)::timestamp at time zone 'Asia/Dhaka') t1),
 pay as (select p.method,sum(p.amount_minor) s,count(*) n from public.payments p,bounds where p.created_at>=t0 and p.created_at<t1 group by p.method),
 refund as (select p.method,sum(x.amount_minor) s,count(*) n from public.payment_adjustments x join public.payments p on p.id=x.payment_id,bounds
   where x.kind='refund' and x.created_at>=t0 and x.created_at<t1 group by p.method),
 expense as (select e.method,sum(e.amount_minor) s,count(*) n from public.office_expenses e,bounds where e.created_at>=t0 and e.created_at<t1 group by e.method),
 reversal as (select e.method,sum(e.amount_minor) s,count(*) n from public.office_expense_reversals r join public.office_expenses e on e.id=r.expense_id,bounds
   where r.created_at>=t0 and r.created_at<t1 group by e.method)
 select pg_catalog.jsonb_build_object(
  'cashPaymentsMinor',coalesce((select s from pay where method='cash'),0)::text,'cashPaymentCount',coalesce((select n from pay where method='cash'),0),
  'cashExpenseReversalsMinor',coalesce((select s from reversal where method='cash'),0)::text,
  'cashExpensesMinor',coalesce((select s from expense where method='cash'),0)::text,'cashExpenseCount',coalesce((select n from expense where method='cash'),0),
  'cashRefundsMinor',coalesce((select s from refund where method='cash'),0)::text,
  'cashInMinor',(coalesce((select s from pay where method='cash'),0)+coalesce((select s from reversal where method='cash'),0))::text,
  'cashOutMinor',(coalesce((select s from expense where method='cash'),0)+coalesce((select s from refund where method='cash'),0))::text,
  'bankInMinor',coalesce((select s from pay where method='bank'),0)::text,'mobileInMinor',coalesce((select s from pay where method='mobile_banking'),0)::text,
  'digitalInMinor',coalesce((select sum(s) from pay where method<>'cash'),0)::text,
  'digitalOutMinor',(coalesce((select sum(s) from expense where method<>'cash'),0)+coalesce((select sum(s) from refund where method<>'cash'),0))::text,
  'digitalCount',coalesce((select sum(n) from pay where method<>'cash'),0));
$fn$;
revoke all on function public.coaching_cash_figures(date) from public,anon,authenticated;

create function public.coaching_cash_day(p_date date) returns jsonb language plpgsql stable security definer set search_path='' as $fn$
declare v_today date:=public.coaching_dhaka_now()::date;c record;prev record;fig jsonb;v_open bigint;v_expected bigint;
begin
 if (select auth.uid()) is null or not public.current_user_is_teacher() or not public.coaching_current_user_is_active() then raise exception 'FORBIDDEN';end if;
 if p_date is null or p_date<date '2020-01-01' or p_date>v_today then raise exception 'INVALID_FILTER';end if;
 fig:=public.coaching_cash_figures(p_date);
 select * into c from public.cash_closings where business_date=p_date;
 select business_date,counted_minor into prev from public.cash_closings where business_date<p_date and status='closed' order by business_date desc limit 1;
 v_open:=coalesce(c.opening_minor,prev.counted_minor,0);
 v_expected:=v_open+(fig->>'cashInMinor')::bigint-(fig->>'cashOutMinor')::bigint;
 return pg_catalog.jsonb_build_object('businessDate',p_date,'today',v_today,'figures',fig,
  'suggestedOpeningMinor',coalesce(prev.counted_minor,0)::text,'openingSource',case when prev.business_date is null then 'none' else 'previous-close' end,'previousCloseDate',prev.business_date,
  'liveExpectedMinor',v_expected::text,
  'closing',case when c.business_date is null then null else pg_catalog.jsonb_build_object('status',c.status,'openingMinor',c.opening_minor::text,'cashInMinor',c.cash_in_minor::text,
    'cashOutMinor',c.cash_out_minor::text,'expectedMinor',c.expected_minor::text,'countedMinor',c.counted_minor::text,'discrepancyMinor',c.discrepancy_minor::text,
    'digitalInMinor',c.digital_in_minor::text,'reason',c.reason,'revision',c.revision,'closedAt',c.closed_at,'closedBy',(select full_name from public.profiles where id=c.closed_by),
    'changedSinceClose',c.status='closed' and (c.cash_in_minor<>(fig->>'cashInMinor')::bigint or c.cash_out_minor<>(fig->>'cashOutMinor')::bigint or c.digital_in_minor<>(fig->>'digitalInMinor')::bigint)) end,
  'events',coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('action',e.action,'reason',e.reason,'at',e.created_at,'by',pr.full_name,
    'countedMinor',e.snapshot->>'countedMinor','discrepancyMinor',e.snapshot->>'discrepancyMinor') order by e.created_at desc)
   from public.cash_closing_events e join public.profiles pr on pr.id=e.actor_id where e.business_date=p_date),'[]'::jsonb),
  'recentClosings',coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('businessDate',r.business_date,'status',r.status,'countedMinor',r.counted_minor::text,'discrepancyMinor',r.discrepancy_minor::text) order by r.business_date desc)
   from (select * from public.cash_closings order by business_date desc limit 7) r),'[]'::jsonb));
end;$fn$;
revoke all on function public.coaching_cash_day(date) from public,anon,authenticated;
grant execute on function public.coaching_cash_day(date) to authenticated;

create function public.coaching_cash_close_write(p_action text,p_date date,p_opening_minor bigint,p_counted_minor bigint,p_reason text,p_expected_revision integer,p_operation_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $fn$
declare a uuid:=(select auth.uid());prior record;payload jsonb;result jsonb;c record;prev record;fig jsonb;v_reason text:=pg_catalog.btrim(coalesce(p_reason,''));
 v_in bigint;v_out bigint;v_expected bigint;v_disc bigint;v_snap jsonb;v_today date:=public.coaching_dhaka_now()::date;
begin
 if a is null or not public.current_user_is_teacher() or not public.coaching_current_user_is_active() then raise exception 'FORBIDDEN';end if;
 if p_operation_id is null or p_action not in ('close','reopen') or p_date is null or p_date<date '2020-01-01' or p_date>v_today
   or char_length(v_reason)>500 or v_reason ~ '[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]' or p_expected_revision is null or p_expected_revision<0 then raise exception 'INVALID_INPUT';end if;
 payload:=pg_catalog.jsonb_build_object('action',p_action,'date',p_date,'openingMinor',p_opening_minor,'countedMinor',p_counted_minor,'reason',v_reason,'expectedRevision',p_expected_revision);
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(a::text),pg_catalog.hashtext(p_operation_id::text));
 select m.operation_type,m.payload,m.result into prior from public.coaching_mutation_receipts m where m.actor_id=a and m.operation_id=p_operation_id for update;
 if found then if prior.operation_type<>'finance.cash.close' or prior.payload<>payload then raise exception 'IDEMPOTENCY_CONFLICT';end if;return prior.result;end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('cash.closing'),pg_catalog.hashtext(p_date::text));
 select * into c from public.cash_closings where business_date=p_date for update;
 if coalesce(c.revision,0)<>p_expected_revision then raise exception 'REVISION_CONFLICT';end if;
 if p_action='close' then
  if c.status='closed' then raise exception 'CASH_DAY_CLOSED';end if;
  if p_opening_minor is null or p_opening_minor not between 0 and 100000000000 or p_counted_minor is null or p_counted_minor not between 0 and 100000000000 then raise exception 'INVALID_INPUT';end if;
  fig:=public.coaching_cash_figures(p_date);v_in:=(fig->>'cashInMinor')::bigint;v_out:=(fig->>'cashOutMinor')::bigint;
  v_expected:=p_opening_minor+v_in-v_out;v_disc:=p_counted_minor-v_expected;
  select counted_minor into prev from public.cash_closings where business_date<p_date and status='closed' order by business_date desc limit 1;
  -- A shortage/excess, or an opening that differs from the previous counted close, must be explained.
  if (v_disc<>0 or (prev.counted_minor is not null and prev.counted_minor<>p_opening_minor)) and char_length(v_reason)<5 then raise exception 'CASH_REASON_REQUIRED';end if;
  insert into public.cash_closings(business_date,status,opening_minor,cash_in_minor,cash_out_minor,expected_minor,counted_minor,discrepancy_minor,digital_in_minor,reason,revision,closed_by,closed_at)
   values(p_date,'closed',p_opening_minor,v_in,v_out,v_expected,p_counted_minor,v_disc,(fig->>'digitalInMinor')::bigint,v_reason,1,a,pg_catalog.now())
   on conflict(business_date) do update set status='closed',opening_minor=excluded.opening_minor,cash_in_minor=excluded.cash_in_minor,cash_out_minor=excluded.cash_out_minor,
    expected_minor=excluded.expected_minor,counted_minor=excluded.counted_minor,discrepancy_minor=excluded.discrepancy_minor,digital_in_minor=excluded.digital_in_minor,
    reason=excluded.reason,revision=public.cash_closings.revision+1,closed_by=a,closed_at=pg_catalog.now();
  v_snap:=fig||pg_catalog.jsonb_build_object('openingMinor',p_opening_minor::text,'expectedMinor',v_expected::text,'countedMinor',p_counted_minor::text,'discrepancyMinor',v_disc::text);
 else
  if c.business_date is null or c.status<>'closed' then raise exception 'CASH_DAY_NOT_CLOSED';end if;
  if char_length(v_reason)<5 then raise exception 'CASH_REASON_REQUIRED';end if;
  update public.cash_closings set status='reopened',revision=revision+1 where business_date=p_date;
  v_snap:=pg_catalog.jsonb_build_object('countedMinor',c.counted_minor::text,'discrepancyMinor',c.discrepancy_minor::text,'expectedMinor',c.expected_minor::text);
 end if;
 insert into public.cash_closing_events(business_date,action,snapshot,reason,actor_id) values(p_date,p_action,v_snap,v_reason,a);
 select pg_catalog.jsonb_build_object('businessDate',business_date,'status',status,'revision',revision,'discrepancyMinor',discrepancy_minor::text) into result from public.cash_closings where business_date=p_date;
 insert into public.audit_logs(actor_id,action,entity_id,details) values(a,'finance.cash.'||p_action,a,payload||pg_catalog.jsonb_build_object('snapshot',v_snap));
 insert into public.coaching_mutation_receipts(actor_id,operation_id,operation_type,payload,result) values(a,p_operation_id,'finance.cash.close',payload,result);
 return result;
end;$fn$;
revoke all on function public.coaching_cash_close_write(text,date,bigint,bigint,text,integer,uuid) from public,anon,authenticated;
grant execute on function public.coaching_cash_close_write(text,date,bigint,bigint,text,integer,uuid) to authenticated;
