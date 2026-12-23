/**
 * The question bank's plain data: what the browser sends, what the database
 * keeps, and how one turns into the other. zod and plain functions only, so the
 * server actions, the screens and the tests share it.
 */
import { z } from "zod";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const qbId = z.string().regex(UUID_RE, "পাওয়া যায়নি।");

export const QTYPES = ["MCQ", "MCQ_MULTI", "CQ"] as const;
export type QType = (typeof QTYPES)[number];
export const QTYPE_LABEL: Record<QType, string> = {
  MCQ: "সাধারণ MCQ",
  MCQ_MULTI: "বহুপদী সমাপ্তিসূচক",
  CQ: "সৃজনশীল (CQ)",
};

export const DIFFICULTIES = ["EASY", "MEDIUM", "HARD"] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];
export const DIFFICULTY_LABEL: Record<Difficulty, string> = { EASY: "সহজ", MEDIUM: "মাঝারি", HARD: "কঠিন" };

export const STATUSES = ["DRAFT", "READY"] as const;
export type QStatus = (typeof STATUSES)[number];
export const STATUS_LABEL: Record<QStatus, string> = { DRAFT: "খসড়া", READY: "প্রস্তুত" };

/** Tags offered on every question; teachers can type their own as well. */
export const SUGGESTED_TAGS = ["বোর্ড", "মডেল টেস্ট", "ক্লাস টেস্ট", "ভর্তি পরীক্ষা", "গুরুত্বপূর্ণ"] as const;

export const ANSWER_LETTERS = ["ক", "খ", "গ", "ঘ"] as const;
export const CQ_LABELS = ["ক", "খ", "গ", "ঘ"] as const;

export const MAX_ITEMS_PER_SAVE = 120;
export const MAX_IMAGES_PER_REQUEST = 200;
export const PAGE_SIZE = 40;

// ---------------------------------------------------------------------------
// Images
// ---------------------------------------------------------------------------

export const IMAGE_TYPES = { "image/webp": "webp", "image/png": "png", "image/jpeg": "jpg" } as const;
export type ImageType = keyof typeof IMAGE_TYPES;

const KEY_RE = /^question-bank\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(webp|png|jpg)$/;

/** R2 key for one question image; the database only accepts keys of this shape. */
export function imageKey(uuid: string, type: ImageType): string {
  return `question-bank/${uuid.toLowerCase()}.${IMAGE_TYPES[type]}`;
}

export function isImageKey(key: unknown): key is string {
  return typeof key === "string" && KEY_RE.test(key);
}

/** Content type to serve a stored image with, from its key. */
export function imageTypeOfKey(key: string): ImageType | null {
  if (!isImageKey(key)) return null;
  const ext = key.slice(key.lastIndexOf(".") + 1);
  return (Object.entries(IMAGE_TYPES).find(([, e]) => e === ext)?.[0] as ImageType) ?? null;
}

/** Address the browser loads an image from: the site serves it, so it can be drawn on a canvas. */
export function imageUrl(key: string): string {
  return `/api/question-bank/image/${key.slice("question-bank/".length)}`;
}

// ---------------------------------------------------------------------------
// One crop (the paper maker's Part, with the image stored in R2)
// ---------------------------------------------------------------------------

const num = z.number().finite();
const rect = z.tuple([num, num, num, num]);

export const optionLayoutSchema = z.object({
  arrangement: z.enum(["row", "col", "grid", "mixed"]),
  markers: z.array(rect).length(4),
  content: z.array(rect).max(4),
  slots: z.array(rect).max(4),
});

export const storedPartSchema = z.object({
  key: z.string().refine(isImageKey, "ছবির ঠিকানা ঠিক নেই।"),
  w: num.positive().max(20000),
  h: num.positive().max(20000),
  pageWidth: num.positive().max(20000),
  numberW: num.min(0).max(20000).default(0),
  lineTop: num.min(0).max(20000).default(0),
  lineH: num.min(0).max(20000).default(0),
  opts: optionLayoutSchema.nullable().optional(),
});
export type StoredPart = z.infer<typeof storedPartSchema>;

/** A crop as the paper maker uses it: the stored part plus the address to load it from. */
export type ClientPart = Omit<StoredPart, "key"> & { key: string; src: string };

