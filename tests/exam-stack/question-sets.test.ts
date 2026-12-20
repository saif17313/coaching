import test from "node:test";
import assert from "node:assert";
import { FakeDb } from "./helpers/fake-supabase";
import { installScanRpc, seedEduExam, seedEduStudent } from "./helpers/edu";
import { loadXsExam } from "../../src/lib/edu/exams";
import {
  isPaperKeyFor,
  lettersToOmrKey,
  linkPaperSchema,
  omrConfigFromPaper,
  paperKey,
  type LinkPaperInput,
} from "../../src/lib/question-sets/link";
import { resultsCsv } from "../../src/lib/question-sets/results";
import { blankAnswerKeys, unlinkBlocker } from "../../src/lib/question-sets/unlink";
import { omrConfigSchema } from "../../src/lib/omr/validation";
import { saveExamOmrConfig } from "../../src/lib/omr/config";
import { authenticateDevice, processScan, ScanContext } from "../../src/lib/omr/service";
import { buildSheetLayout, sheetConfigForExam } from "../../src/lib/omr/sheet-layout";
import { generateDeviceToken, sha256Hex } from "../../src/lib/omr/tokens";

const EXAM = "11111111-1111-4111-8111-111111111111";
const BATCH = "22222222-2222-4222-8222-222222222222";

test("ক খ গ ঘ become the OMR bridge's 0-3, a question with no answer is not counted", () => {
  assert.deepStrictEqual(lettersToOmrKey(["ক", "খ", "গ", "ঘ", ""]), [0, 1, 2, 3, null]);
});

test("a generated paper turns into valid OMR settings with scanning open", () => {
  const v = linkPaperSchema.parse({
    examId: EXAM,
    title: "সাপ্তাহিক পরীক্ষা",
    answerKeys: [
      ["ক", "খ", ""],
      ["গ", "ঘ", "ক"],
    ],
    rollDigits: 3,
    marksPerQuestion: 1,
    negativeMarks: 0.25,
  });
  const cfg = omrConfigFromPaper(v);
  assert.deepStrictEqual(cfg, {
    questionCount: 3,
    setCount: 2,
    rollDigits: 3,
    marksPerQuestion: 1,
    negativeMarks: 0.25,
    answerKeys: [
      [0, 1, null],
      [2, 3, 0],
    ],
    scanningOpen: true,
  });
  assert.ok(omrConfigSchema.safeParse(cfg).success);
});

test("a paper is refused when its sets differ in length, nothing is answered, or the roll width is odd", () => {
  const base = { examId: EXAM, title: "x", rollDigits: 3, marksPerQuestion: 1, negativeMarks: 0 };
  assert.strictEqual(linkPaperSchema.safeParse({ ...base, answerKeys: [["ক", "খ"], ["ক"]] }).success, false);
  assert.strictEqual(linkPaperSchema.safeParse({ ...base, answerKeys: [["", ""]] }).success, false);
  assert.strictEqual(linkPaperSchema.safeParse({ ...base, answerKeys: [["ক"]], rollDigits: 6 }).success, true);
  assert.strictEqual(linkPaperSchema.safeParse({ ...base, answerKeys: [["ক"]], rollDigits: 7 }).success, false);
  assert.strictEqual(linkPaperSchema.safeParse({ ...base, answerKeys: [["A"]] }).success, false);
  assert.strictEqual(linkPaperSchema.safeParse({ ...base, answerKeys: [["ক"], ["খ"], ["গ"], ["ঘ"], ["ক"]] }).success, false);
  assert.strictEqual(linkPaperSchema.safeParse({ ...base, examId: "nope", answerKeys: [["ক"]] }).success, false);
});

test("a paper's PDF key belongs to its own exam only", () => {
  const key = paperKey(EXAM, 1765432100000);
  assert.strictEqual(key, `question-sets/${EXAM}/paper-1765432100000.pdf`);
  assert.ok(isPaperKeyFor(EXAM, key));
  assert.ok(!isPaperKeyFor("33333333-3333-4333-8333-333333333333", key));
  assert.ok(!isPaperKeyFor(EXAM, `question-sets/${EXAM}/../other.pdf`));
  assert.ok(!isPaperKeyFor(EXAM, `materials/${EXAM}/paper-1765432100000.pdf`));
});

