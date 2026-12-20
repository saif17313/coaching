/**
 * A student's sign-in on the scanner app. The app sends the student's site email and password once;
 * the site gives back a long random token and keeps only its hash. Teachers' phones use the
 * separate device tokens ("omr_...") from pairing.
 */
import { createHash, randomBytes } from "node:crypto";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Db = any;

export const STUDENT_TOKEN_PREFIX = "stu_";
/** A token not used for this long stops working; the student signs in again. */
export const STUDENT_TOKEN_IDLE_DAYS = 120;
/** One student may stay signed in on this many phones; older sign-ins end. */
export const MAX_STUDENT_DEVICES = 5;

export function hashToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

export function generateStudentToken(): string {
  return STUDENT_TOKEN_PREFIX + randomBytes(32).toString("base64url");
}

/** Reads "Authorization: Bearer stu_..." and returns the token, or null. */
export function studentBearer(header: string | null): string | null {
  if (!header) return null;
  const m = /^Bearer\s+(stu_[A-Za-z0-9_-]{20,100})$/.exec(header.trim());
  return m ? m[1] : null;
}

export interface AppStudent {
  tokenId: string;
  profileId: string;
  studentId: string;
  name: string;
  studentCode: string;
}

/**
 * Whether a profile may use student mode: an active student account whose registration the teacher
 * approved. Returns the student's details, or a reason the app can show.
 */
export async function loadAppStudent(
  db: Db,
  profileId: string
): Promise<{ ok: true; profile: { id: string; name: string }; student: { id: string; code: string } } | { ok: false; reason: string }> {
  // EduCentre: profiles.role / account_status, and the Student ID in student_admission_details.
  const { data: profile } = await db.from("profiles").select("id, full_name, role, account_status").eq("id", profileId).maybeSingle();
  if (!profile) return { ok: false, reason: "এই অ্যাকাউন্ট পাওয়া যায়নি।" };
  if (profile.role !== "student") return { ok: false, reason: "এটা ছাত্রের অ্যাকাউন্ট না। শিক্ষকের ফোন জোড়া লাগাতে সাইটের স্ক্যানার ফোন পাতার QR ব্যবহার করুন।" };
  if (profile.account_status !== "active") return { ok: false, reason: "অ্যাকাউন্টটা এখন বন্ধ আছে। স্যারের সাথে কথা বলো।" };
  const { data: sp } = await db.from("student_admission_details").select("student_id, admission_roll").eq("student_id", profileId).maybeSingle();
  if (!sp) return { ok: false, reason: "ছাত্রের তথ্য পাওয়া যায়নি। স্যারের সাথে কথা বলো।" };
  return { ok: true, profile: { id: profile.id, name: profile.full_name ?? "" }, student: { id: profile.id, code: sp.admission_roll ?? "" } };
}

/** Saves a new sign-in for this student and ends the oldest ones past the limit. Returns the token once. */
export async function issueStudentToken(db: Db, profileId: string, deviceName: string): Promise<string> {
  const token = generateStudentToken();
  const { error } = await db.from("student_app_tokens").insert({
    profile_id: profileId,
    token_hash: hashToken(token),
    device_name: deviceName.slice(0, 80),
  });
  if (error) throw Object.assign(new Error(error.message), { code: error.code });
  const { data: live } = await db
    .from("student_app_tokens")
    .select("id, created_at")
    .eq("profile_id", profileId)
    .is("revoked_at", null)
    .order("created_at", { ascending: false });
  const extra = (live ?? []).slice(MAX_STUDENT_DEVICES).map((t: any) => t.id);
  if (extra.length) await db.from("student_app_tokens").update({ revoked_at: new Date().toISOString() }).in("id", extra);
  return token;
}

/** The student behind an app request, or null when the token is unknown, ended, idle too long, or the account changed. */
export async function authenticateStudentApp(db: Db, authorization: string | null, now = new Date()): Promise<AppStudent | null> {
  const token = studentBearer(authorization);
  if (!token) return null;
  const { data: t, error } = await db
    .from("student_app_tokens")
    .select("id, profile_id, last_seen_at")
    .eq("token_hash", hashToken(token))
    .is("revoked_at", null)
    .maybeSingle();
  if (error || !t) return null;
  const last = Date.parse(t.last_seen_at ?? "") || 0;
  if (now.getTime() - last > STUDENT_TOKEN_IDLE_DAYS * 86_400_000) return null;
  const who = await loadAppStudent(db, t.profile_id);
  if (!who.ok) return null;
  if (now.getTime() - last > 5 * 60 * 1000) {
    await db.from("student_app_tokens").update({ last_seen_at: now.toISOString() }).eq("id", t.id);
  }
  return { tokenId: t.id, profileId: who.profile.id, studentId: who.student.id, name: who.profile.name, studentCode: who.student.code };
}

export async function revokeStudentToken(db: Db, tokenId: string): Promise<void> {
  await db.from("student_app_tokens").update({ revoked_at: new Date().toISOString() }).eq("id", tokenId);
}
