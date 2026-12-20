import test from "node:test";
import assert from "node:assert";
import { readFileSync } from "node:fs";
import { FakeDb } from "./helpers/fake-supabase";
import { guideFor } from "../../src/content/guides/index";
import {
  BLANK,
  bnClock,
  readTapDraft,
  secondsLeft,
  submitAttemptSchema,
  tapBlockedReason,
  toggleAnswer,
  unansweredNumbers,
} from "../../src/lib/practice/self-exam";
import { questionsToTake, selfExamForStudent, submitSelfExamAttempt } from "../../src/lib/practice/self-exam-service";

const U = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const now = new Date("2026-12-14T10:00:00Z");
const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");

// ---------------------------------------------------------------- tapping

test("a tap chooses an option, the same tap again clears it, out-of-range taps change nothing", () => {
  let a = [BLANK, BLANK, BLANK];
  a = toggleAnswer(a, 0, 2);
  assert.deepStrictEqual(a, [2, BLANK, BLANK]);
  a = toggleAnswer(a, 0, 1);
  assert.deepStrictEqual(a, [1, BLANK, BLANK], "another option replaces the first");
  a = toggleAnswer(a, 0, 1);
  assert.deepStrictEqual(a, [BLANK, BLANK, BLANK], "the chosen one again clears it");
  assert.strictEqual(toggleAnswer(a, 5, 1), a);
  assert.strictEqual(toggleAnswer(a, 1, 4), a);
});

test("unanswered questions are listed by number from 1", () => {
  assert.deepStrictEqual(unansweredNumbers([0, BLANK, 3, BLANK]), [2, 4]);
  assert.deepStrictEqual(unansweredNumbers([0, 1]), []);
});

test("the suggested time counts down and goes below zero, but only when there is one", () => {
  const start = Date.parse("2026-12-14T10:00:00Z");
  assert.strictEqual(secondsLeft(start, 30, start), 1800);
  assert.strictEqual(secondsLeft(start, 30, start + 1800_000 + 5000), -5);
  assert.strictEqual(secondsLeft(start, null, start), null);
  assert.strictEqual(bnClock(725), "১২:০৫");
  assert.strictEqual(bnClock(3725), "১:০২:০৫");
  assert.strictEqual(bnClock(-3), "০:০০");
});

test("a saved draft is used only when it still fits the exam", () => {
  const good = JSON.stringify({ clientId: "web-abcdef12", answers: [0, BLANK, 3], startedAt: 1 });
  assert.deepStrictEqual(readTapDraft(good, 3), { clientId: "web-abcdef12", answers: [0, BLANK, 3], startedAt: 1 });
  assert.strictEqual(readTapDraft(good, 4), null, "question count changed");
  assert.strictEqual(readTapDraft(null, 3), null);
  assert.strictEqual(readTapDraft("{not json", 3), null);
  assert.strictEqual(readTapDraft(JSON.stringify({ clientId: "a b", answers: [0, 0, 0], startedAt: 1 }), 3), null, "bad client id");
  assert.strictEqual(readTapDraft(JSON.stringify({ clientId: "web-abcdef12", answers: [0, -2, 0], startedAt: 1 }), 3), null, "no 'more than one' from a tap");
  assert.strictEqual(readTapDraft(JSON.stringify({ clientId: "web-abcdef12", answers: [0, 9, 0], startedAt: 1 }), 3), null);
  // what the browser sends passes the same check as a scanned sheet
  assert.ok(submitAttemptSchema.safeParse({ clientId: "web-0f8fad5b-d9cb-469f-a165-70867728950e", answers: [0, BLANK, 3] }).success);
});

test("answering on the site is closed once the exam closes or the tries are used", () => {
  assert.strictEqual(tapBlockedReason({ open: true, maxAttempts: null }, 9), null);
  assert.strictEqual(tapBlockedReason({ open: true, maxAttempts: 2 }, 1), null);
  assert.match(tapBlockedReason({ open: true, maxAttempts: 2 }, 2)!, /সর্বোচ্চ ২ বার/);
  assert.match(tapBlockedReason({ open: false, maxAttempts: null }, 0)!, /সময় শেষ/);
});

// ---------------------------------------------------------------- server

