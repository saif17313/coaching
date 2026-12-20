import test from "node:test";
import assert from "node:assert";
import {
  rollFromStudentCode,
  normalizeScannedRoll,
  checkRolls,
  suggestRollDigits,
  type RollStudent,
} from "../../src/lib/omr/roll";
import { gradeOmrAnswers, obtainedMarksFromScore, OMR_INVALID } from "../../src/lib/omr/grading";
import {
  bearerToken,
  generateDeviceToken,
  generatePairingCode,
  formatPairingCode,
  normalizePairingCode,
  generateSheetCode,
  sha256Hex,
} from "../../src/lib/omr/tokens";
import { parseKeyText } from "../../src/lib/omr/key-text";
import { omrConfigSchema, scanItemSchema } from "../../src/lib/omr/validation";
import { buildSheetLayout, sheetConfigForExam, toBanglaNumber } from "../../src/lib/omr/sheet-layout";

const student = (id: string, code: string): RollStudent => ({
  studentId: id,
  enrollmentId: `e-${id}`,
  studentCode: code,
  fullName: `Student ${id}`,
});

test("roll is the last N digits of the student code", () => {
  assert.strictEqual(rollFromStudentCode("ST27002", 3), "002");
  assert.strictEqual(rollFromStudentCode("ST27002", 4), "7002");
  assert.strictEqual(rollFromStudentCode("ST27002", 5), "27002");
  assert.strictEqual(rollFromStudentCode("ST27002", 6), "027002");
  assert.strictEqual(rollFromStudentCode("2026123456", 6), "123456");
  assert.strictEqual(rollFromStudentCode("ST-2026-000123", 3), "123");
  assert.strictEqual(rollFromStudentCode("ST7", 3), "007");
  assert.strictEqual(rollFromStudentCode("NODIGITS", 3), null);
  assert.strictEqual(rollFromStudentCode(null, 3), null);
});

test("scanned rolls are cleaned to exactly N digits", () => {
  assert.strictEqual(normalizeScannedRoll("002", 3), "002");
  assert.strictEqual(normalizeScannedRoll("2", 3), "002");
  assert.strictEqual(normalizeScannedRoll("1234", 3), null);
  assert.strictEqual(normalizeScannedRoll("12a", 3), null);
  assert.strictEqual(normalizeScannedRoll("", 3), null);
});

test("roll clashes inside a batch are found, and more digits are suggested", () => {
  const students = [student("a", "ST27002"), student("b", "ST28002"), student("c", "ST27003"), student("d", "XX")];
  const three = checkRolls(students, 3);
  assert.strictEqual(three.collisions.length, 1);
  assert.strictEqual(three.collisions[0].roll, "002");
  assert.deepStrictEqual(three.collisions[0].students.map((s) => s.studentId).sort(), ["a", "b"]);
  assert.strictEqual(three.byRoll.get("003")?.studentId, "c");
  assert.strictEqual(three.byRoll.has("002"), false);
  assert.deepStrictEqual(three.noRoll.map((s) => s.studentId), ["d"]);

  assert.strictEqual(checkRolls(students, 4).collisions.length, 0);
  assert.strictEqual(suggestRollDigits(students), 4);
  assert.strictEqual(suggestRollDigits([student("x", "ST1"), student("y", "AB1")]), null);
});

test("grading counts correct, wrong, blank and invalid answers with negative marks", () => {
  const key = [0, 1, 2, 3, null];
  const answers = [0, 2, null, OMR_INVALID, 1];
  const g = gradeOmrAnswers(answers, key, 1, 0.25);
  assert.deepStrictEqual(g, { score: 0.75, maxScore: 4, correct: 1, wrong: 1, blank: 1, invalid: 1 });

  const all = gradeOmrAnswers([0, 1, 2, 3], [0, 1, 2, 3], 2.5, 0);
  assert.strictEqual(all.score, 10);
  assert.strictEqual(all.maxScore, 10);
});

test("obtained marks stay between 0 and the exam total", () => {
  assert.strictEqual(obtainedMarksFromScore(-1.5, 30), 0);
  assert.strictEqual(obtainedMarksFromScore(31, 30), 30);
  assert.strictEqual(obtainedMarksFromScore(12.345, 30), 12.35);
});

