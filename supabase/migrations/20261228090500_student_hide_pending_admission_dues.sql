-- Owner 2026-12-24: a Student does not see the fees of a batch whose admission is still pending (not yet confirmed).
-- Display only, and only on the Student's own pages: the "My dues" list (pay online) and the overdue alert on Home.
-- The charges themselves are not changed or deleted; staff pages, receipts, billing and SMS alerts are unchanged.
-- Replaces two Student-only read functions and adds one helper. No row is changed.
-- Undo: re-create coaching_my_payable_dues from 20261210150000_online_payments.sql and coaching_my_alerts from
-- 20261210120000_student_alerts.sql (or its latest version), then drop coaching__due_confirmed.
begin;

-- A due belongs to a confirmed admission unless the Student's only enrolment in that batch is still pending.
create or replace function public.coaching__due_confirmed(p_due_id uuid) returns boolean
language sql stable security definer set search_path='' as $fn$
 select not exists(select 1 from public.monthly_dues d join public.enrollments e on e.student_id=d.student_id and e.batch_id=d.batch_id
   where d.id=p_due_id and e.status='pending')
  or exists(select 1 from public.monthly_dues d join public.enrollments e on e.student_id=d.student_id and e.batch_id=d.batch_id
   where d.id=p_due_id and e.status not in ('pending','rejected','cancelled')) $fn$;
revoke all on function public.coaching__due_confirmed(uuid) from public,anon,authenticated;

create or replace function public.coaching_my_payable_dues() returns jsonb language plpgsql stable security definer set search_path='' as $fn$
declare a uuid:=(select auth.uid());
begin
 if a is null or not exists(select 1 from public.profiles where id=a and role='student' and account_status='active') then raise exception 'FORBIDDEN';end if;
 return pg_catalog.jsonb_build_object('dues',coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('dueId',d.id,'period',d.bill_period,'batch',b.name,'label',f.label,'dueOn',f.due_on,
   'outstandingMinor',public.coaching_due_outstanding(d.id)::text,'overdue',f.due_on<(public.coaching_dhaka_now())::date) order by f.due_on,b.name)
  from public.monthly_dues d join public.fee_plans f on f.id=d.fee_plan_id join public.batches b on b.id=d.batch_id
  where d.student_id=a and public.coaching_due_outstanding(d.id)>0 and public.coaching__due_confirmed(d.id)),'[]'::jsonb),
  'recent',coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('tranId',o.tran_id,'amountMinor',o.amount_minor::text,'status',o.status,'at',o.created_at) order by o.created_at desc)
  from (select * from public.online_payments where student_id=a order by created_at desc limit 5) o),'[]'::jsonb));
end;$fn$;
revoke all on function public.coaching_my_payable_dues() from public,anon,authenticated;
grant execute on function public.coaching_my_payable_dues() to authenticated;

-- The Student's own alerts: the overdue-fees alert counts only dues of confirmed admissions (dropped when none is left).
create or replace function public.coaching_my_alerts() returns jsonb language plpgsql stable security definer set search_path='' as $fn$
declare a uuid:=(select auth.uid());v_total bigint;v_since date;
begin
 if a is null or not exists(select 1 from public.profiles where id=a and role='student' and account_status='active') then raise exception 'FORBIDDEN';end if;
 select coalesce(sum(o),0),min(due_on) into v_total,v_since from (
  select public.coaching_due_outstanding(d.id) o,f.due_on from public.monthly_dues d join public.fee_plans f on f.id=d.fee_plan_id
  where d.student_id=a and f.due_on<(public.coaching_dhaka_now())::date and public.coaching__due_confirmed(d.id)) x where o>0;
 return pg_catalog.jsonb_build_object('alerts',(select coalesce(pg_catalog.jsonb_agg(
   case when x->>'kind'='overdue_fees' then (x-'paused')||pg_catalog.jsonb_build_object('overdueMinor',v_total::text,'dueSince',v_since) else x-'paused' end),'[]'::jsonb)
  from pg_catalog.jsonb_array_elements(public.coaching_student_alert_list(a)) x
  where not coalesce((x->>'paused')::boolean,false) and (x->>'kind'<>'overdue_fees' or v_total>0)));
end;$fn$;
revoke all on function public.coaching_my_alerts() from public,anon,authenticated;
grant execute on function public.coaching_my_alerts() to authenticated;

commit;
notify pgrst,'reload schema';
