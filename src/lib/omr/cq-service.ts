if (process.env.NODE_ENV !== "test" && !process.env.NODE_TEST_CONTEXT) {
  require("server-only");
}
import { randomInt } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { splitFullMarks } from "@/lib/exams/mark-parts";
import { loadXsExam, loadXsExams } from "@/lib/edu/exams";
import { MAX_STRIP_CODE } from "./code-strip";
import { buildCqStripLayout, cqStripScanLayout, CQ_STRIP_LAYOUT_VERSION, type CqStripScanLayout } from "./cq-strip-layout";
import { checkRolls, normalizeScannedRoll, type RollStudent } from "./roll";
import {
  CLOSED_EXAM_STATUSES,
  hasNewerScan,
  loadBatchStudents,
  outcomeFromRow,
  studentNameOf,
  toNumber,
  type OmrDevice,
  type ScanOutcome,
  type ScanReason,
  type ScanStatus,
} from "./service";
import { cqScanItemSchema } from "./validation";

type Admin = SupabaseClient<any, any, any>;

export interface CqConfig {
  strip_code: number;
  roll_digits: number;
  scanning_open: boolean;
  layout_version: number;
}

export interface ExamWithCq {
  id: string;
  batch_id: string;
  name: string;
  status: string;
  total_marks: number;
  cq: CqConfig;
  /** Full CQ marks: the exam's total less the OMR sheet's MCQ full marks (or the whole total with no OMR sheet). */
  cqFullMarks: number;
}

export function normalizeCqConfigRow(row: any): CqConfig {
  return {
    strip_code: toNumber(row.strip_code),
    roll_digits: toNumber(row.roll_digits),
    scanning_open: !!row.scanning_open,
    layout_version: toNumber(row.layout_version ?? CQ_STRIP_LAYOUT_VERSION),
  };
}

/** The CQ part of an exam's total. */
export function cqFullMarksOf(totalMarks: number, mcqConfig: { question_count: unknown; marks_per_question: unknown } | null): number {
  const split = splitFullMarks(
    totalMarks,
    mcqConfig ? { questionCount: Number(mcqConfig.question_count), marksPerQuestion: Number(mcqConfig.marks_per_question) } : null
  );
  return split ? split.cq : totalMarks;
}

export async function loadExamWithCq(admin: Admin, examId: string): Promise<ExamWithCq | null> {
  const exam = await loadXsExam(admin, examId);
  if (!exam) return null;
  const [{ data: cq }, { data: mcq }] = await Promise.all([
    admin.from("omr_cq_configs").select("*").eq("exam_id", examId).maybeSingle(),
    admin.from("omr_exam_configs").select("question_count, marks_per_question").eq("exam_id", examId).maybeSingle(),
  ]);
  if (!cq) return null;
  const total = exam.total_marks;
  return {
    id: exam.id,
    batch_id: exam.batch_id,
    name: exam.name,
    status: exam.status,
    total_marks: total,
    cq: normalizeCqConfigRow(cq),
    cqFullMarks: cqFullMarksOf(total, mcq ?? null),
  };
}

export function generateStripCode(): number {
  return randomInt(1, MAX_STRIP_CODE + 1);
}

// -------------------------------------------------------------------------
// Settings
// -------------------------------------------------------------------------

export type SaveCqConfigResult =
  | { ok: true; old: Record<string, unknown> | null; row: Record<string, unknown> }
  | { ok: false; message: string };

/** Turns CQ strips on for an exam, or changes its roll digits / scanning. */
export async function saveExamCqConfig(
  admin: Admin,
  examId: string,
  v: { rollDigits: number; scanningOpen: boolean }
): Promise<SaveCqConfigResult> {
  const fail = (message: string): SaveCqConfigResult => ({ ok: false, message });
  const exam = await loadXsExam(admin, examId);
  if (!exam) return fail("Exam not found.");
  if (CLOSED_EXAM_STATUSES.includes(exam.status)) return fail("This exam is archived.");

  const { data: old } = await admin.from("omr_cq_configs").select("*").eq("exam_id", examId).maybeSingle();
  if (old && toNumber(old.roll_digits) !== v.rollDigits) {
    const { count } = await admin
      .from("omr_scans")
      .select("id", { count: "exact", head: true })
      .eq("exam_id", examId)
      .eq("kind", "CQ")
      .neq("status", "DISCARDED");
    if ((count ?? 0) > 0) {
      return fail("CQ strips of this exam were already scanned, so the roll digits can't change now.");
    }
  }

  const row = { exam_id: examId, roll_digits: v.rollDigits, scanning_open: v.scanningOpen };
  if (old) {
    const { error } = await admin.from("omr_cq_configs").update(row).eq("exam_id", examId);
    if (error) return fail(`Could not save: ${error.message}`);
    return { ok: true, old, row };
  }
  for (let attempt = 0; attempt < 5; attempt++) {
    const { error } = await admin
      .from("omr_cq_configs")
      .insert({ ...row, strip_code: generateStripCode(), layout_version: CQ_STRIP_LAYOUT_VERSION });
    if (!error) return { ok: true, old: null, row };
    if (error.code !== "23505") return fail(`Could not save: ${error.message}`);
  }
  return fail("Could not save. Try again.");
}