test("the results sheet keeps Bangla, quotes commas and neutralises formulas", () => {
  const csv = resultsCsv({
    setCount: 2,
    totalMarks: 30,
    students: [
      { roll: "123", name: "রহিম, করিম", studentCode: "ST-2026-000123", setIndex: 1, correct: 7, wrong: 2, blank: 1, obtained: 21, grade: "A", scannedAt: "2026-12-11T06:00:00Z" },
      { roll: "456", name: "=HYPERLINK()", studentCode: "ST-2026-000456", setIndex: null, correct: null, wrong: null, blank: null, obtained: null, grade: null, scannedAt: null },
    ],
  });
  assert.ok(csv.startsWith("﻿রোল,নাম,আইডি,সেট"));
  const lines = csv.trim().split("\r\n");
  assert.strictEqual(lines.length, 3);
  assert.ok(lines[1].startsWith('123,"রহিম, করিম",ST-2026-000123,খ,7,2,1,21,30,A,'));
  assert.ok(lines[2].startsWith("456,'=HYPERLINK(),ST-2026-000456,,,,,,,,"));
});

// ---------------------------------------------------------------------------
// The whole way: a paper made on the site → OMR settings → the app's scans →
// the right student's marks in exam_results.
// ---------------------------------------------------------------------------

function seedCenter() {
  const db = new FakeDb();
  db.unique = {
    omr_exam_configs: [["exam_id"], ["sheet_code"]],
    omr_scans: [["device_id", "client_scan_id"]],
    exam_results: [["exam_id", "student_id"]],
  };
  installScanRpc(db);
  seedEduExam(db, { id: EXAM, batchId: BATCH, title: "Weekly MCQ 1", maxMarks: 30 });
  const student = (n: string, code: string, status = "active") =>
    seedEduStudent(db, { id: `stu-${n}`, enrollmentId: `enr-${n}`, batchId: BATCH, code, name: `Student ${n}`, status });
  student("rahim", "4123");
  student("karim", "4456");
  student("salma", "4789");
  // left the batch: a scan with this roll must not reach anyone
  student("gone", "4321", "cancelled");
  return db;
}

// Ten questions in two sets, as the generator makes them: set খ is set ক shuffled.
const SET_KA = ["ক", "খ", "গ", "ঘ", "ক", "খ", "গ", "ঘ", "ক", "খ"] as const;
const ORDER_KHA = [3, 0, 7, 1, 9, 2, 5, 4, 8, 6];
const SET_KHA = ORDER_KHA.map((i) => SET_KA[i]);

const paper = (overrides: Partial<LinkPaperInput> = {}): LinkPaperInput => ({
  examId: EXAM,
  title: "সাপ্তাহিক পরীক্ষা ১",
  subject: "পদার্থবিজ্ঞান",
  className: "দশম",
  answerKeys: [[...SET_KA], [...SET_KHA]],
  rollDigits: 3,
  marksPerQuestion: 3,
  negativeMarks: 0,
  ...overrides,
});

async function link(db: FakeDb, input: LinkPaperInput) {
  const v = linkPaperSchema.parse(input);
  const cfg = omrConfigSchema.parse(omrConfigFromPaper(v));
  return saveExamOmrConfig(db as any, v.examId, cfg);
}

async function pairDevice(db: FakeDb) {
  const token = generateDeviceToken();
  db.seed("omr_devices", [{ id: "dev-1", name: "Phone", token_hash: sha256Hex(token), revoked_at: null, last_seen_at: null }]);
  const device = await authenticateDevice(db as any, `Bearer ${token}`);
  assert.ok(device, "the paired phone is recognised by its token");
  return device!;
}

const toOmr = (letters: readonly string[]) => lettersToOmrKey(letters) as (number | null)[];

