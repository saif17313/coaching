import test from "node:test";
import assert from "node:assert";
import { FakeDb } from "./helpers/fake-supabase";
import {
  DEFAULT_CQ_MARKS,
  cqFullMarks,
  cqInstruction,
  cqMarksOf,
  cqSectionConfig,
  cqSettingsFor,
  countQuestions,
  defaultCqSettings,
  durationText,
  printable,
  setPagesWithCq,
  splitItems,
  typedCqOf,
} from "../../src/lib/question-sets/cq";
import { defaultConfig, layoutKey, withDerived } from "../../src/lib/question-sets/generator";
import { generatorPool } from "../../src/lib/question-bank/service";

const U = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const item = (id: string, cq: boolean, n = 1) => ({
  id,
  cq,
  questions: Array.from({ length: n }, (_, i) => ({ id: `${id}-${i}`, parts: [], answer: "" as const, sourceNo: i + 1 })),
});

test("MCQ and creative questions are split, each kept in paper order", () => {
  const items = [item("a", false, 2), item("b", true), item("c", false), item("d", true)];
  const { mcq, cq } = splitItems(items);
  assert.deepEqual(mcq.map((x) => x.id), ["a", "c"]);
  assert.deepEqual(cq.map((x) => x.id), ["b", "d"]);
  assert.equal(countQuestions(mcq), 3);
  assert.equal(countQuestions(cq), 2);
});

test("creative settings start at answer all, 10 marks each, 25 minutes each, after every set", () => {
  const s = defaultCqSettings(3);
  assert.deepEqual(s, { answerCount: 3, marksEach: DEFAULT_CQ_MARKS, duration: "১ ঘণ্টা ১৫ মিনিট", withSets: true, columns: 2 });
  assert.equal(durationText(50), "৫০ মিনিট");
  assert.equal(durationText(120), "২ ঘণ্টা");
  assert.equal(cqFullMarks(s), 30);
  assert.equal(cqFullMarks({ answerCount: 5, marksEach: 10 }), 50);
});

test("the number to answer stays between 1 and the creative questions there are", () => {
  assert.equal(cqSettingsFor(undefined, 0), undefined);
  assert.equal(cqSettingsFor(defaultCqSettings(4), 0), undefined);
  assert.equal(cqSettingsFor({ ...defaultCqSettings(8), answerCount: 8 }, 5)!.answerCount, 5);
  assert.equal(cqSettingsFor({ ...defaultCqSettings(8), answerCount: 0 }, 5)!.answerCount, 5);
  assert.equal(cqSettingsFor({ ...defaultCqSettings(8), answerCount: 3 }, 5)!.answerCount, 3);
  assert.equal(cqSettingsFor({ ...defaultCqSettings(2), marksEach: 0 }, 2)!.marksEach, DEFAULT_CQ_MARKS);
  assert.equal(cqSettingsFor({ ...defaultCqSettings(2), columns: 1 }, 2)!.columns, 1);
});

test("the creative section's header says how many to answer and keeps the text size", () => {
  assert.equal(cqInstruction(5, 5), "সকল প্রশ্নের উত্তর দাও। ডান পাশের সংখ্যা প্রশ্নের পূর্ণমান জ্ঞাপক।");
  assert.equal(cqInstruction(5, 8), "যেকোনো ৫টি প্রশ্নের উত্তর দাও। ডান পাশের সংখ্যা প্রশ্নের পূর্ণমান জ্ঞাপক।");
  const base = { ...defaultConfig({ questionCount: 25, subject: "", className: "", chapters: [], seed: 1 }), title: "মাসিক পরীক্ষা", fitOnePage: true, sizePct: 80 };
  const c = cqSectionConfig({ ...base, cq: { ...defaultCqSettings(8), answerCount: 5 } }, 8);
  assert.equal(c.title, "মাসিক পরীক্ষা (সৃজনশীল)");
  assert.equal(c.fullMarks, "৫০");
  assert.equal(c.cqSection, true);
  assert.equal(c.fitOnePage, false);
  assert.equal(c.sizePct, 100);
  assert.equal(c.shuffleQuestions, false);
  assert.equal(c.shuffleOptions, false);
  assert.match(c.instruction ?? "", /যেকোনো ৫টি/);
});

