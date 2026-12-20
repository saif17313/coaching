-- Exam stack port 2/6: tables of the question bank, question papers, OMR bridge, CQ strips, practice sets and self
-- exams, ported from Shifat's Tales (files 20261212000000_omr_bridge.sql .. 20261214010000_self_exams.sql at e8fe5ab).
-- Changes from the reference: student ids point at public.profiles (EduCentre has no student_profiles), the
-- updated_at trigger is coaching_xs_touch(), and no table is readable or writable by anon or authenticated at all:
-- only the server (service_role) reads and writes them, after checking the teacher or student in TypeScript.
-- Results still go into EduCentre's exam_results only through the RPCs in 20261226090200_exam_stack_rpcs.sql.
-- Also creates the private Storage bucket educentre-exam-stack (question images, question papers, practice PDFs).
-- Depends on: 20261226090000_exam_result_parts.sql.
-- Undo: supabase/rollback/exam_stack_rollback.sql
begin;

create or replace function public.coaching_xs_touch() returns trigger language plpgsql set search_path='' as $fn$
begin new.updated_at:=pg_catalog.now(); return new; end;$fn$;
revoke all on function public.coaching_xs_touch() from public,anon,authenticated;

-- ===================== from Shifat's Tales 20261212000000_omr_bridge.sql =====================
-- Migration: OMR bridge
-- File: supabase/migrations/20261212000000_omr_bridge.sql
--
-- Lets the OMR scanner app read answer sheets for exams made on this site and
-- send the scans back. The app never talks to Supabase directly: it calls the
-- site's /api/omr/v1/* routes with a device token, and those routes use the
-- service role on the server.
--
-- Purely additive: no existing table or column changes.
--
-- Later phases (several centers, billing) will add an org_id column to these
-- tables; nothing here assumes a single center beyond the existing schema.

-- -------------------------------------------------------------------------
-- 1. OMR settings per exam (one row per exam that uses OMR sheets)
-- -------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.omr_exam_configs (
  exam_id UUID PRIMARY KEY REFERENCES public.exams(id) ON DELETE CASCADE,
  -- Short code printed on the sheet so a teacher can tell papers apart.
  sheet_code TEXT NOT NULL UNIQUE CHECK (sheet_code ~ '^[A-Z0-9]{6}$'),
  question_count INTEGER NOT NULL CHECK (question_count BETWEEN 1 AND 100),
  option_count INTEGER NOT NULL DEFAULT 4 CHECK (option_count = 4),
  -- 1 = no set code on the sheet; 2-4 = sets ক খ গ ঘ.
  set_count INTEGER NOT NULL DEFAULT 1 CHECK (set_count BETWEEN 1 AND 4),
  -- Roll = the last roll_digits digits of student_profiles.student_code.
  roll_digits INTEGER NOT NULL DEFAULT 3 CHECK (roll_digits BETWEEN 3 AND 5),
  marks_per_question NUMERIC(5, 2) NOT NULL DEFAULT 1 CHECK (marks_per_question > 0),
  negative_marks NUMERIC(5, 2) NOT NULL DEFAULT 0 CHECK (negative_marks >= 0),
  -- One array per set; per question the correct option (0-3 = ক-ঘ) or null
  -- when the question is not counted.
  answer_keys JSONB NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(answer_keys) = 'array'),
  scanning_open BOOLEAN NOT NULL DEFAULT false,
  -- Same number as SheetConfig.layoutVersion in the app.
  layout_version INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS set_omr_exam_configs_updated_at ON public.omr_exam_configs;
CREATE TRIGGER set_omr_exam_configs_updated_at
  BEFORE UPDATE ON public.omr_exam_configs
  FOR EACH ROW EXECUTE FUNCTION public.coaching_xs_touch();

-- -------------------------------------------------------------------------
-- 2. Paired scanner phones
-- -------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.omr_devices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL CHECK (char_length(name) BETWEEN 1 AND 60),
  -- sha256 of the bearer token; the token itself is shown to the app once.
  token_hash TEXT NOT NULL UNIQUE CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  paired_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  last_seen_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- One-time codes a teacher makes on the site and types into the app.
CREATE TABLE IF NOT EXISTS public.omr_pairing_codes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code_hash TEXT NOT NULL UNIQUE CHECK (code_hash ~ '^[0-9a-f]{64}$'),
  created_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  device_id UUID REFERENCES public.omr_devices(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_omr_pairing_codes_expires ON public.omr_pairing_codes(expires_at);

-- -------------------------------------------------------------------------
-- 3. Scans sent by the app
-- -------------------------------------------------------------------------
-- APPLIED    written into exam_results
-- UNMATCHED  no single active student in the batch has this roll
-- HELD       student found but not written (results published, newer scan,
--            missing answer key, ...); status_reason says why
-- DISCARDED  the teacher dismissed it
CREATE TABLE IF NOT EXISTS public.omr_scans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  exam_id UUID NOT NULL REFERENCES public.exams(id) ON DELETE CASCADE,
  device_id UUID REFERENCES public.omr_devices(id) ON DELETE SET NULL,
  -- Made by the app; sending the same scan twice returns the stored result.
  client_scan_id TEXT NOT NULL CHECK (client_scan_id ~ '^[A-Za-z0-9_-]{8,64}$'),
  roll TEXT NOT NULL CHECK (roll ~ '^[0-9]{1,10}$'),
  set_index INTEGER CHECK (set_index BETWEEN 0 AND 3),
  -- Per question: 0-3 = option, null = blank, -1 = invalid (multiple marks).
  answers JSONB NOT NULL CHECK (jsonb_typeof(answers) = 'array'),
  reviewed_count INTEGER NOT NULL DEFAULT 0 CHECK (reviewed_count >= 0),
  score NUMERIC(7, 2),
  correct_count INTEGER,
  wrong_count INTEGER,
  blank_count INTEGER,
  invalid_count INTEGER,
  status TEXT NOT NULL CHECK (status IN ('APPLIED', 'UNMATCHED', 'HELD', 'DISCARDED')),
  status_reason TEXT,
  student_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  enrollment_id UUID REFERENCES public.enrollments(id) ON DELETE SET NULL,
  applied_at TIMESTAMPTZ,
  scanned_at TIMESTAMPTZ NOT NULL,
  received_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT unique_omr_scan_per_device UNIQUE (device_id, client_scan_id)
);

