if (process.env.NODE_ENV !== "test" && !process.env.NODE_TEST_CONTEXT) {
  require("server-only");
}
import type { SupabaseClient } from "@supabase/supabase-js";
import { loadActiveBatchStudents, loadXsExam, loadXsExams, profileNames } from "@/lib/edu/exams";
import { checkRolls, normalizeScannedRoll, type RollStudent } from "./roll";
import { gradeOmrAnswers, obtainedMarksFromScore, type OmrAnswer, type OmrKey } from "./grading";
import { bearerToken, sha256Hex } from "./tokens";
import { scanItemSchema } from "./validation";

type Admin = SupabaseClient<any, any, any>;

export type ScanStatus = "APPLIED" | "UNMATCHED" | "HELD" | "DISCARDED";

/** Why a scan is UNMATCHED or HELD; the app and the site show these. */
export type ScanReason =
  | "NO_STUDENT"
  | "AMBIGUOUS_ROLL"
  | "NO_ANSWER_KEY"
  | "RESULTS_PUBLISHED"
  | "NEWER_SCAN_EXISTS"
  | "REPLACED_BY_NEWER_SCAN"
  | "OVER_TOTAL"
  | "OVER_CQ_FULL"
  | "APPLY_FAILED";

/** MCQ = an OMR answer sheet; CQ = a CQ answer-script strip (roll + marks). */
export type ScanKind = "MCQ" | "CQ";

/** Why a scan was refused outright (not stored). */
export type ScanRejection = "INVALID" | "EXAM_NOT_FOUND" | "SCANNING_CLOSED" | "SERVER_ERROR";

export interface ScanOutcome {
  clientScanId: string;
  ok: boolean;
  scanId?: string;
  status?: ScanStatus;
  reason?: ScanReason | null;
  roll?: string;
  studentName?: string | null;
  score?: number | null;
  maxScore?: number | null;
  error?: ScanRejection;
  message?: string;
}

export interface OmrDevice {
  id: string;
  name: string;
  paired_by: string | null;
  last_seen_at: string | null;
}

export interface ExamWithConfig {
  id: string;
  batch_id: string;
  name: string;
  status: string;
  total_marks: number;
  config: {
    sheet_code: string;
    question_count: number;
    set_count: number;
    roll_digits: number;
    marks_per_question: number;
    negative_marks: number;
    answer_keys: OmrKey[];
    scanning_open: boolean;
  };
}

export const CLOSED_EXAM_STATUSES = ["ARCHIVED", "CANCELLED"];
export const RESULT_DRAFT_FROM = ["DRAFT", "SCHEDULED", "COMPLETED"];

// -------------------------------------------------------------------------
// Device auth
// -------------------------------------------------------------------------

/** Finds the paired, not revoked device for the request's bearer token. */
export async function authenticateDevice(admin: Admin, authorization: string | null): Promise<OmrDevice | null> {
  const token = bearerToken(authorization);
  if (!token) return null;
  const { data, error } = await admin
    .from("omr_devices")
    .select("id, name, paired_by, last_seen_at")
    .eq("token_hash", sha256Hex(token))
    .is("revoked_at", null)
    .maybeSingle();
  if (error || !data) return null;

  // Note when the phone was last heard from, at most every few minutes.
  const last = data.last_seen_at ? Date.parse(data.last_seen_at) : 0;
  if (Date.now() - last > 5 * 60 * 1000) {
    await admin.from("omr_devices").update({ last_seen_at: new Date().toISOString() }).eq("id", data.id);
  }
  return data as OmrDevice;
}

// -------------------------------------------------------------------------
// Loading exams and students
// -------------------------------------------------------------------------

export function toNumber(v: unknown): number {
  return typeof v === "number" ? v : Number(v);
}