test("creative pages follow every set unless printed on their own", () => {
  const cq = defaultCqSettings(2);
  assert.deepEqual(setPagesWithCq(["m1", "m2"], ["c1"], cq), ["m1", "m2", "c1"]);
  assert.deepEqual(setPagesWithCq(["m1"], ["c1"], { ...cq, withSets: false }), ["m1"]);
  assert.deepEqual(setPagesWithCq(["m1"], null, cq), ["m1"]);
  assert.deepEqual(setPagesWithCq(["m1"], ["c1"], undefined), ["m1", "c1"]);
});

test("a typed creative question prints as text; one with nothing typed is left out", () => {
  const t = typedCqOf({
    questionText: "  একটি গাড়ি স্থির অবস্থা থেকে চলা শুরু করে। ",
    cqParts: [
      { label: "ক", marks: 1, text: "ত্বরণ কী?" },
      { label: "খ", marks: 2, text: "" },
    ],
  });
  assert.deepEqual(t, { stem: "একটি গাড়ি স্থির অবস্থা থেকে চলা শুরু করে।", parts: [{ label: "ক", marks: 1, text: "ত্বরণ কী?" }] });
  assert.equal(typedCqOf({ questionText: " ", cqParts: [] }), null);
  assert.equal(printable({ parts: [], typed: t! }), true);
  assert.equal(printable({ parts: [] }), false);
  assert.equal(cqMarksOf([{ marks: 1 }, { marks: 2 }, { marks: 3 }, { marks: 4 }]), 10);
  assert.equal(cqMarksOf([]), DEFAULT_CQ_MARKS);
});

test("an MCQ-only paper is unchanged; creative questions add their own settings to the layout", () => {
  const cfg = defaultConfig({ questionCount: 25, subject: "", className: "", chapters: [], seed: 7 });
  const mcqOnly = withDerived(cfg, 25, true);
  assert.equal(mcqOnly.cq, undefined);
  assert.deepEqual(withDerived(cfg, 25, true, 0), mcqOnly);
  const both = withDerived(cfg, 25, true, 4);
  assert.deepEqual(both.cq, defaultCqSettings(4));
  assert.equal(both.setCount, cfg.setCount);
  assert.notEqual(layoutKey(both, ["a"]), layoutKey(mcqOnly, ["a"]));
  // a paper of creative questions alone is one paper, never sets
  const cqOnly = withDerived({ ...cfg, setCount: 4 }, 0, true, 3);
  assert.equal(cqOnly.setCount, 1);
});

test("the rule picker's creative pool has creative questions with a picture or typed text", async () => {
  const db = new FakeDb();
  const row = (n: number, extra: Record<string, unknown>) => ({
    id: U(n),
    qtype: "CQ",
    class_id: U(100),
    subject_id: U(200),
    chapter_id: U(300),
    stimulus_id: null,
    parts: [{ key: `question-bank/${U(500)}.webp`, w: 10, h: 10, pageWidth: 1240, numberW: 0, lineTop: 0, lineH: 0, opts: null }],
    question_text: "",
    cq_parts: [],
    difficulty: "EASY",
    status: "READY",
    created_at: `2026-12-0${n}T00:00:00Z`,
    ...extra,
  });
  db.seed("qb_questions", [
    row(1, {}),
    row(2, { parts: [], question_text: "উদ্দীপক" }),
    row(3, { parts: [] }),
    row(4, { qtype: "MCQ" }),
    row(5, { status: "DRAFT" }),
  ]);
  const cq = await generatorPool(db, { classId: U(100), subjectId: U(200), qtype: "CQ" });
  assert.deepEqual(cq.map((x) => x.id).sort(), [U(1), U(2)]);
  const mcq = await generatorPool(db, { classId: U(100), subjectId: U(200) });
  assert.deepEqual(mcq.map((x) => x.id), [U(4)]);
  await assert.rejects(() => generatorPool(db, { subjectId: U(200), qtype: "SQ" }));
});
