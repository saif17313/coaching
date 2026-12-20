import { NextRequest } from "next/server";
import { omrError, omrJson, OMR_API_VERSION } from "@/lib/omr/http";
import { uuid } from "@/lib/practice/model";
import { attemptsFor, selfExamForStudent, SelfExamNotReady } from "@/lib/practice/self-exam-service";
import { examJson, notReady, originOf, studentFromRequest, studentUnauthorized } from "@/lib/practice/student-api";

export const dynamic = "force-dynamic";

/** GET /api/omr/v1/student/self-exams/:id — one self exam (the app opens it from the sheet's QR code). */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { admin, student } = await studentFromRequest(request);
  if (!student) return studentUnauthorized();
  if (!uuid.safeParse(id).success) return omrError(404, "NOT_FOUND", "এই সেলফ পরীক্ষা পাওয়া যায়নি।");
  const exam = await selfExamForStudent(admin, id.toLowerCase(), student.studentId, new Date());
  if (!exam) return omrError(404, "NOT_FOUND", "এই সেলফ পরীক্ষা তোমার ব্যাচে নেই, বা এখনো খোলেনি।");
  try {
    const attempts = await attemptsFor(admin, exam.id, student.studentId);
    return omrJson({ apiVersion: OMR_API_VERSION, exam: examJson(exam, attempts, originOf(request)) });
  } catch (err) {
    if (err instanceof SelfExamNotReady) return notReady();
    throw err;
  }
}
