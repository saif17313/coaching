"use server";

import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireTeacher, requireWritesEnabled } from "@/lib/auth-guards";
import { createAuditLog } from "@/lib/audit";
import { cqConfigSchema, omrConfigSchema, uuidLike, type OmrConfigInput } from "@/lib/omr/validation";
import {
  formatPairingCode,
  generatePairingCode,
  sha256Hex,
  PAIRING_CODE_TTL_MINUTES,
} from "@/lib/omr/tokens";
import {
  loadBatchStudents,
  loadExamWithConfig,
  writeResult,
} from "@/lib/omr/service";
import { saveExamOmrConfig } from "@/lib/omr/config";
import { loadExamWithCq, saveExamCqConfig, writeCqResult } from "@/lib/omr/cq-service";
import { gradeOmrAnswers, type OmrAnswer } from "@/lib/omr/grading";

type ActionResult<T = unknown> = { success: true; data?: T; message?: string } | { success: false; message: string };

function fail(message: string): ActionResult<never> {
  return { success: false, message };
}

function errorMessage(err: unknown) {
  return err instanceof Error ? err.message : "Something went wrong.";
}

function revalidateExam(examId: string) {
  revalidatePath(`/portal/exam-studio/exams/${examId}`);
  revalidatePath(`/portal/exam-studio/exams/${examId}/omr`);
  revalidatePath("/portal/exam-studio/scanner");
}

/** Creates or updates the OMR settings (sets, answer keys, roll digits) of an exam. */
export async function saveOmrConfigAction(examId: string, input: OmrConfigInput): Promise<ActionResult<{ regraded: number }>> {
  try {
    requireWritesEnabled();
    const { profile } = await requireTeacher();
    if (!uuidLike.safeParse(examId).success) return fail("Exam not found.");
    const parsed = omrConfigSchema.safeParse(input);
    if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Check the OMR settings.");
    const v = parsed.data;

    const admin = createAdminClient();
    const saved = await saveExamOmrConfig(admin, examId, v, profile.id);
    if (!saved.ok) return fail(saved.message);
    const { old, row, regraded } = saved;

    await createAuditLog({
      actorProfileId: profile.id,
      action: old ? "OMR_CONFIG_UPDATED" : "OMR_CONFIG_CREATED",
      entityType: "omr_exam_configs",
      entityId: examId,
      oldValue: old ?? null,
      newValue: row,
    });
    revalidateExam(examId);
    return { success: true, data: { regraded } };
  } catch (err) {
    return fail(errorMessage(err));
  }
}

/** Turns CQ answer-script strips on for an exam, or changes their roll digits / scanning. */
export async function saveCqStripConfigAction(
  examId: string,
  input: { rollDigits: number; scanningOpen: boolean }
): Promise<ActionResult> {
  try {
    requireWritesEnabled();
    const { profile } = await requireTeacher();
    if (!uuidLike.safeParse(examId).success) return fail("Exam not found.");
    const parsed = cqConfigSchema.safeParse(input);
    if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Check the CQ strip settings.");
    const admin = createAdminClient();
    const saved = await saveExamCqConfig(admin, examId, parsed.data);
    if (!saved.ok) return fail(saved.message);
    await createAuditLog({
      actorProfileId: profile.id,
      action: saved.old ? "OMR_CQ_CONFIG_UPDATED" : "OMR_CQ_CONFIG_CREATED",
      entityType: "omr_cq_configs",
      entityId: examId,
      oldValue: saved.old ?? null,
      newValue: saved.row,
    });
    revalidateExam(examId);
    revalidatePath(`/portal/exam-studio/exams/${examId}/omr/cq-strip`);
    return { success: true };
  } catch (err) {
    return fail(errorMessage(err));
  }
}