export function normalizeConfigRow(row: any): ExamWithConfig["config"] {
  return {
    sheet_code: row.sheet_code,
    question_count: toNumber(row.question_count),
    set_count: toNumber(row.set_count),
    roll_digits: toNumber(row.roll_digits),
    marks_per_question: toNumber(row.marks_per_question),
    negative_marks: toNumber(row.negative_marks),
    answer_keys: Array.isArray(row.answer_keys) ? row.answer_keys : [],
    scanning_open: !!row.scanning_open,
  };
}

export async function loadExamWithConfig(admin: Admin, examId: string): Promise<ExamWithConfig | null> {
  const exam = await loadXsExam(admin, examId);
  if (!exam) return null;
  const { data: config } = await admin.from("omr_exam_configs").select("*").eq("exam_id", examId).maybeSingle();
  if (!config) return null;
  return { id: exam.id, batch_id: exam.batch_id, name: exam.name, status: exam.status, total_marks: exam.total_marks, config: normalizeConfigRow(config) };
}

/** Students with an ACTIVE enrollment in the batch (only they can get results). */
export async function loadBatchStudents(admin: Admin, batchId: string): Promise<RollStudent[]> {
  return loadActiveBatchStudents(admin, batchId);
}

// -------------------------------------------------------------------------
// Scans
// -------------------------------------------------------------------------

export function outcomeFromRow(row: any, studentName: string | null, maxScore: number | null): ScanOutcome {
  return {
    clientScanId: row.client_scan_id,
    ok: true,
    scanId: row.id,
    status: row.status,
    reason: row.status_reason ?? null,
    roll: row.roll,
    studentName,
    score: row.score === null || row.score === undefined ? null : toNumber(row.score),
    maxScore,
  };
}

export async function studentNameOf(admin: Admin, studentId: string | null): Promise<string | null> {
  if (!studentId) return null;
  return (await profileNames(admin, [studentId])).get(studentId) ?? null;
}

/** Per-request cache so a batch of scans for one exam loads it once. */
export class ScanContext {
  private exams = new Map<string, Promise<ExamWithConfig | null>>();
  private students = new Map<string, Promise<RollStudent[]>>();
  constructor(readonly admin: Admin) {}
  exam(id: string) {
    if (!this.exams.has(id)) this.exams.set(id, loadExamWithConfig(this.admin, id));
    return this.exams.get(id)!;
  }
  batchStudents(batchId: string) {
    if (!this.students.has(batchId)) this.students.set(batchId, loadBatchStudents(this.admin, batchId));
    return this.students.get(batchId)!;
  }
  /** Results or exam status may have changed after applying a scan. */
  forgetExam(id: string) {
    this.exams.delete(id);
  }
}

function hasKey(key: OmrKey | undefined): key is OmrKey {
  return Array.isArray(key) && key.some((k) => k !== null && k !== undefined);
}

/**
 * Stores one scan sent by a device and, when it can, writes the mark into
 * exam_results. Sending the same clientScanId again returns the stored
 * outcome without changing anything.
 */
