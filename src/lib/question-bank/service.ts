/**
 * The question bank's database work. Takes the service-role client (or the
 * test double) so the server actions stay thin and the rules here are tested.
 * Every caller has already checked that the user is an active teacher.
 */
import { centreTaxonomy } from "./class-scope";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { dhakaDate } from "@/lib/edu/exams";
import {
  PAGE_SIZE,
  TAXONOMY_PARENT_COLUMN,
  TAXONOMY_QUESTION_COLUMN,
  TAXONOMY_TABLE,
  bulkPatchSchema,
  filterSchema,
  groupIntoCards,
  keysOf,
  likePattern,
  manualQuestionSchema,
  mergeTags,
  orphanKeys,
  patchColumns,
  planSave,
  questionFromRow,
  questionPatchSchema,
  readParts,
  readyStatus,
  saveItemsSchema,
  sortNodes,
  taxonomyNodeSchema,
  qbId,
  type BankCard,
  type BankQuestion,
  type BankStimulus,
  type BulkPatchInput,
  type ManualQuestionInput,
  type Placement,
  type QType,
  type QuestionPatch,
  type SaveItemsInput,
  type Taxonomy,
  type TaxonomyWithSubtopics,
  type TaxonomyLevel,
  type TaxonomyNode,
  type TaxonomyNodeInput,
} from "./model";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Db = { from: (table: string) => any };

export class BankError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BankError";
  }
}

const QUESTION_COLUMNS =
  "id, qtype, class_id, subject_id, chapter_id, topic_id, subtopic_id, stimulus_id, stimulus_order, parts, question_text, options, answer, explanation, cq_parts, difficulty, tags, board_name, board_year, upload_id, source_no, status, times_used, times_answered, times_correct, created_at";

function firstIssue(err: { issues?: { message: string }[] }): string {
  return err.issues?.[0]?.message ?? "তথ্য ঠিক নেই।";
}

function dbFail(what: string, error: { message?: string; code?: string } | null): never {
  if (error?.code === "23505") throw new BankError(`${what}: এই নামে আগেই একটা আছে।`);
  if (error?.code === "23503") throw new BankError(`${what}: এর সাথে প্রশ্ন বা অন্য কিছু জোড়া আছে।`);
  throw new BankError(`${what}${error?.message ? `: ${error.message}` : "।"}`);
}

// ---------------------------------------------------------------------------
// How the bank is organised
// ---------------------------------------------------------------------------

export async function loadTaxonomy(db: Db): Promise<TaxonomyWithSubtopics> {
  const [classes, subjects, chapters, topics, questions] = await Promise.all([
    db.from("qb_classes").select("id, name, sort_order"),
    db.from("qb_subjects").select("id, class_id, name, sort_order"),
    db.from("qb_chapters").select("id, subject_id, name, chapter_no, sort_order"),
    db.from("qb_topics").select("id, chapter_id, name, sort_order"),
    db.from("qb_questions").select("class_id, subject_id, chapter_id, topic_id").limit(50000),
  ]);
  for (const r of [classes, subjects, chapters, topics, questions]) if (r.error) dbFail("প্রশ্ন ব্যাংকের তালিকা আনা যায়নি", r.error);

  const count = (col: string) => {
    const m = new Map<string, number>();
    for (const q of questions.data ?? []) if (q[col]) m.set(q[col], (m.get(q[col]) ?? 0) + 1);
    return m;
  };
  const counts = { class_id: count("class_id"), subject_id: count("subject_id"), chapter_id: count("chapter_id"), topic_id: count("topic_id") };
  const node = (r: any, parentCol: string | null, countCol: keyof typeof counts): TaxonomyNode => ({
    id: r.id,
    parentId: parentCol ? r[parentCol] : null,
    name: r.name,
    chapterNo: r.chapter_no ?? null,
    sortOrder: Number(r.sort_order ?? 0),
    questionCount: counts[countCol].get(r.id) ?? 0,
  });
  // Subtopics (preset syllabus, 20261228090000): read when the table exists, otherwise the list just has none.
  const sub = await db.from("qb_subtopics").select("id, topic_id, name, sort_order");
  const subtopics = sub.error ? [] : sortNodes((sub.data ?? []).map((r: any) => ({ id: r.id, parentId: r.topic_id, name: r.name, chapterNo: null, sortOrder: Number(r.sort_order ?? 0), questionCount: 0 })));
  return centreTaxonomy({
    subtopics,
    classes: sortNodes((classes.data ?? []).map((r: any) => node(r, null, "class_id"))),
    subjects: sortNodes((subjects.data ?? []).map((r: any) => node(r, "class_id", "subject_id"))),
    chapters: sortNodes((chapters.data ?? []).map((r: any) => node(r, "subject_id", "chapter_id"))),
    topics: sortNodes((topics.data ?? []).map((r: any) => node(r, "chapter_id", "topic_id"))),
  });
}

