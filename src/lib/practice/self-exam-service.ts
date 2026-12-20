/**
 * Self exams on the server: what a student may see and submit, marking a sheet, and reading results.
 * Every caller passes the service-role client after its own student or teacher check.
 */
import { readParts } from "@/lib/question-bank/model";
import { isOpen } from "./model";
import { isMissingTable } from "./service";
import { answerKey, gradeSelfExam, type Graded, type ItemStatus } from "./self-exam";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Db = any;

export class SelfExamNotReady extends Error {
  constructor() {
    super("সেলফ পরীক্ষার টেবিল এখনো ডেটাবেসে নেই। self-exam ফোল্ডারের SQL চালালে চালু হবে।");
    this.name = "SelfExamNotReady";
  }
}

export class SelfExamError extends Error {
  constructor(
    public code: "NOT_FOUND" | "CLOSED" | "ATTEMPTS_USED" | "WRONG_COUNT",
    message: string
  ) {
    super(message);
    this.name = "SelfExamError";
  }
}

const EXAM_COLUMNS =
  "id, kind, title, sender_name, note, subject, class_name, chapters, question_ids, question_count, page_count, pdf_bytes, opens_at, closes_at, marks_per_question, negative_marks, duration_minutes, max_attempts, created_at";

export interface SelfExam {
  id: string;
  title: string;
  senderName: string;
  note: string;
  subject: string;
  className: string;
  chapters: string;
  questionIds: string[];
  questionCount: number;
  pageCount: number;
  pdfBytes: number;
  opensAt: string;
  closesAt: string | null;
  marksPerQuestion: number;
  negativeMarks: number;
  durationMinutes: number | null;
  maxAttempts: number | null;
  open: boolean;
}

export interface AttemptSummary {
  id: string;
  attemptNo: number;
  score: number;
  total: number;
  correct: number;
  wrong: number;
  blank: number;
  submittedAt: string;
}

export interface StudentSelfExamRow extends SelfExam {
  batchNames: string[];
  attempts: AttemptSummary[];
  best: number | null;
}

function toExam(r: any, now: Date): SelfExam {
  return {
    id: r.id,
    title: r.title,
    senderName: r.sender_name ?? "",
    note: r.note ?? "",
    subject: r.subject ?? "",
    className: r.class_name ?? "",
    chapters: r.chapters ?? "",
    questionIds: r.question_ids ?? [],
    questionCount: Number(r.question_count),
    pageCount: Number(r.page_count),
    pdfBytes: Number(r.pdf_bytes),
    opensAt: r.opens_at,
    closesAt: r.closes_at ?? null,
    marksPerQuestion: Number(r.marks_per_question ?? 1),
    negativeMarks: Number(r.negative_marks ?? 0),
    durationMinutes: r.duration_minutes == null ? null : Number(r.duration_minutes),
    maxAttempts: r.max_attempts == null ? null : Number(r.max_attempts),
    open: isOpen({ opensAt: r.opens_at, closesAt: r.closes_at ?? null }, now),
  };
}

function toAttempt(a: any): AttemptSummary {
  return {
    id: a.id,
    attemptNo: Number(a.attempt_no),
    score: Number(a.score),
    total: Number(a.total_marks),
    correct: Number(a.correct_count),
    wrong: Number(a.wrong_count),
    blank: Number(a.blank_count),
    submittedAt: a.submitted_at,
  };
}

/** The batches (id → name) a student is actively in. */
async function activeBatches(db: Db, studentId: string): Promise<Map<string, string>> {
  const { data } = await db.from("enrollments").select("batch_id, batch:batches ( id, name )").eq("student_id", studentId).eq("status", "active");
  const out = new Map<string, string>();
  (data ?? []).forEach((e: any) => {
    const b = Array.isArray(e.batch) ? e.batch[0] : e.batch;
    out.set(e.batch_id, b?.name ?? "");
  });
  return out;
}

/**
 * The self exams a student can see: sent to a batch they are actively in and already opened.
 * Closed ones stay on the list when the student has submitted to them, so old results are not lost.
 */
