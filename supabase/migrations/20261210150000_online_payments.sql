-- Online payment (SSLCommerz) for a Student's own due. The office keeps recording cash as before.
-- Flow: Student starts → server opens the SSLCommerz page → SSLCommerz calls our IPN → the server re-validates the
-- transaction with SSLCommerz (server to server) → coaching_online_payment_complete records ONE ledger payment.
-- Nothing is trusted from the browser; amount and transaction id must match the started row. Idempotent.
create table public.online_payments(
 id uuid primary key default gen_random_uuid(),
 tran_id text not null unique check(tran_id ~ '^BM[0-9A-Z]{10,30}$'),
 student_id uuid not null references public.profiles(id) on delete restrict,
 due_id uuid not null references public.monthly_dues(id) on delete restrict,
 amount_minor bigint not null check(amount_minor between 1000 and 100000000000),
 status text not null default 'initiated' check(status in ('initiated','paid','failed','cancelled','review')),
 gateway text not null default 'sslcommerz' check(gateway='sslcommerz'),
 val_id text not null default '' check(char_length(val_id)<=100),
 bank_tran_id text not null default '' check(char_length(bank_tran_id)<=100),
 card_type text not null default '' check(char_length(card_type)<=60),
 payment_id uuid references public.payments(id) on delete restrict,
 note text not null default '' check(char_length(note)<=300),
 created_at timestamptz not null default now(),
 completed_at timestamptz
);
create index online_payments_student on public.online_payments(student_id,created_at desc);
create index online_payments_due on public.online_payments(due_id);
create index online_payments_payment on public.online_payments(payment_id) where payment_id is not null;
alter table public.online_payments enable row level security;
revoke all on public.online_payments from public,anon,authenticated;

-- Student: own dues that still have something to pay.
create or replace function public.coaching_my_payable_dues() returns jsonb language plpgsql stable security definer set search_path='' as $fn$
declare a uuid:=(select auth.uid());
begin
 if a is null or not exists(select 1 from public.profiles where id=a and role='student' and account_status='active') then raise exception 'FORBIDDEN';end if;
 return pg_catalog.jsonb_build_object('dues',coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('dueId',d.id,'period',d.bill_period,'batch',b.name,'label',f.label,'dueOn',f.due_on,
   'outstandingMinor',public.coaching_due_outstanding(d.id)::text,'overdue',f.due_on<(public.coaching_dhaka_now())::date) order by f.due_on,b.name)
  from public.monthly_dues d join public.fee_plans f on f.id=d.fee_plan_id join public.batches b on b.id=d.batch_id
  where d.student_id=a and public.coaching_due_outstanding(d.id)>0),'[]'::jsonb),
  'recent',coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('tranId',o.tran_id,'amountMinor',o.amount_minor::text,'status',o.status,'at',o.created_at) order by o.created_at desc)
  from (select * from public.online_payments where student_id=a order by created_at desc limit 5) o),'[]'::jsonb));
end;$fn$;
revoke all on function public.coaching_my_payable_dues() from public,anon,authenticated;
grant execute on function public.coaching_my_payable_dues() to authenticated;

-- Student: start an online payment for one of their dues (amount ≤ outstanding, at least ৳10).
create or replace function public.coaching_online_payment_start(p_due_id uuid,p_amount_minor bigint) returns jsonb language plpgsql security definer set search_path='' as $fn$
declare a uuid:=(select auth.uid());d record;v_left bigint;v_tran text;p record;
begin
 if a is null or not exists(select 1 from public.profiles where id=a and role='student' and account_status='active') then raise exception 'FORBIDDEN';end if;
 select md.id,md.student_id,b.name batch,b.is_archived,f.label into d from public.monthly_dues md join public.batches b on b.id=md.batch_id join public.fee_plans f on f.id=md.fee_plan_id where md.id=p_due_id;
 if not found or d.student_id<>a then raise exception 'DUE_NOT_FOUND';end if;
 if d.is_archived then raise exception 'BATCH_UNAVAILABLE';end if;
 v_left:=public.coaching_due_outstanding(p_due_id);
 if p_amount_minor is null or p_amount_minor<1000 or p_amount_minor>v_left then raise exception 'PAYMENT_EXCEEDS_BALANCE';end if;
 if (select count(*) from public.online_payments where student_id=a and created_at>pg_catalog.now()-interval '10 minutes')>=5 then raise exception 'TOO_MANY_ATTEMPTS';end if;
 v_tran:='BM'||pg_catalog.to_char(pg_catalog.now() at time zone 'UTC','YYMMDDHH24MISS')||pg_catalog.upper(pg_catalog.substr(pg_catalog.md5(pg_catalog.gen_random_uuid()::text),1,8));
 insert into public.online_payments(tran_id,student_id,due_id,amount_minor) values(v_tran,a,p_due_id,p_amount_minor);
 select pr.full_name,coalesce(sd.phone,'') phone,coalesce(g.mobile,'') gm,coalesce(fp.contact_email,'') email,coalesce(sd.present_address,'') addr into p
  from public.profiles pr left join public.student_details sd on sd.student_id=pr.id left join public.student_guardians g on g.student_id=pr.id left join public.student_form_profiles fp on fp.student_id=pr.id where pr.id=a;
 return pg_catalog.jsonb_build_object('tranId',v_tran,'amountMinor',p_amount_minor::text,'name',p.full_name,'phone',coalesce(nullif(p.phone,''),p.gm),'email',p.email,'address',p.addr,'product',d.label||' · '||d.batch);
end;$fn$;
revoke all on function public.coaching_online_payment_start(uuid,bigint) from public,anon,authenticated;
grant execute on function public.coaching_online_payment_start(uuid,bigint) to authenticated;