const PARENT_LEVEL: Record<TaxonomyLevel, TaxonomyLevel | null> = { class: null, subject: "class", chapter: "subject", topic: "chapter" };

/** Adds or renames a class, subject, chapter or topic. */
export async function saveTaxonomyNode(db: Db, input: TaxonomyNodeInput): Promise<{ id: string }> {
  const parsed = taxonomyNodeSchema.safeParse(input);
  if (!parsed.success) throw new BankError(firstIssue(parsed.error));
  const v = parsed.data;
  const table = TAXONOMY_TABLE[v.level];
  const parentCol = TAXONOMY_PARENT_COLUMN[v.level];
  const row: Record<string, unknown> = { name: v.name };
  if (v.level === "chapter") row.chapter_no = v.chapterNo;
  if (v.sortOrder !== null) row.sort_order = v.sortOrder;

  if (v.id) {
    const { data, error } = await db.from(table).update(row).eq("id", v.id).select("id").maybeSingle();
    if (error) dbFail("নাম বদলানো যায়নি", error);
    if (!data) throw new BankError("এটা আর পাওয়া যাচ্ছে না।");
    return { id: data.id };
  }

  if (parentCol) {
    const parentLevel = PARENT_LEVEL[v.level]!;
    const { data: parent } = await db.from(TAXONOMY_TABLE[parentLevel]).select("id").eq("id", v.parentId).maybeSingle();
    if (!parent) throw new BankError("যার নিচে রাখতে চাইছেন, সেটা পাওয়া যায়নি।");
    row[parentCol] = v.parentId;
  }
  if (v.sortOrder === null) {
    let q = db.from(table).select("id");
    if (parentCol) q = q.eq(parentCol, v.parentId);
    const { data: siblings } = await q;
    row.sort_order = (siblings?.length ?? 0) + 1;
  }
  const { data, error } = await db.from(table).insert(row).select("id").single();
  if (error || !data) dbFail("যোগ করা যায়নি", error);
  return { id: data.id };
}

/** Removes an empty class, subject, chapter or topic. Anything with questions or children under it stays. */
export async function deleteTaxonomyNode(db: Db, level: TaxonomyLevel, id: string): Promise<void> {
  const childLevel = (Object.keys(PARENT_LEVEL) as TaxonomyLevel[]).find((l) => PARENT_LEVEL[l] === level);
  if (childLevel) {
    const { data: kids } = await db.from(TAXONOMY_TABLE[childLevel]).select("id").eq(TAXONOMY_PARENT_COLUMN[childLevel]!, id).limit(1);
    if (kids?.length) throw new BankError("এর নিচে আরও ভাগ আছে, আগে সেগুলো সরান।");
  }
  const { data: used } = await db.from("qb_questions").select("id").eq(TAXONOMY_QUESTION_COLUMN[level], id).limit(1);
  if (used?.length) throw new BankError("এর মধ্যে প্রশ্ন আছে, আগে প্রশ্নগুলো অন্য জায়গায় সরান বা মুছে ফেলুন।");
  const { error } = await db.from(TAXONOMY_TABLE[level]).delete().eq("id", id);
  if (error) dbFail("মোছা যায়নি", error);
}

