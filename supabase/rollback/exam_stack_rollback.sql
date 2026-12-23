-- Undo of the exam stack port (supabase/migrations/20261226090000 .. 20261226090200 and later exam-stack files).
-- Run in the Supabase SQL Editor ONLY if you want the exam stack gone. Newest first. No existing EduCentre
-- table, student, payment or receipt is touched: only what the exam-stack migrations created is dropped.
-- exam_results rows stay; only their mcq_marks / cq_marks columns go (marks keeps the total).
begin;

-- 20261226090300_exam_sheet_parts.sql: the result sheet and student history as they were before
create or replace function public.coaching_teacher_exam_sheet(p_exam_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $function$
declare x record;v_period text;
begin
 if (select auth.uid()) is null or not public.current_user_is_teacher() then raise exception 'FORBIDDEN';end if;
 select e.*,b.name batch_name,b.code batch_code,s.title subject into x from public.exams e join public.batches b on b.id=e.batch_id join public.academic_subjects s on s.id=e.subject_id where e.id=p_exam_id;
 if not found then raise exception 'EXAM_NOT_FOUND';end if;
 v_period:=pg_catalog.to_char(pg_catalog.timezone('Asia/Dhaka',x.scheduled_at),'YYYY-MM');
 return pg_catalog.jsonb_build_object('exam',pg_catalog.jsonb_build_object('id',x.id,'batchId',x.batch_id,'batchName',x.batch_name,'batchCode',x.batch_code,'subject',x.subject,'title',x.title,
   'scheduledAt',x.scheduled_at,'maxMarks',x.max_marks,'passMarks',x.pass_marks,'examType',x.exam_type,'durationMinutes',x.duration_minutes,'instructions',x.instructions,'coverageUnitIds',to_jsonb(x.coverage_unit_ids),
   'status',x.status,'lifecycle',public.coaching_exam_lifecycle(x.status,x.scheduled_at,x.id)),
  'pausedCount',(select count(*) from public.enrollments en where en.batch_id=x.batch_id and en.status='active' and public.coaching__student_paused(en.student_id,x.batch_id,v_period)
    and not exists(select 1 from public.exam_results r where r.exam_id=x.id and r.student_id=en.student_id)),
  'rows',coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('studentId',p.id,'fullName',p.full_name,'admissionRoll',ad.admission_roll,
    'participation',coalesce(r.attendance,'not_recorded'),'marks',r.marks,'rank',r.rank,'remarks',coalesce(r.remarks,''),'resultStatus',r.result_status) order by p.full_name,p.id)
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

-- 20261226090200_exam_stack_rpcs.sql
drop function if exists public.coaching_xs_write_scan_result(text,uuid,uuid,uuid,numeric,numeric,uuid);

-- 20261226090100_exam_stack_schema.sql
drop table if exists public.student_app_tokens, public.practice_attempts, public.practice_set_reads, public.practice_set_batches,
  public.practice_sets, public.qb_questions, public.qb_stimuli, public.qb_uploads, public.qb_subtopics, public.qb_topics, public.qb_chapters,
  public.qb_subjects, public.qb_classes, public.question_set_papers, public.omr_cq_configs, public.omr_scans,
  public.omr_pairing_codes, public.omr_devices, public.omr_exam_configs cascade;
drop function if exists public.submit_practice_attempt(uuid,uuid,text,text,smallint[],smallint[],integer,integer,integer,numeric,numeric);
drop function if exists public.record_practice_read(uuid,uuid); drop function if exists public.coaching_xs_touch();
-- Files: Supabase blocks deleting storage rows by SQL. Empty and delete the bucket educentre-exam-stack in
-- Dashboard > Storage if you want the uploaded question images and PDFs gone too.

-- 20261226090000_exam_result_parts.sql
drop function if exists public.coaching_record_exam_result_parts(uuid,uuid,text,numeric,numeric,text,uuid);
drop trigger if exists exam_result_sum_parts on public.exam_results; drop function if exists public.coaching_exam_result_sum_parts();
alter table public.exam_results drop column if exists mcq_marks, drop column if exists cq_marks;

commit;