CREATE INDEX IF NOT EXISTS idx_omr_scans_exam_status ON public.omr_scans(exam_id, status);
CREATE INDEX IF NOT EXISTS idx_omr_scans_exam_student ON public.omr_scans(exam_id, student_id);

DROP TRIGGER IF EXISTS set_omr_scans_updated_at ON public.omr_scans;
CREATE TRIGGER set_omr_scans_updated_at
  BEFORE UPDATE ON public.omr_scans
  FOR EACH ROW EXECUTE FUNCTION public.coaching_xs_touch();

-- -------------------------------------------------------------------------
-- 4. Row level security: teachers may read, only the server writes
-- -------------------------------------------------------------------------
ALTER TABLE public.omr_exam_configs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.omr_devices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.omr_pairing_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.omr_scans ENABLE ROW LEVEL SECURITY;

-- No policy on omr_pairing_codes: only the service role reads it.
REVOKE ALL ON public.omr_exam_configs FROM anon, authenticated;
REVOKE ALL ON public.omr_devices FROM anon, authenticated;
REVOKE ALL ON public.omr_pairing_codes FROM anon, authenticated;
REVOKE ALL ON public.omr_scans FROM anon, authenticated;
REVOKE ALL ON public.omr_exam_configs FROM anon, authenticated;
REVOKE ALL ON public.omr_devices FROM anon, authenticated;
REVOKE ALL ON public.omr_scans FROM anon, authenticated;
-- The token hash is never needed in the browser: teachers get every column
-- but that one.
REVOKE ALL ON public.omr_devices FROM anon, authenticated;

-- ===================== from Shifat's Tales 20261213000000_question_set_papers.sql =====================
-- Migration: question set generator
-- File: supabase/migrations/20261213000000_question_set_papers.sql
--
-- The question set generator (/teacher/question-sets) makes an MCQ paper in
-- up to four sets (ক খ গ ঘ) and joins it to one exam of a batch. The answer
-- keys go into omr_exam_configs (the OMR bridge), so the scanner app grades the
-- students' OMR sheets and the marks land in exam_results per student. This
-- table only remembers which paper was made for which exam, so the teacher can
-- find and reprint it later.
--
-- Needs 20261212000000_omr_bridge.sql first. Purely additive; safe to run again.

CREATE TABLE IF NOT EXISTS public.question_set_papers (
  -- One paper per exam. Making a new paper for the same exam replaces the row.
  exam_id UUID PRIMARY KEY REFERENCES public.exams(id) ON DELETE CASCADE,
  title TEXT NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 120),
  institution TEXT NOT NULL DEFAULT '' CHECK (char_length(institution) <= 120),
  subject TEXT NOT NULL DEFAULT '' CHECK (char_length(subject) <= 80),
  class_name TEXT NOT NULL DEFAULT '' CHECK (char_length(class_name) <= 40),
  question_count INTEGER NOT NULL CHECK (question_count BETWEEN 1 AND 100),
  set_count INTEGER NOT NULL CHECK (set_count BETWEEN 1 AND 4),
  -- The answer keys as the teacher made them, one array per set, each entry
  -- ক খ গ ঘ or '' (no answer). The keys used for grading live in
  -- omr_exam_configs and can be corrected there; this is the record of the paper.
  answer_keys JSONB NOT NULL CHECK (jsonb_typeof(answer_keys) = 'array'),
  -- R2 object key of the printed PDF (all sets + answer key), when it was stored.
  paper_key TEXT CHECK (paper_key IS NULL OR paper_key ~ '^question-sets/[0-9a-f-]{36}/[A-Za-z0-9._-]{1,80}$'),
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS question_set_papers_created_idx ON public.question_set_papers (created_at DESC);

DROP TRIGGER IF EXISTS set_question_set_papers_updated_at ON public.question_set_papers;
CREATE TRIGGER set_question_set_papers_updated_at
  BEFORE UPDATE ON public.question_set_papers
  FOR EACH ROW EXECUTE FUNCTION public.coaching_xs_touch();

-- The site writes through the service role on the server. Teachers may read.
ALTER TABLE public.question_set_papers ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.question_set_papers FROM anon, authenticated;
REVOKE ALL ON public.question_set_papers FROM anon, authenticated;