export async function listSelfExamsForStudent(db: Db, studentId: string, now: Date): Promise<StudentSelfExamRow[]> {
  const batches = await activeBatches(db, studentId);
  if (!batches.size) return [];
  const { data: links, error } = await db.from("practice_set_batches").select("practice_set_id, batch_id").in("batch_id", Array.from(batches.keys()));
  if (isMissingTable(error)) return [];
  if (error) throw new Error(error.message);
  const ids = Array.from(new Set((links ?? []).map((l: any) => l.practice_set_id))) as string[];
  if (!ids.length) return [];
  const { data: sets, error: setError } = await db
    .from("practice_sets")
    .select(EXAM_COLUMNS)
    .in("id", ids)
    .eq("kind", "SELF_EXAM")
    .order("opens_at", { ascending: false });
  // marks_per_question etc. come with the self-exam SQL; before it, there are no self exams anyway
  if (setError) return [];
  const { data: tries } = await db
    .from("practice_attempts")
    .select("id, practice_set_id, attempt_no, score, total_marks, correct_count, wrong_count, blank_count, submitted_at")
    .eq("student_id", studentId)
    .in("practice_set_id", ids)
    .order("submitted_at", { ascending: false });
  return (sets ?? [])
    .map((s: any) => {
      const attempts = (tries ?? []).filter((a: any) => a.practice_set_id === s.id).map(toAttempt);
      return {
        ...toExam(s, now),
        batchNames: (links ?? []).filter((l: any) => l.practice_set_id === s.id).map((l: any) => batches.get(l.batch_id) ?? "").filter(Boolean),
        attempts,
        best: attempts.length ? Math.max(...attempts.map((a: AttemptSummary) => a.score)) : null,
      };
    })
    .filter((s: StudentSelfExamRow) => Date.parse(s.opensAt) <= now.getTime() && (s.open || s.attempts.length > 0));
}

/** One self exam if this student may see it (sent to a batch they are actively in and opened), else null. */
export async function selfExamForStudent(db: Db, setId: string, studentId: string, now: Date): Promise<SelfExam | null> {
  const { data: set } = await db.from("practice_sets").select(EXAM_COLUMNS).eq("id", setId).maybeSingle();
  if (!set || set.kind !== "SELF_EXAM" || Date.parse(set.opens_at) > now.getTime()) return null;
  const { data: links } = await db.from("practice_set_batches").select("batch_id").eq("practice_set_id", setId);
  const batchIds = (links ?? []).map((l: any) => l.batch_id);
  if (!batchIds.length) return null;
  const { data: enrolled } = await db
    .from("enrollments")
    .select("id")
    .eq("student_id", studentId)
    .eq("status", "active")
    .in("batch_id", batchIds)
    .limit(1);
  if (!enrolled?.length) return null;
  return toExam(set, now);
}

export async function attemptsFor(db: Db, setId: string, studentId: string): Promise<AttemptSummary[]> {
  const { data, error } = await db
    .from("practice_attempts")
    .select("id, attempt_no, score, total_marks, correct_count, wrong_count, blank_count, submitted_at")
    .eq("practice_set_id", setId)
    .eq("student_id", studentId)
    .order("attempt_no", { ascending: false });
  if (isMissingTable(error)) throw new SelfExamNotReady();
  return (data ?? []).map(toAttempt);
}

/** The bank's right answers for a self exam, in printed order. */
export async function keyForExam(db: Db, questionIds: string[]): Promise<number[]> {
  const { data, error } = await db.from("qb_questions").select("id, answer").in("id", questionIds);
  if (error) throw new Error(`উত্তর আনা যায়নি: ${error.message}`);
  return answerKey(questionIds, data ?? []);
}

export interface SubmittedAttempt extends AttemptSummary {
  graded: Graded;
}

/**
 * Marks one sheet and saves it. The same clientId again returns the first save (the app retries on a
 * bad network). A closed self exam takes no new sheets; the teacher's attempt limit holds.
 */
