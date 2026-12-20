import { NextRequest } from "next/server";
import { omrError, omrJson, OMR_API_VERSION } from "@/lib/omr/http";
import { uuid } from "@/lib/practice/model";
import { gradeSelfExam } from "@/lib/practice/self-exam";
import { attemptDetail, SelfExamNotReady } from "@/lib/practice/self-exam-service";
import { gradedJson, notReady, originOf, studentFromRequest, studentUnauthorized } from "@/lib/practice/student-api";

export const dynamic = "force-dynamic";

/** GET /api/omr/v1/student/attempts/:id — one of the student's own marked sheets, for the app's history. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { admin, student } = await studentFromRequest(request);
  if (!student) return studentUnauthorized();
  if (!uuid.safeParse(id).success) return omrError(404, "NOT_FOUND", "পাওয়া যায়নি।");
  try {
    const d = await attemptDetail(admin, id, student.studentId, new Date());
    if (!d) return omrError(404, "NOT_FOUND", "পাওয়া যায়নি।");
    const graded = gradeSelfExam(
      d.questions.map((q) => q.given),
      d.questions.map((q) => q.correct),
      d.exam.marksPerQuestion,
      d.exam.negativeMarks
    );
    return omrJson({ apiVersion: OMR_API_VERSION, examTitle: d.exam.title, ...gradedJson(d.exam.id, d.attempt, graded, originOf(request)) });
  } catch (err) {
    if (err instanceof SelfExamNotReady) return notReady();
    throw err;
  }
}
