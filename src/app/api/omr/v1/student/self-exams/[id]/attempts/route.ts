import { NextRequest } from "next/server";
import { rateLimit, RateLimitError } from "@/lib/rate-limit";
import { omrError, omrJson, OMR_API_VERSION, writesOff } from "@/lib/omr/http";
import { uuid } from "@/lib/practice/model";
import { submitAttemptSchema } from "@/lib/practice/self-exam";
import { selfExamForStudent, SelfExamError, SelfExamNotReady, submitSelfExamAttempt } from "@/lib/practice/self-exam-service";
import { gradedJson, notReady, originOf, studentFromRequest, studentUnauthorized } from "@/lib/practice/student-api";

export const dynamic = "force-dynamic";

/**
 * POST /api/omr/v1/student/self-exams/:id/attempts  { clientId, answers }
 * One scanned sheet: answers in question order, 0-3 = ক-ঘ, -1 blank, -2 more than one. Marked at
 * once; the answer has the score and the right answer for every question. Sending the same clientId
 * again returns the first result.
 */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const off = writesOff();
  if (off) return off;
  const { id } = await params;
  const { admin, student } = await studentFromRequest(request);
  if (!student) return studentUnauthorized();
  if (!uuid.safeParse(id).success) return omrError(404, "NOT_FOUND", "এই সেলফ পরীক্ষা পাওয়া যায়নি।");

  try {
    await rateLimit(`self-exam-submit:${student.studentId}`, 30, 10 * 60);
  } catch (err) {
    if (err instanceof RateLimitError) return omrError(429, "RATE_LIMITED", "অনেকবার জমা হয়েছে। কিছুক্ষণ পরে আবার চেষ্টা করো।");
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return omrError(400, "INVALID", "উত্তরগুলো ঠিকমতো আসেনি।");
  }
  const parsed = submitAttemptSchema.safeParse(body);
  if (!parsed.success) return omrError(400, "INVALID", "উত্তরগুলো ঠিকমতো আসেনি।");

  const exam = await selfExamForStudent(admin, id.toLowerCase(), student.studentId, new Date());
  if (!exam) return omrError(404, "NOT_FOUND", "এই সেলফ পরীক্ষা তোমার ব্যাচে নেই, বা এখনো খোলেনি।");

  try {
    const saved = await submitSelfExamAttempt(admin, {
      exam,
      studentId: student.studentId,
      clientId: parsed.data.clientId,
      answers: parsed.data.answers,
      source: "SCAN",
    });
    return omrJson({ apiVersion: OMR_API_VERSION, ...gradedJson(exam.id, saved, saved.graded, originOf(request)) });
  } catch (err) {
    if (err instanceof SelfExamNotReady) return notReady();
    if (err instanceof SelfExamError) return omrError(err.code === "WRONG_COUNT" ? 400 : 409, err.code, err.message);
    console.error("self exam submit:", err);
    return omrError(500, "SERVER_ERROR", "জমা রাখা যায়নি। একটু পরে আবার চেষ্টা করো।");
  }
}
