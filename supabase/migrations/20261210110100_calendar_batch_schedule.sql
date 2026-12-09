-- Calendar feed: batches without a weekly routine show class days/time from the batch settings (days + start/end).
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
  planned as (
   select s.id slot_id,s.batch_id,s.subject_id,dd.day,s.start_minute,s.end_minute,s.room
   from public.routine_slots s join scope b on b.id=s.batch_id
   join days dd on extract(dow from dd.day)::int=s.day_of_week
   where s.status='active' and (b.starts_on is null or b.starts_on<=dd.day) and (b.ends_on is null or b.ends_on>=dd.day)
   union all
   -- A batch without a weekly routine still shows its class days and time from the batch itself.
   select null::uuid,b.id,null::uuid,dd.day,b.class_start_minute::smallint,b.class_end_minute::smallint,''
   from scope b join days dd on extract(dow from dd.day)::smallint=any(b.schedule_days)
   where b.class_start_minute is not null and (b.starts_on is null or b.starts_on<=dd.day) and (b.ends_on is null or b.ends_on>=dd.day)
    and not exists(select 1 from public.routine_slots s2 where s2.batch_id=b.id and s2.status='active')),
  occ as (
   -- A dated session for the same slot and day replaces the routine occurrence (it may be cancelled or moved).
   select p.batch_id,p.subject_id,p.day,coalesce(c.start_minute,p.start_minute) start_minute,coalesce(c.end_minute,p.end_minute) end_minute,
    coalesce(nullif(c.location,''),p.room) room,coalesce(c.status,'scheduled') status,c.id session_id,coalesce(c.topic,'') topic
   from planned p left join public.class_sessions c on c.session_date=p.day and (c.routine_slot_id=p.slot_id or (p.slot_id is null and c.batch_id=p.batch_id and c.routine_slot_id is null and c.start_minute=p.start_minute))
   union all
   select c.batch_id,c.subject_id,c.session_date,c.start_minute,c.end_minute,c.location,c.status,c.id,c.topic
   from public.class_sessions c join scope b on b.id=c.batch_id
   where c.session_date between p_from and p_to and not exists(select 1 from planned p2 where p2.slot_id is null and p2.batch_id=c.batch_id and p2.day=c.session_date and c.routine_slot_id is null and p2.start_minute=c.start_minute) and (c.routine_slot_id is null or not exists(
    select 1 from public.routine_slots s where s.id=c.routine_slot_id and s.status='active' and s.day_of_week=extract(dow from c.session_date)::int))),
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
    'room',room,'status',status,'topic',case when v_staff or v_student then topic else '' end,'mark',mark)
    order by day,start_minute,batch_name) from classes),'[]'::jsonb),
  'exams',coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
    'id',id,'date',local_at::date,'start',pg_catalog.to_char(local_at,'HH24:MI'),
    'end',case when duration_minutes is null then '' else pg_catalog.to_char(local_at+pg_catalog.make_interval(mins=>duration_minutes),'HH24:MI') end,
    'batchId',batch_id,'batchName',batch_name,'title',title,'subject',subject,'draft',status='draft')
    order by local_at,batch_name) from ex),'[]'::jsonb)));
end;$fn$;
revoke all on function public.coaching_calendar_feed(date,date) from public;
grant execute on function public.coaching_calendar_feed(date,date) to anon,authenticated;