// -------------------------------------------------------------------------
// Scans
// -------------------------------------------------------------------------

export type WriteCqOutcome = { ok: true } | { ok: false; reason: "OVER_TOTAL" | "OVER_CQ_FULL" | "APPLY_FAILED" };

/**
 * Writes a strip's marks into the CQ part of the student's exam_results row
 * (the MCQ part stays, obtained_marks becomes MCQ + CQ), marks the scan
 * APPLIED and an earlier applied CQ scan of that student as replaced. When
 * the marks pass the CQ full marks, MCQ + CQ would pass the exam's total, or
 * the write fails, the scan stays HELD with the reason.
 */
export async function writeCqResult(
  admin: Admin,
  exam: ExamWithCq,
  scanId: string,
  student: RollStudent,
  marks: number,
  actorId: string | null = null
): Promise<WriteCqOutcome> {
  // One transaction: CQ part as read (not above the CQ full marks), MCQ kept, marks = MCQ + CQ, scan APPLIED and an
  // earlier applied CQ scan of the student HELD as replaced (coaching_xs_write_scan_result).
  const { data, error } = await (admin as any).rpc("coaching_xs_write_scan_result", {
    p_kind: "CQ",
    p_exam_id: exam.id,
    p_scan_id: scanId,
    p_student_id: student.studentId,
    p_part: marks,
    p_part_full: exam.cqFullMarks,
    p_actor: actorId,
  });
  if (error || !data) {
    await admin.from("omr_scans").update({ status: "HELD", status_reason: "APPLY_FAILED" }).eq("id", scanId);
    return { ok: false, reason: "APPLY_FAILED" };
  }
  if (data.ok) return { ok: true };
  return { ok: false, reason: data.reason === "OVER_TOTAL" ? "OVER_TOTAL" : data.reason === "OVER_CQ_FULL" ? "OVER_CQ_FULL" : "APPLY_FAILED" };
}

/** Per-request cache so a batch of strips for one exam loads it once. */
export class CqScanContext {
  private exams = new Map<string, Promise<ExamWithCq | null>>();
  private students = new Map<string, Promise<RollStudent[]>>();
  constructor(readonly admin: Admin) {}
  exam(id: string) {
    if (!this.exams.has(id)) this.exams.set(id, loadExamWithCq(this.admin, id));
    return this.exams.get(id)!;
  }
  batchStudents(batchId: string) {
    if (!this.students.has(batchId)) this.students.set(batchId, loadBatchStudents(this.admin, batchId));
    return this.students.get(batchId)!;
  }
  forgetExam(id: string) {
    this.exams.delete(id);
  }
}

/**
 * Stores one CQ strip scan sent by a device and, when it can, writes the
 * marks into the student's CQ part. Sending the same clientScanId again
 * returns the stored outcome without changing anything.
 */