/** Subject in the class, chapter in the subject, topic in the chapter; anything else is refused. */
export async function checkPlacement(db: Db, p: { classId: string; subjectId: string; chapterId?: string | null; topicId?: string | null; subtopicId?: string | null }) {
  const { data: subject } = await db.from("qb_subjects").select("id, class_id").eq("id", p.subjectId).maybeSingle();
  if (!subject || subject.class_id !== p.classId) throw new BankError("বিষয়টা এই শ্রেণিতে নেই।");
  if (p.chapterId) {
    const { data: chapter } = await db.from("qb_chapters").select("id, subject_id").eq("id", p.chapterId).maybeSingle();
    if (!chapter || chapter.subject_id !== p.subjectId) throw new BankError("অধ্যায়টা এই বিষয়ে নেই।");
  }
  if (p.topicId) {
    if (!p.chapterId) throw new BankError("টপিক বাছার আগে অধ্যায় বাছুন।");
    const { data: topic } = await db.from("qb_topics").select("id, chapter_id").eq("id", p.topicId).maybeSingle();
    if (!topic || topic.chapter_id !== p.chapterId) throw new BankError("টপিকটা এই অধ্যায়ে নেই।");
  }
  if (p.subtopicId) {
    if (!p.topicId) throw new BankError("সাবটপিক বাছার আগে টপিক বাছুন।");
    const { data: sub } = await db.from("qb_subtopics").select("id, topic_id").eq("id", p.subtopicId).maybeSingle();
    if (!sub || sub.topic_id !== p.topicId) throw new BankError("সাবটপিকটা এই টপিকে নেই।");
  }
}

// ---------------------------------------------------------------------------
// Saving questions
// ---------------------------------------------------------------------------

async function cleanUpUpload(db: Db, uploadId: string) {
  await db.from("qb_questions").delete().eq("upload_id", uploadId);
  await db.from("qb_stimuli").delete().eq("upload_id", uploadId);
  await db.from("qb_uploads").delete().eq("id", uploadId);
}

/**
 * Saves the questions cut from one paper (or moved from the old in-browser
 * bank). All of it goes in, or none of it: a failed step removes what was written.
 */
export async function saveCutQuestions(
  db: Db,
  input: SaveItemsInput,
  profileId: string | null,
  newId: () => string = randomUUID
): Promise<{ uploadId: string; questionCount: number; readyCount: number }> {
  const parsed = saveItemsSchema.safeParse(input);
  if (!parsed.success) throw new BankError(firstIssue(parsed.error));
  const v = parsed.data;
  await checkPlacement(db, v.placement);
  if (new Set(keysOf(v)).size !== keysOf(v).length) throw new BankError("একই ছবি দুবার এসেছে, আবার সেভ করুন।");

  const questionCount = v.items.reduce((s, it) => s + it.questions.length, 0);
  const { data: upload, error: upErr } = await db
    .from("qb_uploads")
    .insert({ source_name: v.sourceName, origin: v.origin, page_count: v.pageCount, question_count: questionCount, created_by: profileId })
    .select("id")
    .single();
  if (upErr || !upload) dbFail("আপলোডের তথ্য রাখা যায়নি", upErr);

  const plan = planSave(v, { uploadId: upload.id, newId, profileId });
  try {
    if (plan.stimuli.length) {
      const { error } = await db.from("qb_stimuli").insert(plan.stimuli);
      if (error) dbFail("উদ্দীপক রাখা যায়নি", error);
    }
    const { error } = await db.from("qb_questions").insert(plan.questions);
    if (error) dbFail("প্রশ্ন রাখা যায়নি", error);
  } catch (err) {
    await cleanUpUpload(db, upload.id);
    throw err;
  }
  return { uploadId: upload.id, questionCount, readyCount: plan.questions.filter((q) => q.status === "READY").length };
}

/** One question typed in (or with a picture) by the teacher. */
export async function addManualQuestion(db: Db, input: ManualQuestionInput, profileId: string | null): Promise<{ id: string }> {
  const parsed = manualQuestionSchema.safeParse(input);
  if (!parsed.success) throw new BankError(firstIssue(parsed.error));
  const v = parsed.data;
  await checkPlacement(db, v.placement);
  const { data: upload, error: upErr } = await db
    .from("qb_uploads")
    .insert({ source_name: "হাতে যোগ করা", origin: "MANUAL", page_count: null, question_count: 1, created_by: profileId })
    .select("id")
    .single();
  if (upErr || !upload) dbFail("প্রশ্ন রাখা যায়নি", upErr);
  const options = v.qtype === "CQ" ? [] : [0, 1, 2, 3].map((i) => v.options[i] ?? "");
  const row = {
    qtype: v.qtype,
    class_id: v.placement.classId,
    subject_id: v.placement.subjectId,
    chapter_id: v.placement.chapterId,
    topic_id: v.placement.topicId,
    subtopic_id: v.placement.topicId ? v.placement.subtopicId : null,
    parts: v.parts,
    question_text: v.questionText,
    options: options.some(Boolean) ? options : [],
    answer: v.qtype === "CQ" ? null : v.answer,
    explanation: v.explanation,
    cq_parts: v.qtype === "CQ" ? v.cqParts : [],
    difficulty: v.labels.difficulty,
    tags: v.labels.tags,
    board_name: v.labels.boardName,
    board_year: v.labels.boardYear,
    upload_id: upload.id,
    status: readyStatus({ qtype: v.qtype, answer: v.answer, chapterId: v.placement.chapterId }),
    created_by: profileId,
    updated_by: profileId,
  };
  const { data, error } = await db.from("qb_questions").insert(row).select("id").single();
  if (error || !data) {
    await db.from("qb_uploads").delete().eq("id", upload.id);
    dbFail("প্রশ্ন রাখা যায়নি", error);
  }
  return { id: data.id };
}

