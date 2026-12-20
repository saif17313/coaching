/**
 * The question set generator's rules, kept apart from the screen so they can be tested:
 * presets for the chips, marks, what keeps a paper off the OMR sheet, picking questions by
 * chapter and difficulty, and the draft that is kept in the browser between visits.
 * Plain data only (no DOM, no database).
 */
import type { Answer, ExamConfig, GeneratedSet } from "@/features/question-sets/lib/types";
import { cqSettingsFor } from "./cq";

/** The OMR sheet has set bubbles ক খ গ ঘ and room for 100 questions. */
export const MAX_OMR_SETS = 4;
export const MAX_OMR_QUESTIONS = 100;
/** Sets that can be printed without the OMR sheet. */
export const MAX_PRINT_SETS = 8;

export const DEFAULT_INSTITUTION = "Shifat's Tale";
export const DEFAULT_STIMULUS_TEXT = "নিচের তথ্যের আলোকে {q} নং প্রশ্নের উত্তর দাও:";
export const STIMULUS_PRESETS = [
  DEFAULT_STIMULUS_TEXT,
  "নিচের উদ্দীপকটি পড়ে {q} নং প্রশ্নের উত্তর দাও",
  "উদ্দীপকটি পড়ো এবং {q} নং প্রশ্নের উত্তর দাও:",
] as const;

/** The kinds of exam on the name chips; each makes the name "<kind>: <chapter>". */
export const TITLE_KINDS = [
  { id: "weekly", chip: "সাপ্তাহিক", name: "সাপ্তাহিক পরীক্ষা" },
  { id: "monthly", chip: "মাসিক", name: "মাসিক পরীক্ষা" },
  { id: "model", chip: "মডেল টেস্ট", name: "মডেল টেস্ট" },
  { id: "class", chip: "ক্লাস টেস্ট", name: "ক্লাস টেস্ট" },
] as const;

export const DURATION_PRESETS = [30, 40] as const;
export const MARK_PRESETS = [1, 2] as const;
export const NEGATIVE_PRESETS = [0, 0.25, 0.5] as const;

const BN = "০১২৩৪৫৬৭৮৯";
export const bn = (n: number | string) => String(n).replace(/[0-9]/g, (d) => BN[Number(d)]);
/** A number as the paper prints it: Bangla digits, no trailing zeros (0.25 → ০.২৫, 25 → ২৫). */
export const bnNum = (n: number) => bn(String(Math.round(n * 100) / 100));

export const minutesText = (m: number) => `${bn(m)} মিনিট`;
/** The minutes in a duration like "২৫ মিনিট" or "25 min", or null. */
export function parseMinutes(text: string): number | null {
  const ascii = text.replace(/[০-৯]/g, (d) => String(BN.indexOf(d)));
  const m = ascii.match(/\d+/);
  return m ? Number(m[0]) : null;
}

export const fullMarksOf = (questionCount: number, marksPerQuestion: number) => Math.round(questionCount * marksPerQuestion * 100) / 100;

/** The line under the paper's header: how to answer, the marks, and what a wrong answer costs. */
export function instructionText(marksPerQuestion: number, negativeMarks: number, onOmr: boolean): string {
  const how = onOmr ? "সঠিক উত্তরের বৃত্তটি OMR শিটে বলপেন দিয়ে ভরাট করো।" : "সঠিক উত্তরটি বেছে নাও।";
  const neg = negativeMarks > 0 ? ` প্রতিটি ভুল উত্তরে ${bnNum(negativeMarks)} নম্বর কাটা যাবে।` : "";
  return `${how} প্রতিটি প্রশ্নের মান ${bnNum(marksPerQuestion)}।${neg}`;
}