export async function processScan(ctx: ScanContext, device: OmrDevice, raw: unknown): Promise<ScanOutcome> {
  const admin = ctx.admin;
  const clientScanId =
    raw && typeof raw === "object" && typeof (raw as any).clientScanId === "string" ? (raw as any).clientScanId : "";
  const parsed = scanItemSchema.safeParse(raw);
  if (!parsed.success) {
    return { clientScanId, ok: false, error: "INVALID", message: parsed.error.issues[0]?.message ?? "Invalid scan." };
  }
  const item = parsed.data;

  // Already received? Return what we stored.
  const { data: existing } = await admin
    .from("omr_scans")
    .select("*")
    .eq("device_id", device.id)
    .eq("client_scan_id", item.clientScanId)
    .maybeSingle();
  if (existing) {
    const exam = await ctx.exam(existing.exam_id);
    const max = exam ? maxScoreOf(exam, existing.set_index) : null;
    return outcomeFromRow(existing, await studentNameOf(admin, existing.student_id), max);
  }

  const exam = await ctx.exam(item.examId);
  if (!exam) {
    return { clientScanId, ok: false, error: "EXAM_NOT_FOUND", message: "This exam is not set up for OMR on the site." };
  }
  const cfg = exam.config;
  if (!cfg.scanning_open || CLOSED_EXAM_STATUSES.includes(exam.status)) {
    return { clientScanId, ok: false, error: "SCANNING_CLOSED", message: "Scanning is closed for this exam on the site." };
  }
  if (item.answers.length !== cfg.question_count) {
    return {
      clientScanId,
      ok: false,
      error: "INVALID",
      message: `Expected ${cfg.question_count} answers, got ${item.answers.length}.`,
    };
  }
  const setIndex = cfg.set_count > 1 ? item.setIndex : 0;
  if (setIndex === null || setIndex >= cfg.set_count) {
    return { clientScanId, ok: false, error: "INVALID", message: "The set code is missing or not used in this exam." };
  }
  const roll = normalizeScannedRoll(item.roll, cfg.roll_digits);
  if (!roll) {
    return { clientScanId, ok: false, error: "INVALID", message: `Roll must be ${cfg.roll_digits} digits.` };
  }

  const key = cfg.answer_keys[setIndex];
  const grade = hasKey(key) ? gradeOmrAnswers(item.answers as OmrAnswer[], key, cfg.marks_per_question, cfg.negative_marks) : null;

  const students = await ctx.batchStudents(exam.batch_id);
  const rolls = checkRolls(students, cfg.roll_digits);
  const student = rolls.byRoll.get(roll) ?? null;

  let status: ScanStatus;
  let reason: ScanReason | null = null;
  if (!student) {
    status = "UNMATCHED";
    reason = rolls.collisions.some((c) => c.roll === roll) ? "AMBIGUOUS_ROLL" : "NO_STUDENT";
  } else if (!grade) {
    status = "HELD";
    reason = "NO_ANSWER_KEY";
  } else if (exam.status === "RESULT_PUBLISHED") {
    status = "HELD";
    reason = "RESULTS_PUBLISHED";
  } else if (await hasNewerScan(admin, exam.id, student.studentId, item.scannedAt)) {
    status = "HELD";
    reason = "NEWER_SCAN_EXISTS";
  } else {
    status = "APPLIED";
  }

  const row = {
    exam_id: exam.id,
    kind: "MCQ",
    device_id: device.id,
    client_scan_id: item.clientScanId,
    roll,
    set_index: setIndex,
    answers: item.answers,
    reviewed_count: item.reviewedCount,
    score: grade?.score ?? null,
    correct_count: grade?.correct ?? null,
    wrong_count: grade?.wrong ?? null,
    blank_count: grade?.blank ?? null,
    invalid_count: grade?.invalid ?? null,
    // Written as HELD first and switched to APPLIED once exam_results is updated.
    status: status === "APPLIED" ? "HELD" : status,
    status_reason: status === "APPLIED" ? "APPLY_FAILED" : reason,
    student_id: student?.studentId ?? null,
    enrollment_id: student?.enrollmentId ?? null,
    scanned_at: item.scannedAt,
  };

  const { data: inserted, error: insertError } = await admin
    .from("omr_scans")
    .upsert(row, { onConflict: "device_id,client_scan_id", ignoreDuplicates: true })
    .select("*");
  if (insertError) {
    return { clientScanId, ok: false, error: "SERVER_ERROR", message: "Could not save the scan. Try again." };
  }
  let saved = inserted?.[0];
  if (!saved) {
    // Sent twice at the same moment: the other request stored it.
    const { data: again } = await admin
      .from("omr_scans")
      .select("*")
      .eq("device_id", device.id)
      .eq("client_scan_id", item.clientScanId)
      .maybeSingle();
    if (!again) return { clientScanId, ok: false, error: "SERVER_ERROR", message: "Could not save the scan. Try again." };
    return outcomeFromRow(again, await studentNameOf(admin, again.student_id), grade?.maxScore ?? null);
  }

  if (status === "APPLIED" && student && grade) {
    const applied = await writeResult(admin, exam, saved.id, student, grade.score, device.paired_by);
    if (applied.ok) {
      saved = { ...saved, status: "APPLIED", status_reason: null };
      ctx.forgetExam(exam.id);
    } else {
      saved = { ...saved, status: "HELD", status_reason: applied.reason };
    }
  }

  return outcomeFromRow(saved, student?.fullName ?? null, grade?.maxScore ?? null);
}

