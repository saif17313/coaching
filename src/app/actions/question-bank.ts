"use server";
// The question bank's server side. Every call re-checks that the user is an
// active teacher; students and visitors never reach the bank. Images go from
// the browser straight to R2 with one-hour upload links made here.

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireTeacher, requireWritesEnabled } from "@/lib/auth-guards";
import { createAuditLog } from "@/lib/audit";
import { deleteR2File, generateR2UploadUrl } from "@/lib/r2";
import {
  IMAGE_TYPES,
  MAX_IMAGES_PER_REQUEST,
  TAXONOMY_LEVELS,
  imageKey,
  qbId,
  type BankCard,
  type BankFilter,
  type BankQuestion,
  type BulkPatchInput,
  type ImageType,
  type ManualQuestionInput,
  type QuestionPatch,
  type SaveItemsInput,
  type Taxonomy,
  type TaxonomyLevel,
  type TaxonomyNodeInput,
} from "@/lib/question-bank/model";
import {
  BankError,
  addManualQuestion,
  bulkUpdate,
  deleteQuestions,
  deleteTaxonomyNode,
  generatorPool,
  getQuestionsByIds,
  listAllMatching,
  listQuestions,
  recentQuestionUse,
  type PoolQuestion,
  type RecentUse,
  listUploads,
  loadTaxonomy,
  saveCutQuestions,
  saveTaxonomyNode,
  updateQuestion,
} from "@/lib/question-bank/service";

type ActionResult<T = unknown> = { success: true; data: T } | { success: false; message: string };

const fail = (message: string): ActionResult<never> => ({ success: false, message });
function errorMessage(err: unknown) {
  if (err instanceof BankError) return err.message;
  if (err instanceof Error && (err.name === "UnauthorizedError" || err.name === "ForbiddenError")) return "শুধু শিক্ষকরা প্রশ্ন ব্যাংক ব্যবহার করতে পারেন।";
  console.error("question bank:", err);
  return "কাজটা করা যায়নি। আবার চেষ্টা করুন।";
}

function refresh() {
  revalidatePath("/portal/exam-studio");
}

export async function getTaxonomyAction(): Promise<ActionResult<Taxonomy>> {
  try {
    await requireTeacher();
    return { success: true, data: await loadTaxonomy(createAdminClient()) };
  } catch (err) {
    return fail(errorMessage(err));
  }
}

export async function saveTaxonomyNodeAction(input: TaxonomyNodeInput): Promise<ActionResult<{ id: string }>> {
  try {
    requireWritesEnabled();
    const { profile } = await requireTeacher();
    const saved = await saveTaxonomyNode(createAdminClient(), input);
    await createAuditLog({
      actorProfileId: profile.id,
      action: input.id ? "QB_TAXONOMY_RENAMED" : "QB_TAXONOMY_CREATED",
      entityType: `qb_${input.level}`,
      entityId: saved.id,
      newValue: { name: input.name, parentId: input.parentId ?? null },
    });
    refresh();
    return { success: true, data: saved };
  } catch (err) {
    return fail(errorMessage(err));
  }
}

export async function deleteTaxonomyNodeAction(level: TaxonomyLevel, id: string): Promise<ActionResult<null>> {
  try {
    requireWritesEnabled();
    const { profile } = await requireTeacher();
    if (!(TAXONOMY_LEVELS as readonly string[]).includes(level) || !qbId.safeParse(id).success) return fail("পাওয়া যায়নি।");
    await deleteTaxonomyNode(createAdminClient(), level, id);
    await createAuditLog({ actorProfileId: profile.id, action: "QB_TAXONOMY_DELETED", entityType: `qb_${level}`, entityId: id });
    refresh();
    return { success: true, data: null };
  } catch (err) {
    return fail(errorMessage(err));
  }
}

/** Upload links for question images. Each key is new and random, so nothing already stored can be overwritten. */
export async function prepareImageUploadsAction(
  types: string[]
): Promise<ActionResult<{ uploads: { key: string; url: string; contentType: ImageType }[] }>> {
  try {
    requireWritesEnabled();
    await requireTeacher();
    if (!Array.isArray(types) || types.length < 1 || types.length > MAX_IMAGES_PER_REQUEST) return fail("ছবির সংখ্যা ঠিক নেই।");
    if (!types.every((t) => t in IMAGE_TYPES)) return fail("শুধু WebP, PNG বা JPG ছবি রাখা যায়।");
    const uploads = await Promise.all(
      (types as ImageType[]).map(async (contentType) => {
        const key = imageKey(randomUUID(), contentType);
        return { key, url: await generateR2UploadUrl(key, contentType), contentType };
      })
    );
    return { success: true, data: { uploads } };
  } catch (err) {
    return fail(errorMessage(err));
  }
}

/** Saves the questions cut from one paper (or moved from the old in-browser bank). */
export async function saveCutQuestionsAction(
  input: SaveItemsInput
): Promise<ActionResult<{ uploadId: string; questionCount: number; readyCount: number }>> {
  try {
    requireWritesEnabled();
    const { profile } = await requireTeacher();
    const saved = await saveCutQuestions(createAdminClient(), input, profile.id);
    await createAuditLog({
      actorProfileId: profile.id,
      action: input.origin === "IMPORT" ? "QB_IMPORTED" : "QB_UPLOAD_SAVED",
      entityType: "qb_uploads",
      entityId: saved.uploadId,
      newValue: { sourceName: input.sourceName, questions: saved.questionCount },
    });
    refresh();
    return { success: true, data: saved };
  } catch (err) {
    return fail(errorMessage(err));
  }
}