-- ===================== from Shifat's Tales 20261213010000_question_bank.sql =====================
-- Migration: question bank
-- File: supabase/migrations/20261213010000_question_bank.sql
--
-- Moves the question bank out of the teacher's browser (IndexedDB) into the
-- database, so every teacher sees the same bank on any device.
--
--   qb_classes > qb_subjects > qb_chapters > qb_topics   how the bank is organised
--   qb_uploads                                          one row per uploaded paper
--   qb_stimuli                                          a shared passage (উদ্দীপক) for a group of questions
--   qb_questions                                        MCQ, multi-statement MCQ and CQ
--
-- Question images (the crops cut from the uploaded page) live in Cloudflare R2
-- under question-bank/<uuid>.<ext>; the rows only keep the object key and the
-- crop geometry the paper maker needs. Only teachers may read the bank, and
-- only the server (service role) writes it.
--
-- Needs 20261213000000_question_set_papers.sql first. Purely additive: no
-- existing table or column changes. Safe to run again.

-- -------------------------------------------------------------------------
-- 1. How the bank is organised
-- -------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.qb_classes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL UNIQUE CHECK (char_length(btrim(name)) BETWEEN 1 AND 60),
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.qb_subjects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  class_id UUID NOT NULL REFERENCES public.qb_classes(id) ON DELETE RESTRICT,
  name TEXT NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 80),
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT qb_subjects_unique_name UNIQUE (class_id, name)
);

CREATE TABLE IF NOT EXISTS public.qb_chapters (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  subject_id UUID NOT NULL REFERENCES public.qb_subjects(id) ON DELETE RESTRICT,
  name TEXT NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 120),
  -- Chapter number in the book, when it has one.
  chapter_no INTEGER CHECK (chapter_no IS NULL OR chapter_no BETWEEN 0 AND 999),
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT qb_chapters_unique_name UNIQUE (subject_id, name)
);

CREATE TABLE IF NOT EXISTS public.qb_topics (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  chapter_id UUID NOT NULL REFERENCES public.qb_chapters(id) ON DELETE RESTRICT,
  name TEXT NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 120),
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT qb_topics_unique_name UNIQUE (chapter_id, name)
);

CREATE INDEX IF NOT EXISTS idx_qb_subjects_class ON public.qb_subjects(class_id);
CREATE INDEX IF NOT EXISTS idx_qb_chapters_subject ON public.qb_chapters(subject_id);
CREATE INDEX IF NOT EXISTS idx_qb_topics_chapter ON public.qb_topics(chapter_id);


-- -------------------------------------------------------------------------
-- 2. Uploaded papers
-- -------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.qb_uploads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  -- The name the teacher gave the paper ("অধ্যায় ২ মডেল টেস্ট"), else the file name.
  source_name TEXT NOT NULL CHECK (char_length(btrim(source_name)) BETWEEN 1 AND 160),
  -- UPLOAD = cut from a paper on the site, IMPORT = moved from the old
  -- in-browser bank, MANUAL = added one by one.
  origin TEXT NOT NULL DEFAULT 'UPLOAD' CHECK (origin IN ('UPLOAD', 'IMPORT', 'MANUAL')),
  page_count INTEGER CHECK (page_count IS NULL OR page_count BETWEEN 0 AND 500),
  question_count INTEGER NOT NULL DEFAULT 0 CHECK (question_count >= 0),
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_qb_uploads_created ON public.qb_uploads(created_at DESC);

