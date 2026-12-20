import test from "node:test";
import assert from "node:assert";
import { FakeDb } from "./helpers/fake-supabase";
import { eduResult, installScanRpc, seedEduExam, seedEduStudent } from "./helpers/edu";
import { CODE_STRIP_CELLS, crc6, decodeStrip, stripBits } from "../../src/lib/omr/code-strip";
import {
  buildCqStripLayout,
  cqCutLines,
  cqStripScanLayout,
  cqStripY,
  marksFromPlaces,
  CQ_BUBBLE_RADIUS,
  CQ_PAGE_H,
  CQ_STRIP_H,
  CQ_STRIP_W,
  CQ_STRIPS_PER_PAGE,
} from "../../src/lib/omr/cq-strip-layout";
import { cqScanItemSchema, cqConfigSchema } from "../../src/lib/omr/validation";
import { authenticateDevice } from "../../src/lib/omr/service";
import { CqScanContext, cqFullMarksOf, processCqScan, saveExamCqConfig } from "../../src/lib/omr/cq-service";
import { generateDeviceToken, sha256Hex } from "../../src/lib/omr/tokens";
import { summarizeOmrScans } from "../../src/lib/exams/omr-result-context";

const EXAM = "55555555-5555-4555-8555-555555555555";
const BATCH = "66666666-6666-4666-8666-666666666666";
const CODE = 482913;

// ---------------------------------------------------------------------------
// Code strip: the same 32 cells as the question paper strip the app reads.
// ---------------------------------------------------------------------------

test("the strip code uses the app's 32-cell CRC-6 strip", () => {
  // Test vector from the scanner app (lib/core/paper/code_strip.dart).
  assert.strictEqual(stripBits(101, 1).join(""), "10000000000000011001010110000101");
  const bits = stripBits(CODE);
  assert.strictEqual(bits.length, CODE_STRIP_CELLS);
  assert.deepStrictEqual(decodeStrip(bits), { code: CODE, setIndex: 0 });
  // One cell read wrong is caught by the check bits.
  const flipped = [...bits];
  flipped[10] = flipped[10] ? 0 : 1;
  assert.strictEqual(decodeStrip(flipped), null);
  assert.strictEqual(decodeStrip(bits.slice(0, 31)), null);
  assert.strictEqual(crc6([]), 0);
  assert.throws(() => stripBits(0));
});

// ---------------------------------------------------------------------------
// Layout
// ---------------------------------------------------------------------------

function bubbles(l: ReturnType<typeof buildCqStripLayout>) {
  return l.groups.flatMap((g) => g.bubbles.map((b) => ({ ...b, kind: g.kind, index: g.index })));
}

test("a strip has one bubble row per roll digit, three marks rows and a half bubble", () => {
  for (const digits of [3, 4, 5, 6]) {
    const l = buildCqStripLayout({ rollDigits: digits, stripCode: CODE, cqFullMarks: 20 });
    const roll = l.groups.filter((g) => g.kind === "roll");
    assert.strictEqual(roll.length, digits);
    roll.forEach((g) => assert.strictEqual(g.bubbles.length, 10));
    const marks = l.groups.filter((g) => g.kind === "marks");
    assert.strictEqual(marks.length, 3);
    marks.forEach((g) => assert.strictEqual(g.bubbles.length, 10));
    const half = l.groups.filter((g) => g.kind === "half");
    assert.strictEqual(half.length, 1);
    assert.strictEqual(half[0].bubbles.length, 1);
    assert.strictEqual(l.codeCells.length, CODE_STRIP_CELLS);
    assert.deepStrictEqual(l.codeCells.map((c) => (c.filled ? 1 : 0)), stripBits(CODE));
  }
});