// ---------------------------------------------------------------------------
// Finding questions
// ---------------------------------------------------------------------------

/** The bank's questions matching a filter, newest paper first and in printed order inside a paper. */
function filteredQuestions(db: Db, f: z.output<typeof filterSchema>) {
  let q = db.from("qb_questions").select(QUESTION_COLUMNS);
  if (f.classId) q = q.eq("class_id", f.classId);
  if (f.subjectId) q = q.eq("subject_id", f.subjectId);
  if (f.chapterNone) q = q.is("chapter_id", null);
  else if (f.chapterId) q = q.eq("chapter_id", f.chapterId);
  if (f.topicId) q = q.eq("topic_id", f.topicId);
  if (f.subtopicId) q = q.eq("subtopic_id", f.subtopicId);
  if (f.qtype) q = q.eq("qtype", f.qtype);
  if (f.difficulty) q = q.eq("difficulty", f.difficulty);
  if (f.status) q = q.eq("status", f.status);
  if (f.tag) q = q.contains("tags", [f.tag]);
  if (f.uploadId) q = q.eq("upload_id", f.uploadId);
  if (f.search) q = q.ilike("question_text", likePattern(f.search));
  return q
    .order("created_at", { ascending: false })
    .order("upload_id", { ascending: true })
    .order("source_no", { ascending: true })
    .order("stimulus_order", { ascending: true })
    .order("id", { ascending: true });
}

export async function listQuestions(
  db: Db,
  filterInput: unknown
): Promise<{ cards: BankCard[]; hasMore: boolean; page: number }> {
  const parsed = filterSchema.safeParse(filterInput ?? {});
  if (!parsed.success) throw new BankError(firstIssue(parsed.error));
  const f = parsed.data;

  const q = filteredQuestions(db, f).range(f.page * PAGE_SIZE, f.page * PAGE_SIZE + PAGE_SIZE);

  const { data, error } = await q;
  if (error) dbFail("প্রশ্ন আনা যায়নি", error);
  const rows: any[] = data ?? [];
  const hasMore = rows.length > PAGE_SIZE;
  const questions = rows.slice(0, PAGE_SIZE).map(questionFromRow);
  return { cards: await cardsFor(db, questions), hasMore, page: f.page };
}

/** Questions on cards, with their passages and the names of the papers they came from. */
async function cardsFor(db: Db, questions: BankQuestion[]): Promise<BankCard[]> {
  const stimulusIds = Array.from(new Set(questions.map((x) => x.stimulusId).filter(Boolean))) as string[];
  const uploadIds = Array.from(new Set(questions.map((x) => x.uploadId).filter(Boolean))) as string[];
  const [stim, ups] = await Promise.all([
    stimulusIds.length ? db.from("qb_stimuli").select("id, parts, body_text").in("id", stimulusIds) : { data: [] },
    uploadIds.length ? db.from("qb_uploads").select("id, source_name").in("id", uploadIds) : { data: [] },
  ]);
  const stimuli = new Map<string, BankStimulus>(
    (stim.data ?? []).map((s: any) => [s.id, { id: s.id, parts: readParts(s.parts), bodyText: s.body_text ?? "" }])
  );
  const names = new Map<string, string>((ups.data ?? []).map((u: any) => [u.id, u.source_name]));
  return groupIntoCards(questions, stimuli, names);
}

