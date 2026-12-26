/** The new-exam wizard's small rules, pure so they are tested alone. */

/** A name that is only a batch's name (the old form's mix-up), compared without case and spaces. */
export function nameIsBatch(title: string, batches: { name: string }[]): boolean {
  const n = (s: string) => s.toLowerCase().replace(/\s+/g, "");
  return !!title.trim() && batches.some((b) => n(b.name) === n(title));
}

/** Full marks: MCQ count times marks for each, plus the CQ part (owner: "পূর্ণ নম্বর = MCQ + CQ নিজে"). */
export function fullMarks(mcqCount: number, marksPerQuestion: number, cqMarks: number | null): { mcq: number; cq: number; total: number } {
  const mcq = Math.round(mcqCount * marksPerQuestion * 100) / 100;
  const cq = cqMarks && cqMarks > 0 ? Math.round(cqMarks * 100) / 100 : 0;
  return { mcq, cq, total: Math.round((mcq + cq) * 100) / 100 };
}

export interface WizardDraft {
  v: 1;
  questionIds: string[];
  /** null: not answered yet */
  hasCq: boolean | null;
  cqMarks: number;
  marksPerQuestion: number;
  setCount: number;
  /** null: the suggestion for this batch */
  rollDigits: number | null;
  negativeMarks: number;
  shuffle: boolean;
  /** the paper key last joined to the exam, so an unchanged paper is not joined twice */
  linkedKey: string;
  savedAt: number;
}

export const draftKey = (examId: string) => `xs-wizard:${examId}`;

export function emptyDraft(): WizardDraft {
  return { v: 1, questionIds: [], hasCq: null, cqMarks: 0, marksPerQuestion: 1, setCount: 4, rollDigits: null, negativeMarks: 0, shuffle: true, linkedKey: "", savedAt: 0 };
}

/** A stored draft, or a fresh one when it is missing or malformed. Unknown values fall back to defaults. */
export function readWizardDraft(raw: string | null): WizardDraft {
  const d = emptyDraft();
  if (!raw) return d;
  try {
    const x = JSON.parse(raw);
    if (!x || x.v !== 1) return d;
    const num = (v: unknown, ok: (n: number) => boolean, dflt: number) => (typeof v === "number" && ok(v) ? v : dflt);
    return {
      v: 1,
      questionIds: Array.isArray(x.questionIds) ? x.questionIds.filter((q: unknown) => typeof q === "string").slice(0, 200) : [],
      hasCq: typeof x.hasCq === "boolean" ? x.hasCq : null,
      cqMarks: num(x.cqMarks, (n) => n >= 0 && n <= 1000, 0),
      marksPerQuestion: num(x.marksPerQuestion, (n) => n > 0 && n <= 10, 1),
      setCount: num(x.setCount, (n) => Number.isInteger(n) && n >= 1 && n <= 4, 4),
      rollDigits: typeof x.rollDigits === "number" && x.rollDigits >= 2 && x.rollDigits <= 6 ? x.rollDigits : null,
      negativeMarks: num(x.negativeMarks, (n) => n >= 0 && n <= 1, 0),
      shuffle: typeof x.shuffle === "boolean" ? x.shuffle : true,
      linkedKey: typeof x.linkedKey === "string" ? x.linkedKey : "",
      savedAt: num(x.savedAt, (n) => n >= 0, 0),
    };
  } catch {
    return d;
  }
}