test("bubbles stay inside the strip, clear of the corner squares, and never touch", () => {
  const l = buildCqStripLayout({ rollDigits: 6, stripCode: CODE, cqFullMarks: 100 });
  const all = bubbles(l);
  for (const b of all) {
    assert.ok(b.center.x - CQ_BUBBLE_RADIUS > 0 && b.center.x + CQ_BUBBLE_RADIUS < CQ_STRIP_W, `x ${b.center.x}`);
    assert.ok(b.center.y - CQ_BUBBLE_RADIUS > 0 && b.center.y + CQ_BUBBLE_RADIUS < CQ_STRIP_H, `y ${b.center.y}`);
    for (const m of l.markers) {
      const inside =
        b.center.x + CQ_BUBBLE_RADIUS > m.x &&
        b.center.x - CQ_BUBBLE_RADIUS < m.x + m.w &&
        b.center.y + CQ_BUBBLE_RADIUS > m.y &&
        b.center.y - CQ_BUBBLE_RADIUS < m.y + m.h;
      assert.ok(!inside, "bubble overlaps a corner square");
    }
  }
  for (let i = 0; i < all.length; i++) {
    for (let j = i + 1; j < all.length; j++) {
      const d = Math.hypot(all[i].center.x - all[j].center.x, all[i].center.y - all[j].center.y);
      assert.ok(d >= 2 * CQ_BUBBLE_RADIUS + 0.5, `bubbles too close: ${all[i].kind}${all[i].index} / ${all[j].kind}${all[j].index}`);
    }
  }
});

test("four strips fit on an A4 page with cut lines between them", () => {
  assert.strictEqual(CQ_STRIPS_PER_PAGE, 4);
  const last = cqStripY(CQ_STRIPS_PER_PAGE - 1) + CQ_STRIP_H;
  assert.ok(cqStripY(0) > 5 && last < CQ_PAGE_H - 5);
  // A cut line above each strip and one below the last.
  const cuts = cqCutLines();
  assert.strictEqual(cuts.length, CQ_STRIPS_PER_PAGE + 1);
  for (let k = 0; k < CQ_STRIPS_PER_PAGE; k++) {
    assert.ok(cuts[k] < cqStripY(k) && cuts[k + 1] > cqStripY(k) + CQ_STRIP_H);
  }
});

test("the layout sent to the app gives the marker centres and every bubble", () => {
  const scan = cqStripScanLayout(buildCqStripLayout({ rollDigits: 4, stripCode: CODE }));
  assert.strictEqual(scan.v, 1);
  assert.deepStrictEqual(scan.size, [CQ_STRIP_W, CQ_STRIP_H]);
  assert.strictEqual(scan.markers.length, 4);
  assert.strictEqual(scan.roll.length, 4);
  assert.strictEqual(scan.marks.length, 3);
  assert.strictEqual(scan.strip.cells, CODE_STRIP_CELLS);
  assert.strictEqual(scan.half.length, 2);
  // Small enough to send with every exam.
  assert.ok(JSON.stringify(scan).length < 3000);
});

test("marks bubbles read as hundreds, tens, units and a half", () => {
  assert.strictEqual(marksFromPlaces(null, 1, 2, true), 12.5);
  assert.strictEqual(marksFromPlaces(null, null, 7, false), 7);
  assert.strictEqual(marksFromPlaces(1, 0, 0, false), 100);
  assert.strictEqual(marksFromPlaces(null, null, null, true), 0.5);
  assert.strictEqual(marksFromPlaces(null, null, null, false), null);
});

test("strip scans from the app are validated", () => {
  const ok = {
    clientScanId: "strip-0001",
    examId: EXAM,
    roll: "123",
    marks: 12.5,
    scannedAt: "2026-12-13T07:00:00Z",
  };
  assert.ok(cqScanItemSchema.safeParse(ok).success);
  assert.ok(cqScanItemSchema.safeParse({ ...ok, stripCode: CODE }).success);
  assert.ok(!cqScanItemSchema.safeParse({ ...ok, marks: 12.3 }).success);
  assert.ok(!cqScanItemSchema.safeParse({ ...ok, marks: -1 }).success);
  assert.ok(!cqScanItemSchema.safeParse({ ...ok, marks: 1000 }).success);
  assert.ok(!cqScanItemSchema.safeParse({ ...ok, roll: "12a" }).success);
  assert.ok(!cqConfigSchema.safeParse({ rollDigits: 7, scanningOpen: true }).success);
});

test("CQ full marks are the exam total less the OMR sheet's MCQ marks", () => {
  assert.strictEqual(cqFullMarksOf(50, { question_count: 10, marks_per_question: 3 }), 20);
  assert.strictEqual(cqFullMarksOf(50, null), 50);
});

// ---------------------------------------------------------------------------
// Scans fill only the CQ part; MCQ from the OMR sheet stays.
// ---------------------------------------------------------------------------

