-- Exam stack port 3/6: the only way the exam stack writes into EduCentre's exam_results.
-- An OMR sheet scan writes the MCQ part, a CQ strip scan the CQ part (Shifat's Tales writeResult / writeCqResult in
-- src/lib/omr/service.ts and cq-service.ts), in one transaction with the scan rows:
--   * the other part is kept, marks = MCQ + CQ (trigger exam_result_sum_parts);
--   * MCQ + CQ above the exam's total, CQ above the CQ full marks, or a published result leaves the scan HELD;
--   * an earlier applied scan of the same kind for the Student becomes HELD / REPLACED_BY_NEWER_SCAN.
-- Callable only by the server (service_role); the TypeScript caller has already checked the device or the teacher.
-- Depends on: 20261226090100_exam_stack_schema.sql.
-- Undo: supabase/rollback/exam_stack_rollback.sql
begin;

create or replace function public.coaching_xs_write_scan_result(p_kind text,p_exam_id uuid,p_scan_id uuid,p_student_id uuid,p_part numeric,p_part_full numeric,p_actor uuid)
returns jsonb language plpgsql security definer set search_path='' as $fn$
declare x record;cur record;v_part numeric;v_other numeric;v_total numeric;v_enrollment uuid;
begin
 if p_kind not in ('MCQ','CQ') or p_exam_id is null or p_scan_id is null or p_student_id is null or p_part is null then raise exception 'INVALID_INPUT';end if;
 select e.id,e.batch_id,e.max_marks,e.status into x from public.exams e where e.id=p_exam_id;
 if not found then return pg_catalog.jsonb_build_object('ok',false,'reason','APPLY_FAILED');end if;
 perform 1 from public.exams where id=p_exam_id for update;
 select en.id into v_enrollment from public.enrollments en where en.batch_id=x.batch_id and en.student_id=p_student_id and en.status='active';
 if v_enrollment is null then
  update public.omr_scans set status='HELD',status_reason='APPLY_FAILED' where id=p_scan_id;
  return pg_catalog.jsonb_build_object('ok',false,'reason','APPLY_FAILED');
 end if;
 if exists(select 1 from public.exam_results r where r.exam_id=p_exam_id and r.result_status='published') then
  update public.omr_scans set status='HELD',status_reason='RESULTS_PUBLISHED' where id=p_scan_id;
  return pg_catalog.jsonb_build_object('ok',false,'reason','RESULTS_PUBLISHED');
 end if;
 -- MCQ: never below 0 or above the exam's total. CQ: as read, but not above the CQ full marks.
 if p_kind='MCQ' then v_part:=pg_catalog.round(least(greatest(p_part,0),x.max_marks),2);
 else
  v_part:=pg_catalog.round(p_part,2);
  if p_part_full is not null and v_part>p_part_full then
   update public.omr_scans set status='HELD',status_reason='OVER_CQ_FULL' where id=p_scan_id;
   return pg_catalog.jsonb_build_object('ok',false,'reason','OVER_CQ_FULL');
  end if;
 end if;
 select r.id,r.mcq_marks,r.cq_marks into cur from public.exam_results r where r.exam_id=p_exam_id and r.student_id=p_student_id for update;
 v_other:=case when p_kind='MCQ' then cur.cq_marks else cur.mcq_marks end;
 v_total:=pg_catalog.round(v_part+coalesce(v_other,0),2);
 if v_total>x.max_marks then
  update public.omr_scans set status='HELD',status_reason='OVER_TOTAL' where id=p_scan_id;
  return pg_catalog.jsonb_build_object('ok',false,'reason','OVER_TOTAL');
 end if;
 begin
  if cur.id is null then
   insert into public.exam_results(exam_id,student_id,marks,mcq_marks,cq_marks,result_status,rank,graded_by,attendance,remarks)
    values(p_exam_id,p_student_id,v_total,case when p_kind='MCQ' then v_part end,case when p_kind='CQ' then v_part end,'draft',null,p_actor,'attempted','');
  elsif p_kind='MCQ' then
   update public.exam_results set mcq_marks=v_part,attendance='attempted',rank=null,graded_by=p_actor,updated_at=pg_catalog.now() where id=cur.id and result_status='draft';
  else
   update public.exam_results set cq_marks=v_part,attendance='attempted',rank=null,graded_by=p_actor,updated_at=pg_catalog.now() where id=cur.id and result_status='draft';
  end if;
 exception when others then
  update public.omr_scans set status='HELD',status_reason='APPLY_FAILED' where id=p_scan_id;
  return pg_catalog.jsonb_build_object('ok',false,'reason','APPLY_FAILED');
 end;
 update public.omr_scans set status='HELD',status_reason='REPLACED_BY_NEWER_SCAN'
  where exam_id=p_exam_id and kind=p_kind and student_id=p_student_id and status='APPLIED' and id<>p_scan_id;
 update public.omr_scans set status='APPLIED',status_reason=null,applied_at=pg_catalog.now(),student_id=p_student_id,enrollment_id=v_enrollment where id=p_scan_id;
 if p_actor is not null then
  insert into public.audit_logs(actor_id,action,entity_id,details)
   values(p_actor,'academic.exam.result.scan.applied',p_scan_id,pg_catalog.jsonb_build_object('examId',p_exam_id,'studentId',p_student_id,'kind',p_kind,'part',v_part,'total',v_total));
 end if;
 return pg_catalog.jsonb_build_object('ok',true,'part',v_part,'total',v_total);
end;$fn$;
revoke all on function public.coaching_xs_write_scan_result(text,uuid,uuid,uuid,numeric,numeric,uuid) from public,anon,authenticated;
grant execute on function public.coaching_xs_write_scan_result(text,uuid,uuid,uuid,numeric,numeric,uuid) to service_role;

commit;
