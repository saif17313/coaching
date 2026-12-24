import test from "node:test";
import assert from "node:assert";
import { FakeDb } from "./helpers/fake-supabase";
import {
  answerStatus,
  bnMark,
  chapterBand,
  chapterBreakdown,
  countAnswers,
  examStats,
  levelFromPercent,
  mergeChapterStats,
  questionAnalysis,
  reviewAnswers,
  setQuestionOrder,
  trendDirection,
  trendPoints,
  type BankQuestionInfo,
} from "../../src/lib/results/insights";
import { getExamQuestionAnalysis } from "../../src/lib/results/data";

const Q = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const bankInfo = (id: string, chapter: string, no: number): BankQuestionInfo => ({
  id,
  chapterId: chapter,
  chapterName: `অধ্যায় ${no}`,
  chapterNo: no,
  questionText: `প্রশ্ন ${id.slice(-2)}`,
  explanation: "",
  difficulty: "MEDIUM",
});

test("the per-set order wins; an old single list fits only a single-set paper with every question from the bank", () => {
  assert.deepStrictEqual(setQuestionOrder({ set_count: 2, question_count: 2, set_question_ids: [[Q(1), Q(2)], [Q(2), null]] }, 1), [Q(2), null]);
  assert.deepStrictEqual(setQuestionOrder({ set_count: 1, question_count: 2, question_ids: [Q(1), Q(2)] }, null), [Q(1), Q(2)]);
  // two sets print different orders, so one list can't say which is which
  assert.strictEqual(setQuestionOrder({ set_count: 2, question_count: 2, question_ids: [Q(1), Q(2)] }, 0), null);
  // a question that wasn't from the bank leaves the list shorter than the paper
  assert.strictEqual(setQuestionOrder({ set_count: 1, question_count: 3, question_ids: [Q(1), Q(2)] }, 0), null);
  assert.strictEqual(setQuestionOrder(null, 0), null);
});

test("each answer is right, wrong, blank, double-marked or not counted", () => {
  assert.strictEqual(answerStatus(1, 1), "CORRECT");
  assert.strictEqual(answerStatus(2, 1), "WRONG");
  assert.strictEqual(answerStatus(null, 1), "BLANK");
  assert.strictEqual(answerStatus(-1, 1), "INVALID");
  assert.strictEqual(answerStatus(0, null), "UNCOUNTED");
});

test("a sheet review joins answers, key and bank, and chapters come weakest first", () => {
  const bank = new Map([
    [Q(1), bankInfo(Q(1), "c1", 1)],
    [Q(2), bankInfo(Q(2), "c1", 1)],
    [Q(3), bankInfo(Q(3), "c2", 2)],
  ]);
  const rows = reviewAnswers({ answers: [0, 1, null, 3], key: [0, 2, 1, null], order: [Q(1), Q(2), Q(3), null], bank });
  assert.deepStrictEqual(
    rows.map((r) => r.status),
    ["CORRECT", "WRONG", "BLANK", "UNCOUNTED"]
  );
  assert.strictEqual(rows[0].chapterName, "অধ্যায় 1");
  assert.deepStrictEqual(countAnswers(rows), { correct: 1, wrong: 1, blank: 1, invalid: 0 });
  const chapters = chapterBreakdown(rows);
  assert.deepStrictEqual(
    chapters.map((c) => [c.chapterId, c.correct, c.total, c.percent]),
    [
      ["c2", 0, 1, 0],
      ["c1", 1, 2, 50],
    ]
  );
  const merged = mergeChapterStats([chapters, [{ chapterId: "c2", chapterName: "অধ্যায় 2", chapterNo: 2, total: 3, correct: 3, percent: 100 }]]);
  assert.deepStrictEqual(
    merged.map((c) => [c.chapterId, c.correct, c.total]),
    [
      ["c1", 1, 2],
      ["c2", 3, 4],
    ]
  );
  assert.strictEqual(chapterBand(49), "weak");
  assert.strictEqual(chapterBand(80), "strong");
  assert.strictEqual(chapterBand(60), "ok");
});