export function toClientPart(p: StoredPart): ClientPart {
  return { ...p, opts: p.opts ?? null, src: imageUrl(p.key) };
}

/** Parts read back from the database, dropping anything malformed instead of failing the whole page. */
export function readParts(raw: unknown): ClientPart[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((r) => {
    const p = storedPartSchema.safeParse(r);
    return p.success ? [toClientPart(p.data)] : [];
  });
}

// ---------------------------------------------------------------------------
// What a teacher can set on a question
// ---------------------------------------------------------------------------

const tagSchema = z.string().trim().min(1).max(40);
export const tagsSchema = z
  .array(tagSchema)
  .max(20)
  .transform((t) => Array.from(new Set(t)));

const cqPartSchema = z.object({
  label: z.enum(CQ_LABELS),
  marks: z.number().min(0).max(100),
  text: z.string().max(4000).default(""),
  hint: z.string().max(4000).default(""),
});
export type CqPart = z.infer<typeof cqPartSchema>;

/** Where a question sits in the bank. */
export const placementSchema = z.object({
  classId: qbId,
  subjectId: qbId,
  chapterId: qbId.nullable().default(null),
  topicId: qbId.nullable().default(null),
  /** Preset syllabus subtopic under the topic (20261228090100). */
  subtopicId: qbId.nullable().default(null),
});
export type Placement = z.input<typeof placementSchema>;

export const labelsSchema = z.object({
  difficulty: z.enum(DIFFICULTIES).nullable().default(null),
  tags: tagsSchema.default([]),
  boardName: z.string().trim().max(60).default(""),
  boardYear: z.number().int().min(1990).max(2100).nullable().default(null),
});

// ---------------------------------------------------------------------------
// Saving a cut paper (or an import from the old in-browser bank)
// ---------------------------------------------------------------------------

const answerIndex = z.number().int().min(0).max(3).nullable();

const savedQuestionSchema = z.object({
  parts: z.array(storedPartSchema).min(1).max(8),
  answer: answerIndex.default(null),
  sourceNo: z.number().int().min(1).max(1000).nullable().default(null),
});

const savedItemSchema = z
  .object({
    kind: z.enum(["single", "group"]),
    stimulus: z.array(storedPartSchema).max(8).default([]),
    questions: z.array(savedQuestionSchema).min(1).max(20),
  })
  .superRefine((v, ctx) => {
    if (v.kind === "group" && v.stimulus.length === 0)
      ctx.addIssue({ code: "custom", path: ["stimulus"], message: "উদ্দীপকের ছবি নেই।" });
    if (v.kind === "single" && v.questions.length !== 1)
      ctx.addIssue({ code: "custom", path: ["questions"], message: "একক প্রশ্নে একটাই প্রশ্ন থাকে।" });
  });

export const saveItemsSchema = z.object({
  sourceName: z.string().trim().min(1, "প্রশ্নের উৎসের একটা নাম দিন।").max(160),
  origin: z.enum(["UPLOAD", "IMPORT"]).default("UPLOAD"),
  pageCount: z.number().int().min(0).max(500).nullable().default(null),
  qtype: z.enum(["MCQ", "MCQ_MULTI", "CQ"]).default("MCQ"),
  placement: placementSchema,
  labels: labelsSchema.default({ difficulty: null, tags: [], boardName: "", boardYear: null }),
  items: z.array(savedItemSchema).min(1).max(MAX_ITEMS_PER_SAVE),
}).superRefine((v, ctx) => {
  // a cut creative question is one picture of stem and ক–ঘ: it stands alone and has no option answer
  if (v.qtype !== "CQ") return;
  v.items.forEach((it, i) => {
    if (it.kind !== "single")
      ctx.addIssue({ code: "custom", path: ["items", i, "kind"], message: "সৃজনশীল প্রশ্ন আলাদা উদ্দীপকে ভাগ হয় না।" });
    if (it.questions.some((q) => q.answer !== null))
      ctx.addIssue({ code: "custom", path: ["items", i, "questions"], message: "সৃজনশীল প্রশ্নে অপশন উত্তর থাকে না।" });
  });
});
export type SaveItemsInput = z.input<typeof saveItemsSchema>;
export type SaveItemsData = z.output<typeof saveItemsSchema>;