function maxScoreOf(exam: ExamWithConfig, setIndex: number | null): number | null {
  const key = exam.config.answer_keys[setIndex ?? 0];
  if (!hasKey(key)) return null;
  return key.filter((k) => k !== null && k !== undefined).length * exam.config.marks_per_question;
}

/** Whether a newer scan of the same kind is already in this student's result. */
export async function hasNewerScan(
  admin: Admin,
  examId: string,
  studentId: string,
  scannedAt: string,
  exceptId?: string,
  kind: ScanKind = "MCQ"
) {
  let q = admin
    .from("omr_scans")
    .select("id")
    .eq("exam_id", examId)
    .eq("kind", kind)
    .eq("student_id", studentId)
    .eq("status", "APPLIED")
    .gt("scanned_at", scannedAt)
    .limit(1);
  if (exceptId) q = q.neq("id", exceptId);
  const { data } = await q;
  return (data?.length ?? 0) > 0;
}

export type WriteResultOutcome = { ok: true } | { ok: false; reason: "OVER_TOTAL" | "APPLY_FAILED" };

/**
 * Writes the scan's mark into the MCQ part of the student's exam_results row
 * (the CQ part is left as it is, and obtained_marks becomes MCQ + CQ), marks
 * the scan APPLIED and any earlier applied scan of that student as replaced.
 * When the write fails, or MCQ + CQ would pass the exam's total, the scan is
 * left HELD with the reason and nothing in the result changes.
 */
export async function writeResult(
  admin: Admin,
  exam: ExamWithConfig,
  scanId: string,
  student: RollStudent,
  score: number,
  actorId: string | null = null
): Promise<WriteResultOutcome> {
  // One transaction in the database: the MCQ part (0..total), CQ kept, marks = MCQ + CQ, the scan APPLIED and an
  // earlier applied MCQ scan of the student HELD as replaced (coaching_xs_write_scan_result).
  const { data, error } = await (admin as any).rpc("coaching_xs_write_scan_result", {
    p_kind: "MCQ",
    p_exam_id: exam.id,
    p_scan_id: scanId,
    p_student_id: student.studentId,
    p_part: obtainedMarksFromScore(score, exam.total_marks),
    p_part_full: null,
    p_actor: actorId ?? (await pairedByOfScan(admin, scanId)),
  });
  if (error || !data) {
    await admin.from("omr_scans").update({ status: "HELD", status_reason: "APPLY_FAILED" }).eq("id", scanId);
    return { ok: false, reason: "APPLY_FAILED" };
  }
  if (data.ok) return { ok: true };
  return { ok: false, reason: data.reason === "OVER_TOTAL" ? "OVER_TOTAL" : "APPLY_FAILED" };
}

/** The teacher who paired the phone that sent a scan (the audit actor of a phone's scan). */
export async function pairedByOfScan(admin: Admin, scanId: string): Promise<string | null> {
  const { data } = await admin.from("omr_scans").select("device:omr_devices ( paired_by )").eq("id", scanId).maybeSingle();
  return (data as any)?.device?.paired_by ?? null;
}

// -------------------------------------------------------------------------
// Exams for the app
// -------------------------------------------------------------------------

export interface DeviceExam {
  id: string;
  sheetCode: string;
  name: string;
  batch: { id: string; name: string; code: string };
  subject: string | null;
  examDate: string;
  totalMarks: number;
  questionCount: number;
  optionCount: number;
  setCount: number;
  rollDigits: number;
  marksPerQuestion: number;
  negativeMarks: number;
  answerKeys: OmrKey[];
  scanningOpen: boolean;
  layoutVersion: number;
  updatedAt: string;
}