function seed() {
  const db = new FakeDb();
  db.unique = {
    omr_cq_configs: [["exam_id"], ["strip_code"]],
    omr_scans: [["device_id", "client_scan_id"]],
    exam_results: [["exam_id", "student_id"]],
  };
  installScanRpc(db);
  seedEduExam(db, { id: EXAM, batchId: BATCH, title: "Physics weekly", maxMarks: 50 });
  db.seed("omr_exam_configs", [{ exam_id: EXAM, question_count: 10, marks_per_question: 3 }]);
  db.seed("omr_cq_configs", [{ exam_id: EXAM, strip_code: CODE, roll_digits: 3, scanning_open: true, layout_version: 1 }]);
  // EduCentre Student IDs; the roll is their last 3 digits.
  seedEduStudent(db, { id: "stu-rahim", enrollmentId: "enr-rahim", batchId: BATCH, code: "4123", name: "Student rahim" });
  seedEduStudent(db, { id: "stu-karim", enrollmentId: "enr-karim", batchId: BATCH, code: "4456", name: "Student karim" });
  // Rahim's OMR sheet was already scanned: MCQ 27.
  db.seed("exam_results", [eduResult(EXAM, "stu-rahim", { mcq: 27, remarks: "Good handwriting" })]);
  return db;
}

async function device(db: FakeDb) {
  const token = generateDeviceToken();
  db.seed("omr_devices", [{ id: "dev-1", name: "Phone", token_hash: sha256Hex(token), revoked_at: null, last_seen_at: null }]);
  return (await authenticateDevice(db as any, `Bearer ${token}`))!;
}

test("a strip writes the CQ part, keeps the MCQ part, and the total is their sum", async () => {
  const db = seed();
  const ctx = new CqScanContext(db as any);
  const dev = await device(db);
  const strip = (id: string, roll: string, marks: number, at = "2026-12-13T07:00:00Z", extra: object = {}) =>
    processCqScan(ctx, dev, { clientScanId: id, examId: EXAM, roll, marks, scannedAt: at, ...extra });
  const by = (id: string) => db.rows("exam_results").find((r) => r.student_id === id)!;

  const rahim = await strip("strip-rahim-1", "123", 15.5, undefined, { stripCode: CODE });
  assert.strictEqual(rahim.status, "APPLIED");
  assert.strictEqual(by("stu-rahim").cq_marks, 15.5);
  assert.strictEqual(by("stu-rahim").mcq_marks, 27);
  assert.strictEqual(by("stu-rahim").marks, 42.5);
  assert.strictEqual(by("stu-rahim").remarks, "Good handwriting");
  const row = db.rows("omr_scans").find((s) => s.client_scan_id === "strip-rahim-1")!;
  assert.strictEqual(row.kind, "CQ");
  assert.strictEqual(row.score, 15.5);
  assert.deepStrictEqual(row.answers, []);

  // Karim has no result yet: CQ only.
  const karim = await strip("strip-karim-1", "456", 12);
  assert.strictEqual(karim.status, "APPLIED");
  assert.strictEqual(by("stu-karim").cq_marks, 12);
  assert.strictEqual(by("stu-karim").marks, 12);

  // Sending the same strip again changes nothing.
  const again = await strip("strip-karim-1", "456", 19);
  assert.strictEqual(again.status, "APPLIED");
  assert.strictEqual(by("stu-karim").cq_marks, 12);

  // A rescan replaces the earlier strip.
  const rescan = await strip("strip-rahim-2", "123", 18, "2026-12-13T08:00:00Z");
  assert.strictEqual(rescan.status, "APPLIED");
  assert.strictEqual(by("stu-rahim").cq_marks, 18);
  assert.strictEqual(by("stu-rahim").marks, 45);
  const first = db.rows("omr_scans").find((s) => s.client_scan_id === "strip-rahim-1")!;
  assert.strictEqual(first.status, "HELD");
  assert.strictEqual(first.status_reason, "REPLACED_BY_NEWER_SCAN");

  // An older strip that arrives late doesn't overwrite the newer one.
  const late = await strip("strip-rahim-0", "123", 5, "2026-12-13T06:00:00Z");
  assert.strictEqual(late.status, "HELD");
  assert.strictEqual(late.reason, "NEWER_SCAN_EXISTS");
  assert.strictEqual(by("stu-rahim").cq_marks, 18);

  // More than the CQ full marks (20) is held.
  const over = await strip("strip-karim-2", "456", 21, "2026-12-13T09:00:00Z");
  assert.strictEqual(over.status, "HELD");
  assert.strictEqual(over.reason, "OVER_CQ_FULL");
  assert.strictEqual(by("stu-karim").cq_marks, 12);

  // Unknown roll, or a strip of another exam.
  const stray = await strip("strip-stray-1", "999", 10);
  assert.strictEqual(stray.status, "UNMATCHED");
  const wrong = await strip("strip-wrong-1", "123", 10, undefined, { stripCode: CODE + 1 });
  assert.strictEqual(wrong.ok, false);
  assert.strictEqual(wrong.error, "INVALID");
});