test("device tokens, pairing codes and sheet codes", () => {
  const token = generateDeviceToken();
  assert.match(token, /^omr_[A-Za-z0-9_-]{43}$/);
  assert.strictEqual(bearerToken(`Bearer ${token}`), token);
  assert.strictEqual(bearerToken(`Basic ${token}`), null);
  assert.strictEqual(bearerToken("Bearer something-else"), null);
  assert.strictEqual(bearerToken(null), null);
  assert.match(sha256Hex(token), /^[0-9a-f]{64}$/);

  const code = generatePairingCode();
  assert.match(code, /^[A-HJ-NP-Z2-9]{8}$/);
  const shown = formatPairingCode(code);
  assert.strictEqual(normalizePairingCode(shown.toLowerCase()), code);
  assert.strictEqual(normalizePairingCode(" k7qm 3xra "), "K7QM3XRA");
  assert.match(generateSheetCode(), /^[A-Z0-9]{6}$/);
});

test("typed answer keys accept Bengali letters, a-d and 1-4", () => {
  assert.deepStrictEqual(parseKeyText("কখগঘ"), [0, 1, 2, 3]);
  assert.deepStrictEqual(parseKeyText("a b - D"), [0, 1, null, 3]);
  assert.deepStrictEqual(parseKeyText("1,2,3,4,0"), [0, 1, 2, 3, null]);
  assert.deepStrictEqual(parseKeyText("১২৩৪"), [0, 1, 2, 3]);
});

test("OMR settings must have one key per set, sized to the question count", () => {
  const base = {
    questionCount: 3,
    setCount: 2,
    rollDigits: 3,
    marksPerQuestion: 1,
    negativeMarks: 0.25,
    answerKeys: [
      [0, 1, 2],
      [3, null, 1],
    ],
    scanningOpen: true,
  };
  assert.strictEqual(omrConfigSchema.safeParse(base).success, true);
  assert.strictEqual(omrConfigSchema.safeParse({ ...base, setCount: 3 }).success, false);
  assert.strictEqual(omrConfigSchema.safeParse({ ...base, answerKeys: [[0, 1], [3, null, 1]] }).success, false);
  assert.strictEqual(omrConfigSchema.safeParse({ ...base, rollDigits: 6 }).success, true);
  assert.strictEqual(omrConfigSchema.safeParse({ ...base, rollDigits: 7 }).success, false);
  assert.strictEqual(omrConfigSchema.safeParse({ ...base, rollDigits: 2 }).success, false);
  assert.strictEqual(omrConfigSchema.safeParse({ ...base, negativeMarks: 2 }).success, false);
  assert.strictEqual(omrConfigSchema.safeParse({ ...base, answerKeys: [[0, 1, 4], [3, null, 1]] }).success, false);
});

test("scan items from the app are validated", () => {
  const ok = {
    clientScanId: "c0ffee00-1234",
    examId: "0b7b1c1e-2f6f-4c55-9f0e-1d6a2b3c4d5e",
    roll: "002",
    setIndex: 1,
    answers: [0, 1, null, -1],
    reviewedCount: 2,
    scannedAt: "2026-12-11T06:30:00.000Z",
  };
  assert.strictEqual(scanItemSchema.safeParse(ok).success, true);
  assert.strictEqual(scanItemSchema.safeParse({ ...ok, scannedAt: "2026-12-11T12:30:00+06:00" }).success, true);
  assert.strictEqual(scanItemSchema.safeParse({ ...ok, answers: [0, 4] }).success, false);
  assert.strictEqual(scanItemSchema.safeParse({ ...ok, roll: "0a2" }).success, false);
  assert.strictEqual(scanItemSchema.safeParse({ ...ok, clientScanId: "short" }).success, false);
  assert.strictEqual(scanItemSchema.safeParse({ ...ok, examId: "nope" }).success, false);
});

