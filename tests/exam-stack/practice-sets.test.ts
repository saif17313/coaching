import test from "node:test";
import assert from "node:assert";
import { FakeDb } from "./helpers/fake-supabase";
import { imageKey, type SaveItemsInput } from "../../src/lib/question-bank/model";
import { listAllMatching, saveCutQuestions, saveTaxonomyNode } from "../../src/lib/question-bank/service";
import {
  MAX_PRACTICE_QUESTIONS,
  answerGridPages,
  bnSize,
  isOpen,
  isPracticeKeyFor,
  practiceFileName,
  practiceKey,
  sendPracticeSchema,
} from "../../src/lib/practice/model";
import { listPracticeSetsForStudent, listPracticeSetsForTeacher, practiceForStudent } from "../../src/lib/practice/service";

const U = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

// ---------------------------------------------------------------- model

test("a practice PDF key belongs to its own set only", () => {
  const k = practiceKey(U(1), 1765700000000);
  assert.strictEqual(k, `practice-sets/${U(1)}/practice-1765700000000.pdf`);
  assert.ok(isPracticeKeyFor(U(1), k));
  assert.ok(!isPracticeKeyFor(U(2), k), "another set's key");
  for (const bad of [`practice-sets/${U(1)}/../x.pdf`, `question-bank/${U(1)}.pdf`, `practice-sets/${U(1)}/a.png`, `practice-sets/${U(1)}/a/b.pdf`])
    assert.ok(!isPracticeKeyFor(U(1), bad), bad);
});

function sendInput(extra: Record<string, unknown> = {}) {
  return {
    id: U(1),
    key: practiceKey(U(1), 1),
    title: "ভেক্টর: প্র্যাকটিস",
    questionIds: [U(10), U(11)],
    pageCount: 3,
    pdfBytes: 1_000_000,
    batchIds: [U(20)],
    ...extra,
  };
}

test("sending checks the title, the questions, the batches and the dates", () => {
  const ok = sendPracticeSchema.safeParse(sendInput());
  assert.ok(ok.success);
  assert.strictEqual(ok.data!.answerPlace, "END", "answers go on the last page by default");
  assert.strictEqual(ok.data!.notify, true);
  const fails = (extra: Record<string, unknown>) => !sendPracticeSchema.safeParse(sendInput(extra)).success;
  assert.ok(fails({ title: "  " }));
  assert.ok(fails({ questionIds: [] }));
  assert.ok(fails({ questionIds: [U(10), U(10)] }), "same question twice");
  assert.ok(fails({ questionIds: Array.from({ length: MAX_PRACTICE_QUESTIONS + 1 }, (_, i) => U(1000 + i)) }));
  assert.ok(!fails({ questionIds: Array.from({ length: MAX_PRACTICE_QUESTIONS }, (_, i) => U(1000 + i)) }), "1000 is allowed");
  assert.ok(fails({ batchIds: [] }));
  assert.ok(fails({ key: practiceKey(U(2), 1) }), "a key made for another set");
  assert.ok(fails({ answerPlace: "SOMEWHERE" }));
  assert.ok(fails({ opensAt: "2026-12-20T10:00:00Z", closesAt: "2026-12-19T10:00:00Z" }), "closes before it opens");
  assert.ok(!fails({ opensAt: "2026-12-20T10:00:00Z", closesAt: "2026-12-21T10:00:00Z" }));
});

test("a practice PDF is open between its dates", () => {
  const now = new Date("2026-12-14T10:00:00Z");
  assert.ok(isOpen({ opensAt: "2026-12-14T09:00:00Z", closesAt: null }, now));
  assert.ok(!isOpen({ opensAt: "2026-12-15T09:00:00Z", closesAt: null }, now), "not yet");
  assert.ok(!isOpen({ opensAt: "2026-12-10T09:00:00Z", closesAt: "2026-12-14T09:00:00Z" }, now), "closed");
});