/** "সাপ্তাহিক পরীক্ষা: ভেক্টর" from a kind and the chapters of the chosen questions. */
export function titleFor(kindName: string, chapters: string[]): string {
  const names = Array.from(new Set(chapters.map((c) => c.trim()).filter(Boolean)));
  if (!names.length) return kindName;
  if (names.length === 1) return `${kindName}: ${stripChapterNo(names[0])}`;
  if (names.length === 2) return `${kindName}: ${stripChapterNo(names[0])} ও ${stripChapterNo(names[1])}`;
  return kindName;
}
/** "২. ভেক্টর" → "ভেক্টর" */
export const stripChapterNo = (name: string) => name.replace(/^[\s0-9০-৯]+[.)।:-]\s*/, "").trim() || name;

/** The kind on a name chip, when the name starts with it. */
export function titleKindOf(title: string): string | null {
  const t = title.trim();
  return TITLE_KINDS.find((k) => t === k.name || t.startsWith(`${k.name}:`))?.id ?? null;
}

export interface OmrProblem {
  code: "sets" | "labels" | "questions" | "answers";
  message: string;
}

/** Why a paper with these settings could not be scanned from the OMR sheet (empty = it can). */
export function omrProblems(p: { setCount: number; setLabels: ExamConfig["setLabels"]; questionCount: number; anyAnswer: boolean }): OmrProblem[] {
  const out: OmrProblem[] = [];
  if (p.setCount > MAX_OMR_SETS)
    out.push({
      code: "sets",
      message: `${bn(p.setCount)}টা সেট শুধু প্রিন্টের জন্য। OMR শিটে ${bn(MAX_OMR_SETS)}টা সেট থাকে, তাই এগুলো পরীক্ষায় যুক্ত করে স্ক্যান করা যাবে না।`,
    });
  if (p.setCount > 1 && p.setLabels !== "bn")
    out.push({ code: "labels", message: "OMR শিটের সেট কোড ক, খ, গ, ঘ। সেটের নাম ১, ২, ৩ রাখলে স্ক্যান করা যাবে না।" });
  if (p.questionCount > MAX_OMR_QUESTIONS)
    out.push({ code: "questions", message: `OMR শিটে সর্বোচ্চ ${bn(MAX_OMR_QUESTIONS)}টা প্রশ্ন থাকে, এখানে ${bn(p.questionCount)}টা।` });
  if (p.questionCount > 0 && !p.anyAnswer) out.push({ code: "answers", message: "কোনো প্রশ্নের উত্তর দেওয়া নেই, তাই স্ক্যানে নম্বর দেওয়া যাবে না।" });
  return out;
}

/** The generator's starting settings for a paper of this many questions. */
export function defaultConfig(p: { questionCount: number; subject: string; className: string; chapters: string[]; seed: number }): ExamConfig {
  const marks = 1;
  const minutes = Math.max(5, p.questionCount);
  return {
    title: titleFor(TITLE_KINDS[0].name, p.chapters),
    institution: DEFAULT_INSTITUTION,
    subject: p.subject,
    className: p.className,
    duration: minutesText(minutes),
    fullMarks: bnNum(fullMarksOf(p.questionCount, marks)),
    setCount: MAX_OMR_SETS,
    setLabels: "bn",
    columns: 2,
    sizePct: 100,
    fitOnePage: true,
    firstSetOriginal: true,
    seed: p.seed,
    shuffleOptions: true,
    shuffleQuestions: true,
    stimulusText: DEFAULT_STIMULUS_TEXT,
    scannable: false,
    marksPerQuestion: marks,
    negativeMarks: 0,
    instruction: instructionText(marks, 0, true),
  };
}

/**
 * Settings as they go to the paper: the full marks follow the questions and the marks for each,
 * and the instruction line follows the marks unless the teacher wrote their own.
 */
