-- Owner (2026-12-18): Payments → "Paid / not paid" for one month, across all batches or one batch, and Student
-- photos (or a male / female placeholder) wherever a Student is listed or searched, and on the ID card.
--  * coaching_month_fee_status: one row per Student and batch for a billing month.
--      - A Student with a bill for that month: paid / partial / unpaid / waived from the bill's own ledger (same rules
--        as the payment ledger), also after the Student left the batch, so past months stay true.
--      - A Student active in the batch with no bill yet for that month: not_billed (counts as not paid), unless the
--        month is a break for the Student (break) or billing is OFF for the batch that month (off). Only months from
--        the Student's joining month and the batch's first month, and only open / running batches.
--  * coaching_student_faces: for a list of Students, whether a photo is on file and the gender from the admission
--    form, so every list can show the photo or the right placeholder. Staff: any Student. A Student: only themself.
-- Additive only: two new read functions. Nothing is changed, dropped or deleted.

create or replace function public.coaching_month_fee_status(p_period text,p_batch_id uuid,p_status text,p_search text,p_limit integer,p_offset integer)
returns jsonb language plpgsql stable security definer set search_path='' as $fn$
declare result jsonb;today date:=(pg_catalog.now() at time zone 'Asia/Dhaka')::date;
begin
 if (select auth.uid()) is null or not public.current_user_is_teacher() then raise exception 'FORBIDDEN';end if;
 if coalesce(p_period,'') !~ '^[0-9]{4}-(0[1-9]|1[0-2])$' or p_status is null or p_status not in ('','paid','due','partial','unpaid','not_billed','waived','break','off')
  or p_search is null or char_length(p_search)>100 or p_search ~ '[[:cntrl:]]'
  or p_limit is null or p_limit not between 1 and 200 or p_offset is null or p_offset not between 0 and 100000 then raise exception 'INVALID_FILTER';end if;
 with billed as (
  select d.id due_id,d.student_id,d.batch_id,d.amount_minor,f.due_on,
   coalesce((select sum(x.amount_minor) from public.payments x where x.due_id=d.id),0) paid,
   coalesce((select sum(x.amount_minor) from public.payment_adjustments x where x.due_id=d.id and x.kind='refund'),0) refunded,
   coalesce((select sum(x.amount_minor) from public.payment_adjustments x where x.due_id=d.id and x.kind='waiver'),0) waived,
   coalesce((select sum(x.amount_minor) from public.payment_adjustments x where x.due_id=d.id and x.kind='correction'),0) corrected,
   (select max(x.created_at) from public.payments x where x.due_id=d.id) last_paid_at
  from public.monthly_dues d join public.fee_plans f on f.id=d.fee_plan_id
  where d.bill_period=p_period and (p_batch_id is null or d.batch_id=p_batch_id)
 ), billed_rows as (
  select due_id,student_id,batch_id,amount_minor,due_on,last_paid_at,paid-refunded net_paid,waived,
   amount_minor-paid-waived+refunded-corrected outstanding from billed
 ), unbilled as (
  select e.student_id,e.batch_id,
   case when not public.coaching_billing_on(e.batch_id,p_period) then 'off'
        when public.coaching__student_paused(e.student_id,e.batch_id,p_period) then 'break' else 'not_billed' end status
  from public.enrollments e join public.batches b on b.id=e.batch_id join public.profiles p on p.id=e.student_id
  where e.status='active' and p.role='student' and (p_batch_id is null or e.batch_id=p_batch_id)
   and not b.is_archived and b.lifecycle_status in ('open','running')
   and pg_catalog.to_char(coalesce(e.decided_at,e.requested_at) at time zone 'Asia/Dhaka','YYYY-MM')<=p_period
   and (b.starts_on is null or pg_catalog.to_char(b.starts_on,'YYYY-MM')<=p_period)
   and public.coaching_student_lifecycle_status(e.student_id)='active'
   and not exists(select 1 from public.monthly_dues d where d.student_id=e.student_id and d.batch_id=e.batch_id and d.bill_period=p_period)
 ), rows_all as (
  select r.student_id,r.batch_id,r.due_id,r.amount_minor,r.net_paid,r.waived,greatest(0,r.outstanding) outstanding,r.due_on,r.last_paid_at,
   case when r.outstanding<=0 and r.net_paid<=0 and r.waived>0 then 'waived' when r.outstanding<=0 then 'paid' when r.net_paid>0 then 'partial' else 'unpaid' end status,
   r.outstanding>0 and r.due_on<today overdue
  from billed_rows r
  union all
  select u.student_id,u.batch_id,null,null,0,0,0,null,null,u.status,false from unbilled u
 ), described as (
  select x.*,p.full_name,coalesce(n.admission_roll,'') student_number,b.name batch_name,b.code batch_code,coalesce(sd.class_name,'') class_name,
   sd.photo_media_id is not null has_photo,coalesce(w.gender,'') gender,
   case x.status when 'unpaid' then 0 when 'not_billed' then 1 when 'partial' then 2 when 'paid' then 3 when 'waived' then 4 when 'break' then 5 else 6 end rank
  from rows_all x join public.profiles p on p.id=x.student_id join public.batches b on b.id=x.batch_id
  left join public.student_admission_details n on n.student_id=x.student_id
  left join public.student_details sd on sd.student_id=x.student_id
  left join public.student_application_workflows w on w.student_id=x.student_id
  where p_search='' or position(lower(p_search) in lower(concat_ws(' ',p.full_name,n.admission_roll,b.name,b.code,sd.phone)))>0
 ), filtered as (
  select * from described where p_status='' or status=p_status or (p_status='due' and status in ('unpaid','partial','not_billed'))
 ), selected as (select * from filtered order by rank,full_name,batch_name,student_id limit p_limit offset p_offset)
 select pg_catalog.jsonb_build_object('period',p_period,
  'rows',coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('studentId',s.student_id,'name',s.full_name,'studentNumber',s.student_number,
    'className',s.class_name,'hasPhoto',s.has_photo,'gender',s.gender,'batchId',s.batch_id,'batchName',s.batch_name,'batchCode',s.batch_code,
    'dueId',s.due_id,'amountMinor',coalesce(s.amount_minor,0)::text,'paidMinor',s.net_paid::text,'waivedMinor',s.waived::text,'outstandingMinor',s.outstanding::text,
    'status',s.status,'overdue',s.overdue,'dueOn',s.due_on,'lastPaidAt',s.last_paid_at) order by s.rank,s.full_name,s.batch_name,s.student_id) from selected s),'[]'::jsonb),
  'total',(select count(*) from filtered),'limit',p_limit,'offset',p_offset,
  'summary',pg_catalog.jsonb_build_object(
   'students',(select count(distinct student_id) from described),'rows',(select count(*) from described),
   'paid',(select count(*) from described where status='paid'),'partial',(select count(*) from described where status='partial'),
   'unpaid',(select count(*) from described where status='unpaid'),'notBilled',(select count(*) from described where status='not_billed'),
   'waived',(select count(*) from described where status='waived'),'onBreak',(select count(*) from described where status='break'),
   'off',(select count(*) from described where status='off'),'overdue',(select count(*) from described where overdue),
   'expectedMinor',(select coalesce(sum(amount_minor),0) from described)::text,
   'collectedMinor',(select coalesce(sum(net_paid),0) from described)::text,
   'outstandingMinor',(select coalesce(sum(outstanding),0) from described)::text)) into result;
 return result;
