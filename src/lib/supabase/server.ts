if (process.env.NODE_ENV !== "test" && !process.env.NODE_TEST_CONTEXT) {
  require("server-only");
}
/** Supabase client acting as the signed-in EduCentre user (their access token from the portal cookie). */
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { COOKIE_NAME } from "@/server/browser-session.mjs";

export async function accessTokenFromCookie(): Promise<string | null> {
  const store = await cookies();
  const token = store.get(COOKIE_NAME)?.value ?? null;
  return token && /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token) && token.length <= 8192 ? token : null;
}

export async function createClient() {
  const url = process.env.SUPABASE_URL;
  const anon = process.env.SUPABASE_ANON_KEY;
  if (!url || !anon) throw new Error("Missing SUPABASE_URL or SUPABASE_ANON_KEY environment variables");
  const token = await accessTokenFromCookie();
  return createSupabaseClient(url, anon, {
    auth: { autoRefreshToken: false, persistSession: false },
    global: {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      fetch: (u, options) => fetch(u, { ...options, cache: "no-store" }),
    },
  });
}