/** The most questions "select everything the filter shows" brings back at once. */
export const MAX_SELECT_ALL = 1000;

/**
 * Every multiple-choice question matching the filter (its page is ignored), up to MAX_SELECT_ALL,
 * on cards. `capped` says there were more than that. For picking a whole chapter for a practice PDF.
 */
export async function listAllMatching(db: Db, filterInput: unknown): Promise<{ cards: BankCard[]; capped: boolean; total: number }> {
  const parsed = filterSchema.safeParse(filterInput ?? {});
  if (!parsed.success) throw new BankError(firstIssue(parsed.error));
  const f = { ...parsed.data, qtype: "MCQ" as const, page: 0 };
  const rows: any[] = [];
  const STEP = 500;
  for (let from = 0; from <= MAX_SELECT_ALL; from += STEP) {
    const { data, error } = await filteredQuestions(db, f).range(from, from + STEP - 1);
    if (error) dbFail("প্রশ্ন আনা যায়নি", error);
    rows.push(...(data ?? []));
    if ((data ?? []).length < STEP) break;
  }
  const capped = rows.length > MAX_SELECT_ALL;
  const questions = rows.slice(0, MAX_SELECT_ALL).map(questionFromRow);
  return { cards: await cardsFor(db, questions), capped, total: questions.length };
}

// ---------------------------------------------------------------------------
// The question set generator
// ---------------------------------------------------------------------------

export const MAX_GENERATOR_IDS = 300;
const uuidList = z.array(qbId).max(MAX_GENERATOR_IDS);

/**
 * These questions on cards, in the order given (a passage's questions stay together, where its
 * first question is). Questions that are gone are left out.
 */
export async function getQuestionsByIds(db: Db, idsInput: unknown): Promise<BankCard[]> {
  const parsed = uuidList.safeParse(idsInput);
  if (!parsed.success) throw new BankError("প্রশ্নের তালিকা ঠিক নেই।");
  const ids = Array.from(new Set(parsed.data));
  if (!ids.length) return [];
  const { data, error } = await db.from("qb_questions").select(QUESTION_COLUMNS).in("id", ids);
  if (error) dbFail("প্রশ্ন আনা যায়নি", error);
  const byId = new Map<string, BankQuestion>((data ?? []).map((r: any) => [r.id, questionFromRow(r)]));
  const questions = ids.map((id) => byId.get(id)).filter(Boolean) as BankQuestion[];
  return cardsFor(db, questions);
}

const poolSchema = z.object({ classId: qbId.nullable().default(null), subjectId: qbId, qtype: z.enum(["MCQ", "CQ"]).default("MCQ") });

/** A ready question that can go on a printed paper, as the rule picker sees it. */
export interface PoolQuestion {
  id: string;
  chapterId: string | null;
  difficulty: "EASY" | "MEDIUM" | "HARD" | null;
  stimulusId: string | null;
}

export const MAX_POOL = 3000;

/** Every "ready" multiple-choice question of a subject that has a picture to print. */
export async function generatorPool(db: Db, input: unknown): Promise<PoolQuestion[]> {
  const parsed = poolSchema.safeParse(input);
  if (!parsed.success) throw new BankError(firstIssue(parsed.error));
  const { classId, subjectId, qtype } = parsed.data;
  const cq = qtype === "CQ";
  let q = db
    .from("qb_questions")
    .select(cq ? "id, chapter_id, difficulty, stimulus_id, parts, qtype, question_text, cq_parts" : "id, chapter_id, difficulty, stimulus_id, parts, qtype")
    .eq("subject_id", subjectId)
    .eq("status", "READY");
  q = cq ? q.eq("qtype", "CQ") : q.neq("qtype", "CQ");
  if (classId) q = q.eq("class_id", classId);
  const { data, error } = await q.order("created_at", { ascending: true }).limit(MAX_POOL);
  if (error) dbFail("প্রশ্ন আনা যায়নি", error);
  return (data ?? [])
    // a creative question typed in the bank (no picture) prints as text, so it counts too
    .filter((r: any) => readParts(r.parts).length > 0 || (cq && (String(r.question_text ?? "").trim() || (Array.isArray(r.cq_parts) && r.cq_parts.length))))
    .map((r: any) => ({
      id: r.id,
      chapterId: r.chapter_id ?? null,
      difficulty: ["EASY", "MEDIUM", "HARD"].includes(r.difficulty) ? r.difficulty : null,
      stimulusId: r.stimulus_id ?? null,
    }));
}

