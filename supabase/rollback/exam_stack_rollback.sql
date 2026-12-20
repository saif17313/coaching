-- Undo of the exam stack port (supabase/migrations/20261226090000 .. 20261226090200 and later exam-stack files).
-- Run in the Supabase SQL Editor ONLY if you want the exam stack gone. Newest first. No existing EduCentre
-- table, student, payment or receipt is touched: only what the exam-stack migrations created is dropped.
-- exam_results rows stay; only their mcq_marks / cq_marks columns go (marks keeps the total).
begin;

-- 20261226090200_exam_stack_rpcs.sql
drop function if exists public.coaching_xs_write_scan_result(text,uuid,uuid,uuid,numeric,numeric,uuid);

-- 20261226090100_exam_stack_schema.sql
drop table if exists public.student_app_tokens, public.practice_attempts, public.practice_set_reads, public.practice_set_batches,
  public.practice_sets, public.qb_questions, public.qb_stimuli, public.qb_uploads, public.qb_topics, public.qb_chapters,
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