end;$fn$;
revoke all on function public.coaching_month_fee_status(text,uuid,text,text,integer,integer) from public,anon,authenticated;
grant execute on function public.coaching_month_fee_status(text,uuid,text,text,integer,integer) to authenticated;

create or replace function public.coaching_student_faces(p_student_ids uuid[])
returns jsonb language plpgsql stable security definer set search_path='' as $fn$
declare a uuid:=(select auth.uid());ids uuid[];
begin
 if a is null then raise exception 'FORBIDDEN';end if;
 if public.current_user_is_teacher() then
  if p_student_ids is null or pg_catalog.cardinality(p_student_ids)>200 then raise exception 'INVALID_FILTER';end if;
  ids:=p_student_ids;
 elsif exists(select 1 from public.profiles p where p.id=a and p.role='student') then ids:=array[a];
 else raise exception 'FORBIDDEN';end if;
 return coalesce((select pg_catalog.jsonb_object_agg(p.id::text,pg_catalog.jsonb_build_object('hasPhoto',sd.photo_media_id is not null,'gender',coalesce(w.gender,'')))
  from public.profiles p left join public.student_details sd on sd.student_id=p.id left join public.student_application_workflows w on w.student_id=p.id
  where p.id=any(ids) and p.role='student'),'{}'::jsonb);
end;$fn$;
revoke all on function public.coaching_student_faces(uuid[]) from public,anon,authenticated;
grant execute on function public.coaching_student_faces(uuid[]) to authenticated;

notify pgrst,'reload schema';