/** An MCQ with an answer and a chapter can go straight on a paper. */
export function readyStatus(q: { qtype: QType; answer: number | null; chapterId: string | null }): QStatus {
  if (!q.chapterId) return "DRAFT";
  if (q.qtype === "CQ") return "READY";
  return q.answer === null ? "DRAFT" : "READY";
}

export interface QuestionRowInsert {
  qtype: QType;
  class_id: string;
  subject_id: string;
  chapter_id: string | null;
  topic_id: string | null;
  subtopic_id: string | null;
  stimulus_id: string | null;
  stimulus_order: number | null;
  parts: StoredPart[];
  answer: number | null;
  difficulty: Difficulty | null;
  tags: string[];
  board_name: string;
  board_year: number | null;
  upload_id: string;
  source_no: number | null;
  status: QStatus;
  created_by: string | null;
  updated_by: string | null;
}

/**
 * The rows one save writes: a passage per group, then its questions with their
 * position. Passage ids are made here so one insert can carry all of them.
 */
export function planSave(
  v: SaveItemsData,
  ids: { uploadId: string; newId: () => string; profileId: string | null }
): { stimuli: { id: string; upload_id: string; parts: StoredPart[]; created_by: string | null }[]; questions: QuestionRowInsert[] } {
  const stimuli: { id: string; upload_id: string; parts: StoredPart[]; created_by: string | null }[] = [];
  const questions: QuestionRowInsert[] = [];
  const p = v.placement;
  for (const item of v.items) {
    let stimulusId: string | null = null;
    if (item.kind === "group") {
      stimulusId = ids.newId();
      stimuli.push({ id: stimulusId, upload_id: ids.uploadId, parts: item.stimulus, created_by: ids.profileId });
    }
    item.questions.forEach((q, i) => {
      questions.push({
        qtype: v.qtype,
        class_id: p.classId,
        subject_id: p.subjectId,
        chapter_id: p.chapterId ?? null,
        topic_id: p.topicId ?? null,
        subtopic_id: p.topicId ? (p.subtopicId ?? null) : null,
        stimulus_id: stimulusId,
        stimulus_order: stimulusId ? i + 1 : null,
        parts: q.parts,
        answer: q.answer,
        difficulty: v.labels.difficulty,
        tags: v.labels.tags,
        board_name: v.labels.boardName,
        board_year: v.labels.boardYear,
        upload_id: ids.uploadId,
        source_no: q.sourceNo,
        status: readyStatus({ qtype: v.qtype, answer: q.answer, chapterId: p.chapterId ?? null }),
        created_by: ids.profileId,
        updated_by: ids.profileId,
      });
    });
  }
  return { stimuli, questions };
}

/** Every image key a save refers to, for checking they were made for the bank. */
export function keysOf(v: SaveItemsData): string[] {
  return v.items.flatMap((it) => [...it.stimulus, ...it.questions.flatMap((q) => q.parts)].map((p) => p.key));
}

// ---------------------------------------------------------------------------
// Adding one question by hand
// ---------------------------------------------------------------------------

export const manualQuestionSchema = z
  .object({
    qtype: z.enum(QTYPES),
    placement: placementSchema,
    labels: labelsSchema.default({ difficulty: null, tags: [], boardName: "", boardYear: null }),
    parts: z.array(storedPartSchema).max(8).default([]),
    questionText: z.string().trim().max(8000).default(""),
    options: z.array(z.string().trim().max(1000)).max(4).default([]),
    answer: answerIndex.default(null),
    explanation: z.string().trim().max(8000).default(""),
    cqParts: z.array(cqPartSchema).max(4).default([]),
  })
  .superRefine((v, ctx) => {
    if (!v.parts.length && !v.questionText)
      ctx.addIssue({ code: "custom", path: ["questionText"], message: "প্রশ্নের লেখা বা ছবি দিন।" });
    if (v.qtype === "CQ" && v.answer !== null)
      ctx.addIssue({ code: "custom", path: ["answer"], message: "সৃজনশীল প্রশ্নে অপশন উত্তর থাকে না।" });
  });
