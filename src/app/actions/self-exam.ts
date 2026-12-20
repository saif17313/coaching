"use server";
// Self exams, student side: answers tapped on the site go in here. Every call re-checks the student,
// the batch and the attempt limit; the marking is the same as for a scanned sheet.

import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireActiveStudent, requireWritesEnabled } from "@/lib/auth-guards";
import { rateLimit, RateLimitError } from "@/lib/rate-limit";
import { uuid } from "@/lib/practice/model";
import { submitAttemptSchema } from "@/lib/practice/self-exam";
import { SelfExamError, SelfExamNotReady, selfExamForStudent, submitSelfExamAttempt } from "@/lib/practice/self-exam-service";

type ActionResult<T = unknown> = { success: true; data: T } | { success: false; message: string };
const fail = (message: string): ActionResult<never> => ({ success: false, message });

/**
 * One self exam answered by tapping on the site: answers in question order (0-3 = ক-ঘ, -1 blank).
 * Saved with source WEB. The same clientId again returns the first save, so a retry after a bad
 * network never counts twice.
 */
export async function submitTappedSelfExamAction(
  examId: string,
  input: { clientId: string; answers: number[] }
): Promise<ActionResult<{ attemptId: string }>> {
  let studentId: string;
  try {
    requireWritesEnabled();
  } catch (e) {
    return fail((e as Error).message);
  }
  try {
    studentId = (await requireActiveStudent()).studentProfile.id;
  } catch {
    return fail("তুমি লগইন করা নেই, বা তোমার অ্যাকাউন্ট এখনো চালু হয়নি। আবার লগইন করে চেষ্টা করো।");
  }
  if (!uuid.safeParse(examId).success) return fail("এই সেলফ পরীক্ষা পাওয়া যায়নি।");
  const parsed = submitAttemptSchema.safeParse(input);
  // a tap is a single answer or none: "more than one" only comes from a scanned sheet
  if (!parsed.success || parsed.data.answers.some((a) => a < -1)) return fail("উত্তরগুলো ঠিকমতো আসেনি। পাতাটা আবার খুলে চেষ্টা করো।");

  try {
    await rateLimit(`self-exam-submit:${studentId}`, 30, 10 * 60);
  } catch (err) {
    if (err instanceof RateLimitError) return fail("অনেকবার জমা হয়েছে। কিছুক্ষণ পরে আবার চেষ্টা করো।");
  }

  const admin = createAdminClient();
  try {
    const exam = await selfExamForStudent(admin, examId.toLowerCase(), studentId, new Date());
    if (!exam) return fail("এই সেলফ পরীক্ষা তোমার ব্যাচে নেই, বা এখনো খোলেনি।");
    const saved = await submitSelfExamAttempt(admin, {
      exam,
      studentId,
      clientId: parsed.data.clientId,
      answers: parsed.data.answers,
      source: "WEB",
    });
    revalidatePath("/student/self-exams");
    revalidatePath(`/student/self-exams/${exam.id}`);
    revalidatePath("/student/results");
    return { success: true, data: { attemptId: saved.id } };
  } catch (err) {
    if (err instanceof SelfExamNotReady || err instanceof SelfExamError) return fail(err.message);
    console.error("self exam tap submit:", err);
    return fail("জমা রাখা যায়নি। ইন্টারনেট দেখে আবার চেষ্টা করো, তোমার উত্তরগুলো এই ফোনে রাখা আছে।");
  }
}