-- -------------------------------------------------------------------------
-- 3. Shared passages (উদ্দীপক) and questions
-- -------------------------------------------------------------------------
-- parts: the crops of one passage or question, in reading order. Each entry is
--   { "key": "question-bank/<uuid>.webp", "w", "h", "pageWidth", "numberW",
--     "lineTop", "lineH", "opts": {...} | null }
-- which is the paper maker's Part with the image replaced by its R2 key.
CREATE TABLE IF NOT EXISTS public.qb_stimuli (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  upload_id UUID REFERENCES public.qb_uploads(id) ON DELETE SET NULL,
  parts JSONB NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(parts) = 'array'),
  body_text TEXT NOT NULL DEFAULT '' CHECK (char_length(body_text) <= 8000),
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- MCQ        one question, four options, one answer
-- MCQ_MULTI  বহুপদী সমাপ্তিসূচক: i, ii, iii statements, then four options
-- CQ         সৃজনশীল: passage + ক খ গ ঘ parts, each with marks (cq_parts)
--
-- DRAFT questions still miss something (answer, chapter); READY ones can go
-- on a paper.
CREATE TABLE IF NOT EXISTS public.qb_questions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  qtype TEXT NOT NULL DEFAULT 'MCQ' CHECK (qtype IN ('MCQ', 'MCQ_MULTI', 'CQ')),
  class_id UUID NOT NULL REFERENCES public.qb_classes(id) ON DELETE RESTRICT,
  subject_id UUID NOT NULL REFERENCES public.qb_subjects(id) ON DELETE RESTRICT,
  chapter_id UUID REFERENCES public.qb_chapters(id) ON DELETE RESTRICT,
  topic_id UUID REFERENCES public.qb_topics(id) ON DELETE SET NULL,
  stimulus_id UUID REFERENCES public.qb_stimuli(id) ON DELETE RESTRICT,
  -- Position of the question under its passage (1, 2, ...).
  stimulus_order INTEGER CHECK (stimulus_order IS NULL OR stimulus_order BETWEEN 1 AND 50),
  parts JSONB NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(parts) = 'array'),
  -- Typed text, for search and for questions added without an image.
  question_text TEXT NOT NULL DEFAULT '' CHECK (char_length(question_text) <= 8000),
  -- MCQ option texts, when known: four strings ('' when not typed).
  options JSONB NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(options) = 'array'),
  -- MCQ: correct option 0-3 (ক খ গ ঘ), null when not given yet.
  answer SMALLINT CHECK (answer IS NULL OR answer BETWEEN 0 AND 3),
  explanation TEXT NOT NULL DEFAULT '' CHECK (char_length(explanation) <= 8000),
  -- CQ: [{ "label": "ক", "marks": 1, "text": "", "hint": "" }, ...]
  cq_parts JSONB NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(cq_parts) = 'array'),
  difficulty TEXT CHECK (difficulty IS NULL OR difficulty IN ('EASY', 'MEDIUM', 'HARD')),
  -- Free tags: "বোর্ড", "মডেল টেস্ট", or the teacher's own.
  tags TEXT[] NOT NULL DEFAULT '{}' CHECK (cardinality(tags) <= 20),
  board_name TEXT NOT NULL DEFAULT '' CHECK (char_length(board_name) <= 60),
  board_year INTEGER CHECK (board_year IS NULL OR board_year BETWEEN 1990 AND 2100),
  upload_id UUID REFERENCES public.qb_uploads(id) ON DELETE SET NULL,
  -- Number printed on the source paper.
  source_no INTEGER CHECK (source_no IS NULL OR source_no BETWEEN 1 AND 1000),
  status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'READY')),
  -- Filled from scans later: how often it was on a paper and how often answered right.
  times_used INTEGER NOT NULL DEFAULT 0 CHECK (times_used >= 0),
  times_answered INTEGER NOT NULL DEFAULT 0 CHECK (times_answered >= 0),
  times_correct INTEGER NOT NULL DEFAULT 0 CHECK (times_correct >= 0),
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- A READY MCQ must have its answer and chapter.
  CONSTRAINT qb_questions_ready_mcq CHECK (
    status = 'DRAFT' OR qtype = 'CQ' OR (answer IS NOT NULL AND chapter_id IS NOT NULL)
  ),
  CONSTRAINT qb_questions_ready_cq CHECK (
    status = 'DRAFT' OR qtype <> 'CQ' OR chapter_id IS NOT NULL
  )
);

CREATE INDEX IF NOT EXISTS idx_qb_questions_subject ON public.qb_questions(subject_id, chapter_id);
CREATE INDEX IF NOT EXISTS idx_qb_questions_class ON public.qb_questions(class_id);
CREATE INDEX IF NOT EXISTS idx_qb_questions_topic ON public.qb_questions(topic_id);
CREATE INDEX IF NOT EXISTS idx_qb_questions_stimulus ON public.qb_questions(stimulus_id, stimulus_order);
CREATE INDEX IF NOT EXISTS idx_qb_questions_upload ON public.qb_questions(upload_id);
CREATE INDEX IF NOT EXISTS idx_qb_questions_created ON public.qb_questions(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_qb_questions_tags ON public.qb_questions USING GIN (tags);

-- -------------------------------------------------------------------------
-- 4. updated_at
-- -------------------------------------------------------------------------
DROP TRIGGER IF EXISTS set_qb_classes_updated_at ON public.qb_classes;
CREATE TRIGGER set_qb_classes_updated_at BEFORE UPDATE ON public.qb_classes
  FOR EACH ROW EXECUTE FUNCTION public.coaching_xs_touch();
DROP TRIGGER IF EXISTS set_qb_subjects_updated_at ON public.qb_subjects;
CREATE TRIGGER set_qb_subjects_updated_at BEFORE UPDATE ON public.qb_subjects
  FOR EACH ROW EXECUTE FUNCTION public.coaching_xs_touch();
DROP TRIGGER IF EXISTS set_qb_chapters_updated_at ON public.qb_chapters;
CREATE TRIGGER set_qb_chapters_updated_at BEFORE UPDATE ON public.qb_chapters
  FOR EACH ROW EXECUTE FUNCTION public.coaching_xs_touch();
DROP TRIGGER IF EXISTS set_qb_topics_updated_at ON public.qb_topics;
CREATE TRIGGER set_qb_topics_updated_at BEFORE UPDATE ON public.qb_topics
  FOR EACH ROW EXECUTE FUNCTION public.coaching_xs_touch();
DROP TRIGGER IF EXISTS set_qb_stimuli_updated_at ON public.qb_stimuli;
CREATE TRIGGER set_qb_stimuli_updated_at BEFORE UPDATE ON public.qb_stimuli
  FOR EACH ROW EXECUTE FUNCTION public.coaching_xs_touch();
DROP TRIGGER IF EXISTS set_qb_questions_updated_at ON public.qb_questions;
CREATE TRIGGER set_qb_questions_updated_at BEFORE UPDATE ON public.qb_questions
  FOR EACH ROW EXECUTE FUNCTION public.coaching_xs_touch();

-- -------------------------------------------------------------------------
-- 5. Row level security: teachers may read, only the server writes,
--    students and visitors see nothing.
-- -------------------------------------------------------------------------
ALTER TABLE public.qb_classes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.qb_subjects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.qb_chapters ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.qb_topics ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.qb_uploads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.qb_stimuli ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.qb_questions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.qb_classes, public.qb_subjects, public.qb_chapters, public.qb_topics,
  public.qb_uploads, public.qb_stimuli, public.qb_questions FROM anon, authenticated;
REVOKE ALL ON public.qb_classes, public.qb_subjects, public.qb_chapters,
  public.qb_topics, public.qb_uploads, public.qb_stimuli, public.qb_questions FROM anon, authenticated;

-- ===================== from Shifat's Tales 20261213020000_question_set_paper_questions.sql =====================
-- The question set generator remembers which bank questions went on each exam paper,
-- so the pick screen can put questions used in the last 30 days at the bottom and say where they came up.
-- Safe to run more than once. Until it is run, papers are still joined to exams, only without this list.

ALTER TABLE public.question_set_papers
  ADD COLUMN IF NOT EXISTS question_ids UUID[] NOT NULL DEFAULT '{}';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'question_set_papers_question_ids_max'
  ) THEN
    ALTER TABLE public.question_set_papers
      ADD CONSTRAINT question_set_papers_question_ids_max CHECK (cardinality(question_ids) <= 100);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS question_set_papers_updated_idx
  ON public.question_set_papers (updated_at DESC);