test("end to end: paper → OMR settings → scans → each student's marks", async () => {
  const db = seedCenter();

  // 1. The teacher joins the paper to the exam.
  const saved = await link(db, paper());
  assert.ok(saved.ok, saved.ok ? "" : saved.message);
  const cfgRow = db.rows("omr_exam_configs")[0];
  assert.strictEqual(cfgRow.exam_id, EXAM);
  assert.strictEqual(cfgRow.question_count, 10);
  assert.strictEqual(cfgRow.set_count, 2);
  assert.strictEqual(cfgRow.roll_digits, 3);
  assert.strictEqual(cfgRow.scanning_open, true);
  assert.deepStrictEqual(cfgRow.answer_keys, [toOmr(SET_KA), toOmr(SET_KHA)]);
  assert.match(cfgRow.sheet_code, /^[A-Z0-9]{6}$/);

  // 2. The OMR sheet printed for this exam has 3 roll digits and set bubbles ক খ.
  const layout = buildSheetLayout(sheetConfigForExam({ questionCount: 10, rollDigits: 3, setCount: 2 }));
  assert.strictEqual(layout.groups.filter((g: any) => g.kind === "roll").length, 3);
  const setGroup: any = layout.groups.find((g: any) => g.kind === "setCode");
  assert.deepStrictEqual(setGroup.bubbles.map((b: any) => b.label), ["ক", "খ"]);
  assert.strictEqual(layout.groups.filter((g: any) => g.kind === "question").length, 10);

  // 3. The phone sends the scanned sheets.
  const device = await pairDevice(db);
  const ctx = new ScanContext(db as any);
  const scan = (id: string, roll: string, setIndex: number, answers: (number | null)[], at = "2026-12-11T07:00:00Z") =>
    processScan(ctx, device, { clientScanId: id, examId: EXAM, roll, setIndex, answers, reviewedCount: 0, scannedAt: at });

  // Karim (roll 456) wrote set খ: 8 right, 1 wrong, 1 blank → 24 of 30.
  const karimAnswers = toOmr(SET_KHA);
  karimAnswers[2] = (karimAnswers[2]! + 1) % 4;
  karimAnswers[5] = null;
  const karim = await scan("scan-karim-1", "456", 1, karimAnswers);
  assert.strictEqual(karim.ok, true);
  assert.strictEqual((karim as any).status, "APPLIED");
  assert.strictEqual((karim as any).studentName, "Student karim");
  assert.strictEqual((karim as any).score, 24);

  // Rahim (roll 123) wrote set ক, all right → 30.
  const rahim = await scan("scan-rahim-1", "123", 0, toOmr(SET_KA));
  assert.strictEqual((rahim as any).status, "APPLIED");
  assert.strictEqual((rahim as any).score, 30);

  // Marking set ক answers while bubbling set খ is graded against খ (the sheet's set code decides).
  const salma = await scan("scan-salma-1", "789", 1, toOmr(SET_KA));
  assert.strictEqual((salma as any).status, "APPLIED");
  const salmaRight = SET_KA.filter((a, i) => a === SET_KHA[i]).length;
  assert.strictEqual((salma as any).score, salmaRight * 3);

  // A roll nobody active has stays out of the results.
  const stray = await scan("scan-stray-1", "321", 0, toOmr(SET_KA));
  assert.strictEqual((stray as any).status, "UNMATCHED");
  assert.strictEqual((stray as any).reason, "NO_STUDENT");

  // Sending the same scan again changes nothing.
  const again = await scan("scan-karim-1", "456", 1, karimAnswers);
  assert.strictEqual((again as any).scanId, (karim as any).scanId);

  // 4. The marks are in exam_results, one row per student, on the right student.
  const results = db.rows("exam_results");
  assert.strictEqual(results.length, 3);
  const by = (id: string) => results.find((r) => r.student_id === id)!;
  assert.strictEqual(by("stu-karim").marks, 24);
  assert.strictEqual(db.rows("omr_scans").find((s) => s.id === (karim as any).scanId)!.enrollment_id, "enr-karim");
  assert.strictEqual(by("stu-rahim").marks, 30);
  assert.strictEqual(by("stu-salma").marks, salmaRight * 3);
  assert.ok(!results.some((r) => r.student_id === "stu-gone"));
  assert.strictEqual((await loadXsExam(db as any, EXAM))!.status, "RESULT_DRAFT", "EduCentre derives the result-draft state from the draft rows");

  // 5. The teacher finds a wrong answer in set খ question 3 and links the corrected paper:
  //    stored scans are graded again and Karim's mark follows.
  const fixed = [...SET_KHA];
  fixed[2] = ["ক", "খ", "গ", "ঘ"][karimAnswers[2]!] as any;
  const relinked = await link(db, paper({ answerKeys: [[...SET_KA], fixed] }));
  assert.ok(relinked.ok);
  assert.strictEqual(relinked.ok && relinked.regraded, 3);
  assert.strictEqual(by("stu-karim").marks, 27);

  // 6. Once scans exist, the sheet itself (questions, sets, roll width) can't change.
  const changed = await link(db, paper({ rollDigits: 4 }));
  assert.strictEqual(changed.ok, false);
});

