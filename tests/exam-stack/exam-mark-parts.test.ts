import test from "node:test";
import assert from "node:assert";
import { FakeDb } from "./helpers/fake-supabase";
import { eduResult, installScanRpc, seedEduExam, seedEduStudent } from "./helpers/edu";
import { partsProblem, splitFullMarks, sumParts, totalFromParts } from "../../src/lib/exams/mark-parts";
import { authenticateDevice, processScan, regradeExamScans, loadExamWithConfig, ScanContext } from "../../src/lib/omr/service";
import { generateDeviceToken, sha256Hex } from "../../src/lib/omr/tokens";
import { summarizeOmrScans, toResultRecord } from "../../src/lib/exams/omr-result-context";

const EXAM = "33333333-3333-4333-8333-333333333333";
const BATCH = "44444444-4444-4444-8444-444444444444";

test("MCQ and CQ parts add up to the total; no parts keeps the typed total", () => {
  assert.strictEqual(sumParts({ mcq: 24, cq: 15.5 }), 39.5);
  assert.strictEqual(sumParts({ mcq: 24, cq: null }), 24);
  assert.strictEqual(sumParts({ mcq: null, cq: 12 }), 12);
  assert.strictEqual(sumParts({ mcq: null, cq: null }), null);
  assert.strictEqual(totalFromParts({ mcq: null, cq: null }, 41), 41);
  assert.strictEqual(totalFromParts({ mcq: 0, cq: null }, 41), 0);
  assert.strictEqual(totalFromParts({ mcq: 10, cq: 20 }, 41), 30);
});

test("parts can't be negative or add up past the exam's total", () => {
  assert.strictEqual(partsProblem({ mcq: 30, cq: 20 }, 50), null);
  assert.match(partsProblem({ mcq: -1, cq: 20 }, 50)!, /MCQ/);
  assert.match(partsProblem({ mcq: 10, cq: -2 }, 50)!, /CQ/);
  assert.match(partsProblem({ mcq: 30, cq: 21 }, 50)!, /cannot exceed/);
});

test("the exam's total splits into the OMR sheet's MCQ marks and the rest as CQ", () => {
  assert.deepStrictEqual(splitFullMarks(50, { questionCount: 10, marksPerQuestion: 3 }), { mcq: 30, cq: 20 });
  assert.deepStrictEqual(splitFullMarks(30, { questionCount: 30, marksPerQuestion: 1 }), { mcq: 30, cq: 0 });
  // A sheet worth more than the exam: MCQ is capped at the total.
  assert.deepStrictEqual(splitFullMarks(25, { questionCount: 30, marksPerQuestion: 1 }), { mcq: 25, cq: 0 });
  assert.strictEqual(splitFullMarks(50, null), null);
});

// ---------------------------------------------------------------------------
// Scans fill only the MCQ part; CQ marks typed earlier stay.
// ---------------------------------------------------------------------------

const KEY = [0, 1, 2, 3, 0, 1, 2, 3, 0, 1];

function seed() {
  const db = new FakeDb();
  db.unique = {
    omr_exam_configs: [["exam_id"], ["sheet_code"]],
    omr_scans: [["device_id", "client_scan_id"]],
    exam_results: [["exam_id", "student_id"]],
  };
  installScanRpc(db);
  seedEduExam(db, { id: EXAM, batchId: BATCH, title: "Physics weekly", maxMarks: 50 });
  db.seed("omr_exam_configs", [
    {
      exam_id: EXAM,
      sheet_code: "ABC123",
      question_count: 10,
      set_count: 1,
      roll_digits: 3,
      marks_per_question: 3,
      negative_marks: 0,
      answer_keys: [KEY],
      scanning_open: true,
      layout_version: 1,
    },
  ]);
  seedEduStudent(db, { id: "stu-rahim", enrollmentId: "enr-rahim", batchId: BATCH, code: "4123", name: "Student rahim" });
  seedEduStudent(db, { id: "stu-karim", enrollmentId: "enr-karim", batchId: BATCH, code: "4456", name: "Student karim" });
  // The teacher already typed Rahim's CQ marks before the sheets were scanned.
  db.seed("exam_results", [eduResult(EXAM, "stu-rahim", { cq: 18, remarks: "Good handwriting" })]);
  return db;
}

async function device(db: FakeDb) {
  const token = generateDeviceToken();
  db.seed("omr_devices", [{ id: "dev-1", name: "Phone", token_hash: sha256Hex(token), revoked_at: null, last_seen_at: null }]);
  return (await authenticateDevice(db as any, `Bearer ${token}`))!;
}

