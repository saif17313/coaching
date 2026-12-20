/**
 * Practice PDFs: a teacher picks bank questions and sends one PDF to batches; students read and
 * download it. Plain data and zod only, shared by the server actions, the screens and the tests.
 */
import { z } from "zod";
import { MAX_ATTEMPTS_LIMIT, MAX_SELF_EXAM_QUESTIONS, PRACTICE_KINDS, type PracticeKind } from "./self-exam";

/** The most questions one practice PDF may hold (a whole chapter). */
export const MAX_PRACTICE_QUESTIONS = 1000;
/** The most batches one PDF goes to at once. */
export const MAX_PRACTICE_BATCHES = 30;
/** Above this size the teacher is told the PDF is heavy for phones, and offered to split it. */
export const HEAVY_PDF_BYTES = 20 * 1024 * 1024;
/** Hard upper limit for one PDF. */
export const MAX_PDF_BYTES = 80 * 1024 * 1024;

export const ANSWER_PLACES = ["END", "INLINE", "NONE"] as const;
export type AnswerPlace = (typeof ANSWER_PLACES)[number];
export const ANSWER_PLACE_LABEL: Record<AnswerPlace, string> = {
  END: "শেষ পাতায় উত্তরমালা",
  INLINE: "প্রতিটা প্রশ্নের নিচে",
  NONE: "উত্তর নেই",
};
export const ANSWER_PLACE_HINT: Record<AnswerPlace, string> = {
  END: "নিজে চেষ্টা করে শেষে মিলিয়ে দেখার জন্য।",
  INLINE: "পড়ার নোটের মতো, উত্তর আর ব্যাখ্যা প্রশ্নের সাথেই।",
  NONE: "শুধু প্রশ্ন। উত্তর আলাদা করে দিতে চাইলে।",
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const uuid = z.string().regex(UUID_RE, "তথ্য ঠিক নেই।");

/** Where a practice PDF lives in R2: practice-sets/<id>/<file>.pdf */
export function practiceKey(id: string, stamp: number): string {
  return `practice-sets/${id}/practice-${stamp}.pdf`;
}
const KEY_RE = /^practice-sets\/([0-9a-f-]{36})\/[A-Za-z0-9._-]{1,80}$/;
/** True when `key` is a PDF key made for practice set `id` (the browser sends it back after uploading). */
export function isPracticeKeyFor(id: string, key: string): boolean {
  const m = KEY_RE.exec(key);
  return !!m && m[1] === id.toLowerCase() && key.endsWith(".pdf");
}

const isoDate = z
  .string()
  .trim()
  .refine((s) => !Number.isNaN(Date.parse(s)), "তারিখ ঠিক নেই।");

export const sendPracticeSchema = z
  .object({
    id: uuid,
    key: z.string().min(1),
    title: z.string().trim().min(1, "PDF এর একটা নাম দিন।").max(120, "নাম ১২০ অক্ষরের মধ্যে রাখুন।"),
    senderName: z.string().trim().max(80).default(""),
    note: z.string().trim().max(300, "ছোট নোট ৩০০ অক্ষরের মধ্যে রাখুন।").default(""),
    subject: z.string().trim().max(80).default(""),
    className: z.string().trim().max(60).default(""),
    chapters: z.string().trim().max(400).default(""),
    questionIds: z.array(uuid).min(1, "অন্তত একটা প্রশ্ন লাগবে।").max(MAX_PRACTICE_QUESTIONS, `একটা PDF এ সর্বোচ্চ ${MAX_PRACTICE_QUESTIONS}টা প্রশ্ন।`),
    answerPlace: z.enum(ANSWER_PLACES).default("END"),
    columns: z.number().int().min(1).max(3).default(2),
    pageCount: z.number().int().min(1).max(2000),
    pdfBytes: z.number().int().positive().max(MAX_PDF_BYTES, "PDF টা খুব বড়। অধ্যায় ধরে ভাগ করে পাঠান।"),
    batchIds: z.array(uuid).min(1, "অন্তত একটা ব্যাচ বাছুন।").max(MAX_PRACTICE_BATCHES),
    opensAt: isoDate.nullable().default(null),
    closesAt: isoDate.nullable().default(null),
    notify: z.boolean().default(true),
    // READ: a PDF to read · SELF_EXAM: questions plus an OMR sheet the student scans for marks
    kind: z.enum(PRACTICE_KINDS).default("READ"),
    marksPerQuestion: z.number().positive("প্রতি প্রশ্নের নম্বর শূন্যের বেশি হতে হবে।").max(100).default(1),
    negativeMarks: z.number().min(0).max(100).default(0),
    durationMinutes: z.number().int().min(1).max(600).nullable().default(null),
    maxAttempts: z.number().int().min(1).max(MAX_ATTEMPTS_LIMIT).nullable().default(null),
  })
  .refine((v) => isPracticeKeyFor(v.id, v.key), { message: "PDF এর তথ্য ঠিক নেই।", path: ["key"] })
  .refine((v) => v.kind !== "SELF_EXAM" || v.questionIds.length <= MAX_SELF_EXAM_QUESTIONS, {
    message: `সেলফ পরীক্ষায় সর্বোচ্চ ${MAX_SELF_EXAM_QUESTIONS}টা প্রশ্ন (একটা OMR শিটে যত ধরে)।`,
    path: ["questionIds"],
  })
  .refine((v) => v.kind !== "SELF_EXAM" || v.answerPlace === "NONE", {
    message: "সেলফ পরীক্ষার PDF এ উত্তর থাকে না; জমা দিলে উত্তর দেখায়।",
    path: ["answerPlace"],
  })
  .refine((v) => new Set(v.questionIds).size === v.questionIds.length, { message: "একই প্রশ্ন দুবার আছে।", path: ["questionIds"] })
  .refine((v) => !v.closesAt || Date.parse(v.closesAt) > (v.opensAt ? Date.parse(v.opensAt) : Date.now()), {
    message: "শেষ তারিখ শুরুর পরে হতে হবে।",
    path: ["closesAt"],
  });
export type SendPracticeInput = z.input<typeof sendPracticeSchema>;

/** Whether students can see a practice PDF at `now`. */
export function isOpen(p: { opensAt: string; closesAt: string | null }, now: Date): boolean {
  const t = now.getTime();
  return Date.parse(p.opensAt) <= t && (!p.closesAt || Date.parse(p.closesAt) > t);
}

/** A file name for the download, plain ASCII so every phone keeps it. */
export function practiceFileName(title: string, id: string): string {
  const ascii = title
    .normalize("NFKD")
    .replace(/[^A-Za-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 50);
  return `${ascii || "practice"}-${id.slice(0, 8)}.pdf`;
}

/** "২.৪ MB" */
export function bnSize(bytes: number): string {
  const BN = "০১২৩৪৫৬৭৮৯";
  const mb = bytes / (1024 * 1024);
  const s = mb >= 10 ? Math.round(mb).toString() : mb >= 0.1 ? mb.toFixed(1) : "০.১";
  return `${s.replace(/[0-9]/g, (d) => BN[Number(d)])} MB`;
}

/** A sent practice PDF as the teacher's list shows it. */
export interface PracticeSetRow {
  id: string;
  kind: PracticeKind;
  /** self exams only: sheets submitted and by how many students */
  attempts: number;
  attemptStudents: number;
  title: string;
  senderName: string;
  note: string;
  subject: string;
  className: string;
  chapters: string;
  questionCount: number;
  answerPlace: AnswerPlace;
  columns: number;
  pageCount: number;
  pdfBytes: number;
  opensAt: string;
  closesAt: string | null;
  createdAt: string;
  batches: { id: string; name: string }[];
  /** students in those batches (active) and how many of them downloaded it */
  students: number;
  readers: number;
}

/** A practice PDF as a student's list shows it. */
export interface StudentPracticeRow {
  id: string;
  title: string;
  senderName: string;
  note: string;
  subject: string;
  className: string;
  chapters: string;
  questionCount: number;
  answerPlace: AnswerPlace;
  pageCount: number;
  pdfBytes: number;
  opensAt: string;
  closesAt: string | null;
  batchNames: string[];
  downloaded: boolean;
}

/**
 * The answers of a practice PDF laid out in a grid: `perRow` answers on a row, `rows` rows on a page.
 * Returns the question numbers (1-based) on each page.
 */
export function answerGridPages(count: number, perRow: number, rowsFirst: number, rowsNext: number): number[][] {
  const pages: number[][] = [];
  let n = 1;
  let first = true;
  while (n <= count) {
    const room = perRow * (first ? rowsFirst : rowsNext);
    const page: number[] = [];
    for (let i = 0; i < room && n <= count; i++) page.push(n++);
    pages.push(page);
    first = false;
  }
  return pages;
}