test("sheet layout matches the scanner app's geometry (layout version 1)", () => {
  // 40 questions, 3-digit roll, 4 sets, no subject code: what the app builds
  // for a site exam. Expected numbers worked out from sheet_layout.dart.
  const cfg = sheetConfigForExam({ questionCount: 40, rollDigits: 3, setCount: 4 });
  assert.strictEqual(cfg.subjectCodeDigits, 0);
  assert.strictEqual(cfg.setCount, 4);
  const l = buildSheetLayout(cfg);

  assert.deepStrictEqual(l.markers[0], { x: 6, y: 6, w: 12, h: 12 });
  assert.deepStrictEqual(l.markers[2], { x: 192, y: 279, w: 12, h: 12 });
  assert.strictEqual(l.timingMarks.length, 10 + 20);
  assert.deepStrictEqual(l.timingMarks[0], { x: 9.5, y: 59.2, w: 4, h: 1.6 });

  const roll = l.groups.filter((g) => g.kind === "roll");
  assert.strictEqual(roll.length, 3);
  assert.deepStrictEqual(roll[0].bubbles[0].center, { x: 26, y: 60 });
  assert.deepStrictEqual(roll[2].bubbles[9].center, { x: 38, y: 105 });

  const set = l.groups.find((g) => g.kind === "setCode")!;
  assert.strictEqual(set.bubbles.length, 4);
  assert.deepStrictEqual(set.bubbles[3].center, { x: 59, y: 75 });
  assert.strictEqual(l.groups.some((g) => g.kind === "subjectCode"), false);

  const qs = l.groups.filter((g) => g.kind === "question");
  assert.strictEqual(qs.length, 40);
  const q0 = qs.find((g) => g.index === 0)!;
  const q20 = qs.find((g) => g.index === 20)!;
  const q39 = qs.find((g) => g.index === 39)!;
  assert.ok(Math.abs(q0.bubbles[0].center.x - 59.6) < 1e-9);
  assert.strictEqual(q0.bubbles[0].center.y, 124);
  assert.ok(Math.abs(q0.bubbles[3].center.x - 79.4) < 1e-9);
  assert.ok(Math.abs(q20.bubbles[0].center.x - 147.6) < 1e-9);
  assert.strictEqual(q20.bubbles[0].center.y, 124);
  assert.strictEqual(q39.bubbles[0].center.y, 124 + 19 * 6);
  assert.strictEqual(q0.timingMark, 10);

  const qFrame = l.frames[l.frames.length - 1];
  assert.deepStrictEqual(qFrame, { x: 20, y: 115, w: 176, h: 128 });
});

test("one set means no set code, and roll width follows the digit count", () => {
  const one = buildSheetLayout(sheetConfigForExam({ questionCount: 25, rollDigits: 5, setCount: 1 }));
  assert.strictEqual(one.groups.some((g) => g.kind === "setCode"), false);
  const roll = one.groups.filter((g) => g.kind === "roll");
  assert.strictEqual(roll.length, 5);
  // 5 digits: frame 36 mm wide, first column at 20 + 3 + 3.
  assert.deepStrictEqual(roll[0].bubbles[0].center, { x: 26, y: 60 });
  assert.strictEqual(one.groups.filter((g) => g.kind === "question").length, 25);
  assert.strictEqual(toBanglaNumber(40), "৪০");
});

test("a 6-digit roll fits on the sheet beside the set code", () => {
  const l = buildSheetLayout(sheetConfigForExam({ questionCount: 40, rollDigits: 6, setCount: 4 }));
  const roll = l.groups.filter((g) => g.kind === "roll");
  assert.strictEqual(roll.length, 6);
  // 6 digits: frame 42 mm wide (20 to 62), the set code frame starts 4 mm later.
  assert.deepStrictEqual(roll[0].bubbles[0].center, { x: 26, y: 60 });
  assert.deepStrictEqual(roll[5].bubbles[9].center, { x: 56, y: 105 });
  assert.deepStrictEqual(l.frames[1], { x: 20, y: 50, w: 42, h: 59 });
  assert.deepStrictEqual(l.frames[2], { x: 66, y: 50, w: 22, h: 59 });
  assert.strictEqual(normalizeScannedRoll("123456", 6), "123456");
  assert.strictEqual(normalizeScannedRoll("1234567", 6), null);
});