-- ===================== from Shifat's Tales 20261213030000_omr_roll_six_digits.sql =====================
-- Rolls on OMR sheets may now have up to 6 digits (was 3 to 5).
-- The scanner app already reads 1 to 10 roll digits; only this check held it back.
ALTER TABLE public.omr_exam_configs
  DROP CONSTRAINT IF EXISTS omr_exam_configs_roll_digits_check;

ALTER TABLE public.omr_exam_configs
  ADD CONSTRAINT omr_exam_configs_roll_digits_check CHECK (roll_digits BETWEEN 3 AND 6);

-- ===================== from Shifat's Tales 20261213050000_omr_cq_strip.sql =====================
-- Migration: CQ answer-script strip
-- File: supabase/migrations/20261213050000_omr_cq_strip.sql
--
-- A small strip stuck on a written (CQ) answer script: the student fills
-- their roll, the teacher fills the marks, and the scanner app reads both and
-- sends them here. The mark goes into exam_results.cq_marks, next to the MCQ
-- part the OMR sheet writes.
--
-- Purely additive:
--   1. omr_cq_configs: one row per exam that uses CQ strips
--   2. omr_scans.kind: MCQ (the OMR sheet, as before) or CQ (a strip). For a
--      CQ scan, score holds the marks read and answers is an empty list.
-- Every existing scan becomes kind MCQ, so nothing about them changes.

-- -------------------------------------------------------------------------
-- 1. CQ strip settings per exam
-- -------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.omr_cq_configs (
  exam_id UUID PRIMARY KEY REFERENCES public.exams(id) ON DELETE CASCADE,
  -- Printed in the strip's code cells (20 bits) and as digits, so the app
  -- knows which exam a strip belongs to.
  strip_code INTEGER NOT NULL UNIQUE CHECK (strip_code BETWEEN 1 AND 1048575),
  -- Roll = the last roll_digits digits of student_profiles.student_code.
  roll_digits INTEGER NOT NULL DEFAULT 3 CHECK (roll_digits BETWEEN 3 AND 6),
  scanning_open BOOLEAN NOT NULL DEFAULT true,
  -- Same number as CQ_STRIP_LAYOUT_VERSION in src/lib/omr/cq-strip-layout.ts.
  layout_version INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS set_omr_cq_configs_updated_at ON public.omr_cq_configs;
CREATE TRIGGER set_omr_cq_configs_updated_at
  BEFORE UPDATE ON public.omr_cq_configs
  FOR EACH ROW EXECUTE FUNCTION public.coaching_xs_touch();

ALTER TABLE public.omr_cq_configs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.omr_cq_configs FROM anon, authenticated;
REVOKE ALL ON public.omr_cq_configs FROM anon, authenticated;

-- -------------------------------------------------------------------------
-- 2. Scans: MCQ sheet or CQ strip
-- -------------------------------------------------------------------------
ALTER TABLE public.omr_scans
  ADD COLUMN IF NOT EXISTS kind TEXT NOT NULL DEFAULT 'MCQ';

ALTER TABLE public.omr_scans DROP CONSTRAINT IF EXISTS omr_scans_kind_check;
ALTER TABLE public.omr_scans
  ADD CONSTRAINT omr_scans_kind_check CHECK (kind IN ('MCQ', 'CQ'));

CREATE INDEX IF NOT EXISTS idx_omr_scans_exam_kind_student ON public.omr_scans(exam_id, kind, student_id);

-- ===================== from Shifat's Tales 20261213060000_question_set_paper_set_order.sql =====================
-- Each set of a generated paper prints the questions in its own order. The
-- result pages need to know which bank question each printed number was on
-- every set, to show a student their chapters and the teacher each question.
-- One JSON array per set (ক খ গ ঘ in order); each entry is a bank question id
-- or null for a question that is not from the bank.
-- Safe to run more than once. Until it is run, papers are still joined to
-- exams, and result pages only match single-set papers to the bank.

ALTER TABLE public.question_set_papers
  ADD COLUMN IF NOT EXISTS set_question_ids JSONB;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'question_set_papers_set_question_ids_shape'
  ) THEN
    ALTER TABLE public.question_set_papers
      ADD CONSTRAINT question_set_papers_set_question_ids_shape CHECK (
        set_question_ids IS NULL
        OR (jsonb_typeof(set_question_ids) = 'array' AND jsonb_array_length(set_question_ids) BETWEEN 1 AND 4)
      );
  END IF;