export function withDerived(cfg: ExamConfig, questionCount: number, autoInstruction: boolean, cqCount = 0): ExamConfig {
  const marks = cfg.marksPerQuestion ?? 1;
  const neg = cfg.negativeMarks ?? 0;
  const onOmr = omrProblems({ setCount: cfg.setCount, setLabels: cfg.setLabels, questionCount, anyAnswer: true }).length === 0;
  return {
    ...cfg,
    // a paper of creative questions only has no MCQ sets to shuffle: one copy is printed
    setCount: questionCount === 0 && cqCount > 0 ? 1 : cfg.setCount,
    fullMarks: bnNum(fullMarksOf(questionCount, marks)),
    instruction: autoInstruction ? instructionText(marks, neg, onOmr) : cfg.instruction,
    cq: cqSettingsFor(cfg.cq, cqCount),
  };
}

/** What changes the printed sets (so the preview is made again); the name of a tab or a dialog does not. */
export function layoutKey(cfg: ExamConfig, itemIds: string[]): string {
  const { title, institution, subject, className, duration, fullMarks, setCount, setLabels, columns, sizePct, fitOnePage, firstSetOriginal, seed } = cfg;
  return JSON.stringify([
    itemIds,
    title,
    institution,
    subject,
    className,
    duration,
    fullMarks,
    setCount,
    setLabels,
    columns,
    sizePct,
    fitOnePage,
    firstSetOriginal,
    seed,
    cfg.shuffleOptions,
    cfg.shuffleQuestions !== false,
    cfg.stimulusText,
    cfg.instruction ?? "",
    cfg.cq ?? null,
  ]);
}

/** The answer key as a table: one row per set, "?" where a question has no answer. */
export function answerGrid(sets: Pick<GeneratedSet, "code" | "answers">[]): { questions: number; rows: { code: string; answers: string[] }[]; missing: number } {
  const n = Math.max(0, ...sets.map((s) => s.answers.length));
  const rows = sets.map((s) => ({ code: s.code, answers: Array.from({ length: n }, (_, i) => (s.answers[i] as Answer) || "?") }));
  const missing = sets[0] ? sets[0].answers.filter((a) => !a).length : 0;
  return { questions: n, rows, missing };
}

// ---------------------------------------------------------------------------
// Picking questions by rule: so many from each chapter, in a mix of difficulty
// ---------------------------------------------------------------------------

export type Level = "EASY" | "MEDIUM" | "HARD";
export const LEVELS: Level[] = ["EASY", "MEDIUM", "HARD"];
export type Mix = "equal" | "standard" | "hard";
export const MIX_LABEL: Record<Mix, string> = { equal: "সব সমান", standard: "৪০ · ৪০ · ২০ (সাধারণ)", hard: "বেশি কঠিন" };
const MIX_SHARE: Record<Mix, [number, number, number]> = { equal: [1 / 3, 1 / 3, 1 / 3], standard: [0.4, 0.4, 0.2], hard: [0.2, 0.4, 0.4] };

/** How many easy, medium and hard questions make `count` in this mix. */
export function mixTargets(count: number, mix: Mix): Record<Level, number> {
  const [e, m] = MIX_SHARE[mix];
  const easy = Math.round(count * e);
  const medium = Math.min(count - easy, Math.round(count * m));
  return { EASY: easy, MEDIUM: medium, HARD: count - easy - medium };
}

/** A question that can be picked. Questions with the same stimulus go together. */
export interface Candidate {
  id: string;
  chapterId: string | null;
  difficulty: Level | null;
  stimulusId: string | null;
  /** used on a paper lately: picked only when nothing else is left */
  recent?: boolean;
}

export interface Rule {
  chapterId: string;
  count: number;
}

