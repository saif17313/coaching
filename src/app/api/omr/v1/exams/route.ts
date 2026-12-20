import { NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { authenticateDevice, listDeviceExams } from "@/lib/omr/service";
import { omrError, omrJson, unauthorized, OMR_API_VERSION } from "@/lib/omr/http";

export const dynamic = "force-dynamic";

/**
 * GET /api/omr/v1/exams
 * Every exam set up for OMR (not archived), with its answer keys, so the app
 * can grade and keep scanning offline.
 */
export async function GET(request: NextRequest) {
  const admin = createAdminClient();
  const device = await authenticateDevice(admin, request.headers.get("authorization"));
  if (!device) return unauthorized();
  try {
    const exams = await listDeviceExams(admin);
    return omrJson({ apiVersion: OMR_API_VERSION, serverTime: new Date().toISOString(), exams });
  } catch (err) {
    console.error("OMR exam list failed:", err);
    return omrError(500, "SERVER_ERROR", "Could not load exams. Try again.");
  }
}