/** Where a question was used lately: the newest exam paper it was on. */
export interface RecentUse {
  examName: string;
  examDate: string | null;
}

export const RECENT_DAYS = 30;

/**
 * Questions on exam papers joined in the last 30 days, with the newest exam each was on.
 * `supported` is false until the question_ids column is in the database.
 */
export async function recentQuestionUse(db: Db, now: Date): Promise<{ supported: boolean; uses: Record<string, RecentUse> }> {
  const since = new Date(now.getTime() - RECENT_DAYS * 24 * 3600 * 1000).toISOString();
  const { data, error } = await db
    .from("question_set_papers")
    .select("exam_id, question_ids, updated_at")
    .gt("updated_at", since)
    .order("updated_at", { ascending: false })
    .limit(200);
  if (error) {
    if (error.code === "42703" || error.code === "PGRST204" || error.code === "42P01") return { supported: false, uses: {} };
    dbFail("আগের পরীক্ষার প্রশ্ন দেখা যায়নি", error);
  }
  const rows: any[] = data ?? [];
  const examIds = Array.from(new Set(rows.map((r) => r.exam_id)));
  const exams = new Map<string, { name: string; date: string | null }>();
  if (examIds.length) {
    const { data: ex } = await db.from("exams").select("id, title, scheduled_at").in("id", examIds);
    for (const e of ex ?? []) exams.set(e.id, { name: e.title ?? "", date: e.scheduled_at ? dhakaDate(e.scheduled_at) : null });
  }
  const uses: Record<string, RecentUse> = {};
  for (const r of rows) {
    const e = exams.get(r.exam_id);
    for (const id of Array.isArray(r.question_ids) ? r.question_ids : [])
      if (!uses[id]) uses[id] = { examName: e?.name || "একটা পরীক্ষা", examDate: e?.date ?? null };
  }
  return { supported: true, uses };
}

/** The latest uploads, for the "from this paper" filter. */
export async function listUploads(db: Db, limit = 60) {
  const { data, error } = await db
    .from("qb_uploads")
    .select("id, source_name, origin, question_count, created_at")
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) dbFail("আপলোডের তালিকা আনা যায়নি", error);
  return (data ?? []).map((u: any) => ({
    id: u.id as string,
    sourceName: u.source_name as string,
    origin: u.origin as string,
    questionCount: Number(u.question_count ?? 0),
    createdAt: u.created_at as string,
  }));
}

// ---------------------------------------------------------------------------
// Changing questions
// ---------------------------------------------------------------------------

/** Changes one question. A draft that now has everything becomes ready; a ready one that lost something goes back to draft. */
export async function updateQuestion(db: Db, id: string, patchInput: QuestionPatch, profileId: string | null) {
  const parsed = questionPatchSchema.safeParse(patchInput);
  if (!parsed.success) throw new BankError(firstIssue(parsed.error));
  const p = parsed.data;
  const { data: cur, error } = await db.from("qb_questions").select(QUESTION_COLUMNS).eq("id", id).maybeSingle();
  if (error) dbFail("প্রশ্ন আনা যায়নি", error);
  if (!cur) throw new BankError("প্রশ্নটা আর পাওয়া যাচ্ছে না।");

  const cols = patchColumns(p);
  const merged = { ...cur, ...cols } as Record<string, any>;
  const moved = ["class_id", "subject_id", "chapter_id", "topic_id", "subtopic_id"].some((c) => c in cols);
  if (moved) {
    await checkPlacement(db, { classId: merged.class_id, subjectId: merged.subject_id, chapterId: merged.chapter_id, topicId: merged.topic_id, subtopicId: merged.subtopic_id });
  }
  if (merged.qtype === "CQ") merged.answer = null;
  if (merged.qtype === "CQ" && cols.qtype) cols.answer = null;

  const canBeReady =
    readyStatus({ qtype: merged.qtype as QType, answer: merged.answer ?? null, chapterId: merged.chapter_id ?? null }) === "READY";
  if (p.status === "READY" && !canBeReady)
    throw new BankError(merged.chapter_id ? "প্রস্তুত করার আগে সঠিক উত্তর দিন।" : "প্রস্তুত করার আগে অধ্যায় বাছুন।");
  if (p.status === undefined) cols.status = canBeReady ? (cur.status === "DRAFT" ? "READY" : cur.status) : "DRAFT";
  cols.updated_by = profileId;

  const { data: row, error: upErr } = await db.from("qb_questions").update(cols).eq("id", id).select(QUESTION_COLUMNS).maybeSingle();
  if (upErr || !row) dbFail("প্রশ্ন বদলানো যায়নি", upErr);
  return questionFromRow(row);
}