test("batch figures leave absent students out and average the MCQ and CQ parts", () => {
  const s = examStats(
    [
      { attendance_status: "PRESENT", obtained_marks: "40", mcq_marks: 20, cq_marks: 20 },
      { attendance_status: "PRESENT", obtained_marks: 25, mcq_marks: 15, cq_marks: 10 },
      { attendance_status: "ABSENT", obtained_marks: null },
      { attendance_status: "PRESENT", obtained_marks: null },
    ],
    30
  );
  assert.deepStrictEqual(s, { present: 2, absent: 1, average: 32.5, highest: 40, lowest: 25, passed: 1, averageMcq: 17.5, averageCq: 15 });
});

test("questions are matched across sets through the bank, and the level comes only with enough answers", () => {
  // set ক prints Q1 then Q2, set খ prints Q2 then Q1
  const orders: Record<number, string[]> = { 0: [Q(1), Q(2)], 1: [Q(2), Q(1)] };
  const keys = [
    [0, 1],
    [1, 0],
  ];
  const scans = [
    { setIndex: 0, answers: [0, 1] },
    { setIndex: 1, answers: [1, 3] },
    { setIndex: 1, answers: [null, 0] },
  ];
  const stats = questionAnalysis({ scans, keys, orderFor: (s) => orders[s], bank: new Map() });
  assert.strictEqual(stats.length, 2);
  const q1 = stats.find((s) => s.questionId === Q(1))!;
  assert.deepStrictEqual([q1.no, q1.answered, q1.correct, q1.wrong, q1.blank], [1, 3, 2, 1, 0]);
  // options are shuffled per set, so counts across sets mean nothing
  assert.strictEqual(q1.optionCounts, null);
  const q2 = stats.find((s) => s.questionId === Q(2))!;
  assert.deepStrictEqual([q2.correct, q2.blank], [2, 1]);
  assert.strictEqual(q2.suggested, null, "three answers are too few to judge a level");

  assert.strictEqual(levelFromPercent(80, 10), "EASY");
  assert.strictEqual(levelFromPercent(50, 10), "MEDIUM");
  assert.strictEqual(levelFromPercent(39, 10), "HARD");
  assert.strictEqual(levelFromPercent(10, 9), null);
});

test("without the bank each set's numbers stand alone, and one set shows which wrong option drew most", () => {
  const scans = [
    { setIndex: 0, answers: [2] },
    { setIndex: 0, answers: [2] },
    { setIndex: 0, answers: [0] },
  ];
  const [q] = questionAnalysis({ scans, keys: [[0]], orderFor: () => null, bank: new Map() });
  assert.deepStrictEqual(q.optionCounts, [1, 0, 2, 0]);
  assert.strictEqual(q.topWrongOption, 2);
  assert.strictEqual(q.percent, 33);
});

test("the trend runs oldest first and skips absences", () => {
  const points = trendPoints([
    { examId: "b", name: "B", date: "2026-02-01", totalMarks: 50, obtained: 40, absent: false },
    { examId: "a", name: "A", date: "2026-01-01", totalMarks: 100, obtained: 50, absent: false },
    { examId: "c", name: "C", date: "2026-03-01", totalMarks: 50, obtained: null, absent: true },
  ]);
  assert.deepStrictEqual(
    points.map((p) => [p.examId, p.percent]),
    [
      ["a", 50],
      ["b", 80],
    ]
  );
  assert.strictEqual(trendDirection(points), "up");
  assert.strictEqual(trendDirection(points.slice(0, 1)), null);
  assert.strictEqual(bnMark(12.5), "১২.৫");
  assert.strictEqual(bnMark(null), "–");
});

const EXAM = "11111111-1111-4111-8111-111111111111";
const STUDENT = "33333333-3333-4333-8333-333333333333";
const OTHER = "44444444-4444-4444-8444-444444444444";
const BATCH = "22222222-2222-4222-8222-222222222222";