/** Exams set up for OMR that a paired phone may download (newest first). */
export async function listDeviceExams(admin: Admin): Promise<DeviceExam[]> {
  const { data, error } = await admin.from("omr_exam_configs").select("*").order("updated_at", { ascending: false }).limit(200);
  if (error) throw new Error(`Could not load exams: ${error.message}`);
  const exams = new Map((await loadXsExams(admin, (data ?? []).map((r: any) => r.exam_id))).map((e) => [e.id, e]));
  return (data ?? [])
    .map((r: any) => ({ r, exam: exams.get(r.exam_id) }))
    .filter(({ exam }) => exam && !CLOSED_EXAM_STATUSES.includes(exam.status))
    .map(({ r, exam }) => {
      const e = exam!;
      const c = normalizeConfigRow(r);
      return {
        id: e.id,
        sheetCode: c.sheet_code,
        name: e.name,
        batch: { id: e.batch?.id ?? "", name: e.batch?.name ?? "", code: e.batch?.code ?? "" },
        subject: e.subject?.name ?? null,
        examDate: e.exam_date,
        totalMarks: e.total_marks,
        questionCount: c.question_count,
        optionCount: 4,
        setCount: c.set_count,
        rollDigits: c.roll_digits,
        marksPerQuestion: c.marks_per_question,
        negativeMarks: c.negative_marks,
        answerKeys: c.answer_keys,
        scanningOpen: c.scanning_open,
        layoutVersion: toNumber(r.layout_version ?? 1),
        updatedAt: r.updated_at,
      };
    })
    .sort((a, b) => (a.examDate < b.examDate ? 1 : a.examDate > b.examDate ? -1 : 0))
    .slice(0, 100);
}

// -------------------------------------------------------------------------
// After the teacher changes answer keys or marks
// -------------------------------------------------------------------------

/**
 * Re-marks every stored scan of the exam with the current keys, rewrites the
 * marks of applied scans and applies scans that were held only for a missing
 * key. Returns how many results were rewritten.
 */
export async function regradeExamScans(admin: Admin, exam: ExamWithConfig, actorId: string | null = null): Promise<number> {
  const { data: scans, error } = await admin
    .from("omr_scans")
    .select("id, set_index, answers, status, status_reason, student_id, enrollment_id, scanned_at")
    .eq("exam_id", exam.id)
    .eq("kind", "MCQ")
    .neq("status", "DISCARDED")
    .order("scanned_at", { ascending: true });
  if (error) throw new Error(`Could not load scans: ${error.message}`);

  const cfg = exam.config;
  const students = await loadBatchStudents(admin, exam.batch_id);
  const byId = new Map(students.map((s) => [s.studentId, s]));
  let rewritten = 0;

  for (const s of scans ?? []) {
    const key = cfg.answer_keys[s.set_index ?? 0];
    const grade = hasKey(key)
      ? gradeOmrAnswers(s.answers as OmrAnswer[], key, cfg.marks_per_question, cfg.negative_marks)
      : null;
    await admin
      .from("omr_scans")
      .update({
        score: grade?.score ?? null,
        correct_count: grade?.correct ?? null,
        wrong_count: grade?.wrong ?? null,
        blank_count: grade?.blank ?? null,
        invalid_count: grade?.invalid ?? null,
        ...(s.status === "APPLIED" && !grade ? { status: "HELD", status_reason: "NO_ANSWER_KEY" } : {}),
      })
      .eq("id", s.id);

    const student = s.student_id ? byId.get(s.student_id) : undefined;
    if (!grade || !student || exam.status === "RESULT_PUBLISHED") continue;
    const shouldApply =
      s.status === "APPLIED" ||
      (s.status === "HELD" &&
        (s.status_reason === "NO_ANSWER_KEY" || s.status_reason === "OVER_TOTAL") &&
        !(await hasNewerScan(admin, exam.id, student.studentId, s.scanned_at, s.id)));
    if (shouldApply && (await writeResult(admin, exam, s.id, student, grade.score, actorId)).ok) rewritten++;
  }
  return rewritten;
}