END $$;

-- ===================== from Shifat's Tales 20261214000000_practice_sets.sql =====================
-- Migration: practice PDFs for students
-- File: supabase/migrations/20261214000000_practice_sets.sql
--
-- A teacher picks questions in the question bank (a few, or a whole chapter,
-- up to 1000) and presses "ছাত্রদের পাঠাও". The browser draws the pages, makes
-- one PDF and puts it in Cloudflare R2 under practice-sets/<id>/<file>.pdf.
-- These tables remember which PDF went to which batches, and which students
-- downloaded it. Students only read it; there is no scan and no mark here.
--
--   practice_sets          one row per PDF sent
--   practice_set_batches   which batches get it
--   practice_set_reads     who downloaded it, and how many times
--
-- `kind` leaves room for the self exam later (SELF_EXAM); for now every row is
-- READ. Nothing is written to exam_results, so practice never mixes with real
-- exam marks.
--
-- Needs 20261213010000_question_bank.sql first. Purely additive: no existing
-- table or column changes. Safe to run again.

CREATE TABLE IF NOT EXISTS public.practice_sets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kind TEXT NOT NULL DEFAULT 'READ' CHECK (kind IN ('READ', 'SELF_EXAM')),
  title TEXT NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 120),
  -- who sent it, as the students should read it ("শিফাত স্যার"); the site has one teacher account
  sender_name TEXT NOT NULL DEFAULT '' CHECK (char_length(sender_name) <= 80),
  note TEXT NOT NULL DEFAULT '' CHECK (char_length(note) <= 300),
  subject TEXT NOT NULL DEFAULT '' CHECK (char_length(subject) <= 80),
  class_name TEXT NOT NULL DEFAULT '' CHECK (char_length(class_name) <= 60),
  chapters TEXT NOT NULL DEFAULT '' CHECK (char_length(chapters) <= 400),
  -- the bank questions in the PDF, in printed order
  question_ids UUID[] NOT NULL,
  question_count INTEGER NOT NULL CHECK (question_count BETWEEN 1 AND 1000),
  -- END: all answers on the last pages · INLINE: under each question · NONE: no answers
  answer_place TEXT NOT NULL DEFAULT 'END' CHECK (answer_place IN ('END', 'INLINE', 'NONE')),
  columns INTEGER NOT NULL DEFAULT 2 CHECK (columns BETWEEN 1 AND 3),
  page_count INTEGER NOT NULL CHECK (page_count BETWEEN 1 AND 2000),
  pdf_key TEXT NOT NULL CHECK (pdf_key ~ '^practice-sets/[0-9a-f-]{36}/[A-Za-z0-9._-]{1,80}$'),
  pdf_bytes BIGINT NOT NULL CHECK (pdf_bytes > 0),
  -- students see it from opens_at; closes_at NULL = always
  opens_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  closes_at TIMESTAMPTZ,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT practice_sets_window CHECK (closes_at IS NULL OR closes_at > opens_at),
  CONSTRAINT practice_sets_count CHECK (cardinality(question_ids) = question_count)
);

CREATE INDEX IF NOT EXISTS practice_sets_created_idx ON public.practice_sets (created_at DESC);

DROP TRIGGER IF EXISTS set_practice_sets_updated_at ON public.practice_sets;
CREATE TRIGGER set_practice_sets_updated_at
  BEFORE UPDATE ON public.practice_sets
  FOR EACH ROW EXECUTE FUNCTION public.coaching_xs_touch();

CREATE TABLE IF NOT EXISTS public.practice_set_batches (
  practice_set_id UUID NOT NULL REFERENCES public.practice_sets(id) ON DELETE CASCADE,
  batch_id UUID NOT NULL REFERENCES public.batches(id) ON DELETE CASCADE,
  PRIMARY KEY (practice_set_id, batch_id)
);

CREATE INDEX IF NOT EXISTS practice_set_batches_batch_idx ON public.practice_set_batches (batch_id);