export async function submitSelfExamAttempt(
  db: Db,
  input: { exam: SelfExam; studentId: string; clientId: string; answers: number[]; source: "SCAN" | "WEB" }
): Promise<SubmittedAttempt> {
  const { exam } = input;
  if (input.answers.length !== exam.questionCount) {
    throw new SelfExamError("WRONG_COUNT", `এই পরীক্ষায় ${exam.questionCount}টা প্রশ্ন, শিটে পাওয়া গেছে ${input.answers.length}টা।`);
  }
  // a retry of a sheet already saved comes back as it was, even after the exam closed
  const { data: same, error: sameError } = await db
    .from("practice_attempts")
    .select("*")
    .eq("student_id", input.studentId)
    .eq("client_id", input.clientId)
    .maybeSingle();
  if (isMissingTable(sameError)) throw new SelfExamNotReady();
  if (same) {
    const graded = gradeSelfExam(same.answers, same.answer_key, exam.marksPerQuestion, exam.negativeMarks);
    return { ...toAttempt(same), graded };
  }
  if (!exam.open) throw new SelfExamError("CLOSED", "এই সেলফ পরীক্ষার সময় শেষ, এখন আর জমা নেয় না।");

  const key = await keyForExam(db, exam.questionIds);
  const graded = gradeSelfExam(input.answers, key, exam.marksPerQuestion, exam.negativeMarks);
  const { data, error } = await db.rpc("submit_practice_attempt", {
    p_set: exam.id,
    p_student: input.studentId,
    p_client_id: input.clientId,
    p_source: input.source,
    p_answers: input.answers,
    p_key: key,
    p_correct: graded.correct,
    p_wrong: graded.wrong,
    p_blank: graded.blank,
    p_score: graded.score,
    p_total: graded.total,
  });
  if (error) {
    if (isMissingTable(error) || error.code === "PGRST202") throw new SelfExamNotReady();
    if (String(error.message ?? "").includes("ATTEMPTS_USED")) {
      throw new SelfExamError("ATTEMPTS_USED", `এই পরীক্ষা সর্বোচ্চ ${exam.maxAttempts ?? 0} বার দেওয়া যায়, সব বার দেওয়া হয়ে গেছে।`);
    }
    throw new Error(`জমা রাখা যায়নি: ${error.message}`);
  }
  const row = Array.isArray(data) ? data[0] : data;
  if (!row) throw new Error("জমা রাখা যায়নি।");
  return { ...toAttempt(row), graded };
}

/** A bank question as the result page shows it; image keys go through the self-exam image route. */
export interface QuestionView {
  imageKeys: string[];
  /** [w, h] of each image, for the page layout */
  sizes: [number, number][];
  text: string;
  options: string[];
  explanation: string;
  /** the passage above it, when it has one */
  stimulus: { imageKeys: string[]; sizes: [number, number][]; text: string } | null;
}

export interface AttemptQuestion {
  no: number;
  id: string;
  given: number;
  correct: number;
  status: ItemStatus;
  /** null when the question was deleted from the bank */
  question: QuestionView | null;
}

export interface AttemptDetail {
  exam: SelfExam;
  attempt: AttemptSummary;
  questions: AttemptQuestion[];
}

function partsOf(raw: unknown): { imageKeys: string[]; sizes: [number, number][] } {
  const parts = readParts(raw);
  return { imageKeys: parts.map((p) => p.key), sizes: parts.map((p) => [p.w, p.h] as [number, number]) };
}

/** The questions of a self exam as the result page shows them, by id. */
export async function questionViews(db: Db, questionIds: string[]): Promise<Map<string, QuestionView>> {
  const { data: rows } = await db
    .from("qb_questions")
    .select("id, parts, question_text, options, explanation, stimulus_id")
    .in("id", questionIds);
  const stimulusIds = Array.from(new Set((rows ?? []).map((r: any) => r.stimulus_id).filter(Boolean))) as string[];
  const { data: stimuli } = stimulusIds.length
    ? await db.from("qb_stimuli").select("id, parts, body_text").in("id", stimulusIds)
    : { data: [] };
  const stim = new Map((stimuli ?? []).map((x: any) => [x.id, { ...partsOf(x.parts), text: String(x.body_text ?? "") }]));
  return new Map(
    (rows ?? []).map((r: any) => [
      r.id,
      {
        ...partsOf(r.parts),
        text: String(r.question_text ?? ""),
        options: Array.isArray(r.options) ? r.options.map((o: unknown) => String(o ?? "")) : [],
        explanation: String(r.explanation ?? ""),
        stimulus: r.stimulus_id ? (stim.get(r.stimulus_id) ?? null) : null,
      } as QuestionView,
    ])
  );
}

