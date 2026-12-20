import { NextRequest } from "next/server";
import { omrJson, OMR_API_VERSION } from "@/lib/omr/http";
import { listSelfExamsForStudent } from "@/lib/practice/self-exam-service";
import { examJson, originOf, studentFromRequest, studentUnauthorized } from "@/lib/practice/student-api";

export const dynamic = "force-dynamic";

/** GET /api/omr/v1/student/self-exams: the student's self exams, newest first, with their own attempts. */
export async function GET(request: NextRequest) {
  const { admin, student } = await studentFromRequest(request);
  if (!student) return studentUnauthorized();
  const rows = await listSelfExamsForStudent(admin, student.studentId, new Date());
  const origin = originOf(request);
  return omrJson({ apiVersion: OMR_API_VERSION, exams: rows.map((r) => examJson(r, r.attempts, origin)) });
}