test("CQ + MCQ past the exam total is held and the result is left alone", async () => {
  const db = seed();
  db.rows("exam_results")[0].mcq_marks = 35; // typed by hand above the sheet's 30
  db.rows("exam_results")[0].marks = 35;
  const ctx = new CqScanContext(db as any);
  const dev = await device(db);
  const out = await processCqScan(ctx, dev, {
    clientScanId: "strip-rahim-1",
    examId: EXAM,
    roll: "123",
    marks: 18,
    scannedAt: "2026-12-13T07:00:00Z",
  });
  assert.strictEqual(out.status, "HELD");
  assert.strictEqual(out.reason, "OVER_TOTAL");
  assert.strictEqual(db.rows("exam_results")[0].cq_marks, null);
});

test("closed scanning refuses strips without storing them", async () => {
  const db = seed();
  db.rows("omr_cq_configs")[0].scanning_open = false;
  const ctx = new CqScanContext(db as any);
  const dev = await device(db);
  const out = await processCqScan(ctx, dev, {
    clientScanId: "strip-rahim-1",
    examId: EXAM,
    roll: "123",
    marks: 10,
    scannedAt: "2026-12-13T07:00:00Z",
  });
  assert.strictEqual(out.ok, false);
  assert.strictEqual(out.error, "SCANNING_CLOSED");
  assert.strictEqual(db.rows("omr_scans").length, 0);
});

test("turning strips on gives the exam a code; roll digits lock once strips are scanned", async () => {
  const db = seed();
  db.rows("omr_cq_configs").splice(0, 1);
  const first = await saveExamCqConfig(db as any, EXAM, { rollDigits: 4, scanningOpen: true });
  assert.ok(first.ok);
  const cfg = db.rows("omr_cq_configs")[0];
  assert.ok(cfg.strip_code >= 1 && cfg.strip_code <= 0xfffff);
  assert.strictEqual(cfg.roll_digits, 4);

  db.seed("omr_scans", [{ id: "s1", exam_id: EXAM, kind: "CQ", status: "APPLIED" }]);
  const locked = await saveExamCqConfig(db as any, EXAM, { rollDigits: 5, scanningOpen: true });
  assert.strictEqual(locked.ok, false);
  const scanningOnly = await saveExamCqConfig(db as any, EXAM, { rollDigits: 4, scanningOpen: false });
  assert.ok(scanningOnly.ok);
  assert.strictEqual(db.rows("omr_cq_configs")[0].scanning_open, false);
  assert.strictEqual(db.rows("omr_cq_configs")[0].strip_code, cfg.strip_code);
});

test("a student's OMR sheet and CQ strip are not counted as a duplicate", () => {
  const ctx = summarizeOmrScans(50, { question_count: 10, marks_per_question: 3 }, [
    { student_id: "a", status: "APPLIED", status_reason: null, kind: "MCQ" },
    { student_id: "a", status: "APPLIED", status_reason: null, kind: "CQ" },
    { student_id: "b", status: "APPLIED", status_reason: null, kind: "CQ" },
    { student_id: "b", status: "HELD", status_reason: "REPLACED_BY_NEWER_SCAN", kind: "CQ" },
  ]);
  assert.deepStrictEqual(ctx.omrStudentIds, ["a"]);
  assert.deepStrictEqual(ctx.cqStripStudentIds, ["a", "b"]);
  assert.strictEqual(ctx.duplicateStudentCount, 1);
});