/** A question as a student sees it while answering: no explanation (and the bank's answer never leaves the server). */
export type QuestionContent = Omit<QuestionView, "explanation">;

export interface TakeQuestion {
  no: number;
  id: string;
  /** null when the question was deleted from the bank */
  question: QuestionContent | null;
}

/** The questions of a self exam in printed order, for answering on the site. */
export async function questionsToTake(db: Db, questionIds: string[]): Promise<TakeQuestion[]> {
  const views = await questionViews(db, questionIds);
  return questionIds.map((id, i) => {
    const v = views.get(id);
    if (!v) return { no: i + 1, id, question: null };
    const { explanation: _hidden, ...rest } = v;
    return { no: i + 1, id, question: rest };
  });
}

/** Every image key a self exam's questions and passages use: the only images its students may load. */
export function imageKeysOf(views: Map<string, QuestionView>): Set<string> {
  const keys = new Set<string>();
  views.forEach((v) => {
    v.imageKeys.forEach((k) => keys.add(k));
    v.stimulus?.imageKeys.forEach((k) => keys.add(k));
  });
  return keys;
}

/** One submitted sheet with every question, the student's answer and the right one. */
export async function attemptDetail(db: Db, attemptId: string, studentId: string | null, now: Date): Promise<AttemptDetail | null> {
  let q = db.from("practice_attempts").select("*").eq("id", attemptId);
  if (studentId) q = q.eq("student_id", studentId);
  const { data: a, error } = await q.maybeSingle();
  if (isMissingTable(error)) throw new SelfExamNotReady();
  if (!a) return null;
  const { data: set } = await db.from("practice_sets").select(EXAM_COLUMNS).eq("id", a.practice_set_id).maybeSingle();
  if (!set) return null;
  const exam = toExam(set, now);
  const graded = gradeSelfExam(a.answers, a.answer_key, exam.marksPerQuestion, exam.negativeMarks);
  const views = await questionViews(db, exam.questionIds);
  return {
    exam,
    attempt: toAttempt(a),
    questions: exam.questionIds.map((id, i) => ({
      no: i + 1,
      id,
      given: graded.items[i]?.given ?? -1,
      correct: graded.items[i]?.correct ?? -1,
      status: graded.items[i]?.status ?? "NO_KEY",
      question: views.get(id) ?? null,
    })),
  };
}

export interface StudentAttemptRow extends AttemptSummary {
  examId: string;
  title: string;
  subject: string;
  chapters: string;
  questionCount: number;
}

/**
 * Every self-exam sheet one student has submitted, newest first, with its exam's name. Kept apart
 * from exam_results on purpose: these marks are practice and never count as a real result.
 * Returns null when the self-exam SQL has not been run yet.
 */
export async function attemptsOfStudent(db: Db, studentId: string): Promise<StudentAttemptRow[] | null> {
  const { data, error } = await db
    .from("practice_attempts")
    .select("id, practice_set_id, attempt_no, score, total_marks, correct_count, wrong_count, blank_count, submitted_at")
    .eq("student_id", studentId)
    .order("submitted_at", { ascending: false })
    .limit(500);
  if (isMissingTable(error)) return null;
  if (error) throw new Error(`সেলফ পরীক্ষার নম্বর আনা যায়নি: ${error.message}`);
  const rows = (data ?? []) as any[];
  if (!rows.length) return [];
  const ids = Array.from(new Set(rows.map((a) => a.practice_set_id))) as string[];
  const { data: sets, error: setError } = await db.from("practice_sets").select("id, title, subject, chapters, question_count").in("id", ids);
  if (setError) throw new Error(`সেলফ পরীক্ষার নাম আনা যায়নি: ${setError.message}`);
  const byId = new Map<string, any>((sets ?? []).map((s: any) => [s.id, s]));
  return rows.map((a) => {
    const s = byId.get(a.practice_set_id);
    return {
      ...toAttempt(a),
      examId: a.practice_set_id,
      title: s?.title ?? "মুছে ফেলা সেলফ পরীক্ষা",
      subject: s?.subject ?? "",
      chapters: s?.chapters ?? "",
      questionCount: Number(s?.question_count ?? 0),
    };
  });
}
