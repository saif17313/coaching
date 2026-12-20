import { isTeacherAreaRole } from "@/lib/roles";
import { NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { rateLimit, getClientIp, RateLimitError } from "@/lib/rate-limit";
import { createAuditLog } from "@/lib/audit";
import { generateDeviceToken, normalizePairingCode, sha256Hex, PAIRING_CODE_LENGTH } from "@/lib/omr/tokens";
import { pairRequestSchema } from "@/lib/omr/validation";
import { omrError, omrJson, OMR_API_VERSION, writesOff } from "@/lib/omr/http";

export const dynamic = "force-dynamic";

/**
 * POST /api/omr/v1/pair  { code, deviceName }
 * Swaps a one-time pairing code (made by a teacher on the site) for a device
 * token. The token is returned only here, once.
 */
export async function POST(request: NextRequest) {
  const off = writesOff();
  if (off) return off;
  try {
    const ip = await getClientIp();
    await rateLimit(`omr-pair:${ip}`, 10, 10 * 60);
  } catch (err) {
    if (err instanceof RateLimitError) {
      return omrError(429, "RATE_LIMITED", "Too many attempts. Wait a few minutes and try again.");
    }
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return omrError(400, "INVALID", "Send JSON with code and deviceName.");
  }
  const parsed = pairRequestSchema.safeParse(body);
  if (!parsed.success) {
    return omrError(400, "INVALID", "Send JSON with code and deviceName.");
  }
  const code = normalizePairingCode(parsed.data.code);
  if (code.length !== PAIRING_CODE_LENGTH) {
    return omrError(400, "INVALID_CODE", "The pairing code is wrong or has expired.");
  }

  const admin = createAdminClient();
  const now = new Date().toISOString();

  // Claim the code in one statement so it can only be used once.
  const { data: claimed, error: claimError } = await admin
    .from("omr_pairing_codes")
    .update({ used_at: now })
    .eq("code_hash", sha256Hex(code))
    .is("used_at", null)
    .gt("expires_at", now)
    .select("id, created_by")
    .maybeSingle();
  if (claimError || !claimed) {
    return omrError(400, "INVALID_CODE", "The pairing code is wrong or has expired.");
  }

  const { data: teacher } = await admin
    .from("profiles")
    .select("id, full_name, role, account_status")
    .eq("id", claimed.created_by)
    .maybeSingle();
  if (!teacher || !isTeacherAreaRole(teacher.role) || teacher.account_status !== "active") {
    return omrError(403, "FORBIDDEN", "The teacher who made this code can no longer pair phones.");
  }

  const token = generateDeviceToken();
  const { data: device, error: deviceError } = await admin
    .from("omr_devices")
    .insert({
      name: parsed.data.deviceName,
      token_hash: sha256Hex(token),
      paired_by: teacher.id,
      last_seen_at: now,
    })
    .select("id, name")
    .single();
  if (deviceError || !device) {
    return omrError(500, "SERVER_ERROR", "Could not pair the phone. Try again with a new code.");
  }
  await admin.from("omr_pairing_codes").update({ device_id: device.id }).eq("id", claimed.id);

  await createAuditLog({
    actorProfileId: teacher.id,
    action: "OMR_DEVICE_PAIRED",
    entityType: "omr_devices",
    entityId: device.id,
    newValue: { name: device.name },
  });

  return omrJson({
    apiVersion: OMR_API_VERSION,
    token,
    device: { id: device.id, name: device.name },
    teacherName: teacher.full_name,
  });
}