-- Server (service role) after validating with SSLCommerz: record the payment once.
create or replace function public.coaching_online_payment_complete(p_tran_id text,p_valid boolean,p_amount_minor bigint,p_val_id text,p_bank_tran_id text,p_card_type text) returns jsonb
language plpgsql security definer set search_path='' as $fn$
declare o record;v_left bigint;v_op uuid;v_gid uuid;v_pid uuid;v_method text;v_ref text;
begin
 if (select auth.jwt()->>'role') is distinct from 'service_role' then raise exception 'FORBIDDEN';end if;
 select * into o from public.online_payments where tran_id=p_tran_id for update;
 if not found then raise exception 'NOT_FOUND';end if;
 if o.status in ('paid','review') then return pg_catalog.jsonb_build_object('status',o.status,'paymentId',o.payment_id,'studentId',o.student_id);end if;
 if not coalesce(p_valid,false) then
  update public.online_payments set status=case when o.status='initiated' then 'failed' else status end,val_id=left(coalesce(p_val_id,''),100),completed_at=pg_catalog.now() where id=o.id;
  return pg_catalog.jsonb_build_object('status','failed','studentId',o.student_id);end if;
 if p_amount_minor is distinct from o.amount_minor then
  update public.online_payments set status='review',note='Amount from gateway differs from the started amount',val_id=left(coalesce(p_val_id,''),100),bank_tran_id=left(coalesce(p_bank_tran_id,''),100),completed_at=pg_catalog.now() where id=o.id;
  return pg_catalog.jsonb_build_object('status','review','studentId',o.student_id);end if;
 perform 1 from public.batches b join public.monthly_dues d on d.batch_id=b.id where d.id=o.due_id for update of b;
 perform 1 from public.monthly_dues where id=o.due_id for update;
 v_left:=public.coaching_due_outstanding(o.due_id);
 if v_left<o.amount_minor then
  -- Money arrived but the due was settled meanwhile (e.g. cash): keep it for the office to refund or move.
  update public.online_payments set status='review',note='Due already settled when the online payment arrived',val_id=left(coalesce(p_val_id,''),100),bank_tran_id=left(coalesce(p_bank_tran_id,''),100),card_type=left(coalesce(p_card_type,''),60),completed_at=pg_catalog.now() where id=o.id;
  return pg_catalog.jsonb_build_object('status','review','studentId',o.student_id);end if;
 v_method:=case when coalesce(p_card_type,'') ~* '(bkash|nagad|rocket|upay|tap|mobile)' then 'mobile_banking' else 'bank' end;
 v_ref:=left('SSLCOMMERZ '||coalesce(nullif(p_bank_tran_id,''),o.tran_id),120);
 v_op:=pg_catalog.md5(o.tran_id||':online')::uuid;v_pid:=pg_catalog.gen_random_uuid();
 insert into public.payment_groups(student_id,total_minor,method,reference,note,operation_id,created_by) values(o.student_id,o.amount_minor,v_method,v_ref,'Online payment '||o.tran_id,v_op,o.student_id) returning id into v_gid;
 insert into public.financial_operations(operation_id,action,target_id,actor_id,response_data) values(pg_catalog.md5(o.tran_id||':online:1')::uuid,'finance.payment.online',o.due_id,o.student_id,null);
 insert into public.payments(id,due_id,student_id,amount_minor,method,reference,operation_id,created_by,payment_group_id)
  values(v_pid,o.due_id,o.student_id,o.amount_minor,v_method,v_ref,pg_catalog.md5(o.tran_id||':online:1')::uuid,o.student_id,v_gid);
 update public.financial_operations set response_data=pg_catalog.jsonb_build_object('id',v_pid,'dueId',o.due_id,'groupId',v_gid,'amountMinor',o.amount_minor,'tranId',o.tran_id) where operation_id=pg_catalog.md5(o.tran_id||':online:1')::uuid;
 update public.online_payments set status='paid',payment_id=v_pid,val_id=left(coalesce(p_val_id,''),100),bank_tran_id=left(coalesce(p_bank_tran_id,''),100),card_type=left(coalesce(p_card_type,''),60),completed_at=pg_catalog.now() where id=o.id;
 insert into public.audit_logs(actor_id,action,entity_id,details) values(o.student_id,'finance.payment.online',o.due_id,pg_catalog.jsonb_build_object('tranId',o.tran_id,'amountMinor',o.amount_minor,'paymentId',v_pid));
 return pg_catalog.jsonb_build_object('status','paid','paymentId',v_pid,'studentId',o.student_id);
end;$fn$;
revoke all on function public.coaching_online_payment_complete(text,boolean,bigint,text,text,text) from public,anon,authenticated;
grant execute on function public.coaching_online_payment_complete(text,boolean,bigint,text,text,text) to service_role;
grant execute on function public.coaching_due_outstanding(uuid) to service_role;

-- Staff: online payments that need a look (amount mismatch or due already settled) and recent activity.
create or replace function public.coaching_online_payments_read() returns jsonb language plpgsql stable security definer set search_path='' as $fn$
begin
 if (select auth.uid()) is null or not public.current_user_is_teacher() then raise exception 'FORBIDDEN';end if;
 return pg_catalog.jsonb_build_object('items',coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('tranId',o.tran_id,'student',p.full_name,'amountMinor',o.amount_minor::text,'status',o.status,'note',o.note,
   'bankTranId',o.bank_tran_id,'cardType',o.card_type,'at',o.created_at) order by o.created_at desc)
  from (select * from public.online_payments order by created_at desc limit 100) o join public.profiles p on p.id=o.student_id),'[]'::jsonb));
end;$fn$;
revoke all on function public.coaching_online_payments_read() from public,anon,authenticated;
grant execute on function public.coaching_online_payments_read() to authenticated;
