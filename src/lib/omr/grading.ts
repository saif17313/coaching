/**
 * Marks an OMR answer list against one set's answer key.
 *
 * Answers per question: 0-3 = option ক-ঘ, null = blank, -1 = invalid
 * (several bubbles filled or cancelled by the teacher). Key per question:
 * the correct option, or null when the question is not counted.
 */

export const OMR_BLANK = null;
export const OMR_INVALID = -1;
export const OMR_OPTION_LABELS = ["ক", "খ", "গ", "ঘ"] as const;

export type OmrAnswer = number | null;
export type OmrKey = Array<number | null>;

export interface OmrGrade {
  score: number;
  maxScore: number;
  correct: number;
  wrong: number;
  blank: number;
  invalid: number;
}

export function gradeOmrAnswers(
  answers: OmrAnswer[],
  key: OmrKey,
  marksPerQuestion: number,
  negativeMarks: number
): OmrGrade {
  let correct = 0;
  let wrong = 0;
  let blank = 0;
  let invalid = 0;
  let counted = 0;
  for (let q = 0; q < key.length; q++) {
    const k = key[q];
    if (k === null || k === undefined) continue;
    counted++;
    const a = q < answers.length ? answers[q] : null;
    if (a === null || a === undefined) blank++;
    else if (a === OMR_INVALID) invalid++;
    else if (a === k) correct++;
    else wrong++;
  }
  const score = round2(correct * marksPerQuestion - wrong * negativeMarks);
  return { score, maxScore: round2(counted * marksPerQuestion), correct, wrong, blank, invalid };
}

/** The mark that goes into exam_results: never below 0 or above the exam's total. */
export function obtainedMarksFromScore(score: number, totalMarks: number): number {
  return round2(Math.min(Math.max(score, 0), totalMarks));
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
