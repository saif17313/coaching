import { NextRequest } from "next/server";
import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { authenticateDevice, type ScanOutcome } from "@/lib/omr/service";
import { CqScanContext, processCqScan } from "@/lib/omr/cq-service";
import { scanSubmissionSchema, MAX_SCANS_PER_REQUEST } from "@/lib/omr/validation";
import { omrError, omrJson, unauthorized, OMR_API_VERSION, writesOff } from "@/lib/omr/http";

export const dynamic = "force-dynamic";

/**
 * POST /api/omr/v1/cq-scans  { scans: [{ clientScanId, examId, stripCode?,
 *                                        roll, marks, reviewedCount, scannedAt }] }
 * Up to 50 strips per call. marks is what the teacher bubbled (whole or half).
 * Safe to retry: a clientScanId already received returns its stored outcome.
 */
export async function POST(request: NextRequest) {
  const off = writesOff();
  if (off) return off;
  const admin = createAdminClient();
  const device = await authenticateDevice(admin, request.headers.get("authorization"));
  if (!device) return unauthorized();

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return omrError(400, "INVALID", "Send JSON with a scans list.");
  }
  const parsed = scanSubmissionSchema.safeParse(body);
  if (!parsed.success) {
    return omrError(400, "INVALID", `Send 1 to ${MAX_SCANS_PER_REQUEST} scans in a scans list.`);
  }

  const ctx = new CqScanContext(admin);
  const results: ScanOutcome[] = [];
  const touchedExams = new Set<string>();
  for (const raw of parsed.data.scans) {
    try {
      const outcome = await processCqScan(ctx, device, raw);
      results.push(outcome);
      const examId = (raw as any)?.examId;
      if (outcome.ok && typeof examId === "string") touchedExams.add(examId);
    } catch (err) {
      console.error("CQ scan failed:", err);
      results.push({
        clientScanId: typeof (raw as any)?.clientScanId === "string" ? (raw as any).clientScanId : "",
        ok: false,
        error: "SERVER_ERROR",
        message: "Could not save the scan. Try again.",
      });
    }
  }

  for (const examId of touchedExams) {
    revalidatePath(`/portal/exam-studio/exams/${examId}`);
    revalidatePath(`/portal/exam-studio/exams/${examId}/omr`);
    revalidatePath(`/portal/exam-studio/exams/${examId}/results`);
  }
  if (touchedExams.size > 0) revalidatePath("/portal/exam-studio/scanner");

  return omrJson({ apiVersion: OMR_API_VERSION, results });
}