export async function processCqScan(ctx: CqScanContext, device: OmrDevice, raw: unknown): Promise<ScanOutcome> {
  const admin = ctx.admin;
  const clientScanId =
    raw && typeof raw === "object" && typeof (raw as any).clientScanId === "string" ? (raw as any).clientScanId : "";
  const parsed = cqScanItemSchema.safeParse(raw);
  if (!parsed.success) {
    return { clientScanId, ok: false, error: "INVALID", message: parsed.error.issues[0]?.message ?? "Invalid scan." };
  }
  const item = parsed.data;

  const { data: existing } = await admin
    .from("omr_scans")
    .select("*")
    .eq("device_id", device.id)
    .eq("client_scan_id", item.clientScanId)
    .maybeSingle();
  if (existing) {
    const exam = await ctx.exam(existing.exam_id);
    return outcomeFromRow(existing, await studentNameOf(admin, existing.student_id), exam?.cqFullMarks ?? null);
  }

  const exam = await ctx.exam(item.examId);
  if (!exam) {
    return { clientScanId, ok: false, error: "EXAM_NOT_FOUND", message: "This exam has no CQ strip on the site." };
  }
  if (item.stripCode !== undefined && item.stripCode !== exam.cq.strip_code) {
    return { clientScanId, ok: false, error: "INVALID", message: "This strip's code belongs to another exam." };
  }
  if (!exam.cq.scanning_open || CLOSED_EXAM_STATUSES.includes(exam.status)) {
    return { clientScanId, ok: false, error: "SCANNING_CLOSED", message: "Scanning is closed for this exam on the site." };
  }
  const roll = normalizeScannedRoll(item.roll, exam.cq.roll_digits);
  if (!roll) {
    return { clientScanId, ok: false, error: "INVALID", message: `Roll must be ${exam.cq.roll_digits} digits.` };
  }

  const students = await ctx.batchStudents(exam.batch_id);
  const rolls = checkRolls(students, exam.cq.roll_digits);
  const student = rolls.byRoll.get(roll) ?? null;

  let status: ScanStatus;
  let reason: ScanReason | null = null;
  if (!student) {
    status = "UNMATCHED";
    reason = rolls.collisions.some((c) => c.roll === roll) ? "AMBIGUOUS_ROLL" : "NO_STUDENT";
  } else if (exam.status === "RESULT_PUBLISHED") {
    status = "HELD";
    reason = "RESULTS_PUBLISHED";
  } else if (item.marks > exam.cqFullMarks) {
    status = "HELD";
    reason = "OVER_CQ_FULL";
  } else if (await hasNewerScan(admin, exam.id, student.studentId, item.scannedAt, undefined, "CQ")) {
    status = "HELD";
    reason = "NEWER_SCAN_EXISTS";
  } else {
    status = "APPLIED";
  }

  const row = {
    exam_id: exam.id,
    kind: "CQ",
    device_id: device.id,
    client_scan_id: item.clientScanId,
    roll,
    set_index: null,
    answers: [],
    reviewed_count: item.reviewedCount,
    score: item.marks,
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
    const { data: again } = await admin
      .from("omr_scans")
      .select("*")
      .eq("device_id", device.id)
      .eq("client_scan_id", item.clientScanId)
      .maybeSingle();
    if (!again) return { clientScanId, ok: false, error: "SERVER_ERROR", message: "Could not save the scan. Try again." };
    return outcomeFromRow(again, await studentNameOf(admin, again.student_id), exam.cqFullMarks);
  }

  if (status === "APPLIED" && student) {
    const applied = await writeCqResult(admin, exam, saved.id, student, item.marks, device.paired_by);
    if (applied.ok) {
      saved = { ...saved, status: "APPLIED", status_reason: null };
      ctx.forgetExam(exam.id);
    } else {
      saved = { ...saved, status: "HELD", status_reason: applied.reason };
    }
  }
  return outcomeFromRow(saved, student?.fullName ?? null, exam.cqFullMarks);
}

// -------------------------------------------------------------------------
// Exams for the app
// -------------------------------------------------------------------------

export interface DeviceCqExam {
  id: string;
  stripCode: number;
  name: string;
  batch: { id: string; name: string; code: string };
  subject: string | null;
  examDate: string;
  totalMarks: number;
  cqFullMarks: number;
  rollDigits: number;
  scanningOpen: boolean;
  layoutVersion: number;
  /** Where to read the bubbles on a strip of this exam (mm on the strip). */
  layout: CqStripScanLayout;
  updatedAt: string;
}

/** Exams with CQ strips that a paired phone may download (newest first). */
export async function listDeviceCqExams(admin: Admin): Promise<DeviceCqExam[]> {
  const { data, error } = await admin.from("omr_cq_configs").select("*").order("updated_at", { ascending: false }).limit(200);
  if (error) throw new Error(`Could not load exams: ${error.message}`);
  const exams = new Map((await loadXsExams(admin, (data ?? []).map((r: any) => r.exam_id))).map((e) => [e.id, e]));
  const rows = (data ?? []).filter((r: any) => exams.has(r.exam_id) && !CLOSED_EXAM_STATUSES.includes(exams.get(r.exam_id)!.status));
  const ids = rows.map((r: any) => r.exam_id);
  const { data: mcqRows } = ids.length
    ? await admin.from("omr_exam_configs").select("exam_id, question_count, marks_per_question").in("exam_id", ids)
    : { data: [] as any[] };
  const mcqBy = new Map((mcqRows ?? []).map((m: any) => [m.exam_id, m]));

  return rows
    .map((r: any) => {
      const e = exams.get(r.exam_id)!;
      const c = normalizeCqConfigRow(r);
      const total = e.total_marks;
      return {
        id: e.id,
        stripCode: c.strip_code,
        name: e.name,
        batch: { id: e.batch?.id ?? "", name: e.batch?.name ?? "", code: e.batch?.code ?? "" },
        subject: e.subject?.name ?? null,
        examDate: e.exam_date,
        totalMarks: total,
        cqFullMarks: cqFullMarksOf(total, mcqBy.get(r.exam_id) ?? null),
        rollDigits: c.roll_digits,
        scanningOpen: c.scanning_open,
        layoutVersion: c.layout_version,
        layout: cqStripScanLayout(buildCqStripLayout({ rollDigits: c.roll_digits, stripCode: c.strip_code })),
        updatedAt: r.updated_at,
      };
    })
    .sort((a, b) => (a.examDate < b.examDate ? 1 : a.examDate > b.examDate ? -1 : 0))
    .slice(0, 100);
}