function seedExam(db: FakeDb) {
  db.seed("exams", [
    { id: EXAM, name: "সাপ্তাহিক ১", exam_type: "WEEKLY_EXAM", exam_date: "2026-12-10", status: "RESULT_PUBLISHED", total_marks: 50, pass_marks: 20, batch_id: BATCH, batches: { name: "HSC 27", code: "H27" } },
    { id: "draft", name: "খসড়া", exam_type: "CLASS_TEST", exam_date: "2026-12-12", status: "DRAFT", total_marks: 10, pass_marks: 4, batch_id: BATCH, batches: { name: "HSC 27", code: "H27" } },
  ]);
  db.seed("exam_results", [
    { exam_id: EXAM, student_id: STUDENT, attendance_status: "PRESENT", obtained_marks: 32, mcq_marks: 2, cq_marks: 30, grade: "A-", rank: 1, remarks: null },
    { exam_id: EXAM, student_id: OTHER, attendance_status: "PRESENT", obtained_marks: 18, mcq_marks: 1, cq_marks: 17, grade: "D", rank: 2, remarks: null },
  ]);
  db.seed("omr_exam_configs", [{ exam_id: EXAM, question_count: 3, set_count: 2, marks_per_question: 1, negative_marks: 0, answer_keys: [[0, 1, 2], [2, 0, 1]] }]);
  db.seed("question_set_papers", [{ exam_id: EXAM, set_count: 2, question_count: 3, question_ids: [Q(1), Q(2), Q(3)], set_question_ids: [[Q(1), Q(2), Q(3)], [Q(3), Q(1), Q(2)]] }]);
  db.seed("qb_questions", [
    { id: Q(1), chapter_id: "c1", question_text: "এক", explanation: "কারণ এক", difficulty: "EASY" },
    { id: Q(2), chapter_id: "c1", question_text: "দুই", explanation: "", difficulty: "MEDIUM" },
    { id: Q(3), chapter_id: "c2", question_text: "তিন", explanation: "", difficulty: "HARD" },
  ]);
  db.seed("qb_chapters", [
    { id: "c1", name: "ভেক্টর", chapter_no: 2 },
    { id: "c2", name: "গতিবিদ্যা", chapter_no: 3 },
  ]);
  db.seed("omr_scans", [
    // an older scan of the same student that was replaced
    { exam_id: EXAM, student_id: STUDENT, set_index: 1, answers: [0, 0, 0], status: "APPLIED", kind: "MCQ", scanned_at: "2026-12-10T09:00:00Z" },
    { exam_id: EXAM, student_id: STUDENT, set_index: 1, answers: [2, 1, null], status: "APPLIED", kind: "MCQ", scanned_at: "2026-12-10T10:00:00Z" },
    { exam_id: EXAM, student_id: OTHER, set_index: 0, answers: [0, 3, 2], status: "APPLIED", kind: "MCQ", scanned_at: "2026-12-10T10:05:00Z" },
    { exam_id: EXAM, student_id: OTHER, set_index: null, answers: [], status: "APPLIED", kind: "CQ", scanned_at: "2026-12-10T10:06:00Z" },
  ]);
  return db;
}

// Shifat's Tales also tests getStudentExamResults (its /student/results page). EduCentre shows a student's results in
// the portal (coaching_student_exam_history), so that part of src/lib/results/data.ts was not ported.

test("the teacher's question analysis adds up both sets per bank question and skips CQ scans", async () => {
  const db = seedExam(new FakeDb());
  const a = await getExamQuestionAnalysis(db as any, EXAM);
  assert.strictEqual(a.scannedStudents, 2);
  assert.ok(a.linkedToBank);
  const byId = new Map(a.questions.map((q) => [q.questionId, q]));
  // Q1: OTHER on set ক answered 0 (right), STUDENT on set খ answered 1 at number 2 (key 0, wrong)
  assert.deepStrictEqual([byId.get(Q(1))!.correct, byId.get(Q(1))!.wrong, byId.get(Q(1))!.no], [1, 1, 1]);
  // Q3: OTHER answered 2 at number 3 (right), STUDENT answered 2 at number 1 (key 2, right)
  assert.strictEqual(byId.get(Q(3))!.correct, 2);
  assert.strictEqual(byId.get(Q(3))!.info?.chapterName, "গতিবিদ্যা");
});

test("an exam with no pass mark has no pass count (not 0 passed)", () => {
  const s = examStats([{ attendance_status: "PRESENT", obtained_marks: 30, mcq_marks: null, cq_marks: null }], null);
  assert.strictEqual(s.passed, null);
});
