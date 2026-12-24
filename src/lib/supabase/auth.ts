if (process.env.NODE_ENV !== "test" && !process.env.NODE_TEST_CONTEXT) {
  require("server-only");
}
/**
 * Who is signed in, for exam-stack pages (port of Shifat's Tales resolveAuthenticatedDestination on top of
 * EduCentre's portal session: the httpOnly access-token cookie, verified against Supabase Auth and an active profile).
 */
import { verifyActiveActor } from "@/server/http/production-read-adapter";
import { accessTokenFromCookie } from "./server";
import { createAdminClient } from "./admin";

export type AuthDestination =
  | "UNAUTHENTICATED"
  | "TEACHER_DASHBOARD"
  | "STUDENT_DASHBOARD"
  | "ACCOUNT_DISABLED"
  | "INVALID_PROFILE";

export interface PortalProfile {
  id: string;
  role: "TEACHER" | "STUDENT";
  full_name: string;
  email: string | null;
  account_status: "ACTIVE";
}

export interface AuthResolution {
  destination: AuthDestination;
  profile: PortalProfile | null;
  accessToken: string | null;
}

export async function resolveAuthenticatedDestination(): Promise<AuthResolution> {
  const token = await accessTokenFromCookie();
  if (!token) return { destination: "UNAUTHENTICATED", profile: null, accessToken: null };
  let actor: Awaited<ReturnType<typeof verifyActiveActor>>;
  try {
    actor = await verifyActiveActor(token);
  } catch (err) {
    const status = err && typeof err === "object" ? Reflect.get(err, "status") : null;
    return { destination: status === 403 ? "ACCOUNT_DISABLED" : "UNAUTHENTICATED", profile: null, accessToken: null };
  }
  const { data } = await createAdminClient().from("profiles").select("id, full_name").eq("id", actor.userId).maybeSingle();
  if (!data) return { destination: "INVALID_PROFILE", profile: null, accessToken: null };
  const profile: PortalProfile = {
    id: actor.userId,
    role: actor.role === "teacher" ? "TEACHER" : "STUDENT",
    full_name: data.full_name ?? "",
    email: null, // EduCentre keeps no email on profiles; the exam pages do not need it.
    account_status: "ACTIVE",
  };
  return { destination: actor.role === "teacher" ? "TEACHER_DASHBOARD" : "STUDENT_DASHBOARD", profile, accessToken: token };
}