export type ManualQuestionInput = z.input<typeof manualQuestionSchema>;

// ---------------------------------------------------------------------------
// Changing questions
// ---------------------------------------------------------------------------

/** Fields a teacher can change on one question. Missing fields stay as they are. */
export const questionPatchSchema = z
  .object({
    qtype: z.enum(QTYPES),
    classId: qbId,
    subjectId: qbId,
    chapterId: qbId.nullable(),
    topicId: qbId.nullable(),
    subtopicId: qbId.nullable(),
    questionText: z.string().trim().max(8000),
    options: z.array(z.string().trim().max(1000)).max(4),
    answer: answerIndex,
    explanation: z.string().trim().max(8000),
    cqParts: z.array(cqPartSchema).max(4),
    difficulty: z.enum(DIFFICULTIES).nullable(),
    tags: tagsSchema,
    boardName: z.string().trim().max(60),
    boardYear: z.number().int().min(1990).max(2100).nullable(),
    status: z.enum(STATUSES),
  })
  .partial();
export type QuestionPatch = z.input<typeof questionPatchSchema>;

const PATCH_COLUMNS: Record<string, string> = {
  qtype: "qtype",
  classId: "class_id",
  subjectId: "subject_id",
  chapterId: "chapter_id",
  topicId: "topic_id",
  subtopicId: "subtopic_id",
  questionText: "question_text",
  options: "options",
  answer: "answer",
  explanation: "explanation",
  cqParts: "cq_parts",
  difficulty: "difficulty",
  tags: "tags",
  boardName: "board_name",
  boardYear: "board_year",
  status: "status",
};

/** Database columns for a patch. Moving to another subject clears chapter and topic unless they are given too. */
export function patchColumns(p: z.output<typeof questionPatchSchema>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(p)) if (v !== undefined && PATCH_COLUMNS[k]) out[PATCH_COLUMNS[k]] = v;
  if (p.subjectId !== undefined && p.chapterId === undefined) out.chapter_id = null;
  if ((p.subjectId !== undefined || p.chapterId !== undefined) && p.topicId === undefined) out.topic_id = null;
  if ((p.subjectId !== undefined || p.chapterId !== undefined || p.topicId !== undefined) && p.subtopicId === undefined) out.subtopic_id = null;
  return out;
}

/**
 * Many questions at once: move them, label them, add or remove tags, mark them
 * ready. A question that can't be ready (no answer or chapter) stays a draft.
 */
export const bulkPatchSchema = z.object({
  ids: z.array(qbId).min(1).max(500),
  placement: z
    .object({ classId: qbId, subjectId: qbId, chapterId: qbId.nullable(), topicId: qbId.nullable(), subtopicId: qbId.nullable().optional() })
    .optional(),
  difficulty: z.enum(DIFFICULTIES).nullable().optional(),
  addTags: tagsSchema.optional(),
  removeTags: tagsSchema.optional(),
  status: z.enum(STATUSES).optional(),
});
export type BulkPatchInput = z.input<typeof bulkPatchSchema>;

export function mergeTags(current: string[], add: string[] = [], remove: string[] = []): string[] {
  const drop = new Set(remove);
  return Array.from(new Set([...current, ...add])).filter((t) => !drop.has(t)).slice(0, 20);
}

// ---------------------------------------------------------------------------
// Finding questions
// ---------------------------------------------------------------------------

export const filterSchema = z.object({
  classId: qbId.nullable().default(null),
  subjectId: qbId.nullable().default(null),
  chapterId: qbId.nullable().default(null),
  topicId: qbId.nullable().default(null),
  subtopicId: qbId.nullable().default(null),
  /** "none" = questions with no chapter yet */
  chapterNone: z.boolean().default(false),
  qtype: z.enum(QTYPES).nullable().default(null),
  difficulty: z.enum(DIFFICULTIES).nullable().default(null),
  status: z.enum(STATUSES).nullable().default(null),
  tag: z.string().trim().max(40).nullable().default(null),
  uploadId: qbId.nullable().default(null),
  search: z.string().trim().max(100).default(""),
  page: z.number().int().min(0).max(10000).default(0),
});
export type BankFilter = z.input<typeof filterSchema>;

