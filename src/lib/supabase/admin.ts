if (process.env.NODE_ENV !== "test" && !process.env.NODE_TEST_CONTEXT) {
  require("server-only");
}
/**
 * Server-only Supabase client for the exam stack (port of Shifat's Tales src/lib/supabase/admin.ts).
 * Uses EduCentre's SUPABASE_URL and the server-only SUPABASE_AUTH_ADMIN_KEY. It is used only for the exam
 * stack's own tables (question bank, papers, OMR devices/scans, practice sets), which have RLS on and no
 * browser grants; writes to EduCentre's own tables (exam_results) go through reviewed RPCs.
 */
import { createClient as createSupabaseClient, type SupabaseClient } from "@supabase/supabase-js";

export function createAdminClient(): SupabaseClient<any, any, any> {
  const supabaseUrl = process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_AUTH_ADMIN_KEY;
  if (!supabaseUrl) throw new Error("Missing SUPABASE_URL environment variable");
  if (!serviceKey) throw new Error("Missing SUPABASE_AUTH_ADMIN_KEY environment variable. The exam stack needs the server-only key.");
  return createSupabaseClient(supabaseUrl, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
    global: { fetch: (url, options) => fetch(url, { ...options, cache: "no-store" }) },
  });
}
