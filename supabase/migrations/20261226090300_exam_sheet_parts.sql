-- Exam stack port 4/6: the portal's result sheet shows the MCQ and CQ parts.
-- coaching_teacher_exam_sheet adds exam.partFull {mcq, cq} (from the exam's OMR sheet) and, per row, mcqMarks, cqMarks and
-- whether an applied OMR sheet / CQ strip scan wrote them (omrMcq, omrCq). coaching_student_exam_history adds the published
-- mcqMarks / cqMarks. Everything else is exactly the 20261220090000_student_breaks.sql definition.
-- Depends on: 20261226090100_exam_stack_schema.sql (omr_exam_configs, omr_scans).
-- Undo: supabase/rollback/exam_stack_rollback.sql (puts the 20261220090000 definitions back).
begin;

create or replace function public.coaching_teacher_exam_sheet(p_exam_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $function$
declare x record;v_period text;v_mcq numeric;
begin
 if (select auth.uid()) is null or not public.current_user_is_teacher() then raise exception 'FORBIDDEN';end if;
 select e.*,b.name batch_name,b.code batch_code,s.title subject into x from public.exams e join public.batches b on b.id=e.batch_id join public.academic_subjects s on s.id=e.subject_id where e.id=p_exam_id;
 if not found then raise exception 'EXAM_NOT_FOUND';end if;
 v_period:=pg_catalog.to_char(pg_catalog.timezone('Asia/Dhaka',x.scheduled_at),'YYYY-MM');
 -- MCQ full marks from the exam's OMR sheet (questions x marks each, never above the total); CQ is the rest.
 select least(c.question_count*c.marks_per_question,x.max_marks) into v_mcq from public.omr_exam_configs c where c.exam_id=x.id;
 return pg_catalog.jsonb_build_object('exam',pg_catalog.jsonb_build_object('id',x.id,'batchId',x.batch_id,'batchName',x.batch_name,'batchCode',x.batch_code,'subject',x.subject,'title',x.title,
   'scheduledAt',x.scheduled_at,'maxMarks',x.max_marks,'passMarks',x.pass_marks,'examType',x.exam_type,'durationMinutes',x.duration_minutes,'instructions',x.instructions,'coverageUnitIds',to_jsonb(x.coverage_unit_ids),
   'status',x.status,'lifecycle',public.coaching_exam_lifecycle(x.status,x.scheduled_at,x.id),
   'partFull',case when v_mcq is null then null else pg_catalog.jsonb_build_object('mcq',v_mcq,'cq',greatest(x.max_marks-v_mcq,0)) end),
  'pausedCount',(select count(*) from public.enrollments en where en.batch_id=x.batch_id and en.status='active' and public.coaching__student_paused(en.student_id,x.batch_id,v_period)
    and not exists(select 1 from public.exam_results r where r.exam_id=x.id and r.student_id=en.student_id)),
  'rows',coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('studentId',p.id,'fullName',p.full_name,'admissionRoll',ad.admission_roll,
    'participation',coalesce(r.attendance,'not_recorded'),'marks',r.marks,'rank',r.rank,'remarks',coalesce(r.remarks,''),'resultStatus',r.result_status,
    'mcqMarks',r.mcq_marks,'cqMarks',r.cq_marks,
    'omrMcq',exists(select 1 from public.omr_scans o where o.exam_id=x.id and o.student_id=p.id and o.kind='MCQ' and o.status='APPLIED'),
    'omrCq',exists(select 1 from public.omr_scans o where o.exam_id=x.id and o.student_id=p.id and o.kind='CQ' and o.status='APPLIED')) order by p.full_name,p.id)
   from public.enrollments en join public.profiles p on p.id=en.student_id
   left join public.student_admission_details ad on ad.student_id=p.id
   left join public.exam_results r on r.exam_id=x.id and r.student_id=p.id
   where en.batch_id=x.batch_id and en.status='active' and (r.id is not null or (public.coaching_student_lifecycle_status(p.id)='active' and not public.coaching__student_paused(p.id,x.batch_id,v_period)))),'[]'::jsonb));
end;$function$;
revoke all on function public.coaching_teacher_exam_sheet(uuid) from public,anon,authenticated;
grant execute on function public.coaching_teacher_exam_sheet(uuid) to authenticated;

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
   'mcqMarks',case when r.result_status='published' then r.mcq_marks end,
   'cqMarks',case when r.result_status='published' then r.cq_marks end,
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

commit;
