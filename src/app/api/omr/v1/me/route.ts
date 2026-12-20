import { NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { authenticateDevice } from "@/lib/omr/service";
import { omrJson, unauthorized, OMR_API_VERSION } from "@/lib/omr/http";

export const dynamic = "force-dynamic";

/** GET /api/omr/v1/me: checks the device token and says which phone this is. */
export async function GET(request: NextRequest) {
  const admin = createAdminClient();
  const device = await authenticateDevice(admin, request.headers.get("authorization"));
  if (!device) return unauthorized();
  return omrJson({ apiVersion: OMR_API_VERSION, device: { id: device.id, name: device.name } });
}