/** Makes a one-time code for pairing a phone; valid for 10 minutes. */
export async function createPairingCodeAction(): Promise<ActionResult<{ code: string; expiresAt: string }>> {
  try {
    requireWritesEnabled();
    const { profile } = await requireTeacher();
    const admin = createAdminClient();
    // Old codes are useless; keep the table small.
    await admin.from("omr_pairing_codes").delete().lt("expires_at", new Date(Date.now() - 86400000).toISOString());

    const code = generatePairingCode();
    const expiresAt = new Date(Date.now() + PAIRING_CODE_TTL_MINUTES * 60 * 1000).toISOString();
    const { error } = await admin.from("omr_pairing_codes").insert({
      code_hash: sha256Hex(code),
      created_by: profile.id,
      expires_at: expiresAt,
    });
    if (error) return fail(`Could not make a code: ${error.message}`);
    return { success: true, data: { code: formatPairingCode(code), expiresAt } };
  } catch (err) {
    return fail(errorMessage(err));
  }
}

/** Stops a phone from downloading exams or sending scans. */
export async function revokeDeviceAction(deviceId: string): Promise<ActionResult> {
  try {
    requireWritesEnabled();
    const { profile } = await requireTeacher();
    if (!uuidLike.safeParse(deviceId).success) return fail("Phone not found.");
    const admin = createAdminClient();
    const { data, error } = await admin
      .from("omr_devices")
      .update({ revoked_at: new Date().toISOString() })
      .eq("id", deviceId)
      .is("revoked_at", null)
      .select("id, name")
      .maybeSingle();
    if (error || !data) return fail("Phone not found or already removed.");
    await createAuditLog({
      actorProfileId: profile.id,
      action: "OMR_DEVICE_REVOKED",
      entityType: "omr_devices",
      entityId: deviceId,
      newValue: { name: data.name },
    });
    revalidatePath("/portal/exam-studio/scanner");
    return { success: true };
  } catch (err) {
    return fail(errorMessage(err));
  }
}

async function loadScan(admin: ReturnType<typeof createAdminClient>, scanId: string) {
  const { data } = await admin.from("omr_scans").select("*").eq("id", scanId).maybeSingle();
  return data;
}

/**
 * Gives an unmatched (or held) scan to a student of the exam's batch and
 * writes the mark into their result.
 */
export async function assignScanAction(scanId: string, studentId: string): Promise<ActionResult> {
  try {
    requireWritesEnabled();
    const { profile } = await requireTeacher();
    if (!uuidLike.safeParse(scanId).success || !uuidLike.safeParse(studentId).success) return fail("Scan not found.");
    const admin = createAdminClient();
    const scan = await loadScan(admin, scanId);
    if (!scan) return fail("Scan not found.");
    if (scan.kind === "CQ") return await assignCqScan(admin, profile.id, scan, studentId);
    const exam = await loadExamWithConfig(admin, scan.exam_id);
    if (!exam) return fail("Exam not found.");
    if (exam.status === "RESULT_PUBLISHED") return fail("Results are published. Withdraw them first.");

    const student = (await loadBatchStudents(admin, exam.batch_id)).find((s) => s.studentId === studentId);
    if (!student) return fail("That student has no active enrollment in this exam's batch.");

    const key = exam.config.answer_keys[scan.set_index ?? 0];
    if (!key || !key.some((k) => k !== null)) return fail("Add the answer key for this set first.");
    const grade = gradeOmrAnswers(scan.answers as OmrAnswer[], key, exam.config.marks_per_question, exam.config.negative_marks);

    await admin
      .from("omr_scans")
      .update({
        student_id: student.studentId,
        enrollment_id: student.enrollmentId,
        score: grade.score,
        correct_count: grade.correct,
        wrong_count: grade.wrong,
        blank_count: grade.blank,
        invalid_count: grade.invalid,
      })
      .eq("id", scanId);
    const written = await writeResult(admin, exam, scanId, student, grade.score, profile.id);
    if (!written.ok) {
      revalidateExam(exam.id);
      return fail(
        written.reason === "OVER_TOTAL"
          ? `MCQ ${grade.score} plus this student's CQ marks would be more than the exam's total. Check the CQ marks on the results sheet first.`
          : "Could not write the result. Try again."
      );
    }

    await createAuditLog({
      actorProfileId: profile.id,
      action: "OMR_SCAN_ASSIGNED",
      entityType: "omr_scans",
      entityId: scanId,
      oldValue: { status: scan.status, student_id: scan.student_id, roll: scan.roll },
      newValue: { student_id: student.studentId, score: grade.score },
    });
    revalidateExam(exam.id);
    return { success: true };
  } catch (err) {
    return fail(errorMessage(err));
  }
}

