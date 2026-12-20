import { NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { authenticateDevice } from "@/lib/omr/service";
import { listDeviceCqExams } from "@/lib/omr/cq-service";
import { omrError, omrJson, unauthorized, OMR_API_VERSION } from "@/lib/omr/http";

export const dynamic = "force-dynamic";

/**
 * GET /api/omr/v1/cq-exams
 * Every exam with CQ answer-script strips (not archived): its strip code,
 * roll digits, CQ full marks and where to read the bubbles on a strip, so the
 * app can read strips offline.
 */
export async function GET(request: NextRequest) {
  const admin = createAdminClient();
  const device = await authenticateDevice(admin, request.headers.get("authorization"));
  if (!device) return unauthorized();
  try {
    const exams = await listDeviceCqExams(admin);
    return omrJson({ apiVersion: OMR_API_VERSION, serverTime: new Date().toISOString(), exams });
  } catch (err) {
    console.error("CQ exam list failed:", err);
    return omrError(500, "SERVER_ERROR", "Could not load exams. Try again.");
  }
}
