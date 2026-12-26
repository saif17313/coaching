"use server";
// The new-exam wizard's server side (owner, 2026-12-26): what the one print PDF needs (the OMR sheet's
// settings and code, the CQ sticker code, how many Students), and the bank place of the exam's batch.
// Its other writes go through the existing actions (exam commands, paper link, CQ strip config).

import { createAdminClient } from "@/lib/supabase/admin";
import { revalidatePath } from "next/cache";
import { requireTeacher, requireWritesEnabled } from "@/lib/auth-guards";
import { createAuditLog } from "@/lib/audit";
import { deleteBlocker } from "@/features/exam-wizard/wizard-rules";
import { institutionName, loadXsExam } from "@/lib/edu/exams";
import { loadBatchStudents, normalizeConfigRow } from "@/lib/omr/service";
import { normalizeCqConfigRow } from "@/lib/omr/cq-service";
import { uuidLike } from "@/lib/omr/validation";

type ActionResult<T = unknown> = { success: true; data: T } | { success: false; message: string };
const fail = (message: string): ActionResult<never> => ({ success: false, message });
const errorMessage = (err: unknown) => (err instanceof Error ? err.message : "কাজটা করা যায়নি। আবার চেষ্টা করুন।");

export interface WizardPrintInfo {
  students: number;
  institution: string;
  examTitle: string;
  subject: string;
  className: string;
  /** null until the paper is joined to the exam */
  sheet: { sheetCode: string; questionCount: number; setCount: number; rollDigits: number } | null;
  /** the CQ strip code the stickers carry, null when the exam has no CQ */
  stickerCode: number | null;
  /** Roll boxes on the CQ sticker: the exam's roll digits (last digits of the Student ID). */
  stickerRollDigits: number | null;
}

export async function wizardPrintInfoAction(examId: string): Promise<ActionResult<WizardPrintInfo>> {
  try {
    await requireTeacher();
    if (!uuidLike.safeParse(examId).success) return fail("পরীক্ষাটা পাওয়া যায়নি।");
    const admin = createAdminClient();
    const exam = await loadXsExam(admin, examId);
    if (!exam) return fail("পরীক্ষাটা পাওয়া যায়নি।");
    const [{ data: omr }, { data: cq }, students, institution] = await Promise.all([
      admin.from("omr_exam_configs").select("*").eq("exam_id", examId).maybeSingle(),
      admin.from("omr_cq_configs").select("*").eq("exam_id", examId).maybeSingle(),
      loadBatchStudents(admin, exam.batch_id),
      institutionName(),
    ]);
    const c = omr ? normalizeConfigRow(omr) : null;
    return {
      success: true,
      data: {
        students: students.length,
        institution,
        examTitle: exam.name,
        subject: exam.subject?.name ?? "",
        className: exam.batch?.name ?? "",
        sheet: c ? { sheetCode: c.sheet_code, questionCount: c.question_count, setCount: c.set_count, rollDigits: c.roll_digits } : null,
        stickerCode: cq ? normalizeCqConfigRow(cq).strip_code : null,
        stickerRollDigits: cq ? normalizeCqConfigRow(cq).roll_digits : null,
      },
    };
  } catch (err) {
    return fail(errorMessage(err));
  }
}

// ---------------------------------------------------------------------------
// Taking a result back, and deleting an exam that has nothing in it (owner, 2026-12-26)
// ---------------------------------------------------------------------------


async function examFacts(admin: ReturnType<typeof createAdminClient>, examId: string) {
  const [{ count: scans }, { data: results }, { count: oldPapers }, { count: gradings }] = await Promise.all([
    admin.from("omr_scans").select("id", { count: "exact", head: true }).eq("exam_id", examId),
    admin.from("exam_results").select("marks, attendance, result_status").eq("exam_id", examId),
    admin.from("exam_papers").select("id", { count: "exact", head: true }).eq("exam_id", examId),
    admin.from("paper_gradings").select("id", { count: "exact", head: true }).eq("exam_id", examId),
  ]);
  const rows = (results ?? []) as { marks: number | null; attendance: string | null; result_status: string }[];
  return {
    scans: scans ?? 0,
    marked: rows.filter((r) => r.marks !== null || r.attendance === "absent").length,
    published: rows.some((r) => r.result_status === "published"),
    publishedCount: rows.filter((r) => r.result_status === "published").length,
    oldPapers: (oldPapers ?? 0) + (gradings ?? 0),
    rows: rows.length,
  };
}

