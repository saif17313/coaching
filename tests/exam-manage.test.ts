import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { TEACHER_COMMANDS } from "../src/server/management-commands.mjs";
import { dhakaIso, dhakaParts, EXAM_TYPES_BN } from "../src/features/exam-manage/exam-types";

test("exam day and time are Dhaka time both ways", () => {
  assert.equal(dhakaIso("2026-12-24", "10:00"), "2026-12-24T04:00:00.000Z");
  assert.deepEqual(dhakaParts("2026-12-24T04:00:00.000Z"), { date: "2026-12-24", time: "10:00" });
  assert.deepEqual(dhakaParts("2026-12-24T20:30:00Z"), { date: "2026-12-25", time: "02:30" });
});

test("the exam form sends exactly what the server's exam-details command accepts", () => {
  const ok = (TEACHER_COMMANDS as Record<string, { valid: (b: unknown) => boolean }>)["exam-details"].valid;
  const body = {
    examId: "6f1c2d3e-4b5a-4c6d-8e7f-9a0b1c2d3e4f",
    title: "অধ্যায় ৫ ক্লাস টেস্ট",
    scheduledAt: dhakaIso("2026-12-28", "10:00"),
    maxMarks: 50,
    passMarks: 17,
    instructions: "",
    coverageUnitIds: [],
    examType: "class_test",
    durationMinutes: 60,
  };
  assert.equal(ok(body), true);
  assert.equal(ok({ ...body, passMarks: null, durationMinutes: null }), true);
  for (const t of Object.keys(EXAM_TYPES_BN)) assert.equal(ok({ ...body, examType: t }), true, t);
  // the form's field list matches the server's keys
  const form = readFileSync("src/features/exam-manage/ExamForm.tsx", "utf8");
  for (const key of Object.keys(body)) assert.ok(form.includes(`${key}`), key);
});

test("marks are saved with the portal's own result commands, in the shape they accept", () => {
  const C = TEACHER_COMMANDS as Record<string, { valid: (b: unknown) => boolean }>;
  const ids = { examId: "6f1c2d3e-4b5a-4c6d-8e7f-9a0b1c2d3e4f", studentId: "7a1c2d3e-4b5a-4c6d-8e7f-9a0b1c2d3e4f" };
  assert.equal(C["exam-result-parts"].valid({ ...ids, attendance: "attempted", mcq: 18, cq: null, remarks: "" }), true);
  assert.equal(C["exam-result-parts"].valid({ ...ids, attendance: "absent", mcq: null, cq: null, remarks: "" }), true);
  assert.equal(C["exam-attendance"].valid({ ...ids, attendance: "attempted", marks: 42.5, remarks: "" }), true);
  assert.equal(C["exam-attendance"].valid({ ...ids, attendance: "absent", marks: null, remarks: "" }), true);
});

test("marks come from the scanner app first; typing them is an optional fallback behind one button", () => {
  const ui = readFileSync("src/features/exam-manage/ResultEntry.tsx", "utf8");
  assert.match(ui, /const \[manual, setManual\] = useState\(false\)/, "the page opens on the scanned marks, read only");
  assert.ok(ui.includes("হাতে নম্বর লিখুন") && ui.includes("স্ক্যান হয়নি"));
  // inputs exist only in the manual branch
  const readOnly = ui.slice(ui.indexOf("{!manual ? ("), ui.indexOf(") : (", ui.indexOf("{!manual ? (")));
  assert.ok(!readOnly.includes("<input"), "no typing in the scanned view");
});