function rng(seed: number) {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Unit {
  ids: string[];
  level: Level | null;
  recent: boolean;
}

/** Candidates of one chapter as units: a single question, or every question of one stimulus. */
function unitsOf(pool: Candidate[]): Unit[] {
  const units: Unit[] = [];
  const byStim = new Map<string, Unit>();
  for (const c of pool) {
    if (c.stimulusId) {
      let u = byStim.get(c.stimulusId);
      if (!u) {
        u = { ids: [], level: null, recent: false };
        byStim.set(c.stimulusId, u);
        units.push(u);
      }
      u.ids.push(c.id);
      u.level = u.level ?? c.difficulty;
      u.recent = u.recent || !!c.recent;
    } else units.push({ ids: [c.id], level: c.difficulty, recent: !!c.recent });
  }
  return units;
}

/**
 * Picks questions by the rules: `count` from each chapter, as near the difficulty mix as the bank
 * allows, at random (the same seed picks the same questions). Questions used lately come last.
 * A stimulus and its questions are taken whole, and only when they fit in what is still needed.
 * Returns the ids in chapter order and how many each chapter fell short.
 */
export function pickByRules(pool: Candidate[], rules: Rule[], mix: Mix, seed: number): { ids: string[]; short: Record<string, number> } {
  const r = rng(seed);
  const ids: string[] = [];
  const short: Record<string, number> = {};
  for (const rule of rules) {
    if (rule.count <= 0) continue;
    const units = unitsOf(pool.filter((c) => c.chapterId === rule.chapterId));
    // random order, then the recently used ones at the end (stable within each part)
    const order = units
      .map((u) => ({ u, k: r() }))
      .sort((a, b) => Number(a.u.recent) - Number(b.u.recent) || a.k - b.k)
      .map((x) => x.u);
    const taken = new Set<Unit>();
    let need = rule.count;
    const targets = mixTargets(rule.count, mix);
    // first the mix: each level up to its share
    for (const level of LEVELS) {
      let left = targets[level];
      for (const u of order) {
        if (left <= 0 || need <= 0) break;
        if (taken.has(u) || u.level !== level || u.ids.length > left || u.ids.length > need) continue;
        taken.add(u);
        left -= u.ids.length;
        need -= u.ids.length;
      }
    }
    // then whatever is left (any level, or none set) to reach the count
    for (const u of order) {
      if (need <= 0) break;
      if (taken.has(u) || u.ids.length > need) continue;
      taken.add(u);
      need -= u.ids.length;
    }
    for (const u of order) if (taken.has(u)) ids.push(...u.ids);
    if (need > 0) short[rule.chapterId] = need;
  }
  return { ids, short };
}

/** Ready questions in the bank by chapter and level, for the rule table. */
export function countByChapter(pool: Candidate[]): Map<string, Record<Level | "NONE", number>> {
  const out = new Map<string, Record<Level | "NONE", number>>();
  for (const c of pool) {
    const k = c.chapterId ?? "";
    const row = out.get(k) ?? { EASY: 0, MEDIUM: 0, HARD: 0, NONE: 0 };
    row[c.difficulty ?? "NONE"]++;
    out.set(k, row);
  }
  return out;
}

// ---------------------------------------------------------------------------
// The draft kept in this browser
// ---------------------------------------------------------------------------

export const DRAFT_KEY = "shifats-tale-generator-draft";
export type Step = "pick" | "arrange" | "finish";

export interface GeneratorDraft {
  v: 1;
  /** question ids in the bank, in paper order (questions not yet in the bank are not kept) */
  questionIds: string[];
  cfg: ExamConfig | null;
  autoInstruction: boolean;
  savedAt: number;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isBankId = (id: string) => UUID_RE.test(id);

/** A stored draft, or null when it is missing, broken or older than two weeks. */
export function readDraft(raw: string | null, now: number): GeneratorDraft | null {
  if (!raw) return null;
  try {
    const d = JSON.parse(raw);
    if (!d || d.v !== 1 || !Array.isArray(d.questionIds)) return null;
    if (typeof d.savedAt !== "number" || now - d.savedAt > 14 * 24 * 3600 * 1000) return null;
    const questionIds = d.questionIds.filter((x: unknown) => typeof x === "string" && isBankId(x)).slice(0, 300);
    const cfg = d.cfg && typeof d.cfg === "object" && typeof d.cfg.title === "string" ? (d.cfg as ExamConfig) : null;
    return { v: 1, questionIds, cfg, autoInstruction: d.autoInstruction !== false, savedAt: d.savedAt };
  } catch {
    return null;
  }
}
