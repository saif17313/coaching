-- Phase 8: what a Student sees about the new batch tools, in one read.
--  * Current notices of the Student's batches (class off, batch off, time change, other), newest relevant first.
--  * The Student's own breaks that are running now or are planned (batch, months, exam fee kept or not).
--  * The next 14 days of classes of the Student's batches, with changed times and days that are off.
--  * The last 6 months of bills split into monthly fee, exam fee, admission fee and other, with the
--    discounts, credits, break waivers and refunds as plain labels (never the office's own note).
-- Website: course cards leave out Completed batches and carry a running or coming class time change
-- ("1–31 Mar time 8:30 PM"), so the card says the time that really applies.
-- Read only. Additive: one new function and one redefined public read, no table or data changes.
begin;

create or replace function public.coaching_student_my_updates() returns jsonb
language plpgsql stable security definer set search_path='' as $fn$
declare
 a uuid:=(select auth.uid());
 v_today date:=(public.coaching_dhaka_now())::date;
 v_month text:=pg_catalog.to_char(public.coaching_dhaka_now(),'YYYY-MM');
 v_feed jsonb;
begin
 if a is null or not exists(select 1 from public.profiles where id=a and role='student' and account_status='active') then raise exception 'FORBIDDEN';end if;
 v_feed:=public.coaching_calendar_feed(v_today,v_today+13);
 return pg_catalog.jsonb_build_object(
  'today',v_today,
  'notices',coalesce((select pg_catalog.jsonb_agg(x.j order by x.from_date,x.created_at desc) from (
    select n.from_date,n.created_at,pg_catalog.jsonb_build_object(
     'id',n.id,'kind',n.kind,'title',n.title,'body',n.body,'from',n.from_date,'to',n.to_date,'classesOff',n.cancel_classes,
     'batches',(select pg_catalog.jsonb_agg(b.name order by b.name) from public.batch_notice_batches nb join public.batches b on b.id=nb.batch_id
       join public.enrollments e on e.batch_id=nb.batch_id and e.student_id=a and e.status='active' where nb.notice_id=n.id)) j
    from public.batch_notices n
    where n.status='active' and n.to_date>=v_today
     and exists(select 1 from public.batch_notice_batches nb join public.enrollments e on e.batch_id=nb.batch_id and e.student_id=a and e.status='active'
       where nb.notice_id=n.id and not public.coaching__student_paused(a,nb.batch_id,pg_catalog.to_char(greatest(n.from_date,v_today),'YYYY-MM')))
    order by n.from_date,n.created_at desc limit 12) x),'[]'::jsonb),
  'breaks',coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
     'batchId',p.batch_id,'batchName',b.name,'from',p.from_period,'to',p.to_period,'keepExamFee',p.keep_exam_fee,
     'now',p.from_period<=v_month and (p.to_period is null or p.to_period>=v_month)) order by p.from_period,b.name)
    from public.enrollment_pauses p join public.batches b on b.id=p.batch_id
    join public.enrollments e on e.batch_id=p.batch_id and e.student_id=a and e.status='active'
    where p.student_id=a and p.status='active' and (p.to_period is null or p.to_period>=v_month)),'[]'::jsonb),
  'classes',coalesce((select pg_catalog.jsonb_agg(c.value||pg_catalog.jsonb_build_object('onBreak',
     public.coaching__student_paused(a,(c.value->>'batchId')::uuid,pg_catalog.left(c.value->>'date',7))) order by c.ordinality)
    from pg_catalog.jsonb_array_elements(coalesce(v_feed->'classes','[]'::jsonb)) with ordinality c),'[]'::jsonb),
  'bills',coalesce((select pg_catalog.jsonb_agg(y.j order by y.bill_period desc,y.batch_name) from (
    select d.bill_period,b.name batch_name,pg_catalog.jsonb_build_object(
     'id',d.id,'period',pg_catalog.btrim(d.bill_period),'batchName',b.name,'totalMinor',d.amount_minor::text,
     'monthlyMinor',greatest(0,d.amount_minor-coalesce(x.admission_minor,0)-coalesce(x.other_minor,0)-coalesce(ef.exam_minor,0))::text,
     'examMinor',coalesce(ef.exam_minor,0)::text,'admissionMinor',coalesce(x.admission_minor,0)::text,'otherMinor',coalesce(x.other_minor,0)::text,
     'paidMinor',coalesce((select sum(p.amount_minor) from public.payments p where p.due_id=d.id),0)::text,
     'adjustments',coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('kind',
        case when j.kind='refund' then 'refund'
             when j.reason like 'Credit from %' then 'credit'
             when j.reason like '%refunded (student break)%' then 'break_refund'
             when j.reason like '%(student break)%' then 'break'
             when j.reason like 'Admission fee waived%' then 'admission_waived'
             when j.reason like 'Admission fee discount%' then 'admission_discount'
             when j.reason like 'Exam fee %' then 'exam_discount'
             else 'discount' end,
        'amountMinor',j.amount_minor::text) order by j.created_at)
       from public.payment_adjustments j where j.due_id=d.id and j.kind in ('waiver','refund')),'[]'::jsonb)) j
    from public.monthly_dues d join public.batches b on b.id=d.batch_id
    left join public.student_due_breakdowns x on x.due_id=d.id
    left join public.due_exam_fees ef on ef.due_id=d.id
    where d.student_id=a and pg_catalog.btrim(d.bill_period)>=public.coaching__period_add(v_month,-5)
    order by d.bill_period desc,b.name limit 40) y),'[]'::jsonb));
