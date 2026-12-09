-- Staff views that join records the portal already stores but never showed together:
--  * coaching_student_overview(student): every batch the Student is (or was) enrolled in with attendance
--    counts and money still due per batch, the most recent attendance marks, exam results and assignment
--    submissions.
--  * coaching_batch_roster(batch): the Students of one batch with enrollment status, attendance rate and
--    money still due, so a batch page can list who is enrolled.
-- Read-only, SECURITY DEFINER, active staff only. No table is created or changed.

create function public.coaching_student_overview(p_student_id uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $fn$
declare result jsonb;
begin
 if (select auth.uid()) is null or not public.current_user_is_teacher() or not public.coaching_current_user_is_active() then raise exception 'FORBIDDEN';end if;
 if p_student_id is null or not exists(select 1 from public.profiles where id=p_student_id and role='student') then raise exception 'STUDENT_NOT_FOUND';end if;
 select pg_catalog.jsonb_build_object(
  'student',(select pg_catalog.jsonb_build_object('id',p.id,'fullName',p.full_name,'admissionRoll',a.admission_roll,'accountStatus',p.account_status)
    from public.profiles p left join public.student_admission_details a on a.student_id=p.id where p.id=p_student_id),
  'batches',coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
     'batchId',b.id,'name',b.name,'code',b.code,'batchStatus',b.lifecycle_status,'enrollmentStatus',e.status,'requestedAt',e.requested_at,'decidedAt',e.decided_at,
     'present',x.present,'late',x.late,'absent',x.absent,'excused',x.excused,
     'outstandingMinor',coalesce((select sum(greatest(public.coaching_due_outstanding(d.id),0)) from public.monthly_dues d where d.student_id=p_student_id and d.batch_id=b.id),0)::text)
    order by (e.status='active') desc,b.name)
   from public.enrollments e join public.batches b on b.id=e.batch_id
   cross join lateral (select count(*) filter(where r.status='present')::int present,count(*) filter(where r.status='late')::int late,
     count(*) filter(where r.status='absent')::int absent,count(*) filter(where r.status='excused')::int excused
     from public.attendance_records r join public.class_sessions s on s.id=r.class_session_id
     where r.student_id=p_student_id and s.batch_id=b.id and s.status<>'cancelled') x
   where e.student_id=p_student_id),'[]'::jsonb),
  'attendance',coalesce((select pg_catalog.jsonb_agg(z order by z->>'date' desc,(z->>'startMinute')::int desc) from (
    select pg_catalog.jsonb_build_object('date',s.session_date,'startMinute',s.start_minute,'batch',b.name,'subject',coalesce(sub.title,''),
      'topic',s.topic,'status',r.status,'source',r.source) z
    from public.attendance_records r join public.class_sessions s on s.id=r.class_session_id join public.batches b on b.id=s.batch_id
    left join public.academic_subjects sub on sub.id=s.subject_id
    where r.student_id=p_student_id and s.status<>'cancelled' order by s.session_date desc,s.start_minute desc limit 30) q),'[]'::jsonb),
  'results',coalesce((select pg_catalog.jsonb_agg(z order by z->>'scheduledAt' desc) from (
    select pg_catalog.jsonb_build_object('examId',x.id,'title',x.title,'batch',b.name,'subject',sub.title,'scheduledAt',x.scheduled_at,
      'maxMarks',x.max_marks,'marks',er.marks,'rank',er.rank,'published',er.result_status='published') z
    from public.exam_results er join public.exams x on x.id=er.exam_id join public.batches b on b.id=x.batch_id
    join public.academic_subjects sub on sub.id=x.subject_id
    where er.student_id=p_student_id order by x.scheduled_at desc limit 30) q),'[]'::jsonb),
  'assignments',coalesce((select pg_catalog.jsonb_agg(z order by z->>'submittedAt' desc) from (
    select pg_catalog.jsonb_build_object('title',aa.title,'batch',b.name,'submittedAt',s.submitted_at,'dueAt',aa.due_at,
      'points',s.points,'maxPoints',aa.max_points,'gradeStatus',s.grade_status,'gradesPublished',aa.grades_published) z
    from public.assignment_submissions s join public.academic_assignments aa on aa.id=s.assignment_id join public.batches b on b.id=aa.batch_id
    where s.student_id=p_student_id order by s.submitted_at desc limit 20) q),'[]'::jsonb)
 ) into result;
 return result;
end;$fn$;
revoke all on function public.coaching_student_overview(uuid) from public,anon,authenticated;
grant execute on function public.coaching_student_overview(uuid) to authenticated;

create function public.coaching_batch_roster(p_batch_id uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $fn$
begin
 if (select auth.uid()) is null or not public.current_user_is_teacher() or not public.coaching_current_user_is_active() then raise exception 'FORBIDDEN';end if;
 if p_batch_id is null or not exists(select 1 from public.batches where id=p_batch_id) then raise exception 'BATCH_NOT_FOUND';end if;
 return pg_catalog.jsonb_build_object('students',coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
   'studentId',p.id,'fullName',p.full_name,'admissionRoll',a.admission_roll,'enrollmentStatus',e.status,'requestedAt',e.requested_at,
   'present',x.present,'late',x.late,'absent',x.absent,'excused',x.excused,
   'outstandingMinor',coalesce((select sum(greatest(public.coaching_due_outstanding(d.id),0)) from public.monthly_dues d where d.student_id=p.id and d.batch_id=p_batch_id),0)::text)
  order by (e.status='active') desc,(e.status='pending') desc,p.full_name)
  from public.enrollments e join public.profiles p on p.id=e.student_id left join public.student_admission_details a on a.student_id=p.id
  cross join lateral (select count(*) filter(where r.status='present')::int present,count(*) filter(where r.status='late')::int late,
    count(*) filter(where r.status='absent')::int absent,count(*) filter(where r.status='excused')::int excused
    from public.attendance_records r join public.class_sessions s on s.id=r.class_session_id
    where r.student_id=p.id and s.batch_id=p_batch_id and s.status<>'cancelled') x
  where e.batch_id=p_batch_id),'[]'::jsonb));
end;$fn$;
revoke all on function public.coaching_batch_roster(uuid) from public,anon,authenticated;
grant execute on function public.coaching_batch_roster(uuid) to authenticated;