/** What the delete button needs to know: whether it may show, and why not. */
export async function examDeleteCheckAction(examId: string): Promise<ActionResult<{ blocker: string | null }>> {
  try {
    await requireTeacher();
    if (!uuidLike.safeParse(examId).success) return fail("পরীক্ষাটা পাওয়া যায়নি।");
    return { success: true, data: { blocker: deleteBlocker(await examFacts(createAdminClient(), examId)) } };
  } catch (err) {
    return fail(errorMessage(err));
  }
}

/**
 * "ফল প্রকাশ তুলে নিন": the published result goes back to draft, so Students no longer see it and the
 * marks can be changed; publishing again ranks them again. Marks, scans and attendance stay as they are.
 */
export async function unpublishExamResultsAction(examId: string): Promise<ActionResult<{ count: number }>> {
  try {
    requireWritesEnabled();
    const { profile } = await requireTeacher();
    if (!uuidLike.safeParse(examId).success) return fail("পরীক্ষাটা পাওয়া যায়নি।");
    const admin = createAdminClient();
    const exam = await loadXsExam(admin, examId);
    if (!exam) return fail("পরীক্ষাটা পাওয়া যায়নি।");
    const { data, error } = await admin
      .from("exam_results")
      .update({ result_status: "draft", rank: null, updated_at: new Date().toISOString() })
      .eq("exam_id", examId)
      .eq("result_status", "published")
      .select("id");
    if (error) return fail(`ফল প্রকাশ তুলে নেওয়া যায়নি: ${error.message}`);
    const count = (data ?? []).length;
    if (count === 0) return fail("এই পরীক্ষার ফল প্রকাশ করা নেই।");
    await createAuditLog({ actorProfileId: profile.id, action: "EXAM_RESULTS_UNPUBLISHED", entityType: "exams", entityId: examId, oldValue: { published: count }, newValue: { published: 0 } });
    revalidatePath(`/portal/exam-studio/exams/${examId}`);
    revalidatePath(`/portal/exam-studio/exams/${examId}/setup`);
    revalidatePath("/portal/exam-studio/exams/all");
    return { success: true, data: { count } };
  } catch (err) {
    return fail(errorMessage(err));
  }
}

/** Deletes an exam that has no scans, no marks and no published result, with its paper and OMR settings. */
export async function deleteUnusedExamAction(examId: string): Promise<ActionResult<null>> {
  try {
    requireWritesEnabled();
    const { profile } = await requireTeacher();
    if (!uuidLike.safeParse(examId).success) return fail("পরীক্ষাটা পাওয়া যায়নি।");
    const admin = createAdminClient();
    const exam = await loadXsExam(admin, examId);
    if (!exam) return fail("পরীক্ষাটা পাওয়া যায়নি।");
    const facts = await examFacts(admin, examId);
    const blocker = deleteBlocker(facts);
    if (blocker) return fail(blocker);
    // result rows here hold no marks and no absence (the check above), so nothing is lost with them;
    // the OMR settings, the joined paper and the CQ settings go with the exam (on delete cascade)
    if (facts.rows > 0) {
      const { error } = await admin.from("exam_results").delete().eq("exam_id", examId);
      if (error) return fail(`মোছা যায়নি: ${error.message}`);
    }
    const { error } = await admin.from("exams").delete().eq("id", examId);
    if (error) return fail(`মোছা যায়নি: ${error.message}`);
    await createAuditLog({ actorProfileId: profile.id, action: "EXAM_DELETED_UNUSED", entityType: "exams", entityId: examId, oldValue: { title: exam.name, batchId: exam.batch_id, date: exam.exam_date }, newValue: null });
    revalidatePath("/portal/exam-studio/exams");
    revalidatePath("/portal/exam-studio/exams/all");
    return { success: true, data: null };
  } catch (err) {
    return fail(errorMessage(err));
  }
}
