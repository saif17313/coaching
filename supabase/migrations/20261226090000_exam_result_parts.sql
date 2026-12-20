-- Exam stack port 1/6 (Shifat's Tales 20261213040000_exam_results_mcq_cq): MCQ and CQ marks as two parts of one result.
-- An OMR scan writes the MCQ part, a CQ strip scan (or the teacher) writes the CQ part, and marks = MCQ + CQ whenever a
-- part is set. A result with neither part keeps one typed total, exactly as before. Publish, ranking and every reader of
-- exam_results.marks are unchanged. Purely additive.
-- Depends on: 20261027173510_offline_exam_attendance_and_details.sql (attendance, remarks).
-- Undo: supabase/rollback/exam_stack_rollback.sql
begin;

alter table public.exam_results
 add column if not exists mcq_marks numeric(10,2),
 add column if not exists cq_marks numeric(10,2);
alter table public.exam_results drop constraint if exists exam_result_mcq_marks_valid;
alter table public.exam_results add constraint exam_result_mcq_marks_valid check (mcq_marks is null or mcq_marks between 0 and 10000);
alter table public.exam_results drop constraint if exists exam_result_cq_marks_valid;
alter table public.exam_results add constraint exam_result_cq_marks_valid check (cq_marks is null or cq_marks between 0 and 10000);

-- Keeps marks = mcq_marks + cq_marks whenever a part is set; an absent result has no parts.
create or replace function public.coaching_exam_result_sum_parts() returns trigger language plpgsql set search_path='' as $fn$
begin
 if new.attendance='absent' then
  new.mcq_marks:=null;new.cq_marks:=null;
 elsif new.mcq_marks is not null or new.cq_marks is not null then
  new.marks:=pg_catalog.round(coalesce(new.mcq_marks,0)+coalesce(new.cq_marks,0),2);
 end if;
 return new;
end;$fn$;
revoke all on function public.coaching_exam_result_sum_parts() from public,anon,authenticated;
drop trigger if exists exam_result_sum_parts on public.exam_results;
create trigger exam_result_sum_parts before insert or update on public.exam_results for each row execute function public.coaching_exam_result_sum_parts();

-- Teacher records one Student's result with MCQ and CQ parts (either may be empty), or absent, as a draft.
-- Same checks and lock order as coaching_record_exam_attendance; the total is the sum of the parts.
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
 if x.scheduled_at>pg_catalog.now() then raise exception 'EXAM_NOT_HELD';end if;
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

commit;
