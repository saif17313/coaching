/**
 * What a student's and a teacher's result pages show beyond the total:
 * each MCQ answer against the key, how a student did chapter by chapter,
 * how the batch did on an exam, and how each question went across the batch.
 *
 * Plain data in, plain data out: no database, so the pages and the tests can
 * both load it. Answers and keys use the OMR bridge's numbers: 0-3 = option
 * ক-ঘ, null = blank, -1 = more than one bubble; a key of null = not counted.
 */

export type AnswerStatus = "CORRECT" | "WRONG" | "BLANK" | "INVALID" | "UNCOUNTED";
export type Level = "EASY" | "MEDIUM" | "HARD";

/** What the bank knows about one question on the paper. */
export interface BankQuestionInfo {
  id: string;
  chapterId: string | null;
  chapterName: string | null;
  chapterNo: number | null;
  questionText: string;
  explanation: string;
  difficulty: Level | null;
}

export interface PaperOrderSource {
  set_count: number | null;
  question_count: number | null;
  /** bank ids in paper order; questions not in the bank are left out */
  question_ids?: unknown;
  /** one array per set: the bank id (or null) of each printed question */
  set_question_ids?: unknown;
}

const isId = (v: unknown): v is string => typeof v === "string" && v.length > 0;

/**
 * The bank question behind each printed number of one set, or null when the
 * paper does not say. New papers keep the order of every set; an older paper
 * kept one list, which only fits when it had a single set and every question
 * came from the bank.
 */
export function setQuestionOrder(paper: PaperOrderSource | null, setIndex: number | null): (string | null)[] | null {
  if (!paper) return null;
  const set = setIndex ?? 0;
  if (Array.isArray(paper.set_question_ids)) {
    const row = paper.set_question_ids[set];
    if (Array.isArray(row) && row.length > 0) return row.map((v) => (isId(v) ? v : null));
    return null;
  }
  const ids = Array.isArray(paper.question_ids) ? paper.question_ids.filter(isId) : [];
  if (Number(paper.set_count) === 1 && ids.length > 0 && ids.length === Number(paper.question_count)) return ids;
  return null;
}

export interface ReviewRow {
  /** printed number on the student's set, from 1 */
  no: number;
  given: number | null;
  correct: number | null;
  status: AnswerStatus;
  questionId: string | null;
  chapterId: string | null;
  chapterName: string | null;
  chapterNo: number | null;
  questionText: string;
  explanation: string;
}

export function answerStatus(given: number | null | undefined, correct: number | null | undefined): AnswerStatus {
  if (correct === null || correct === undefined) return "UNCOUNTED";
  if (given === null || given === undefined) return "BLANK";
  if (given === -1) return "INVALID";
  return given === correct ? "CORRECT" : "WRONG";
}

/** Each printed question of one student's sheet, with the key and what the bank says about it. */
export function reviewAnswers(input: {
  answers: (number | null)[];
  key: (number | null)[];
  order: (string | null)[] | null;
  bank: Map<string, BankQuestionInfo>;
}): ReviewRow[] {
  const n = Math.max(input.key.length, input.answers.length);
  const rows: ReviewRow[] = [];
  for (let i = 0; i < n; i++) {
    const given = input.answers[i] ?? null;
    const correct = input.key[i] ?? null;
    const qid = input.order?.[i] ?? null;
    const info = qid ? input.bank.get(qid) : undefined;
    rows.push({
      no: i + 1,
      given,
      correct,
      status: answerStatus(given, correct),
      questionId: qid,
      chapterId: info?.chapterId ?? null,
      chapterName: info?.chapterName ?? null,
      chapterNo: info?.chapterNo ?? null,
      questionText: info?.questionText ?? "",
      explanation: info?.explanation ?? "",
    });
  }
  return rows;
}

export interface AnswerCounts {
  correct: number;
  wrong: number;
  blank: number;
  invalid: number;
}

export function countAnswers(rows: Pick<ReviewRow, "status">[]): AnswerCounts {
  const c: AnswerCounts = { correct: 0, wrong: 0, blank: 0, invalid: 0 };
  for (const r of rows) {
    if (r.status === "CORRECT") c.correct++;
    else if (r.status === "WRONG") c.wrong++;
    else if (r.status === "BLANK") c.blank++;
    else if (r.status === "INVALID") c.invalid++;
  }
  return c;
}

export interface ChapterStat {
  chapterId: string;
  chapterName: string;
  chapterNo: number | null;
  /** counted questions from this chapter */
  total: number;
  correct: number;
  /** 0-100, whole number */
  percent: number;
}

const pct = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : 0);

/**
 * Right answers per chapter, weakest first. Questions without a chapter and
 * questions not counted are left out.
 */
