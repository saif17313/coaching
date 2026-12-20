import { NextRequest } from "next/server";
import { omrJson, OMR_API_VERSION } from "@/lib/omr/http";
import { studentFromRequest, studentUnauthorized } from "@/lib/practice/student-api";

export const dynamic = "force-dynamic";

/** GET /api/omr/v1/student/me: checks the student's sign-in and says who it is. */
export async function GET(request: NextRequest) {
  const { student } = await studentFromRequest(request);
  if (!student) return studentUnauthorized();
  return omrJson({ apiVersion: OMR_API_VERSION, student: { name: student.name, code: student.studentCode } });
}
