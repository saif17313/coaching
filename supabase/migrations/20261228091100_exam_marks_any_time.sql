-- Marks and results at any time (owner, 2026-12-26: "পরীক্ষার সময় পার না হলে নম্বর বসে না, এটা তুলে দাও").
-- The scan RPC (coaching_xs_write_scan_result) never had a time check; typing marks, recording absence and
-- publishing the result did (EXAM_NOT_HELD before the exam's start time). This replaces those three
-- functions with the same bodies minus that one line, so a test held earlier than its set time, or marks
-- that arrive the same morning, go in at once. A Student's own exam list shows a published result even
-- when its set time is still ahead (it said "upcoming" before).
-- Only CREATE OR REPLACE of existing functions: no table, column or row changes; nothing removed.
-- Undo: run the previous definitions again (20261226090000_exam_result_parts.sql for the parts RPC,
-- 20261027173510_offline_exam_attendance_and_details.sql for attendance and publish,
-- 20261226090300_exam_sheet_parts.sql for the Student exam history).
begin;

-- coaching_record_exam_result_parts
create or replace function public.coaching_record_exam_result_parts(p_exam_id uuid,p_student_id uuid,p_attendance text,p_mcq numeric,p_cq numeric,p_remarks text,p_operation_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $function$
declare a uuid:=(select auth.uid());prior record;payload jsonb;result jsonb;x record;rid uuid;v_total numeric;
begin
 if a is null or not public.current_user_is_teacher() or not public.coaching_current_user_is_active() then raise exception 'FORBIDDEN';end if;
 if p_exam_id is null or p_student_id is null or p_operation_id is null or p_attendance not in ('attempted','absent') or p_remarks is null or char_length(p_remarks)>500
  or (p_attendance='absent' and (p_mcq is not null or p_cq is not null))
  or (p_attendance='attempted' and p_mcq is null and p_cq is null)
  or (p_mcq is not null and (p_mcq<0 or p_mcq>10000 or p_mcq<>pg_catalog.round(p_mcq,2)))
  or (p_cq is not null and (p_cq<0 or p_cq>10000 or p_cq<>pg_catalog.round(p_cq,2))) then raise exception 'INVALID_RESULT';end if;
 payload:=pg_catalog.jsonb_build_object('examId',p_exam_id,'studentId',p_student_id,'attendance',p_attendance,'mcq',p_mcq,'cq',p_cq,'remarks',p_remarks);
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(a::text),pg_catalog.hashtext(p_operation_id::text));
 select m.operation_type,m.payload,m.result into prior from public.coaching_mutation_receipts m where m.actor_id=a and m.operation_id=p_operation_id for update;
 if found then
  if prior.operation_type<>'academic.exam.result.parts.recorded' or prior.payload<>payload then raise exception 'IDEMPOTENCY_CONFLICT';end if;
  return prior.result;
 end if;
 select e.id,e.batch_id,e.max_marks,e.status,e.scheduled_at into x from public.exams e where e.id=p_exam_id;
 if not found then raise exception 'EXAM_NOT_FOUND';end if;
 perform 1 from public.batches where id=x.batch_id and not is_archived for update;
 if not found then raise exception 'BATCH_UNAVAILABLE';end if;
 perform 1 from public.exams where id=p_exam_id for update;
 if x.status<>'published' then raise exception 'EXAM_NOT_SCHEDULED';end if;
 v_total:=pg_catalog.round(coalesce(p_mcq,0)+coalesce(p_cq,0),2);
 if p_attendance='attempted' and v_total>x.max_marks then raise exception 'MARKS_EXCEED_MAX';end if;
 if not exists(select 1 from public.profiles where id=p_student_id and role='student' and account_status='active') then raise exception 'STUDENT_NOT_ACTIVE';end if;
 if not exists(select 1 from public.enrollments where batch_id=x.batch_id and student_id=p_student_id and status='active') then raise exception 'STUDENT_NOT_ENROLLED';end if;
 insert into public.exam_results(exam_id,student_id,marks,mcq_marks,cq_marks,result_status,rank,graded_by,attendance,remarks)
  values(p_exam_id,p_student_id,case when p_attendance='absent' then null else v_total end,p_mcq,p_cq,'draft',null,a,p_attendance,p_remarks)
  on conflict (exam_id,student_id) do update set marks=excluded.marks,mcq_marks=excluded.mcq_marks,cq_marks=excluded.cq_marks,attendance=excluded.attendance,
   remarks=excluded.remarks,rank=null,graded_by=excluded.graded_by,updated_at=pg_catalog.now()
  where public.exam_results.result_status='draft'
  returning id into rid;
 if rid is null then raise exception 'RESULT_ALREADY_PUBLISHED';end if;
 result:=pg_catalog.jsonb_build_object('id',rid,'examId',p_exam_id,'studentId',p_student_id,'attendance',p_attendance,'mcqMarks',p_mcq,'cqMarks',p_cq,
  'marks',case when p_attendance='absent' then null else v_total end,'resultStatus','draft');
 insert into public.audit_logs(actor_id,action,entity_id,details) values(a,'academic.exam.result.parts.recorded',rid,payload);
 insert into public.coaching_mutation_receipts(actor_id,operation_id,operation_type,payload,result) values(a,p_operation_id,'academic.exam.result.parts.recorded',payload,result);
 return result;
end;$function$;
revoke all on function public.coaching_record_exam_result_parts(uuid,uuid,text,numeric,numeric,text,uuid) from public,anon,authenticated;
grant execute on function public.coaching_record_exam_result_parts(uuid,uuid,text,numeric,numeric,text,uuid) to authenticated;

-- coaching_record_exam_attendance
create or replace function public.coaching_record_exam_attendance(p_exam_id uuid,p_student_id uuid,p_attendance text,p_marks numeric,p_remarks text,p_operation_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $function$
declare a uuid:=(select auth.uid());prior record;payload jsonb;result jsonb;x record;rid uuid;
begin
 if a is null or not public.current_user_is_teacher() or not public.coaching_current_user_is_active() then raise exception 'FORBIDDEN';end if;
 if p_exam_id is null or p_student_id is null or p_operation_id is null or p_attendance not in ('attempted','absent') or p_remarks is null or char_length(p_remarks)>500
  or (p_attendance='absent' and p_marks is not null)
  or (p_attendance='attempted' and (p_marks is null or p_marks<0 or p_marks>10000 or p_marks<>round(p_marks,2))) then raise exception 'INVALID_RESULT';end if;
 payload:=pg_catalog.jsonb_build_object('examId',p_exam_id,'studentId',p_student_id,'attendance',p_attendance,'marks',p_marks,'remarks',p_remarks);
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(a::text),pg_catalog.hashtext(p_operation_id::text));
 select m.operation_type,m.payload,m.result into prior from public.coaching_mutation_receipts m where m.actor_id=a and m.operation_id=p_operation_id for update;
 if found then
  if prior.operation_type<>'academic.exam.attendance.recorded' or prior.payload<>payload then raise exception 'IDEMPOTENCY_CONFLICT';end if;
  return prior.result;
 end if;
 -- Same lock order as the existing draft and publish RPCs: batch, then exam.
 select e.id,e.batch_id,e.max_marks,e.status,e.scheduled_at into x from public.exams e where e.id=p_exam_id;
 if not found then raise exception 'EXAM_NOT_FOUND';end if;
 perform 1 from public.batches where id=x.batch_id and not is_archived for update;
 if not found then raise exception 'BATCH_UNAVAILABLE';end if;
 perform 1 from public.exams where id=p_exam_id for update;
 if x.status<>'published' then raise exception 'EXAM_NOT_SCHEDULED';end if;
 if p_marks>x.max_marks then raise exception 'MARKS_EXCEED_MAX';end if;
 if not exists(select 1 from public.profiles where id=p_student_id and role='student' and account_status='active') then raise exception 'STUDENT_NOT_ACTIVE';end if;
 if not exists(select 1 from public.enrollments where batch_id=x.batch_id and student_id=p_student_id and status='active') then raise exception 'STUDENT_NOT_ENROLLED';end if;
 insert into public.exam_results(exam_id,student_id,marks,result_status,rank,graded_by,attendance,remarks)
  values(p_exam_id,p_student_id,p_marks,'draft',null,a,p_attendance,p_remarks)
  on conflict (exam_id,student_id) do update set marks=excluded.marks,attendance=excluded.attendance,remarks=excluded.remarks,rank=null,graded_by=excluded.graded_by,updated_at=pg_catalog.now()
  where public.exam_results.result_status='draft'
  returning id into rid;
 if rid is null then raise exception 'RESULT_ALREADY_PUBLISHED';end if;
 result:=pg_catalog.jsonb_build_object('id',rid,'examId',p_exam_id,'studentId',p_student_id,'attendance',p_attendance,'marks',p_marks,'resultStatus','draft');
 insert into public.audit_logs(actor_id,action,entity_id,details) values(a,'academic.exam.attendance.recorded',rid,payload);
 insert into public.coaching_mutation_receipts(actor_id,operation_id,operation_type,payload,result) values(a,p_operation_id,'academic.exam.attendance.recorded',payload,result);
 return result;
end;$function$;
revoke all on function public.coaching_record_exam_attendance(uuid,uuid,text,numeric,text,uuid) from public,anon,authenticated;
grant execute on function public.coaching_record_exam_attendance(uuid,uuid,text,numeric,text,uuid) to authenticated;

-- coaching_publish_exam_results
create or replace function public.coaching_publish_exam_results(p_exam_id uuid, p_operation_id uuid)
 returns jsonb language plpgsql security definer set search_path to '' as $function$
declare
 v_actor uuid:=(select auth.uid());v_prior record;v_batch uuid;v_archived boolean;
 v_status text;v_scheduled timestamptz;v_max integer;v_total integer;v_invalid integer;
 v_result jsonb;v_payload jsonb;
begin
 if v_actor is null or not public.current_user_is_teacher() then raise exception 'FORBIDDEN'; end if;
 if p_exam_id is null or p_operation_id is null then raise exception 'INVALID_INPUT'; end if;
 v_payload:=pg_catalog.jsonb_build_object('examId',p_exam_id);
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(v_actor::text),pg_catalog.hashtext(p_operation_id::text));
 select operation_type,payload,result into v_prior from public.coaching_mutation_receipts
 where actor_id=v_actor and operation_id=p_operation_id for update;
 if found then
  if v_prior.operation_type<>'academic.exam.results.published' or v_prior.payload<>v_payload then raise exception 'IDEMPOTENCY_CONFLICT'; end if;
  return v_prior.result;
 end if;
 select batch_id into v_batch from public.exams where id=p_exam_id;
 if not found then raise exception 'EXAM_NOT_FOUND'; end if;
 select is_archived into v_archived from public.batches where id=v_batch for update;
 if not found or v_archived then raise exception 'BATCH_UNAVAILABLE'; end if;
 select status,scheduled_at,max_marks into v_status,v_scheduled,v_max from public.exams
 where id=p_exam_id and batch_id=v_batch for update;
 if not found or v_status<>'published' then raise exception 'EXAM_NOT_PUBLISHED'; end if;
 perform id from public.exam_results where exam_id=p_exam_id order by id for update;
 select count(*)::integer,count(*) filter(where er.result_status<>'draft'
    or (er.attendance='attempted' and (er.marks is null or er.marks<0 or er.marks>v_max))
    or (er.attendance='absent' and er.marks is not null)
    or p.id is null or p.role<>'student'::public.app_role
    or p.account_status<>'active'::public.account_status or e.id is null)::integer
 into v_total,v_invalid from public.exam_results er
 left join public.profiles p on p.id=er.student_id
 left join public.enrollments e on e.student_id=er.student_id and e.batch_id=v_batch and e.status='active'
 where er.exam_id=p_exam_id;
 if v_total=0 or v_total>1000000 or v_invalid<>0 then raise exception 'RESULT_SET_NOT_READY'; end if;
 with ranked as (
   select id,case when attendance='attempted' then pg_catalog.rank() over (partition by attendance order by marks desc)::integer end as pos
   from public.exam_results where exam_id=p_exam_id
 )
 update public.exam_results er
 set rank=ranked.pos,result_status='published',updated_at=pg_catalog.now()
 from ranked where er.id=ranked.id;
 v_result:=pg_catalog.jsonb_build_object('examId',p_exam_id,'status','published','publishedCount',v_total);
 insert into public.audit_logs(actor_id,action,entity_id,details) values(v_actor,'academic.exam.results.published',p_exam_id,v_payload);
 insert into public.coaching_mutation_receipts(actor_id,operation_id,operation_type,payload,result)
 values(v_actor,p_operation_id,'academic.exam.results.published',v_payload,v_result);
 return v_result;
end;
$function$;

-- coaching_student_exam_history
create or replace function public.coaching_student_exam_history()
returns jsonb language plpgsql stable security definer set search_path='' as $function$
declare a uuid:=(select auth.uid());
begin
 if a is null or not exists(select 1 from public.profiles where id=a and role='student' and account_status='active') then raise exception 'FORBIDDEN';end if;
 return pg_catalog.jsonb_build_object('exams',coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
   'id',x.id,'batchId',x.batch_id,'batchName',b.name,'subjectId',x.subject_id,'subject',s.title,'title',x.title,'scheduledAt',x.scheduled_at,
   'maxMarks',x.max_marks,'passMarks',x.pass_marks,'examType',x.exam_type,'durationMinutes',x.duration_minutes,'instructions',x.instructions,
   'coverage',coalesce((select pg_catalog.jsonb_agg(u.title order by u.position) from public.syllabus_units u where u.id=any(x.coverage_unit_ids)),'[]'::jsonb),
   'upcoming',x.scheduled_at>pg_catalog.now() and r.result_status is distinct from 'published',
   'resultPublished',r.result_status='published',
   'participation',case when r.result_status='published' then r.attendance when x.scheduled_at>pg_catalog.now() then 'upcoming' else 'not_recorded' end,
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