export function chapterBreakdown(rows: Pick<ReviewRow, "status" | "chapterId" | "chapterName" | "chapterNo">[]): ChapterStat[] {
  const map = new Map<string, ChapterStat>();
  for (const r of rows) {
    if (!r.chapterId || r.status === "UNCOUNTED") continue;
    const s = map.get(r.chapterId) ?? {
      chapterId: r.chapterId,
      chapterName: r.chapterName || "অধ্যায়",
      chapterNo: r.chapterNo,
      total: 0,
      correct: 0,
      percent: 0,
    };
    s.total++;
    if (r.status === "CORRECT") s.correct++;
    map.set(r.chapterId, s);
  }
  return [...map.values()]
    .map((s) => ({ ...s, percent: pct(s.correct, s.total) }))
    .sort((a, b) => a.percent - b.percent || b.total - a.total || (a.chapterNo ?? 999) - (b.chapterNo ?? 999));
}

/** Chapters across several exams: the totals of each chapter added up. */
export function mergeChapterStats(lists: ChapterStat[][]): ChapterStat[] {
  const rows: Pick<ReviewRow, "status" | "chapterId" | "chapterName" | "chapterNo">[] = [];
  for (const list of lists)
    for (const s of list) {
      for (let i = 0; i < s.correct; i++) rows.push({ status: "CORRECT", chapterId: s.chapterId, chapterName: s.chapterName, chapterNo: s.chapterNo });
      for (let i = 0; i < s.total - s.correct; i++) rows.push({ status: "WRONG", chapterId: s.chapterId, chapterName: s.chapterName, chapterNo: s.chapterNo });
    }
  return chapterBreakdown(rows);
}

/** A chapter is "weak" below this share of right answers, "strong" at or above the other. */
export const WEAK_BELOW = 50;
export const STRONG_FROM = 80;

export function chapterBand(percent: number): "weak" | "ok" | "strong" {
  return percent < WEAK_BELOW ? "weak" : percent >= STRONG_FROM ? "strong" : "ok";
}

// ---------------------------------------------------------------------------
// One exam across the batch
// ---------------------------------------------------------------------------

export interface ResultLike {
  attendance_status: string | null;
  obtained_marks: unknown;
  mcq_marks?: unknown;
  cq_marks?: unknown;
}

export interface ExamStats {
  present: number;
  absent: number;
  /** average of present students' totals, 2 decimals, or null when nobody sat */
  average: number | null;
  highest: number | null;
  lowest: number | null;
  /** how many reached the pass mark, or null when the exam has no pass mark */
  passed: number | null;
  averageMcq: number | null;
  averageCq: number | null;
}

const num = (v: unknown): number | null => (v === null || v === undefined || v === "" ? null : Number.isFinite(Number(v)) ? Number(v) : null);
const round2 = (n: number) => Math.round(n * 100) / 100;
const avg = (xs: number[]) => (xs.length ? round2(xs.reduce((s, x) => s + x, 0) / xs.length) : null);

export function examStats(results: ResultLike[], passMarks: number | null): ExamStats {
  const totals: number[] = [];
  const mcq: number[] = [];
  const cq: number[] = [];
  let absent = 0;
  let passed = 0;
  for (const r of results) {
    if (r.attendance_status === "ABSENT") {
      absent++;
      continue;
    }
    const t = num(r.obtained_marks);
    if (t === null) continue;
    totals.push(t);
    if (passMarks !== null && t >= passMarks) passed++;
    const m = num(r.mcq_marks);
    const c = num(r.cq_marks);
    if (m !== null) mcq.push(m);
    if (c !== null) cq.push(c);
  }
  return {
    present: totals.length,
    absent,
    average: avg(totals),
    highest: totals.length ? Math.max(...totals) : null,
    lowest: totals.length ? Math.min(...totals) : null,
    passed: passMarks === null ? null : passed,
    averageMcq: avg(mcq),
    averageCq: avg(cq),
  };
}

// ---------------------------------------------------------------------------
// Each question across the batch (teacher)
// ---------------------------------------------------------------------------

export interface ScanForAnalysis {
  setIndex: number | null;
  answers: (number | null)[];
}

export interface QuestionStat {
  key: string;
  /** bank question, when the paper says which */
  questionId: string | null;
  /** the printed number on the first set it was seen on, and that set */
  no: number;
  setIndex: number;
  answered: number;
  correct: number;
  wrong: number;
  blank: number;
  /** right answers as a share of everyone who got the question, 0-100 */
  percent: number;
  /**
   * How many picked each option (ক-ঘ). Only when every answer came from the
   * same set: other sets print the options in another order.
   */
  optionCounts: number[] | null;
  /** the most picked wrong option, when there is one and optionCounts is known */
  topWrongOption: number | null;
  correctOption: number | null;
  info: BankQuestionInfo | null;
  /** the level the batch's answers point to, when there are enough of them */
  suggested: Level | null;
}

/** Enough answers to say anything about a question's level. */
export const MIN_FOR_LEVEL = 10;

export function levelFromPercent(percent: number, answered: number): Level | null {
  if (answered < MIN_FOR_LEVEL) return null;
  if (percent >= 75) return "EASY";
  if (percent >= 40) return "MEDIUM";
  return "HARD";
}