/** The same change on many questions. Returns how many changed and how many stayed drafts. */
export async function bulkUpdate(db: Db, input: BulkPatchInput, profileId: string | null) {
  const parsed = bulkPatchSchema.safeParse(input);
  if (!parsed.success) throw new BankError(firstIssue(parsed.error));
  const v = parsed.data;
  if (v.placement) await checkPlacement(db, v.placement);
  const { data: rows, error } = await db
    .from("qb_questions")
    .select("id, qtype, answer, chapter_id, status, tags")
    .in("id", v.ids);
  if (error) dbFail("প্রশ্ন আনা যায়নি", error);

  let changed = 0;
  let keptDraft = 0;
  for (const r of rows ?? []) {
    const cols: Record<string, unknown> = { updated_by: profileId };
    if (v.placement) {
      cols.class_id = v.placement.classId;
      cols.subject_id = v.placement.subjectId;
      cols.chapter_id = v.placement.chapterId;
      cols.topic_id = v.placement.topicId;
      cols.subtopic_id = v.placement.topicId ? (v.placement.subtopicId ?? null) : null;
    }
    if (v.difficulty !== undefined) cols.difficulty = v.difficulty;
    if (v.addTags || v.removeTags) cols.tags = mergeTags(r.tags ?? [], v.addTags, v.removeTags);
    const chapterId = (v.placement ? v.placement.chapterId : r.chapter_id) ?? null;
    const canBeReady = readyStatus({ qtype: r.qtype, answer: r.answer ?? null, chapterId }) === "READY";
    if (v.status === "READY") {
      cols.status = canBeReady ? "READY" : "DRAFT";
      if (!canBeReady) keptDraft++;
    } else if (v.status === "DRAFT") cols.status = "DRAFT";
    else if (!canBeReady) cols.status = "DRAFT";
    else if (v.placement && r.status === "DRAFT") cols.status = "READY";
    const { error: upErr } = await db.from("qb_questions").update(cols).eq("id", r.id);
    if (upErr) dbFail("প্রশ্ন বদলানো যায়নি", upErr);
    changed++;
  }
  return { changed, keptDraft };
}

/**
 * Deletes questions, and a passage once none of its questions is left.
 * Returns the image keys nothing uses any more, for removing from storage.
 */
export async function deleteQuestions(db: Db, ids: string[]): Promise<{ deleted: number; unusedKeys: string[] }> {
  if (!ids.length) return { deleted: 0, unusedKeys: [] };
  const { data: rows, error } = await db.from("qb_questions").select("id, parts, stimulus_id").in("id", ids);
  if (error) dbFail("প্রশ্ন আনা যায়নি", error);
  const found: any[] = rows ?? [];
  if (!found.length) return { deleted: 0, unusedKeys: [] };
  const { error: delErr } = await db.from("qb_questions").delete().in("id", found.map((r) => r.id));
  if (delErr) dbFail("মোছা যায়নি", delErr);

  const removed: { parts: unknown }[] = [...found];
  const stimulusIds = Array.from(new Set(found.map((r) => r.stimulus_id).filter(Boolean))) as string[];
  if (stimulusIds.length) {
    const { data: left } = await db.from("qb_questions").select("stimulus_id").in("stimulus_id", stimulusIds);
    const stillUsed = new Set((left ?? []).map((r: any) => r.stimulus_id));
    const emptyIds = stimulusIds.filter((s) => !stillUsed.has(s));
    if (emptyIds.length) {
      const { data: stim } = await db.from("qb_stimuli").select("id, parts").in("id", emptyIds);
      removed.push(...(stim ?? []));
      await db.from("qb_stimuli").delete().in("id", emptyIds);
    }
  }
  // Each image belongs to one question or passage, so everything removed here is unused now.
  return { deleted: found.length, unusedKeys: orphanKeys(removed, []) };
}

export type { Placement };
