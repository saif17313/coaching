-- Question bank: a question can be filed down to a subtopic (owner 2026-12-23), so papers and practice can be
-- picked by class > book > chapter > topic > subtopic. Adds one nullable column; existing questions keep no subtopic.
-- Purely additive and safe to run twice. Needs 20261228090000_preset_syllabus_6_8.sql (qb_subtopics) first.
-- Undo (by hand): remove the column qb_questions.subtopic_id.
begin;
alter table public.qb_questions add column if not exists subtopic_id uuid references public.qb_subtopics(id) on delete set null;
create index if not exists idx_qb_questions_subtopic on public.qb_questions(subtopic_id) where subtopic_id is not null;
commit;