/**
 * Per question: how many got it right, wrong or left it, and which wrong
 * option drew the most. Questions are matched across sets through the bank
 * when the paper says which bank question each number is; otherwise each set's
 * numbers stand alone.
 */
export function questionAnalysis(input: {
  scans: ScanForAnalysis[];
  keys: (number | null)[][];
  orderFor: (setIndex: number) => (string | null)[] | null;
  bank: Map<string, BankQuestionInfo>;
}): QuestionStat[] {
  type Acc = QuestionStat & { sets: Set<number> };
  const map = new Map<string, Acc>();
  for (const scan of input.scans) {
    const set = scan.setIndex ?? 0;
    const key = input.keys[set] ?? input.keys[0] ?? [];
    const order = input.orderFor(set);
    for (let i = 0; i < key.length; i++) {
      const correct = key[i];
      if (correct === null || correct === undefined) continue;
      const qid = order?.[i] ?? null;
      const k = qid ? `q:${qid}` : `s:${set}:${i}`;
      let a = map.get(k);
      if (!a) {
        a = {
          key: k,
          questionId: qid,
          no: i + 1,
          setIndex: set,
          answered: 0,
          correct: 0,
          wrong: 0,
          blank: 0,
          percent: 0,
          optionCounts: [0, 0, 0, 0],
          topWrongOption: null,
          correctOption: correct,
          info: qid ? input.bank.get(qid) ?? null : null,
          suggested: null,
          sets: new Set(),
        };
        map.set(k, a);
      }
      // the first set (ক) gives the number the teacher sees, when it is there
      if (set < a.setIndex) {
        a.setIndex = set;
        a.no = i + 1;
        a.correctOption = correct;
      }
      a.sets.add(set);
      const given = scan.answers[i] ?? null;
      a.answered++;
      const st = answerStatus(given, correct);
      if (st === "CORRECT") a.correct++;
      else if (st === "BLANK") a.blank++;
      else a.wrong++;
      if (given !== null && given >= 0 && given <= 3 && a.optionCounts) a.optionCounts[given]++;
    }
  }
  return [...map.values()]
    .map(({ sets, ...a }) => {
      const single = sets.size <= 1;
      const optionCounts = single ? a.optionCounts : null;
      let topWrong: number | null = null;
      if (optionCounts) {
        let best = 0;
        optionCounts.forEach((c, o) => {
          if (o !== a.correctOption && c > best) {
            best = c;
            topWrong = o;
          }
        });
      }
      const percent = pct(a.correct, a.answered);
      return {
        ...a,
        optionCounts,
        topWrongOption: topWrong,
        percent,
        suggested: levelFromPercent(percent, a.answered),
      };
    })
    .sort((x, y) => x.setIndex - y.setIndex || x.no - y.no);
}

// ---------------------------------------------------------------------------
// Over time
// ---------------------------------------------------------------------------

export interface TrendPoint {
  examId: string;
  label: string;
  date: string;
  /** 0-100 */
  percent: number;
}

/** Present exams oldest first, as a share of each exam's total. */
export function trendPoints(
  rows: { examId: string; name: string; date: string | null; totalMarks: number; obtained: number | null; absent: boolean }[]
): TrendPoint[] {
  return rows
    .filter((r) => !r.absent && r.obtained !== null && r.totalMarks > 0 && r.date)
    .sort((a, b) => String(a.date).localeCompare(String(b.date)))
    .map((r) => ({ examId: r.examId, label: r.name, date: r.date as string, percent: Math.round(((r.obtained as number) / r.totalMarks) * 1000) / 10 }));
}

/** Whether the last few exams went up, down or stayed about the same (within 5 points). */
export function trendDirection(points: TrendPoint[]): "up" | "down" | "flat" | null {
  if (points.length < 2) return null;
  const recent = points.slice(-3);
  const earlier = points.slice(-6, -3);
  const base = earlier.length ? earlier.reduce((s, p) => s + p.percent, 0) / earlier.length : points[0].percent;
  const now = recent.reduce((s, p) => s + p.percent, 0) / recent.length;
  if (now - base > 5) return "up";
  if (base - now > 5) return "down";
  return "flat";
}

export const OPTION_LABELS = ["ক", "খ", "গ", "ঘ"] as const;
export const SET_LABELS = ["ক", "খ", "গ", "ঘ"] as const;
const BN = "০১২৩৪৫৬৭৮৯";
export const bnNum = (n: number | string) => String(n).replace(/[0-9]/g, (d) => BN[Number(d)]);

/** A mark as people write it: no trailing .00, Bengali digits. */
export function bnMark(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "–";
  return bnNum(String(round2(n)));
}

export const LEVEL_LABEL: Record<Level, string> = { EASY: "সহজ", MEDIUM: "মাঝারি", HARD: "কঠিন" };
