if (process.env.NODE_ENV !== "test" && !process.env.NODE_TEST_CONTEXT) {
  require("server-only");
}
/**
 * Reads what the student and teacher result pages need. Every function takes
 * the database client from the caller, who has already checked who may see
 * what: student pages pass the service client only after checking the
 * student's own enrollment and that the result is published, because a
 * student can't read OMR scans or other students' marks through RLS.
 */
import { splitFullMarks } from "@/lib/exams/mark-parts";
import {
  chapterBreakdown,
  countAnswers,
  examStats,
  questionAnalysis,
  reviewAnswers,
  setQuestionOrder,
  type AnswerCounts,
  type BankQuestionInfo,
  type ChapterStat,
  type ExamStats,
  type Level,
  type PaperOrderSource,
  type QuestionStat,
  type ReviewRow,
} from "./insights";

type Db = any;

export interface OmrConfigInfo {
  questionCount: number;
  setCount: number;
  marksPerQuestion: number;
  negativeMarks: number;
  answerKeys: (number | null)[][];
}

const toKey = (row: unknown): (number | null)[] =>
  Array.isArray(row) ? row.map((v) => (typeof v === "number" && v >= 0 && v <= 3 ? v : null)) : [];

const toAnswers = (row: unknown): (number | null)[] =>
  Array.isArray(row) ? row.map((v) => (typeof v === "number" && v >= -1 && v <= 3 ? v : null)) : [];

function configFrom(row: any): OmrConfigInfo | null {
  if (!row) return null;
  return {
    questionCount: Number(row.question_count) || 0,
    setCount: Number(row.set_count) || 1,
    marksPerQuestion: Number(row.marks_per_question) || 1,
    negativeMarks: Number(row.negative_marks) || 0,
    answerKeys: Array.isArray(row.answer_keys) ? row.answer_keys.map(toKey) : [],
  };
}

const CONFIG_COLS = "exam_id, question_count, set_count, marks_per_question, negative_marks, answer_keys";

/** The paper's per-set question order; works before and after the set_question_ids column exists. */
async function loadPapers(db: Db, examIds: string[]): Promise<Map<string, PaperOrderSource>> {
  const out = new Map<string, PaperOrderSource>();
  if (!examIds.length) return out;
  let res = await db.from("question_set_papers").select("exam_id, set_count, question_count, question_ids, set_question_ids").in("exam_id", examIds);
  if (res.error) res = await db.from("question_set_papers").select("exam_id, set_count, question_count, question_ids").in("exam_id", examIds);
  if (res.error) res = await db.from("question_set_papers").select("exam_id, set_count, question_count").in("exam_id", examIds);
  for (const r of res.data ?? []) out.set(r.exam_id, r);
  return out;
}

/** Chapter, text and explanation of bank questions. */
export async function loadBankInfo(db: Db, ids: string[]): Promise<Map<string, BankQuestionInfo>> {
  const out = new Map<string, BankQuestionInfo>();
  const unique = [...new Set(ids.filter(Boolean))];
  if (!unique.length) return out;
  const { data: qs, error } = await db
    .from("qb_questions")
    .select("id, chapter_id, question_text, explanation, difficulty")
    .in("id", unique);
  if (error || !qs) return out;
  const chapterIds = [...new Set(qs.map((q: any) => q.chapter_id).filter(Boolean))];
  const chapters = new Map<string, { name: string; no: number | null }>();
  if (chapterIds.length) {
    const { data: ch } = await db.from("qb_chapters").select("id, name, chapter_no").in("id", chapterIds);
    for (const c of ch ?? []) chapters.set(c.id, { name: c.name, no: c.chapter_no ?? null });
  }
  for (const q of qs) {
    const c = q.chapter_id ? chapters.get(q.chapter_id) : undefined;
    out.set(q.id, {
      id: q.id,
      chapterId: q.chapter_id ?? null,
      chapterName: c?.name ?? null,
      chapterNo: c?.no ?? null,
      questionText: q.question_text ?? "",
      explanation: q.explanation ?? "",
      difficulty: (q.difficulty as Level | null) ?? null,
    });
  }
  return out;
}

// ---------------------------------------------------------------------------
// One student's MCQ sheet
// ---------------------------------------------------------------------------

export interface StudentSheetReview {
  setIndex: number | null;
  scannedAt: string | null;
  rows: ReviewRow[];
  counts: AnswerCounts;
  chapters: ChapterStat[];
  /** whether the paper said which bank question each number was */
  linkedToBank: boolean;
}

/** The newest MCQ scan written into each student's result, per exam. */
async function appliedScans(db: Db, filter: { examIds: string[]; studentId?: string }) {
  if (!filter.examIds.length) return [] as any[];
  let q = db
    .from("omr_scans")
    .select("exam_id, student_id, set_index, answers, scanned_at, kind")
    .in("exam_id", filter.examIds)
    .eq("status", "APPLIED")
    .order("scanned_at", { ascending: false });
  if (filter.studentId) q = q.eq("student_id", filter.studentId);
  const { data, error } = await q;
  if (error) return [];
  const seen = new Set<string>();
  const out: any[] = [];
  for (const s of data ?? []) {
    if (s.kind && s.kind !== "MCQ") continue;
    const k = `${s.exam_id}:${s.student_id}`;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(s);
  }
  return out;
}

