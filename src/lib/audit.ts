if (process.env.NODE_ENV !== "test" && !process.env.NODE_TEST_CONTEXT) {
  require("server-only");
}
/** Exam-stack audit rows in EduCentre's audit_logs (actor, action, entity, details). Never throws. */
import { createAdminClient } from "./supabase/admin";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function createAuditLog(entry: {
  actorProfileId: string;
  action: string;
  entityType: string;
  entityId?: string | null;
  oldValue?: unknown;
  newValue?: unknown;
}) {
  try {
    const entity = entry.entityId && UUID.test(entry.entityId) ? entry.entityId : entry.actorProfileId;
    const details = { entityType: entry.entityType, entityId: entry.entityId ?? null, old: entry.oldValue ?? null, new: entry.newValue ?? null };
    const text = JSON.stringify(details);
    await createAdminClient()
      .from("audit_logs")
      .insert({ actor_id: entry.actorProfileId, action: `exam_stack.${entry.action.toLowerCase()}`, entity_id: entity, details: text.length > 20000 ? { entityType: entry.entityType, truncated: true } : details });
  } catch (err) {
    console.error("Audit log failed:", err);
  }
}