test("the answer table fits every question on as few pages as it needs", () => {
  assert.deepStrictEqual(answerGridPages(0, 10, 46, 46), []);
  assert.deepStrictEqual(answerGridPages(3, 10, 46, 46), [[1, 2, 3]]);
  const pages = answerGridPages(1000, 10, 46, 46);
  assert.strictEqual(pages.length, 3, "1000 answers on 3 pages");
  assert.strictEqual(pages.flat().length, 1000);
  assert.strictEqual(pages[0].length, 460);
  assert.strictEqual(pages[2].at(-1), 1000);
});

test("file names and sizes read well", () => {
  assert.strictEqual(practiceFileName("Vector practice", U(1)), `Vector-practice-${U(1).slice(0, 8)}.pdf`);
  assert.strictEqual(practiceFileName("ভেক্টর", U(1)), `practice-${U(1).slice(0, 8)}.pdf`, "Bangla-only titles fall back to plain ASCII");
  assert.strictEqual(bnSize(2.4 * 1024 * 1024), "২.৪ MB");
  assert.strictEqual(bnSize(25 * 1024 * 1024), "২৫ MB");
});

// ---------------------------------------------------------------- picking a whole chapter

function part(n: number) {
  return { key: imageKey(U(5000 + n), "image/webp"), w: 400, h: 60, pageWidth: 1240, numberW: 20, lineTop: 4, lineH: 22, opts: null };
}

test("picking everything a filter finds brings every MCQ, past the first page, and never a CQ", async () => {
  const db = new FakeDb();
  const cls = await saveTaxonomyNode(db, { level: "class", name: "HSC" });
  const sub = await saveTaxonomyNode(db, { level: "subject", parentId: cls.id, name: "পদার্থবিজ্ঞান ১ম পত্র" });
  const ch = await saveTaxonomyNode(db, { level: "chapter", parentId: sub.id, name: "ভেক্টর", chapterNo: 2 });
  const other = await saveTaxonomyNode(db, { level: "chapter", parentId: sub.id, name: "গতিবিদ্যা", chapterNo: 3 });
  const paper = (chapterId: string, n: number, from: number): SaveItemsInput => ({
    sourceName: "মডেল টেস্ট",
    pageCount: 1,
    placement: { classId: cls.id, subjectId: sub.id, chapterId },
    labels: { difficulty: null, tags: [] },
    items: Array.from({ length: n }, (_, i) => ({ kind: "single" as const, questions: [{ parts: [part(from + i)], answer: 1, sourceNo: i + 1 }] })),
  });
  await saveCutQuestions(db, paper(ch.id, 55, 0), null);
  await saveCutQuestions(db, paper(other.id, 5, 100), null);
  db.seed("qb_questions", [{ qtype: "CQ", class_id: cls.id, subject_id: sub.id, chapter_id: ch.id, parts: [], options: [], tags: [], cq_parts: [], status: "READY", created_at: new Date().toISOString() }]);

  const res = await listAllMatching(db, { chapterId: ch.id, page: 3 });
  assert.strictEqual(res.total, 55, "all 55 of the chapter, though a page shows 40");
  assert.strictEqual(res.capped, false);
  assert.ok(res.cards.every((c) => c.questions.every((q) => q.qtype === "MCQ" && q.chapterId === ch.id)));
});

// ---------------------------------------------------------------- who sees what

function practiceDb() {
  const db = new FakeDb();
  const batchA = { id: U(20), name: "HSC 26 A", code: "A26" };
  const batchB = { id: U(21), name: "HSC 26 B", code: "B26" };
  db.seed("batches", [batchA, batchB]);
  db.seed("enrollments", [
    { student_id: U(30), batch_id: batchA.id, status: "active", batch: batchA },
    { student_id: U(31), batch_id: batchB.id, status: "active", batch: batchB },
    { student_id: U(32), batch_id: batchA.id, status: "cancelled", batch: batchA },
  ]);
  const set = (id: string, extra: Record<string, unknown> = {}) => ({
    id,
    kind: "READ",
    title: `সেট ${id.slice(-2)}`,
    sender_name: "শিফাত স্যার",
    note: null,
    subject: "পদার্থবিজ্ঞান",
    class_name: "HSC",
    chapters: "ভেক্টর",
    question_count: 300,
    answer_place: "END",
    columns: 2,
    page_count: 40,
    pdf_key: practiceKey(id, 1),
    pdf_bytes: 5_000_000,
    opens_at: "2026-12-14T00:00:00Z",
    closes_at: null,
    created_at: "2026-12-14T00:00:00Z",
    ...extra,
  });
  db.seed("practice_sets", [
    set(U(40)),
    set(U(41), { opens_at: "2026-12-20T00:00:00Z", created_at: "2026-12-14T01:00:00Z" }),
    set(U(42), { closes_at: "2026-12-13T00:00:00Z" }),
  ]);
  db.seed("practice_set_batches", [
    { practice_set_id: U(40), batch_id: batchA.id, batch: batchA },
    { practice_set_id: U(41), batch_id: batchA.id, batch: batchA },
    { practice_set_id: U(42), batch_id: batchA.id, batch: batchA },
  ]);
  db.seed("practice_set_reads", [{ practice_set_id: U(40), student_id: U(30) }]);
  return db;
}