end;$fn$;
revoke all on function public.coaching_student_my_updates() from public,anon,authenticated;
grant execute on function public.coaching_student_my_updates() to authenticated;

create or replace function public.coaching_public_courses()
returns jsonb language sql stable security definer set search_path='' as $fn$
 select coalesce(pg_catalog.jsonb_agg(row order by (row->>'order')::int,row->>'name'),'[]'::jsonb) from (
  select pg_catalog.jsonb_build_object('id',b.id,'name',b.name,'subject',b.subject,'level',b.academic_level,'session',b.academic_session,
   'description',b.description,'coverMediaId',b.cover_media_id,'scheduleDays',pg_catalog.to_jsonb(b.schedule_days),'classStartMinute',b.class_start_minute,
   'classEndMinute',b.class_end_minute,'startsOn',b.starts_on,'endsOn',b.ends_on,'admissionOpen',b.admission_open,'status',b.lifecycle_status,
   'featured',b.website_featured,'order',b.website_order,
   'monthlyFeeMinor',f.monthly_fee_minor,'admissionFeeMinor',f.admission_fee_minor,
   'timeChange',(select pg_catalog.jsonb_build_object('from',o.from_date,'to',o.to_date,'startMinute',o.start_minute,'endMinute',o.end_minute,
      'scheduleDays',case when o.schedule_days is null then null else pg_catalog.to_jsonb(o.schedule_days) end)
     from public.batch_schedule_overrides o where o.batch_id=b.id and o.status='active'
      and o.to_date>=(public.coaching_dhaka_now())::date and o.from_date<=(public.coaching_dhaka_now())::date+30
     order by o.from_date limit 1)) as row
  from public.batches b
  left join lateral (select r.monthly_fee_minor,r.admission_fee_minor from public.batch_fee_rules r where r.batch_id=b.id
   and r.effective_from<=pg_catalog.to_char(pg_catalog.timezone('Asia/Dhaka',pg_catalog.now()),'YYYY-MM') order by r.effective_from desc,r.created_at desc limit 1) f on true
  where b.website_visible and not b.is_archived and b.lifecycle_status not in ('cancelled','archived','draft','completed')
 ) x;
$fn$;
revoke all on function public.coaching_public_courses() from public,anon,authenticated;
grant execute on function public.coaching_public_courses() to anon,authenticated;

commit;
notify pgrst,'reload schema';
