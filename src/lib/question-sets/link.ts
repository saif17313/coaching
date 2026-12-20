/**
 * Joining a paper made by the question set generator to an exam's OMR settings.
 * Plain data and zod only, shared by the server action, the screen and the tests.
 */
import { z } from "zod";
import { ROLL_DIGIT_OPTIONS } from "@/lib/omr/roll";
import { MAX_QUESTIONS, type OmrConfigInput } from "@/lib/omr/validation";

/** The OMR sheet's set bubbles are ক খ গ ঘ, so the paper's sets use the same names in the same order. */
export const SET_LABELS = ["ক", "খ", "গ", "ঘ"] as const;
export const ANSWER_LETTERS = ["ক", "খ", "গ", "ঘ"] as const;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const keyLetter = z.enum(["ক", "খ", "গ", "ঘ", ""]);

export const linkPaperSchema = z
  .object({
    examId: z.string().regex(UUID_RE, "পরীক্ষাটা পাওয়া যায়নি।"),
    title: z.string().trim().min(1, "প্রশ্নপত্রের একটা নাম দিন।").max(120),
    institution: z.string().trim().max(120).default(""),
    subject: z.string().trim().max(80).default(""),
    className: z.string().trim().max(40).default(""),
    /** one array per set (ক খ গ ঘ in order), each entry ক খ গ ঘ or '' when no answer was given */
    answerKeys: z.array(z.array(keyLetter).min(1).max(MAX_QUESTIONS)).min(1).max(4),
    rollDigits: z
      .number()
      .int()
      .refine((d) => (ROLL_DIGIT_OPTIONS as readonly number[]).includes(d), "রোল ৩ থেকে ৬ ডিজিটের হতে হবে।"),
    marksPerQuestion: z.number().positive().max(100),
    negativeMarks: z.number().min(0).max(100),
    /** the bank questions on the paper, so the generator can show which were used lately */
    questionIds: z.array(z.string().regex(UUID_RE)).max(MAX_QUESTIONS).default([]),
    /**
     * One array per set, in printed order: the bank question behind each
     * number, or null for one that isn't from the bank. Sets shuffle the
     * questions, so result pages need this to tell which question a student
     * got right on their own set.
     */
    setQuestionIds: z.array(z.array(z.string().regex(UUID_RE).nullable()).max(MAX_QUESTIONS)).max(4).default([]),
  })
  .superRefine((v, ctx) => {
    const n = v.answerKeys[0]?.length ?? 0;
    if (v.answerKeys.some((k) => k.length !== n)) {
      ctx.addIssue({ code: "custom", path: ["answerKeys"], message: "সব সেটে প্রশ্নের সংখ্যা সমান হতে হবে।" });
    }
    if (v.setQuestionIds.length && (v.setQuestionIds.length !== v.answerKeys.length || v.setQuestionIds.some((ids) => ids.length !== n))) {
      ctx.addIssue({ code: "custom", path: ["setQuestionIds"], message: "প্রশ্নের তালিকা আর উত্তরমালা মিলছে না।" });
    }
    if (v.answerKeys.every((k) => k.every((a) => a === ""))) {
      ctx.addIssue({ code: "custom", path: ["answerKeys"], message: "আগে উত্তর দিন: কোনো প্রশ্নের উত্তর দেওয়া নেই।" });
    }
  });

export type LinkPaperInput = z.input<typeof linkPaperSchema>;

/** ক খ গ ঘ → 0-3 as the OMR bridge grades them; a question with no answer is not counted (null). */
export function lettersToOmrKey(key: readonly string[]): (number | null)[] {
  return key.map((a) => {
    const i = (ANSWER_LETTERS as readonly string[]).indexOf(a);
    return i >= 0 ? i : null;
  });
}

/** The OMR settings for an exam from a generated paper. Scanning opens at once. */
export function omrConfigFromPaper(v: z.output<typeof linkPaperSchema>): OmrConfigInput {
  return {
    questionCount: v.answerKeys[0].length,
    setCount: v.answerKeys.length,
    rollDigits: v.rollDigits,
    marksPerQuestion: v.marksPerQuestion,
    negativeMarks: v.negativeMarks,
    answerKeys: v.answerKeys.map(lettersToOmrKey),
    scanningOpen: true,
  };
}

/** R2 key of a paper's PDF; the database only accepts keys of this shape. */
export function paperKey(examId: string, stamp: number): string {
  return `question-sets/${examId.toLowerCase()}/paper-${stamp}.pdf`;
}

export function isPaperKeyFor(examId: string, key: string): boolean {
  return new RegExp(`^question-sets/${examId.toLowerCase()}/paper-[0-9]{10,16}\\.pdf$`).test(key);
}
