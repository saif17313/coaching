import { NextRequest } from "next/server";
import { omrJson, writesOff } from "@/lib/omr/http";
import { revokeStudentToken } from "@/lib/practice/student-app";
import { studentFromRequest } from "@/lib/practice/student-api";

export const dynamic = "force-dynamic";

/** POST /api/omr/v1/student/logout: ends this phone's student sign-in. */
export async function POST(request: NextRequest) {
  const off = writesOff();
  if (off) return off;
  const { admin, student } = await studentFromRequest(request);
  if (student) await revokeStudentToken(admin, student.tokenId);
  return omrJson({ ok: true });
}
