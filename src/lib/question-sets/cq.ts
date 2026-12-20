/**
 * Creative questions (সৃজনশীল, CQ) on a generated paper. The MCQ sets are made exactly as before from
 * the MCQ questions alone (their answer keys and the OMR sheet do not change); the CQ questions are
 * printed once, as their own section with its own header, and are the same in every set.
 * Plain data only (no DOM, no database), so the rules can be tested.
 */
import type { BankItem, CqSettings, ExamConfig, QuestionEntry, TypedCq } from "@/features/question-sets/lib/types";

/** The most creative questions one paper takes. */
export const MAX_CQ_QUESTIONS = 30;
/** Marks of one creative question when the bank does not say (ক ১ + খ ২ + গ ৩ + ঘ ৪). */
export const DEFAULT_CQ_MARKS = 10;
export const CQ_MARK_PRESETS = [10, 5] as const;
/** Minutes a student gets for each creative question they answer, for the default time. */
export const CQ_MINUTES_EACH = 25;

const BN = "০১২৩৪৫৬৭৮৯";
const bn = (n: number | string) => String(n).replace(/[0-9]/g, (d) => BN[Number(d)]);
const bnNum = (n: number) => bn(String(Math.round(n * 100) / 100));

export const isCqItem = (it: Pick<BankItem, "cq">) => it.cq === true;

/** The MCQ items (for the sets, answer keys and OMR) and the creative ones (for their own section), each in paper order. */
export function splitItems<T extends Pick<BankItem, "cq">>(items: T[]): { mcq: T[]; cq: T[] } {
  return { mcq: items.filter((it) => !isCqItem(it)), cq: items.filter(isCqItem) };
}

export const countQuestions = (items: Pick<BankItem, "questions">[]) => items.reduce((s, it) => s + it.questions.length, 0);

/** "১ ঘণ্টা ১৫ মিনিট" / "৫০ মিনিট" */
export function durationText(minutes: number): string {
  const m = Math.max(5, Math.round(minutes));
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (!h) return `${bn(r)} মিনিট`;
  return r ? `${bn(h)} ঘণ্টা ${bn(r)} মিনিট` : `${bn(h)} ঘণ্টা`;
}

/** Starting settings for a paper with this many creative questions: answer all, 10 marks each, after every set. */
export function defaultCqSettings(cqCount: number): CqSettings {
  const answerCount = Math.max(1, cqCount);
  return {
    answerCount,
    marksEach: DEFAULT_CQ_MARKS,
    duration: durationText(answerCount * CQ_MINUTES_EACH),
    withSets: true,
    columns: 2,
  };
}

/**
 * The CQ settings as they go to the paper: present only when there are creative questions, with the
 * number to answer kept between 1 and how many there are.
 */
export function cqSettingsFor(current: CqSettings | undefined, cqCount: number): CqSettings | undefined {
  if (cqCount <= 0) return undefined;
  const base = current ?? defaultCqSettings(cqCount);
  const answerCount = Math.min(cqCount, Math.max(1, Math.round(base.answerCount || cqCount)));
  const marksEach = base.marksEach > 0 ? Math.min(100, base.marksEach) : DEFAULT_CQ_MARKS;
  return { ...base, answerCount, marksEach, columns: base.columns === 1 ? 1 : 2, withSets: base.withSets !== false };
}

/** Full marks of the creative section: the questions a student answers × marks for each. */
export const cqFullMarks = (s: Pick<CqSettings, "answerCount" | "marksEach">) => Math.round(s.answerCount * s.marksEach * 100) / 100;

/** The line under the creative section's header. */
export function cqInstruction(answerCount: number, cqCount: number): string {
  const how = answerCount >= cqCount ? "সকল প্রশ্নের উত্তর দাও।" : `যেকোনো ${bn(answerCount)}টি প্রশ্নের উত্তর দাও।`;
  return `${how} ডান পাশের সংখ্যা প্রশ্নের পূর্ণমান জ্ঞাপক।`;
}

/**
 * The settings the creative section is drawn with: no set box, its own name, time, full marks
 * and instruction, the text size kept (a long CQ is not squeezed onto one page), nothing shuffled.
 */
export function cqSectionConfig(cfg: ExamConfig, cqCount: number): ExamConfig {
  const s = cqSettingsFor(cfg.cq, cqCount) ?? defaultCqSettings(cqCount);
  return {
    ...cfg,
    title: cfg.title ? `${cfg.title} (সৃজনশীল)` : "সৃজনশীল প্রশ্ন",
    duration: s.duration,
    fullMarks: bnNum(cqFullMarks(s)),
    columns: s.columns,
    fitOnePage: false,
    sizePct: 100,
    scannable: false,
    shuffleOptions: false,
    shuffleQuestions: false,
    instruction: cqInstruction(s.answerCount, cqCount),
    practice: undefined,
    cqSection: true,
  };
}

/** A set's pages as printed: the MCQ pages, then the creative section when it goes with every set. */
export function setPagesWithCq(mcqPages: string[], cqPages: string[] | null, cq: CqSettings | undefined): string[] {
  return cqPages?.length && cq?.withSets !== false ? [...mcqPages, ...cqPages] : mcqPages;
}

/** Marks of a creative question from its parts (ক-ঘ), or the default when the parts give none. */
export function cqMarksOf(parts: { marks: number }[]): number {
  const sum = parts.reduce((s, p) => s + (Number.isFinite(p.marks) ? p.marks : 0), 0);
  return sum > 0 ? Math.round(sum * 100) / 100 : DEFAULT_CQ_MARKS;
}

/**
 * A typed creative question (no picture) as the paper prints it: the stem, then ক-ঘ with their
 * marks. Null when there is nothing to print.
 */
export function typedCqOf(q: { questionText: string; cqParts: { label: string; marks: number; text: string }[] }): TypedCq | null {
  const stem = (q.questionText ?? "").trim();
  const parts = (q.cqParts ?? [])
    .map((p) => ({ label: p.label, marks: Number(p.marks) || 0, text: (p.text ?? "").trim() }))
    .filter((p) => p.text);
  if (!stem && !parts.length) return null;
  return { stem, parts };
}

/** Whether a question of the generator can be printed: a picture, or a typed creative question. */
export const printable = (q: Pick<QuestionEntry, "parts" | "typed">) => q.parts.length > 0 || !!q.typed;