function tapDb() {
  const db = new FakeDb();
  const batch = { id: U(20), name: "HSC 26 A" };
  db.seed("batches", [batch]);
  db.seed("enrollments", [{ student_id: U(30), batch_id: batch.id, status: "active", batch }]);
  db.seed("practice_sets", [
    {
      id: U(40),
      kind: "SELF_EXAM",
      title: "পরীক্ষা",
      sender_name: "",
      question_ids: [U(10), U(11), U(12)],
      question_count: 3,
      page_count: 2,
      pdf_bytes: 1,
      opens_at: "2026-12-14T00:00:00Z",
      closes_at: null,
      marks_per_question: 1,
      negative_marks: 0,
      duration_minutes: 30,
      max_attempts: null,
      created_at: "2026-12-14T00:00:00Z",
    },
  ]);
  db.seed("practice_set_batches", [{ practice_set_id: U(40), batch_id: batch.id }]);
  db.seed("qb_questions", [
    { id: U(10), answer: 0, parts: [], question_text: "২ + ২ = ?", options: ["৪", "৫", "৬", "৭"], explanation: "যোগ", stimulus_id: null },
    { id: U(11), answer: 1, parts: [], question_text: "৩ × ৩ = ?", options: ["৬", "৯", "১২", "৩"], explanation: "গুণ", stimulus_id: null },
    // U(12) was deleted from the bank
  ]);
  db.seed("qb_stimuli", []);
  db.seed("practice_attempts", []);
  (db as any).rpc = async (_name: string, p: Record<string, any>) => {
    const rows = db.rows("practice_attempts");
    const same = rows.find((r) => r.student_id === p.p_student && r.client_id === p.p_client_id);
    if (same) return { data: [same], error: null };
    const row = {
      id: `att-${rows.length + 1}`,
      practice_set_id: p.p_set,
      student_id: p.p_student,
      attempt_no: rows.length + 1,
      source: p.p_source,
      client_id: p.p_client_id,
      answers: p.p_answers,
      answer_key: p.p_key,
      correct_count: p.p_correct,
      wrong_count: p.p_wrong,
      blank_count: p.p_blank,
      score: p.p_score,
      total_marks: p.p_total,
      submitted_at: now.toISOString(),
    };
    rows.push(row);
    return { data: [row], error: null };
  };
  return db;
}

test("the questions to answer come in printed order without explanations or answers", async () => {
  const db = tapDb();
  const qs = await questionsToTake(db, [U(10), U(11), U(12)]);
  assert.deepStrictEqual(qs.map((q) => q.no), [1, 2, 3]);
  assert.strictEqual(qs[0].question?.text, "২ + ২ = ?");
  assert.deepStrictEqual(qs[1].question?.options, ["৬", "৯", "১২", "৩"]);
  assert.strictEqual(qs[2].question, null, "a deleted question stays in its place, empty");
  const sent = JSON.stringify(qs);
  assert.ok(!sent.includes("explanation") && !sent.includes("যোগ"), "no explanation reaches the browser");
  assert.ok(!sent.includes('"answer"'), "no answer reaches the browser");
});

test("tapped answers are saved as WEB, marked like a sheet, and a retry saves once", async () => {
  const db = tapDb();
  const exam = (await selfExamForStudent(db, U(40), U(30), now))!;
  const first = await submitSelfExamAttempt(db, { exam, studentId: U(30), clientId: "web-tap-0001", answers: [0, 2, BLANK], source: "WEB" });
  assert.strictEqual(first.correct, 1);
  assert.strictEqual(first.total, 2, "the deleted question is left out");
  assert.strictEqual(db.rows("practice_attempts")[0].source, "WEB");
  const again = await submitSelfExamAttempt(db, { exam, studentId: U(30), clientId: "web-tap-0001", answers: [0, 2, BLANK], source: "WEB" });
  assert.strictEqual(again.id, first.id);
  assert.strictEqual(db.rows("practice_attempts").length, 1);
});

// ---------------------------------------------------------------- wiring

test("the site action saves taps as WEB after checking the student and the batch", () => {
  const src = read("src/app/actions/self-exam.ts");
  assert.match(src, /^"use server";/);
  assert.match(src, /requireActiveStudent\(\)/);
  assert.match(src, /selfExamForStudent\(/);
  assert.match(src, /source: "WEB"/);
  assert.match(src, /rateLimit\(`self-exam-submit:\$\{studentId\}`/, "shares the app's submit limit");
});

test("question pictures load while the exam is open, and after it only for those who tried", () => {
  const src = read("src/app/api/self-exams/[id]/image/[name]/route.ts");
  assert.match(src, /if \(!exam\.open\) \{\s*const \{ data: tried \}/);
});

test("the answer page has its own guide and the pages link to it", () => {
  assert.strictEqual(guideFor("STUDENT", "/student/self-exams/x1/answer")?.id, "s-self-exam-answer");
  assert.match(read("src/app/student/self-exams/[id]/page.tsx"), /\/answer`/);
  assert.match(read("src/app/student/self-exams/page.tsx"), /\/answer`/);
  assert.match(read("src/features/self-exams/TapAnswerForm.tsx"), /submitTappedSelfExamAction/);
});
