-- Plan v3 phase 6: one timetable of every running batch for a week (or a few weeks).
-- Read only. Built on the calendar feed, so routine slots, a batch's own days and time, dated time changes
-- and cancelled classes are shown exactly as the calendar shows them. Adds what the operator plans around:
-- the batch's class, a batch break (billing-off month), how many Students are on a break, and two batches at once.
begin;

create or replace function public.coaching_batch_timetable(p_from date,p_to date) returns jsonb
language plpgsql stable security definer set search_path='' as $fn$
declare feed jsonb;
begin
 if (select auth.uid()) is null or not public.current_user_is_teacher() or not public.coaching_current_user_is_active() then raise exception 'FORBIDDEN';end if;
 if p_from is null or p_to is null or p_to<p_from or p_to-p_from>41 then raise exception 'INVALID_INPUT';end if;
 feed:=public.coaching_calendar_feed(p_from,p_to);
 return (with
  bt as (
   select b.id,b.name,b.code,coalesce(nullif(pg_catalog.btrim(b.academic_level),''),'') class_name,b.schedule_days,b.class_start_minute,b.class_end_minute
   from public.batches b where b.id in (select (x->>'id')::uuid from pg_catalog.jsonb_array_elements(feed->'batches') x)),
  cl as (
   select (x->>'date')::date as day,(x->>'batchId')::uuid batch_id,x->>'subject' subject,x->>'start' st,x->>'end' en,
    coalesce(x->>'room','') room,coalesce(x->>'status','scheduled') status,coalesce((x->>'changed')::boolean,false) changed,coalesce(x->>'topic','') topic,
    ((pg_catalog.split_part(x->>'start',':',1))::int*60+(pg_catalog.split_part(x->>'start',':',2))::int) as s_min,
    ((pg_catalog.split_part(x->>'end',':',1))::int*60+(pg_catalog.split_part(x->>'end',':',2))::int) as e_min
   from pg_catalog.jsonb_array_elements(feed->'classes') x),
  months as (select distinct c.batch_id,pg_catalog.to_char(c.day,'YYYY-MM') period from cl c),
  mstate as (
   select m.batch_id,m.period,not public.coaching_billing_on(m.batch_id,m.period) batch_break,
    (select count(*) from public.enrollments e where e.batch_id=m.batch_id and e.status='active')::int enrolled,
    (select count(*) from public.enrollments e where e.batch_id=m.batch_id and e.status='active'
      and public.coaching__student_paused(e.student_id,m.batch_id,m.period))::int paused
   from months m),
  items as (
   select c.*,b.name batch_name,b.code batch_code,b.class_name,ms.batch_break,ms.enrolled,ms.paused,
    exists(select 1 from cl o where o.day=c.day and o.batch_id<>c.batch_id and o.status<>'cancelled' and c.status<>'cancelled'
     and o.s_min<c.e_min and c.s_min<o.e_min
     and not exists(select 1 from mstate om where om.batch_id=o.batch_id and om.period=pg_catalog.to_char(o.day,'YYYY-MM') and om.batch_break)) clash
   from cl c join bt b on b.id=c.batch_id
   left join mstate ms on ms.batch_id=c.batch_id and ms.period=pg_catalog.to_char(c.day,'YYYY-MM'))
 select pg_catalog.jsonb_build_object('from',p_from,'to',p_to,'today',(public.coaching_dhaka_now())::date,
  'batches',coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id',id,'name',name,'code',code,'className',class_name,
    'days',coalesce(pg_catalog.to_jsonb(schedule_days),'[]'::jsonb),'startMinute',class_start_minute,'endMinute',class_end_minute) order by name) from bt),'[]'::jsonb),
  'classes',coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('date',day,'batchId',batch_id,'batchName',batch_name,'batchCode',batch_code,
    'className',class_name,'subject',subject,'start',st,'end',en,'room',room,'status',status,'changed',changed,'topic',topic,
    'batchBreak',coalesce(batch_break,false),'enrolled',coalesce(enrolled,0),'onBreak',coalesce(paused,0),'clash',clash and not coalesce(batch_break,false))
    order by day,s_min,batch_name) from items),'[]'::jsonb),
  'exams',coalesce(feed->'exams','[]'::jsonb)));
end;$fn$;
revoke all on function public.coaching_batch_timetable(date,date) from public,anon,authenticated;
grant execute on function public.coaching_batch_timetable(date,date) to authenticated;

commit;
notify pgrst,'reload schema';
