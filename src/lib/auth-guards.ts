if (process.env.NODE_ENV !== "test" && !process.env.NODE_TEST_CONTEXT) {
  require("server-only");
}
/** Server-side guards for exam-stack actions (port of Shifat's Tales src/lib/auth-guards.ts on EduCentre sessions). */
import { resolveAuthenticatedDestination, type PortalProfile } from "./supabase/auth";

export class UnauthorizedError extends Error {
  constructor(message = "Authentication required.") {
    super(message);
    this.name = "UnauthorizedError";
  }
}

export class ForbiddenError extends Error {
  constructor(message = "Access denied.") {
    super(message);
    this.name = "ForbiddenError";
  }
}

/** Writes are off until the operator verified the database (EduCentre's COACHING_ENABLE_MUTATION_APIS gate). */
export function requireWritesEnabled() {
  if (process.env.COACHING_ENABLE_MUTATION_APIS !== "enabled-after-db-verification") {
    throw new ForbiddenError("এখন সেভ করা বন্ধ আছে। ডাটাবেস যাচাই শেষে সাইটের লেখা চালু হলে আবার চেষ্টা করুন।");
  }
}

export async function requireActiveUser(): Promise<{ user: { id: string }; profile: PortalProfile; accessToken: string }> {
  const r = await resolveAuthenticatedDestination();
  if (r.destination === "UNAUTHENTICATED" || !r.profile || !r.accessToken) throw new UnauthorizedError();
  if (r.destination === "ACCOUNT_DISABLED" || r.destination === "INVALID_PROFILE") throw new ForbiddenError("Account is inactive or disabled.");
  return { user: { id: r.profile.id }, profile: r.profile, accessToken: r.accessToken };
}

export async function requireTeacher() {
  const out = await requireActiveUser();
  if (out.profile.role !== "TEACHER") throw new ForbiddenError("Teacher administrative role required.");
  return out;
}

export async function requireActiveStudent() {
  const out = await requireActiveUser();
  if (out.profile.role !== "STUDENT") throw new ForbiddenError("Student account required.");
  return { ...out, studentProfile: { id: out.profile.id } };
}
