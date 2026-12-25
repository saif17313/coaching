"use server";
// The new-exam wizard's server side (owner, 2026-12-26): what the one print PDF needs (the OMR sheet's
// settings and code, the CQ sticker code, how many Students), and the bank place of the exam's batch.
// Reads only; the writes go through the existing actions (exam commands, paper link, CQ strip config).

import { createAdminClient } from "@/lib/supabase/admin";
import { requireTeacher } from "@/lib/auth-guards";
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
      },
    };
  } catch (err) {
    return fail(errorMessage(err));
  }
}