/** Characters that mean something in a PostgREST ilike filter, made literal. */
export function likePattern(search: string): string {
  return `%${search.replace(/[\\%_,()*]/g, (c) => `\\${c}`)}%`;
}

// ---------------------------------------------------------------------------
// What the bank page and the paper maker get back
// ---------------------------------------------------------------------------

export interface BankQuestion {
  id: string;
  qtype: QType;
  classId: string;
  subjectId: string;
  chapterId: string | null;
  topicId: string | null;
  subtopicId: string | null;
  stimulusId: string | null;
  stimulusOrder: number | null;
  parts: ClientPart[];
  questionText: string;
  options: string[];
  answer: number | null;
  explanation: string;
  cqParts: CqPart[];
  difficulty: Difficulty | null;
  tags: string[];
  boardName: string;
  boardYear: number | null;
  uploadId: string | null;
  sourceNo: number | null;
  status: QStatus;
  timesUsed: number;
  timesAnswered: number;
  timesCorrect: number;
  createdAt: string;
}

export interface BankStimulus {
  id: string;
  parts: ClientPart[];
  bodyText: string;
}

/** One card on the bank page: a question, or a passage with its questions. Moves as one piece on a paper. */
export interface BankCard {
  id: string;
  kind: "single" | "group";
  stimulus: BankStimulus | null;
  questions: BankQuestion[];
  sourceName: string;
}

const asNumberOrNull = (v: unknown) => (v === null || v === undefined ? null : Number(v));

export function questionFromRow(r: Record<string, any>): BankQuestion {
  const cq = Array.isArray(r.cq_parts) ? r.cq_parts : [];
  return {
    id: r.id,
    qtype: (QTYPES as readonly string[]).includes(r.qtype) ? r.qtype : "MCQ",
    classId: r.class_id,
    subjectId: r.subject_id,
    chapterId: r.chapter_id ?? null,
    topicId: r.topic_id ?? null,
    subtopicId: r.subtopic_id ?? null,
    stimulusId: r.stimulus_id ?? null,
    stimulusOrder: asNumberOrNull(r.stimulus_order),
    parts: readParts(r.parts),
    questionText: r.question_text ?? "",
    options: Array.isArray(r.options) ? r.options.map((o: unknown) => String(o ?? "")) : [],
    answer: asNumberOrNull(r.answer),
    explanation: r.explanation ?? "",
    cqParts: cq.flatMap((c: unknown) => {
      const p = cqPartSchema.safeParse(c);
      return p.success ? [p.data] : [];
    }),
    difficulty: (DIFFICULTIES as readonly string[]).includes(r.difficulty) ? r.difficulty : null,
    tags: Array.isArray(r.tags) ? r.tags : [],
    boardName: r.board_name ?? "",
    boardYear: asNumberOrNull(r.board_year),
    uploadId: r.upload_id ?? null,
    sourceNo: asNumberOrNull(r.source_no),
    status: r.status === "READY" ? "READY" : "DRAFT",
    timesUsed: Number(r.times_used ?? 0),
    timesAnswered: Number(r.times_answered ?? 0),
    timesCorrect: Number(r.times_correct ?? 0),
    createdAt: r.created_at,
  };
}

/**
 * Puts questions that share a passage on one card, keeping the order they
 * came in (a passage sits where its first question is), questions in passage order.
 */
export function groupIntoCards(
  questions: BankQuestion[],
  stimuli: Map<string, BankStimulus>,
  sourceNames: Map<string, string>
): BankCard[] {
  const cards: BankCard[] = [];
  const byStimulus = new Map<string, BankCard>();
  for (const q of questions) {
    const sourceName = (q.uploadId && sourceNames.get(q.uploadId)) || "";
    if (q.stimulusId) {
      let card = byStimulus.get(q.stimulusId);
      if (!card) {
        card = { id: q.stimulusId, kind: "group", stimulus: stimuli.get(q.stimulusId) ?? null, questions: [], sourceName };
        byStimulus.set(q.stimulusId, card);
        cards.push(card);
      }
      card.questions.push(q);
    } else {
      cards.push({ id: q.id, kind: "single", stimulus: null, questions: [q], sourceName });
    }
  }
  for (const c of byStimulus.values()) c.questions.sort((a, b) => (a.stimulusOrder ?? 0) - (b.stimulusOrder ?? 0));
  return cards;
}