CREATE TABLE IF NOT EXISTS public.practice_set_reads (
  practice_set_id UUID NOT NULL REFERENCES public.practice_sets(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  first_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  times INTEGER NOT NULL DEFAULT 1 CHECK (times >= 1),
  PRIMARY KEY (practice_set_id, student_id)
);

-- Counts a download: a new row the first time, then times + 1. Called by the
-- site's server (service role) only.
CREATE OR REPLACE FUNCTION public.record_practice_read(p_set UUID, p_student UUID)
RETURNS VOID
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $$
  INSERT INTO public.practice_set_reads (practice_set_id, student_id)
  VALUES (p_set, p_student)
  ON CONFLICT (practice_set_id, student_id)
  DO UPDATE SET last_at = now(), times = public.practice_set_reads.times + 1;
$$;

REVOKE ALL ON FUNCTION public.record_practice_read(UUID, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_practice_read(UUID, UUID) TO service_role;

-- The site reads and writes through the service role on the server, after its
-- own teacher / student checks. Signed-in teachers may also read directly.
ALTER TABLE public.practice_sets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.practice_set_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.practice_set_reads ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.practice_sets, public.practice_set_batches, public.practice_set_reads FROM anon, authenticated;
REVOKE ALL ON public.practice_sets, public.practice_set_batches, public.practice_set_reads FROM anon, authenticated;

-- ===================== from Shifat's Tales 20261214010000_self_exams.sql =====================
-- Migration: self exams for students (practice sets of kind SELF_EXAM)
-- File: supabase/migrations/20261214010000_self_exams.sql
--
-- A teacher picks up to 100 bank questions and sends them as a "সেলফ পরীক্ষা".
-- The PDF has the questions and, on its last page, an OMR answer sheet with a
-- QR code. A student fills the sheet at home, scans it with the app (student
-- mode), and the site marks it at once and shows the right answers.
--
--   practice_sets          + marks, negative marks, time and attempt limit
--   practice_attempts      one row per sheet a student submits
--   student_app_tokens     a student's sign-in on the app (only a hash is kept)
--
-- Self-exam marks never go into exam_results, so they never mix with real
-- exam marks or rankings.
--
-- Needs 20261214000000_practice_sets.sql first. Purely additive. Safe to run
-- again.

ALTER TABLE public.practice_sets
  ADD COLUMN IF NOT EXISTS marks_per_question NUMERIC(5,2) NOT NULL DEFAULT 1
    CHECK (marks_per_question > 0 AND marks_per_question <= 100),
  ADD COLUMN IF NOT EXISTS negative_marks NUMERIC(5,2) NOT NULL DEFAULT 0
    CHECK (negative_marks >= 0 AND negative_marks <= 100),
  -- suggested time, printed on the paper; the app does not stop anyone
  ADD COLUMN IF NOT EXISTS duration_minutes INTEGER
    CHECK (duration_minutes IS NULL OR duration_minutes BETWEEN 1 AND 600),
  -- NULL = as many times as they like
  ADD COLUMN IF NOT EXISTS max_attempts INTEGER
    CHECK (max_attempts IS NULL OR max_attempts BETWEEN 1 AND 50);

-- One OMR sheet holds at most 100 questions.
ALTER TABLE public.practice_sets DROP CONSTRAINT IF EXISTS practice_sets_self_exam_size;
ALTER TABLE public.practice_sets ADD CONSTRAINT practice_sets_self_exam_size
  CHECK (kind <> 'SELF_EXAM' OR question_count <= 100);

CREATE INDEX IF NOT EXISTS practice_sets_kind_idx ON public.practice_sets (kind, opens_at DESC);

CREATE TABLE IF NOT EXISTS public.practice_attempts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  practice_set_id UUID NOT NULL REFERENCES public.practice_sets(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  attempt_no INTEGER NOT NULL CHECK (attempt_no >= 1),
  -- SCAN: a sheet scanned with the app · WEB: answered on the site (later)
  source TEXT NOT NULL DEFAULT 'SCAN' CHECK (source IN ('SCAN', 'WEB')),
  -- the app's own id for this submit, so a retry never makes a second row
  client_id TEXT CHECK (client_id IS NULL OR client_id ~ '^[A-Za-z0-9_-]{8,64}$'),
  -- one value per question in printed order: 0-3 = ক-ঘ, -1 = blank, -2 = more than one
  answers SMALLINT[] NOT NULL,
  -- the right answers when it was marked (-1 = the bank had none)
  answer_key SMALLINT[] NOT NULL,
  correct_count INTEGER NOT NULL CHECK (correct_count >= 0),
  wrong_count INTEGER NOT NULL CHECK (wrong_count >= 0),
  blank_count INTEGER NOT NULL CHECK (blank_count >= 0),
  score NUMERIC(8,2) NOT NULL,
  total_marks NUMERIC(8,2) NOT NULL CHECK (total_marks > 0),
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT practice_attempts_sizes CHECK (
    cardinality(answers) = cardinality(answer_key)
    AND cardinality(answers) BETWEEN 1 AND 100
    AND correct_count + wrong_count + blank_count <= cardinality(answers)
  ),
  CONSTRAINT practice_attempts_no UNIQUE (practice_set_id, student_id, attempt_no)
);

CREATE UNIQUE INDEX IF NOT EXISTS practice_attempts_client_idx
  ON public.practice_attempts (student_id, client_id) WHERE client_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS practice_attempts_student_idx
  ON public.practice_attempts (student_id, submitted_at DESC);
CREATE INDEX IF NOT EXISTS practice_attempts_set_idx
  ON public.practice_attempts (practice_set_id, submitted_at DESC);

-- Saves a marked sheet. Numbers the attempt, keeps to the set's attempt limit,
-- and returns the row already saved when the same client_id comes again.
-- Called by the site's server (service role) only, after its own checks.
CREATE OR REPLACE FUNCTION public.submit_practice_attempt(
  p_set UUID,
  p_student UUID,
  p_client_id TEXT,
  p_source TEXT,
  p_answers SMALLINT[],
  p_key SMALLINT[],
  p_correct INTEGER,
  p_wrong INTEGER,
  p_blank INTEGER,
  p_score NUMERIC,
  p_total NUMERIC
)
RETURNS SETOF public.practice_attempts
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_max INTEGER;
  v_next INTEGER;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(p_set::text || ':' || p_student::text, 0));

  IF p_client_id IS NOT NULL THEN
    RETURN QUERY SELECT * FROM public.practice_attempts
      WHERE student_id = p_student AND client_id = p_client_id;
    IF FOUND THEN
      RETURN;
    END IF;
  END IF;

  SELECT max_attempts INTO v_max FROM public.practice_sets WHERE id = p_set;
  SELECT COALESCE(MAX(attempt_no), 0) + 1 INTO v_next
    FROM public.practice_attempts
    WHERE practice_set_id = p_set AND student_id = p_student;
  IF v_max IS NOT NULL AND v_next > v_max THEN
    RAISE EXCEPTION 'ATTEMPTS_USED' USING ERRCODE = 'P0001';
  END IF;

  RETURN QUERY INSERT INTO public.practice_attempts (
    practice_set_id, student_id, attempt_no, source, client_id, answers, answer_key,
    correct_count, wrong_count, blank_count, score, total_marks
  ) VALUES (
    p_set, p_student, v_next, p_source, p_client_id, p_answers, p_key,
    p_correct, p_wrong, p_blank, p_score, p_total
  ) RETURNING *;
END;
$$;

REVOKE ALL ON FUNCTION public.submit_practice_attempt(UUID, UUID, TEXT, TEXT, SMALLINT[], SMALLINT[], INTEGER, INTEGER, INTEGER, NUMERIC, NUMERIC)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.submit_practice_attempt(UUID, UUID, TEXT, TEXT, SMALLINT[], SMALLINT[], INTEGER, INTEGER, INTEGER, NUMERIC, NUMERIC)
  TO service_role;

CREATE TABLE IF NOT EXISTS public.student_app_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  device_name TEXT NOT NULL DEFAULT '' CHECK (char_length(device_name) <= 80),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  revoked_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS student_app_tokens_profile_idx
  ON public.student_app_tokens (profile_id, created_at DESC);

-- Teachers may read self-exam results directly; everything else goes through
-- the site's server. Nobody reads app tokens except the server.
ALTER TABLE public.practice_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_app_tokens ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.practice_attempts, public.student_app_tokens FROM anon, authenticated;
REVOKE ALL ON public.practice_attempts FROM anon, authenticated;
REVOKE ALL ON public.student_app_tokens FROM anon, authenticated;

-- Only the server reads and writes these tables.
revoke all on public.omr_exam_configs from anon, authenticated;
grant select, insert, update, delete on public.omr_exam_configs to service_role;
revoke all on public.omr_devices from anon, authenticated;
grant select, insert, update, delete on public.omr_devices to service_role;
revoke all on public.omr_pairing_codes from anon, authenticated;
grant select, insert, update, delete on public.omr_pairing_codes to service_role;
revoke all on public.omr_scans from anon, authenticated;
grant select, insert, update, delete on public.omr_scans to service_role;
revoke all on public.omr_cq_configs from anon, authenticated;
grant select, insert, update, delete on public.omr_cq_configs to service_role;
revoke all on public.question_set_papers from anon, authenticated;
grant select, insert, update, delete on public.question_set_papers to service_role;
revoke all on public.qb_classes from anon, authenticated;
grant select, insert, update, delete on public.qb_classes to service_role;
revoke all on public.qb_subjects from anon, authenticated;
grant select, insert, update, delete on public.qb_subjects to service_role;
revoke all on public.qb_chapters from anon, authenticated;
grant select, insert, update, delete on public.qb_chapters to service_role;
revoke all on public.qb_topics from anon, authenticated;
grant select, insert, update, delete on public.qb_topics to service_role;
revoke all on public.qb_uploads from anon, authenticated;
grant select, insert, update, delete on public.qb_uploads to service_role;
revoke all on public.qb_stimuli from anon, authenticated;
grant select, insert, update, delete on public.qb_stimuli to service_role;
revoke all on public.qb_questions from anon, authenticated;
grant select, insert, update, delete on public.qb_questions to service_role;
revoke all on public.practice_sets from anon, authenticated;
grant select, insert, update, delete on public.practice_sets to service_role;
revoke all on public.practice_set_batches from anon, authenticated;
grant select, insert, update, delete on public.practice_set_batches to service_role;
revoke all on public.practice_set_reads from anon, authenticated;
grant select, insert, update, delete on public.practice_set_reads to service_role;
revoke all on public.practice_attempts from anon, authenticated;
grant select, insert, update, delete on public.practice_attempts to service_role;
revoke all on public.student_app_tokens from anon, authenticated;
grant select, insert, update, delete on public.student_app_tokens to service_role;

-- Private files of the exam stack: question crops (question-bank/...), question papers (question-sets/...),
-- practice PDFs (practice-sets/...). Read and written only by the server with signed URLs.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
 values('educentre-exam-stack','educentre-exam-stack',false,52428800,array['image/webp','image/jpeg','image/png','application/pdf'])
 on conflict (id) do nothing;

commit;