test("a student sees only open practice PDFs sent to a batch they are actively in", async () => {
  const db = practiceDb();
  const now = new Date("2026-12-14T10:00:00Z");
  const a = await listPracticeSetsForStudent(db, U(30), now);
  assert.deepStrictEqual(a.map((s) => s.id), [U(40)], "not the one opening later, not the closed one");
  assert.strictEqual(a[0].downloaded, true);
  assert.deepStrictEqual(a[0].batchNames, ["HSC 26 A"]);
  assert.deepStrictEqual(await listPracticeSetsForStudent(db, U(31), now), [], "another batch");
  assert.deepStrictEqual(await listPracticeSetsForStudent(db, U(32), now), [], "no longer active in the batch");

  assert.ok(await practiceForStudent(db, U(40), U(30), now));
  assert.strictEqual(await practiceForStudent(db, U(40), U(31), now), null);
  assert.strictEqual(await practiceForStudent(db, U(41), U(30), now), null, "not open yet");
  assert.strictEqual(await practiceForStudent(db, U(99), U(30), now), null, "no such set");
});

test("the teacher's list counts who downloaded out of the active students", async () => {
  const db = practiceDb();
  const sets = await listPracticeSetsForTeacher(db);
  const first = sets.find((s) => s.id === U(40))!;
  assert.strictEqual(first.students, 1, "the disabled student is not counted");
  assert.strictEqual(first.readers, 1);
  assert.deepStrictEqual(first.batches, [{ id: U(20), name: "HSC 26 A (A26)" }]);
});

// ---------------------------------------------------------------- send action
test("empty optional fields are saved as empty text, never null (the columns are NOT NULL)", async () => {
  const { readFileSync } = await import("node:fs");
  const action = readFileSync("src/app/actions/practice.ts", "utf8");
  for (const column of ["sender_name", "note", "subject", "class_name", "chapters"]) {
    assert.doesNotMatch(action, new RegExp(`${column}: [^,\\n]*\\|\\| null`), column);
    assert.match(action, new RegExp(`${column}: v\\.\\w+ \\|\\| ""`), column);
  }
  // an empty sender name passes the schema as "", which the action keeps as ""
  const migration = readFileSync("supabase/migrations/20261226090100_exam_stack_schema.sql", "utf8");
  assert.match(migration, /sender_name TEXT NOT NULL DEFAULT ''/);
});

// ---------------------------------------------------------------- composer
test("the composer says in words why the send button is off", async () => {
  const { readFileSync } = await import("node:fs");
  const view = readFileSync("src/features/question-sets/components/PracticeView.tsx", "utf8");
  assert.match(view, /const sendHint = busy\s*\? null/);
  // one hint each for no batch, no PDF, and neither
  assert.match(view, /!chosen\.size && !built\s*\? '[^']*বাছুন[^']*PDF বানিয়ে দেখো/);
  assert.match(view, /!chosen\.size\s*\? "[^"]*বাছুন/);
  assert.match(view, /!built\s*\? '[^']*PDF বানিয়ে দেখো/);
  // shown above the buttons, to screen readers too
  assert.match(view, /\{sendHint && \(\s*<p [^>]*aria-live="polite">\s*\{sendHint\}/);
  assert.ok(view.indexOf("{sendHint &&") < view.indexOf('variant="primary" icon={Send}'), "the hint sits before the send button");
});
