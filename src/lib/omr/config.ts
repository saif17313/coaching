if (process.env.NODE_ENV !== "test" && !process.env.NODE_TEST_CONTEXT) {
  require("server-only");
}
import type { SupabaseClient } from "@supabase/supabase-js";
import { generateSheetCode } from "./tokens";
import { loadExamWithConfig, regradeExamScans } from "./service";
import { loadXsExam } from "@/lib/edu/exams";
import type { OmrConfigInput } from "./validation";

type Admin = SupabaseClient<any, any, any>;

export type SaveConfigResult =
  | { ok: true; old: Record<string, unknown> | null; row: Record<string, unknown>; regraded: number }
  | { ok: false; message: string };

const sameJson = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Creates or updates the OMR settings (sets, answer keys, roll digits) of an
 * exam, with the same checks for the setup page and the question set
 * generator. `v` must already have passed omrConfigSchema.
 */
export async function saveExamOmrConfig(admin: Admin, examId: string, v: OmrConfigInput, actorId: string | null = null): Promise<SaveConfigResult> {
  const fail = (message: string): SaveConfigResult => ({ ok: false, message });

  const exam = await loadXsExam(admin, examId);
  if (!exam) return fail("Exam not found.");
  if (["ARCHIVED", "CANCELLED"].includes(exam.status)) return fail("This exam is archived.");

  const fullMarks = v.questionCount * v.marksPerQuestion;
  if (fullMarks > Number(exam.total_marks)) {
    return fail(
      `${v.questionCount} questions × ${v.marksPerQuestion} = ${fullMarks} marks, more than the exam's total of ${exam.total_marks}. Change the exam's total marks or the marks per question.`
    );
  }

  const { data: old } = await admin.from("omr_exam_configs").select("*").eq("exam_id", examId).maybeSingle();

  if (old) {
    const { count: scanCount } = await admin
      .from("omr_scans")
      .select("id", { count: "exact", head: true })
      .eq("exam_id", examId)
      .eq("kind", "MCQ")
      .neq("status", "DISCARDED");
    const sheetChanged =
      old.question_count !== v.questionCount || old.set_count !== v.setCount || old.roll_digits !== v.rollDigits;
    if ((scanCount ?? 0) > 0 && sheetChanged) {
      return fail(
        "Scans already came in for this exam, so the question count, sets and roll digits can't change now. Answer keys and marks can still change."
      );
    }
    const marksChanged =
      !sameJson(old.answer_keys, v.answerKeys) ||
      Number(old.marks_per_question) !== v.marksPerQuestion ||
      Number(old.negative_marks) !== v.negativeMarks;
    if (marksChanged && exam.status === "RESULT_PUBLISHED" && (scanCount ?? 0) > 0) {
      return fail("Results are published. Withdraw them first, then change the answer keys or marks.");
    }
  }

  const row = {
    exam_id: examId,
    question_count: v.questionCount,
    option_count: 4,
    set_count: v.setCount,
    roll_digits: v.rollDigits,
    marks_per_question: v.marksPerQuestion,
    negative_marks: v.negativeMarks,
    answer_keys: v.answerKeys,
    scanning_open: v.scanningOpen,
  };

  if (old) {
    const { error } = await admin.from("omr_exam_configs").update(row).eq("exam_id", examId);
    if (error) return fail(`Could not save: ${error.message}`);
  } else {
    let saved = false;
    for (let attempt = 0; attempt < 5 && !saved; attempt++) {
      const { error } = await admin.from("omr_exam_configs").insert({ ...row, sheet_code: generateSheetCode() });
      if (!error) saved = true;
      else if (error.code !== "23505") return fail(`Could not save: ${error.message}`);
    }
    if (!saved) return fail("Could not save. Try again.");
  }

  let regraded = 0;
  if (old) {
    const exam2 = await loadExamWithConfig(admin, examId);
    if (exam2) regraded = await regradeExamScans(admin, exam2, actorId);
  }
  return { ok: true, old: old ?? null, row, regraded };
}