/** Image keys that are no longer used by any remaining question or passage. */
export function orphanKeys(removed: { parts: unknown }[], stillUsed: { parts: unknown }[]): string[] {
  const keep = new Set(stillUsed.flatMap((r) => readParts(r.parts).map((p) => p.key)));
  return Array.from(new Set(removed.flatMap((r) => readParts(r.parts).map((p) => p.key)))).filter((k) => !keep.has(k));
}

// ---------------------------------------------------------------------------
// How the bank is organised
// ---------------------------------------------------------------------------

export const TAXONOMY_LEVELS = ["class", "subject", "chapter", "topic"] as const;
export type TaxonomyLevel = (typeof TAXONOMY_LEVELS)[number];

export const TAXONOMY_TABLE: Record<TaxonomyLevel, string> = {
  class: "qb_classes",
  subject: "qb_subjects",
  chapter: "qb_chapters",
  topic: "qb_topics",
};
export const TAXONOMY_PARENT_COLUMN: Record<TaxonomyLevel, string | null> = {
  class: null,
  subject: "class_id",
  chapter: "subject_id",
  topic: "chapter_id",
};
/** Column on qb_questions that points at this level. */
export const TAXONOMY_QUESTION_COLUMN: Record<TaxonomyLevel, string> = {
  class: "class_id",
  subject: "subject_id",
  chapter: "chapter_id",
  topic: "topic_id",
};
export const TAXONOMY_LABEL: Record<TaxonomyLevel, string> = {
  class: "শ্রেণি",
  subject: "বিষয়",
  chapter: "অধ্যায়",
  topic: "টপিক",
};

export const taxonomyNodeSchema = z
  .object({
    level: z.enum(TAXONOMY_LEVELS),
    id: qbId.nullable().default(null),
    parentId: qbId.nullable().default(null),
    name: z.string().trim().min(1, "নাম দিন।").max(120),
    chapterNo: z.number().int().min(0).max(999).nullable().default(null),
    sortOrder: z.number().int().min(0).max(10000).nullable().default(null),
  })
  .superRefine((v, ctx) => {
    if (v.level !== "class" && !v.id && !v.parentId)
      ctx.addIssue({ code: "custom", path: ["parentId"], message: "কোনটার নিচে রাখবেন, সেটা বাছুন।" });
    if (v.level === "class" && v.name.length > 60)
      ctx.addIssue({ code: "custom", path: ["name"], message: "শ্রেণির নাম ৬০ অক্ষরের মধ্যে দিন।" });
    if (v.level === "subject" && v.name.length > 80)
      ctx.addIssue({ code: "custom", path: ["name"], message: "বিষয়ের নাম ৮০ অক্ষরের মধ্যে দিন।" });
  });
export type TaxonomyNodeInput = z.input<typeof taxonomyNodeSchema>;

export interface TaxonomyNode {
  id: string;
  parentId: string | null;
  name: string;
  chapterNo: number | null;
  sortOrder: number;
  questionCount: number;
}

export interface Taxonomy {
  classes: TaxonomyNode[];
  subjects: TaxonomyNode[];
  chapters: TaxonomyNode[];
  topics: TaxonomyNode[];
}

/** The list with the items under each topic (preset syllabus). Read-only; empty until 20261228090000 has run. */
export interface TaxonomyWithSubtopics extends Taxonomy {
  subtopics: TaxonomyNode[];
}

/** Sort order: the teacher's order, then chapter number, then name. */
export function sortNodes(nodes: TaxonomyNode[]): TaxonomyNode[] {
  return [...nodes].sort(
    (a, b) =>
      a.sortOrder - b.sortOrder ||
      (a.chapterNo ?? 1e9) - (b.chapterNo ?? 1e9) ||
      a.name.localeCompare(b.name, "bn")
  );
}

/** "অধ্যায় ২: ভেক্টর" style label. */
export function chapterLabel(c: { name: string; chapterNo: number | null }): string {
  return c.chapterNo === null ? c.name : `${c.chapterNo.toLocaleString("bn-BD")}. ${c.name}`;
}