test("a paper worth more than the exam's total is refused before anything is saved", async () => {
  const db = seedCenter();
  const r = await link(db, paper({ marksPerQuestion: 5 }));
  assert.strictEqual(r.ok, false);
  assert.match(!r.ok ? r.message : "", /more than the exam's total/);
  assert.strictEqual(db.rows("omr_exam_configs").length, 0);
});

test("a scan from a student who bubbled 4-digit roll on a 3-digit exam is refused, not guessed", async () => {
  const db = seedCenter();
  await link(db, paper());
  const device = await pairDevice(db);
  const ctx = new ScanContext(db as any);
  const r = await processScan(ctx, device, {
    clientScanId: "scan-wide-1",
    examId: EXAM,
    roll: "0456",
    setIndex: 1,
    answers: toOmr(SET_KHA),
    reviewedCount: 0,
    scannedAt: "2026-12-11T07:00:00Z",
  });
  assert.strictEqual(r.ok, false);
  assert.strictEqual(db.rows("exam_results").length, 0);
});

test("a paper is matched to an exam by subject and class, and a clash is named", async () => {
  const { matchPaperToExam } = await import("../../src/lib/question-sets/exam-match");
  const physics = { subject: "পদার্থবিজ্ঞান ১ম পত্র", className: "HSC" };
  const chem = matchPaperToExam(physics, { name: "Chemical Changes Part-01", subjectName: null, batchName: "HSC 2027" });
  assert.deepStrictEqual(chem.subject, { paper: "পদার্থবিজ্ঞান", exam: "রসায়ন" });
  assert.strictEqual(chem.className, null);
  assert.strictEqual(chem.agrees, false);

  const ok = matchPaperToExam(physics, { name: "Vector CT", subjectName: "Physics", batchName: "HSC 2027" });
  assert.strictEqual(ok.subject, null);
  assert.strictEqual(ok.agrees, true);

  // higher math is not plain math, and a name with no known subject claims nothing
  const hm = matchPaperToExam({ subject: "উচ্চতর গণিত", className: "" }, { name: "সাধারণ গণিত মডেল টেস্ট", subjectName: null, batchName: "" });
  assert.deepStrictEqual(hm.subject, { paper: "উচ্চতর গণিত", exam: "গণিত" });
  const none = matchPaperToExam(physics, { name: "Weekly test 3", subjectName: null, batchName: "Batch A" });
  assert.strictEqual(none.subject, null);
  assert.strictEqual(none.agrees, false);

  const cls = matchPaperToExam({ subject: "রসায়ন", className: "SSC" }, { name: "Chemistry", subjectName: null, batchName: "HSC 2026" });
  assert.deepStrictEqual(cls.className, { paper: "এসএসসি", exam: "এইচএসসি" });
  // "ict" inside another word is not ICT
  assert.strictEqual(matchPaperToExam({ subject: "ICT", className: "" }, { name: "dictation", subjectName: null, batchName: "" }).subject, null);
});

test("taking a paper off an exam clears its answer keys and waits while scans used them", () => {
  const keys = blankAnswerKeys(2, 3);
  assert.deepStrictEqual(keys, [[null, null, null], [null, null, null]]);
  // the cleared keys still pass the OMR settings check, so the setup page can open them
  const parsed = omrConfigSchema.safeParse({
    questionCount: 3,
    setCount: 2,
    rollDigits: 4,
    marksPerQuestion: 1,
    negativeMarks: 0,
    answerKeys: keys,
    scanningOpen: false,
  });
  assert.ok(parsed.success, JSON.stringify(parsed.error?.issues));
  assert.strictEqual(unlinkBlocker(0), null);
  assert.match(unlinkBlocker(2) ?? "", /2টা MCQ স্ক্যান/);
});
