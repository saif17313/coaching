/**
 * A result's mark in two parts: MCQ (from the OMR scan or typed) and CQ
 * (typed now, later from the CQ roll/marks strip). When either part is set the
 * total is their sum; a result with no parts keeps one typed total. The
 * database trigger sum_exam_result_parts does the same, so the two always agree.
 */

export interface MarkParts {
  mcq: number | null;
  cq: number | null;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function hasParts(parts: MarkParts): boolean {
  return parts.mcq !== null || parts.cq !== null;
}

/** mcq + cq, or null when neither part is set. */
export function sumParts(parts: MarkParts): number | null {
  if (!hasParts(parts)) return null;
  return round2((parts.mcq ?? 0) + (parts.cq ?? 0));
}

/** The total a row should store: the sum of its parts, or the typed total when it has none. */
export function totalFromParts(parts: MarkParts, typedTotal: number | null): number | null {
  return hasParts(parts) ? sumParts(parts) : typedTotal;
}

/** Why a set of parts can't be saved, or null when they can. */
export function partsProblem(parts: MarkParts, totalMarks: number): string | null {
  if (parts.mcq !== null && (!Number.isFinite(parts.mcq) || parts.mcq < 0)) return "MCQ marks cannot be negative.";
  if (parts.cq !== null && (!Number.isFinite(parts.cq) || parts.cq < 0)) return "CQ marks cannot be negative.";
  const sum = sumParts(parts);
  if (sum !== null && sum > totalMarks) {
    return `MCQ + CQ (${sum}) cannot exceed the exam's total marks (${totalMarks}).`;
  }
  return null;
}

/**
 * How the exam's total splits: MCQ full marks come from the OMR sheet
 * (questions × marks each), the rest of the total is CQ. Null when the exam
 * has no OMR sheet.
 */
export function splitFullMarks(
  totalMarks: number,
  omr: { questionCount: number; marksPerQuestion: number } | null
): { mcq: number; cq: number } | null {
  if (!omr) return null;
  const mcq = round2(Math.min(omr.questionCount * omr.marksPerQuestion, totalMarks));
  return { mcq, cq: round2(Math.max(totalMarks - mcq, 0)) };
}