export async function addManualQuestionAction(input: ManualQuestionInput): Promise<ActionResult<{ id: string }>> {
  try {
    requireWritesEnabled();
    const { profile } = await requireTeacher();
    const saved = await addManualQuestion(createAdminClient(), input, profile.id);
    await createAuditLog({ actorProfileId: profile.id, action: "QB_QUESTION_ADDED", entityType: "qb_questions", entityId: saved.id });
    refresh();
    return { success: true, data: saved };
  } catch (err) {
    return fail(errorMessage(err));
  }
}

export async function listQuestionsAction(
  filter: BankFilter
): Promise<ActionResult<{ cards: BankCard[]; hasMore: boolean; page: number }>> {
  try {
    await requireTeacher();
    return { success: true, data: await listQuestions(createAdminClient(), filter) };
  } catch (err) {
    return fail(errorMessage(err));
  }
}

/** Every MCQ the filter matches (up to 1000), for picking a whole chapter or topic at once. */
export async function listAllMatchingAction(
  filter: BankFilter
): Promise<ActionResult<{ cards: BankCard[]; capped: boolean; total: number }>> {
  try {
    await requireTeacher();
    return { success: true, data: await listAllMatching(createAdminClient(), filter) };
  } catch (err) {
    return fail(errorMessage(err));
  }
}

/** These questions on cards, in the order given: a saved draft of the generator coming back. */
export async function getQuestionsByIdsAction(ids: string[]): Promise<ActionResult<{ cards: BankCard[] }>> {
  try {
    await requireTeacher();
    return { success: true, data: { cards: await getQuestionsByIds(createAdminClient(), ids) } };
  } catch (err) {
    return fail(errorMessage(err));
  }
}

/** The subject's ready questions for picking by rule, and which of them were on an exam paper lately. */
export async function generatorPoolAction(input: {
  classId: string | null;
  subjectId: string;
  /** MCQ (default) or creative questions */
  qtype?: "MCQ" | "CQ";
}): Promise<ActionResult<{ pool: PoolQuestion[]; recent: Record<string, RecentUse>; recentSupported: boolean }>> {
  try {
    await requireTeacher();
    const db = createAdminClient();
    const [pool, recent] = await Promise.all([generatorPool(db, input), recentQuestionUse(db, new Date())]);
    return { success: true, data: { pool, recent: recent.uses, recentSupported: recent.supported } };
  } catch (err) {
    return fail(errorMessage(err));
  }
}

/** Questions on exam papers in the last 30 days, for the "used lately" note on the pick list. */
export async function recentQuestionUseAction(): Promise<ActionResult<{ recent: Record<string, RecentUse>; supported: boolean }>> {
  try {
    await requireTeacher();
    const r = await recentQuestionUse(createAdminClient(), new Date());
    return { success: true, data: { recent: r.uses, supported: r.supported } };
  } catch (err) {
    return fail(errorMessage(err));
  }
}

export async function listUploadsAction(): Promise<ActionResult<Awaited<ReturnType<typeof listUploads>>>> {
  try {
    await requireTeacher();
    return { success: true, data: await listUploads(createAdminClient()) };
  } catch (err) {
    return fail(errorMessage(err));
  }
}

export async function updateQuestionAction(id: string, patch: QuestionPatch): Promise<ActionResult<BankQuestion>> {
  try {
    requireWritesEnabled();
    const { profile } = await requireTeacher();
    if (!qbId.safeParse(id).success) return fail("প্রশ্নটা পাওয়া যায়নি।");
    const q = await updateQuestion(createAdminClient(), id, patch, profile.id);
    refresh();
    return { success: true, data: q };
  } catch (err) {
    return fail(errorMessage(err));
  }
}

export async function bulkUpdateQuestionsAction(input: BulkPatchInput): Promise<ActionResult<{ changed: number; keptDraft: number }>> {
  try {
    requireWritesEnabled();
    const { profile } = await requireTeacher();
    const res = await bulkUpdate(createAdminClient(), input, profile.id);
    await createAuditLog({
      actorProfileId: profile.id,
      action: "QB_BULK_UPDATED",
      entityType: "qb_questions",
      entityId: input.ids[0],
      newValue: { count: res.changed },
    });
    refresh();
    return { success: true, data: res };
  } catch (err) {
    return fail(errorMessage(err));
  }
}

export async function deleteQuestionsAction(ids: string[]): Promise<ActionResult<{ deleted: number }>> {
  try {
    requireWritesEnabled();
    const { profile } = await requireTeacher();
    if (!Array.isArray(ids) || ids.length < 1 || ids.length > 500 || !ids.every((id) => qbId.safeParse(id).success)) return fail("প্রশ্নগুলো পাওয়া যায়নি।");
    const res = await deleteQuestions(createAdminClient(), ids);
    // Storage clean-up is best effort: a leftover image costs little and is never shown.
    await Promise.all(res.unusedKeys.map((k) => deleteR2File(k)));
    await createAuditLog({
      actorProfileId: profile.id,
      action: "QB_QUESTIONS_DELETED",
      entityType: "qb_questions",
      entityId: ids[0],
      oldValue: { ids },
    });
    refresh();
    return { success: true, data: { deleted: res.deleted } };
  } catch (err) {
    return fail(errorMessage(err));
  }
}
