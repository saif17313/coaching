import { NextRequest } from "next/server";
import { safeSupabaseAuthConfig } from "@/server/browser-session.mjs";
import { isStudentNumber, resolveStudentLoginEmail } from "@/server/student-number-login.mjs";
import { resolveTemporaryPassword } from "@/server/student-temporary-password.mjs";
import { createAdminClient } from "@/lib/supabase/admin";
import { rateLimit, getClientIp, RateLimitError } from "@/lib/rate-limit";
import { createAuditLog } from "@/lib/audit";
import { omrError, omrJson, OMR_API_VERSION, writesOff } from "@/lib/omr/http";
import { studentLoginSchema } from "@/lib/practice/self-exam";
import { issueStudentToken, loadAppStudent } from "@/lib/practice/student-app";
import { isMissingTable } from "@/lib/practice/service";

export const dynamic = "force-dynamic";

/**
 * POST /api/omr/v1/student/login  { login, password, deviceName }
 * A student signs in to the app's student mode with their Student ID or email and password. "login" holds
 * either one; older app builds send the same value as "email", which still works. The password is checked
 * by Supabase Auth and not kept; the app gets a token, returned only here, once. The Student ID is resolved
 * on the server, as on the portal's sign-in.
 */
export async function POST(request: NextRequest) {
  const off = writesOff();
  if (off) return off;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return omrError(400, "INVALID", "স্টুডেন্ট আইডি আর পাসওয়ার্ড দাও।");
  }
  const parsed = studentLoginSchema.safeParse(body);
  if (!parsed.success) return omrError(400, "INVALID", "স্টুডেন্ট আইডি আর পাসওয়ার্ড ঠিকমতো লেখো।");
  const { login, password, deviceName } = parsed.data;

  try {
    const ip = await getClientIp();
    await rateLimit(`student-app-login:${ip}`, 10, 10 * 60);
    await rateLimit(`student-app-login-email:${login}`, 10, 60 * 60);
  } catch (err) {
    if (err instanceof RateLimitError) return omrError(429, "RATE_LIMITED", "অনেকবার চেষ্টা হয়েছে। কিছুক্ষণ পরে আবার চেষ্টা করো।");
  }

  let userId: string;
  try {
    const { root, key } = safeSupabaseAuthConfig(process.env);
    const adminKey = process.env.SUPABASE_AUTH_ADMIN_KEY;
    const byNumber = isStudentNumber(login);
    let authEmail = login;
    let secret = password;
    try {
      if (byNumber) authEmail = await resolveStudentLoginEmail(login, { root, adminKey });
      // First sign-in password (name + Student ID) works here too, exactly as on the portal.
      if (byNumber && (password === login || password.trim().endsWith(login))) {
        secret = await resolveTemporaryPassword(login, { root, adminKey, typed: password });
      }
    } catch (err) {
      if (err instanceof Error && err.message === "INVALID_CREDENTIALS") return omrError(401, "WRONG_LOGIN", "স্টুডেন্ট আইডি বা পাসওয়ার্ড ঠিক নেই।");
      throw err;
    }
    const res = await fetch(new URL("/auth/v1/token?grant_type=password", root), {
      method: "POST",
      headers: { apikey: key, "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ email: authEmail, password: secret }),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(10000),
    });
    if (res.status === 400 || res.status === 401) return omrError(401, "WRONG_LOGIN", "স্টুডেন্ট আইডি বা পাসওয়ার্ড ঠিক নেই।");
    if (!res.ok) return omrError(500, "SERVER_ERROR", "লগইন করা যায়নি। আবার চেষ্টা করো।");
    const payload = (await res.json().catch(() => null)) as { user?: { id?: unknown } } | null;
    if (!payload || typeof payload.user?.id !== "string") return omrError(500, "SERVER_ERROR", "লগইন করা যায়নি। আবার চেষ্টা করো।");
    userId = payload.user.id;
  } catch {
    return omrError(500, "SERVER_ERROR", "সাইটের সেটিং ঠিক নেই।");
  }

  const admin = createAdminClient();
  const { data: profile } = await admin.from("profiles").select("id").eq("id", userId).maybeSingle();
  if (!profile) return omrError(403, "FORBIDDEN", "এই অ্যাকাউন্টের প্রোফাইল পাওয়া যায়নি।");
  const who = await loadAppStudent(admin, profile.id);
  if (!who.ok) return omrError(403, "FORBIDDEN", who.reason);

  let token: string;
  try {
    token = await issueStudentToken(admin, profile.id, deviceName);
  } catch (err: any) {
    if (isMissingTable(err)) return omrError(503, "NOT_READY", "সাইটে সেলফ পরীক্ষা এখনো চালু হয়নি। স্যারকে জানাও।");
    return omrError(500, "SERVER_ERROR", "লগইন করা যায়নি। আবার চেষ্টা করো।");
  }

  await createAuditLog({
    actorProfileId: profile.id,
    action: "STUDENT_APP_SIGNED_IN",
    entityType: "student_app_tokens",
    entityId: profile.id,
    newValue: { device: deviceName },
  });

  return omrJson({
    apiVersion: OMR_API_VERSION,
    token,
    student: { name: who.profile.name, code: who.student.code },
  });
}