test("a scan writes the MCQ part, keeps the typed CQ part, and the total is their sum", async () => {
  const db = seed();
  const ctx = new ScanContext(db as any);
  const dev = await device(db);
  const scan = (id: string, roll: string, answers: (number | null)[], at = "2026-12-13T07:00:00Z") =>
    processScan(ctx, dev, { clientScanId: id, examId: EXAM, roll, setIndex: 0, answers, reviewedCount: 0, scannedAt: at });

  // Rahim: 9 right, 1 blank → MCQ 27; CQ 18 stays → 45.
  const rahimAnswers = [...KEY] as (number | null)[];
  rahimAnswers[9] = null;
  const rahim = await scan("scan-rahim-1", "123", rahimAnswers);
  assert.strictEqual(rahim.status, "APPLIED");
  // Karim has no CQ yet: all right → MCQ 30, total 30.
  const karim = await scan("scan-karim-1", "456", [...KEY]);
  assert.strictEqual(karim.status, "APPLIED");

  const by = (id: string) => db.rows("exam_results").find((r) => r.student_id === id)!;
  assert.strictEqual(by("stu-rahim").mcq_marks, 27);
  assert.strictEqual(by("stu-rahim").cq_marks, 18);
  assert.strictEqual(by("stu-rahim").marks, 45);
  assert.strictEqual(by("stu-rahim").remarks, "Good handwriting");
  assert.strictEqual(by("stu-karim").mcq_marks, 30);
  assert.strictEqual(by("stu-karim").cq_marks ?? null, null);
  assert.strictEqual(by("stu-karim").marks, 30);

  // A rescan of Rahim's sheet replaces the MCQ part only; CQ still stays.
  const rescan = await scan("scan-rahim-2", "123", [...KEY], "2026-12-13T08:00:00Z");
  assert.strictEqual(rescan.status, "APPLIED");
  assert.strictEqual(by("stu-rahim").mcq_marks, 30);
  assert.strictEqual(by("stu-rahim").cq_marks, 18);
  assert.strictEqual(by("stu-rahim").marks, 48);
  const first = db.rows("omr_scans").find((s) => s.client_scan_id === "scan-rahim-1")!;
  assert.strictEqual(first.status, "HELD");
  assert.strictEqual(first.status_reason, "REPLACED_BY_NEWER_SCAN");

  // An unknown roll reaches nobody's result.
  const stray = await scan("scan-stray-1", "999", [...KEY]);
  assert.strictEqual(stray.status, "UNMATCHED");
  assert.strictEqual(stray.reason, "NO_STUDENT");
  assert.strictEqual(db.rows("exam_results").length, 2);
});

test("a scan that would take MCQ + CQ past the total is held, and the result is left alone", async () => {
  const db = seed();
  // CQ typed as 25, but the exam is 50 and the sheet is worth 30.
  db.rows("exam_results")[0].cq_marks = 25;
  db.rows("exam_results")[0].marks = 25;
  const ctx = new ScanContext(db as any);
  const dev = await device(db);
  const out = await processScan(ctx, dev, {
    clientScanId: "scan-rahim-1",
    examId: EXAM,
    roll: "123",
    setIndex: 0,
    answers: [...KEY],
    reviewedCount: 0,
    scannedAt: "2026-12-13T07:00:00Z",
  });
  assert.strictEqual(out.status, "HELD");
  assert.strictEqual(out.reason, "OVER_TOTAL");
  const rahim = db.rows("exam_results")[0];
  assert.strictEqual(rahim.mcq_marks, null);
  assert.strictEqual(rahim.marks, 25);
  assert.strictEqual(db.rows("omr_scans")[0].status_reason, "OVER_TOTAL");

  // Once the CQ mark is corrected, re-marking the exam's scans applies it.
  rahim.cq_marks = 20;
  const exam = await loadExamWithConfig(db as any, EXAM);
  const rewritten = await regradeExamScans(db as any, exam!);
  assert.strictEqual(rewritten, 1);
  assert.strictEqual(rahim.mcq_marks, 30);
  assert.strictEqual(rahim.marks, 50);
  assert.strictEqual(db.rows("omr_scans")[0].status, "APPLIED");
});

test("the results sheet is told about unknown rolls, held scans and students scanned twice", () => {
  const ctx = summarizeOmrScans(50, { question_count: "10", marks_per_question: "3.00" }, [
    { student_id: "a", status: "APPLIED", status_reason: null },
    { student_id: "a", status: "HELD", status_reason: "REPLACED_BY_NEWER_SCAN" },
    { student_id: "b", status: "APPLIED", status_reason: null },
    { student_id: null, status: "UNMATCHED", status_reason: "NO_STUDENT" },
    { student_id: "c", status: "HELD", status_reason: "OVER_TOTAL" },
  ]);
  assert.deepStrictEqual(ctx.partFullMarks, { mcq: 30, cq: 20 });
  assert.deepStrictEqual(ctx.omrStudentIds, ["a", "b"]);
  assert.strictEqual(ctx.scanIssueCount, 2);
  assert.strictEqual(ctx.duplicateStudentCount, 1);
  assert.strictEqual(summarizeOmrScans(50, null, []).partFullMarks, null);

  const row = toResultRecord({ student_id: "a", enrollment_id: "e", attendance_status: "PRESENT", obtained_marks: "45.00", mcq_marks: "27.00", cq_marks: null, remarks: null });
  assert.deepStrictEqual(row, { studentId: "a", enrollmentId: "e", attendanceStatus: "PRESENT", obtainedMarks: 45, mcqMarks: 27, cqMarks: null, remarks: "" });
});