/** A CQ strip scan: its marks go into the student's CQ part as read. */
async function assignCqScan(
  admin: ReturnType<typeof createAdminClient>,
  actorProfileId: string,
  scan: any,
  studentId: string
): Promise<ActionResult> {
  const exam = await loadExamWithCq(admin, scan.exam_id);
  if (!exam) return fail("This exam has no CQ strip any more.");
  if (exam.status === "RESULT_PUBLISHED") return fail("Results are published. Withdraw them first.");
  const student = (await loadBatchStudents(admin, exam.batch_id)).find((s) => s.studentId === studentId);
  if (!student) return fail("That student has no active enrollment in this exam's batch.");
  const marks = Number(scan.score ?? 0);

  await admin
    .from("omr_scans")
    .update({ student_id: student.studentId, enrollment_id: student.enrollmentId })
    .eq("id", scan.id);
  const written = await writeCqResult(admin, exam, scan.id, student, marks, actorProfileId);
  if (!written.ok) {
    revalidateExam(exam.id);
    return fail(
      written.reason === "OVER_CQ_FULL"
        ? `CQ ${marks} is more than this exam's CQ full marks (${exam.cqFullMarks}). Check the strip.`
        : written.reason === "OVER_TOTAL"
          ? `CQ ${marks} plus this student's MCQ marks would be more than the exam's total. Check the marks on the results sheet first.`
          : "Could not write the result. Try again."
    );
  }
  await createAuditLog({
    actorProfileId,
    action: "OMR_SCAN_ASSIGNED",
    entityType: "omr_scans",
    entityId: scan.id,
    oldValue: { kind: "CQ", status: scan.status, student_id: scan.student_id, roll: scan.roll },
    newValue: { student_id: student.studentId, cq_marks: marks },
  });
  revalidateExam(exam.id);
  return { success: true };
}

/** Writes a held scan (e.g. an older scan, or one held for a missing key) into the result. */
export async function applyScanAction(scanId: string): Promise<ActionResult> {
  try {
    requireWritesEnabled();
    await requireTeacher();
    if (!uuidLike.safeParse(scanId).success) return fail("Scan not found.");
    const scan = await loadScan(createAdminClient(), scanId);
    if (!scan || !scan.student_id) return fail("Pick a student for this scan first.");
    return await assignScanAction(scanId, scan.student_id);
  } catch (err) {
    return fail(errorMessage(err));
  }
}

/** Dismisses a scan (a test, a duplicate, a spoiled sheet). Results are not touched. */
export async function discardScanAction(scanId: string): Promise<ActionResult> {
  try {
    requireWritesEnabled();
    const { profile } = await requireTeacher();
    if (!uuidLike.safeParse(scanId).success) return fail("Scan not found.");
    const admin = createAdminClient();
    const scan = await loadScan(admin, scanId);
    if (!scan) return fail("Scan not found.");
    if (scan.status === "APPLIED") {
      return fail("This scan is in the student's result. Change the mark on the results page if it is wrong.");
    }
    await admin.from("omr_scans").update({ status: "DISCARDED", status_reason: null }).eq("id", scanId);
    await createAuditLog({
      actorProfileId: profile.id,
      action: "OMR_SCAN_DISCARDED",
      entityType: "omr_scans",
      entityId: scanId,
      oldValue: { status: scan.status, roll: scan.roll },
    });
    revalidateExam(scan.exam_id);
    return { success: true };
  } catch (err) {
    return fail(errorMessage(err));
  }
}