function buildReview(scan: any, config: OmrConfigInfo, paper: PaperOrderSource | null, bank: Map<string, BankQuestionInfo>): StudentSheetReview {
  const setIndex = scan.set_index ?? null;
  const key = config.answerKeys[setIndex ?? 0] ?? config.answerKeys[0] ?? [];
  const order = setQuestionOrder(paper, setIndex);
  const rows = reviewAnswers({ answers: toAnswers(scan.answers), key, order, bank });
  return {
    setIndex,
    scannedAt: scan.scanned_at ?? null,
    rows,
    counts: countAnswers(rows),
    chapters: chapterBreakdown(rows),
    linkedToBank: !!order,
  };
}

/** Sheet reviews of one student for several exams, keyed by exam id. */
export async function getStudentSheetReviews(db: Db, studentId: string, examIds: string[]): Promise<Map<string, StudentSheetReview>> {
  const out = new Map<string, StudentSheetReview>();
  if (!examIds.length) return out;
  const scans = await appliedScans(db, { examIds, studentId });
  if (!scans.length) return out;
  const scanExamIds = [...new Set(scans.map((s) => s.exam_id as string))];
  const [{ data: cfgRows }, papers] = await Promise.all([
    db.from("omr_exam_configs").select(CONFIG_COLS).in("exam_id", scanExamIds),
    loadPapers(db, scanExamIds),
  ]);
  const configs = new Map<string, OmrConfigInfo>();
  for (const r of cfgRows ?? []) {
    const c = configFrom(r);
    if (c) configs.set(r.exam_id, c);
  }
  const ids: string[] = [];
  for (const s of scans) {
    const order = setQuestionOrder(papers.get(s.exam_id) ?? null, s.set_index ?? null);
    for (const id of order ?? []) if (id) ids.push(id);
  }
  const bank = await loadBankInfo(db, ids);
  for (const s of scans) {
    const config = configs.get(s.exam_id);
    if (!config) continue;
    out.set(s.exam_id, buildReview(s, config, papers.get(s.exam_id) ?? null, bank));
  }
  return out;
}

// ---------------------------------------------------------------------------
// Exams as a whole
// ---------------------------------------------------------------------------

export interface ExamBatchFigures {
  stats: ExamStats;
  partFullMarks: { mcq: number; cq: number } | null;
}

/** Batch average, highest and the MCQ/CQ split of each exam's full marks. */
export async function getExamBatchFigures(
  db: Db,
  exams: { id: string; total_marks: unknown; pass_marks: unknown }[]
): Promise<Map<string, ExamBatchFigures>> {
  const out = new Map<string, ExamBatchFigures>();
  const ids = exams.map((e) => e.id);
  if (!ids.length) return out;
  const [{ data: results }, { data: cfgRows }] = await Promise.all([
    db.from("exam_results").select("exam_id, attendance, marks, mcq_marks, cq_marks").in("exam_id", ids),
    db.from("omr_exam_configs").select("exam_id, question_count, marks_per_question").in("exam_id", ids),
  ]);
  const byExam = new Map<string, any[]>();
  // EduCentre's attendance / marks in the reference's attendance_status / obtained_marks shape.
  for (const raw of results ?? []) {
    const r = { ...raw, attendance_status: raw.attendance === "absent" ? "ABSENT" : "PRESENT", obtained_marks: raw.marks };
    byExam.set(r.exam_id, [...(byExam.get(r.exam_id) ?? []), r]);
  }
  const cfg = new Map<string, any>((cfgRows ?? []).map((c: any) => [c.exam_id, c]));
  for (const e of exams) {
    const total = Number(e.total_marks) || 0;
    const pass = e.pass_marks === null || e.pass_marks === undefined ? null : Number(e.pass_marks);
    const c = cfg.get(e.id);
    out.set(e.id, {
      stats: examStats(byExam.get(e.id) ?? [], pass),
      partFullMarks: splitFullMarks(total, c ? { questionCount: Number(c.question_count), marksPerQuestion: Number(c.marks_per_question) } : null),
    });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Teacher: each question of one exam
// ---------------------------------------------------------------------------

export interface ExamQuestionAnalysis {
  config: OmrConfigInfo | null;
  scannedStudents: number;
  linkedToBank: boolean;
  questions: QuestionStat[];
}

export async function getExamQuestionAnalysis(db: Db, examId: string): Promise<ExamQuestionAnalysis> {
  const [{ data: cfgRow }, papers, scans] = await Promise.all([
    db.from("omr_exam_configs").select(CONFIG_COLS).eq("exam_id", examId).maybeSingle(),
    loadPapers(db, [examId]),
    appliedScans(db, { examIds: [examId] }),
  ]);
  const config = configFrom(cfgRow);
  if (!config) return { config: null, scannedStudents: 0, linkedToBank: false, questions: [] };
  const paper = papers.get(examId) ?? null;
  const orders = new Map<number, (string | null)[] | null>();
  const orderFor = (set: number) => {
    if (!orders.has(set)) orders.set(set, setQuestionOrder(paper, set));
    return orders.get(set) ?? null;
  };
  const ids: string[] = [];
  for (let s = 0; s < Math.max(config.setCount, 1); s++) for (const id of orderFor(s) ?? []) if (id) ids.push(id);
  const bank = await loadBankInfo(db, ids);
  const questions = questionAnalysis({
    scans: scans.map((s) => ({ setIndex: s.set_index ?? null, answers: toAnswers(s.answers) })),
    keys: config.answerKeys,
    orderFor,
    bank,
  });
  return { config, scannedStudents: scans.length, linkedToBank: !!orderFor(0), questions };
}
