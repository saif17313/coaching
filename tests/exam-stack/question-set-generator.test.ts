import test from "node:test";
import assert from "node:assert";
import { FakeDb } from "./helpers/fake-supabase";
import {
  DRAFT_KEY,
  answerGrid,
  bnNum,
  countByChapter,
  defaultConfig,
  fullMarksOf,
  instructionText,
  layoutKey,
  mixTargets,
  omrProblems,
  parseMinutes,
  pickByRules,
  readDraft,
  stripChapterNo,
  titleFor,
  titleKindOf,
  withDerived,
  type Candidate,
} from "../../src/lib/question-sets/generator";
import { linkPaperSchema } from "../../src/lib/question-sets/link";
import { generatorPool, getQuestionsByIds, recentQuestionUse } from "../../src/lib/question-bank/service";

const U = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

test("marks, minutes and the paper's instruction line read in Bangla", () => {
  assert.equal(bnNum(25), "২৫");
  assert.equal(bnNum(0.25), "০.২৫");
  assert.equal(fullMarksOf(25, 1), 25);
  assert.equal(fullMarksOf(30, 0.5), 15);
  assert.equal(parseMinutes("২৫ মিনিট"), 25);
  assert.equal(parseMinutes("40 min"), 40);
  assert.equal(parseMinutes("অন্য"), null);
  assert.equal(instructionText(1, 0, true), "সঠিক উত্তরের বৃত্তটি OMR শিটে বলপেন দিয়ে ভরাট করো। প্রতিটি প্রশ্নের মান ১।");
  assert.equal(
    instructionText(2, 0.5, true),
    "সঠিক উত্তরের বৃত্তটি OMR শিটে বলপেন দিয়ে ভরাট করো। প্রতিটি প্রশ্নের মান ২। প্রতিটি ভুল উত্তরে ০.৫ নম্বর কাটা যাবে।"
  );
  assert.match(instructionText(1, 0, false), /^সঠিক উত্তরটি বেছে নাও।/);
});

test("the exam name comes from the kind and the chapters of the chosen questions", () => {
  assert.equal(stripChapterNo("২. ভেক্টর"), "ভেক্টর");
  assert.equal(titleFor("সাপ্তাহিক পরীক্ষা", ["২. ভেক্টর", "২. ভেক্টর"]), "সাপ্তাহিক পরীক্ষা: ভেক্টর");
  assert.equal(titleFor("মাসিক পরীক্ষা", ["ভেক্টর", "গতিবিদ্যা"]), "মাসিক পরীক্ষা: ভেক্টর ও গতিবিদ্যা");
  assert.equal(titleFor("মডেল টেস্ট", ["ক", "খ", "গ"]), "মডেল টেস্ট");
  assert.equal(titleKindOf("সাপ্তাহিক পরীক্ষা: ভেক্টর"), "weekly");
  assert.equal(titleKindOf("নিজের নাম"), null);
});

test("a paper can go on the OMR sheet only with 4 sets or fewer named ক খ গ ঘ, 100 questions and some answers", () => {
  assert.deepEqual(omrProblems({ setCount: 4, setLabels: "bn", questionCount: 25, anyAnswer: true }), []);
  const codes = (p: Parameters<typeof omrProblems>[0]) => omrProblems(p).map((x) => x.code);
  assert.deepEqual(codes({ setCount: 6, setLabels: "bn", questionCount: 25, anyAnswer: true }), ["sets"]);
  assert.deepEqual(codes({ setCount: 2, setLabels: "num", questionCount: 120, anyAnswer: false }), ["labels", "questions", "answers"]);
  assert.deepEqual(codes({ setCount: 1, setLabels: "num", questionCount: 10, anyAnswer: true }), []);
});

test("full marks and the instruction line follow the marks; a teacher's own line is kept", () => {
  const cfg = defaultConfig({ questionCount: 25, subject: "পদার্থ", className: "দ্বাদশ", chapters: ["ভেক্টর"], seed: 7 });
  assert.equal(cfg.title, "সাপ্তাহিক পরীক্ষা: ভেক্টর");
  assert.equal(cfg.institution, "Shifat's Tale");
  assert.equal(cfg.duration, "২৫ মিনিট");
  assert.equal(cfg.setCount, 4);
  const two = withDerived({ ...cfg, marksPerQuestion: 2, negativeMarks: 0.25 }, 25, true);
  assert.equal(two.fullMarks, "৫০");
  assert.match(two.instruction!, /মান ২। প্রতিটি ভুল উত্তরে ০.২৫ নম্বর কাটা যাবে।$/);
  const own = withDerived({ ...cfg, instruction: "নিজের লাইন" }, 25, false);
  assert.equal(own.instruction, "নিজের লাইন");
  // past 4 sets the paper is print-only, so it no longer tells students to use the OMR sheet
  assert.match(withDerived({ ...cfg, setCount: 6 }, 25, true).instruction!, /^সঠিক উত্তরটি বেছে নাও।/);
});

test("the preview is made again only when something on the paper changes", () => {
  const cfg = defaultConfig({ questionCount: 3, subject: "", className: "", chapters: [], seed: 1 });
  const a = layoutKey(cfg, ["1", "2"]);
  assert.equal(layoutKey({ ...cfg }, ["1", "2"]), a);
  assert.notEqual(layoutKey({ ...cfg, setCount: 3 }, ["1", "2"]), a);
  assert.notEqual(layoutKey(cfg, ["2", "1"]), a);
  assert.notEqual(layoutKey({ ...cfg, seed: 2 }, ["1", "2"]), a);
});

test("the answer key grid shows ? for a question with no answer", () => {
  const g = answerGrid([
    { code: "ক", answers: ["ক", "", "গ"] },
    { code: "খ", answers: ["ঘ", "খ", ""] },
  ]);
  assert.equal(g.questions, 3);
  assert.deepEqual(g.rows[0].answers, ["ক", "?", "গ"]);
  assert.equal(g.missing, 1);
});

test("the difficulty mix splits a count into easy, medium and hard", () => {
  assert.deepEqual(mixTargets(10, "standard"), { EASY: 4, MEDIUM: 4, HARD: 2 });
  assert.deepEqual(mixTargets(10, "hard"), { EASY: 2, MEDIUM: 4, HARD: 4 });
  assert.deepEqual(mixTargets(9, "equal"), { EASY: 3, MEDIUM: 3, HARD: 3 });
  const t = mixTargets(7, "equal");
  assert.equal(t.EASY + t.MEDIUM + t.HARD, 7);
});

function pool(): Candidate[] {
  const out: Candidate[] = [];
  let n = 0;
  const add = (chapterId: string, difficulty: Candidate["difficulty"], k: number, extra: Partial<Candidate> = {}) => {
    for (let i = 0; i < k; i++) out.push({ id: `q${++n}`, chapterId, difficulty, stimulusId: null, ...extra });
  };
  add("A", "EASY", 6);
  add("A", "MEDIUM", 6);
  add("A", "HARD", 3);
  add("B", "EASY", 2);
  add("B", null, 2);
  return out;
}

test("picking by rule takes the count from each chapter in the mix, the same way for the same seed", () => {
  const p = pool();
  const r1 = pickByRules(p, [{ chapterId: "A", count: 10 }], "standard", 42);
  assert.equal(r1.ids.length, 10);
  const level = (id: string) => p.find((c) => c.id === id)!.difficulty;
  assert.equal(r1.ids.filter((id) => level(id) === "EASY").length, 4);
  assert.equal(r1.ids.filter((id) => level(id) === "HARD").length, 2);
  assert.deepEqual(pickByRules(p, [{ chapterId: "A", count: 10 }], "standard", 42).ids, r1.ids);
  assert.deepEqual(r1.short, {});
});

test("a chapter without enough of a level is filled from the others, and a short chapter says how many are missing", () => {
  const p = pool();
  const r = pickByRules(p, [{ chapterId: "B", count: 6 }], "hard", 1);
  assert.equal(r.ids.length, 4);
  assert.deepEqual(r.short, { B: 2 });
});

test("questions used lately are picked last, and a stimulus comes whole only when it fits", () => {
  const p: Candidate[] = [
    { id: "r1", chapterId: "A", difficulty: "EASY", stimulusId: null, recent: true },
    { id: "f1", chapterId: "A", difficulty: "EASY", stimulusId: null },
    { id: "f2", chapterId: "A", difficulty: "EASY", stimulusId: null },
    { id: "s1", chapterId: "A", difficulty: "EASY", stimulusId: "S" },
    { id: "s2", chapterId: "A", difficulty: "EASY", stimulusId: "S" },
    { id: "s3", chapterId: "A", difficulty: "EASY", stimulusId: "S" },
  ];
  for (let seed = 1; seed < 20; seed++) {
    const r = pickByRules(p, [{ chapterId: "A", count: 2 }], "equal", seed);
    assert.deepEqual(r.ids.slice().sort(), ["f1", "f2"]);
  }
  const all = pickByRules(p, [{ chapterId: "A", count: 6 }], "equal", 3);
  assert.equal(all.ids.length, 6);
  const at = all.ids.indexOf("s1");
  assert.deepEqual(all.ids.slice(at, at + 3), ["s1", "s2", "s3"]);
});

test("ready questions are counted per chapter and level for the rule table", () => {
  const c = countByChapter(pool());
  assert.deepEqual(c.get("A"), { EASY: 6, MEDIUM: 6, HARD: 3, NONE: 0 });
  assert.deepEqual(c.get("B"), { EASY: 2, MEDIUM: 0, HARD: 0, NONE: 2 });
});

test("a saved draft comes back only when it is ours, recent and well formed", () => {
  const now = Date.UTC(2026, 11, 13);
  const good = JSON.stringify({ v: 1, questionIds: [U(1), "item_local", U(2)], cfg: { title: "x" }, autoInstruction: false, savedAt: now - 1000 });
  const d = readDraft(good, now)!;
  assert.deepEqual(d.questionIds, [U(1), U(2)]);
  assert.equal(d.autoInstruction, false);
  assert.equal(d.cfg?.title, "x");
  assert.equal(readDraft("{bad", now), null);
  assert.equal(readDraft(JSON.stringify({ v: 2, questionIds: [] , savedAt: now}), now), null);
  assert.equal(readDraft(JSON.stringify({ v: 1, questionIds: [], savedAt: now - 15 * 24 * 3600 * 1000 }), now), null);
  assert.equal(typeof DRAFT_KEY, "string");
});

test("a linked paper may carry its bank question ids, and nothing else in their place", () => {
  const base = {
    examId: U(9),
    title: "t",
    answerKeys: [["ক", "খ"]],
    rollDigits: 3,
    marksPerQuestion: 1,
    negativeMarks: 0,
  };
  assert.deepEqual(linkPaperSchema.parse(base).questionIds, []);
  assert.deepEqual(linkPaperSchema.parse({ ...base, questionIds: [U(1)] }).questionIds, [U(1)]);
  assert.equal(linkPaperSchema.safeParse({ ...base, questionIds: ["item_1"] }).success, false);
});

function bankRows(db: FakeDb) {
  const part = { key: `question-bank/${U(500)}.webp`, w: 10, h: 10, pageWidth: 1240, numberW: 0, lineTop: 0, lineH: 0, opts: null };
  const row = (n: number, extra: Record<string, unknown>) => ({
    id: U(n),
    qtype: "MCQ",
    class_id: U(100),
    subject_id: U(200),
    chapter_id: U(300),
    topic_id: null,
    stimulus_id: null,
    stimulus_order: null,
    parts: [part],
    question_text: "",
    options: [],
    answer: 0,
    explanation: "",
    cq_parts: [],
    difficulty: "EASY",
    tags: [],
    board_name: "",
    board_year: null,
    upload_id: null,
    source_no: n,
    status: "READY",
    times_used: 0,
    times_answered: 0,
    times_correct: 0,
    created_at: `2026-12-0${n % 9 || 1}T00:00:00Z`,
    ...extra,
  });
  db.seed("qb_questions", [
    row(1, {}),
    row(2, { difficulty: "HARD" }),
    row(3, { status: "DRAFT" }),
    row(4, { qtype: "CQ" }),
    row(5, { parts: [] }),
    row(6, { subject_id: U(201) }),
    row(7, { stimulus_id: U(400), stimulus_order: 1 }),
    row(8, { stimulus_id: U(400), stimulus_order: 0 }),
  ]);
  db.seed("qb_stimuli", [{ id: U(400), parts: [part], body_text: "" }]);
}

test("the rule picker's pool is the subject's ready, printable multiple-choice questions", async () => {
  const db = new FakeDb();
  bankRows(db);
  const p = await generatorPool(db, { classId: U(100), subjectId: U(200) });
  assert.deepEqual(p.map((x) => x.id).sort(), [U(1), U(2), U(7), U(8)].sort());
  assert.equal(p.find((x) => x.id === U(2))!.difficulty, "HARD");
  assert.equal(p.find((x) => x.id === U(7))!.stimulusId, U(400));
  await assert.rejects(() => generatorPool(db, { subjectId: "nope" }));
});

test("a draft's questions come back in their saved order, with a passage's questions together", async () => {
  const db = new FakeDb();
  bankRows(db);
  const cards = await getQuestionsByIds(db, [U(2), U(7), U(1), U(8), U(99)]);
  assert.deepEqual(cards.map((c) => c.kind), ["single", "group", "single"]);
  assert.deepEqual(cards[1].questions.map((q) => q.id), [U(8), U(7)]);
  assert.ok(cards[1].stimulus);
  assert.deepEqual(await getQuestionsByIds(db, []), []);
  await assert.rejects(() => getQuestionsByIds(db, ["x"]));
});

test("questions on exam papers of the last 30 days are marked with the newest exam", async () => {
  const db = new FakeDb();
  const now = new Date("2026-12-13T00:00:00Z");
  db.seed("exams", [
    // EduCentre exams: title and scheduled_at (the date is the Bangladesh date of it)
    { id: U(1), title: "মাসিক পরীক্ষা", scheduled_at: "2026-12-10T04:00:00Z" },
    { id: U(2), title: "সাপ্তাহিক", scheduled_at: "2026-12-01T04:00:00Z" },
    { id: U(3), title: "পুরনো", scheduled_at: "2026-10-01T04:00:00Z" },
  ]);
  db.seed("question_set_papers", [
    { exam_id: U(1), question_ids: [U(10), U(11)], updated_at: "2026-12-10T00:00:00.000Z" },
    { exam_id: U(2), question_ids: [U(11), U(12)], updated_at: "2026-12-01T00:00:00.000Z" },
    { exam_id: U(3), question_ids: [U(13)], updated_at: "2026-10-01T00:00:00.000Z" },
  ]);
  const r = await recentQuestionUse(db, now);
  assert.equal(r.supported, true);
  assert.deepEqual(Object.keys(r.uses).sort(), [U(10), U(11), U(12)]);
  assert.equal(r.uses[U(11)].examName, "মাসিক পরীক্ষা");
  assert.equal(r.uses[U(12)].examDate, "2026-12-01");
});

test("before the question_ids column exists, nothing is marked and nothing breaks", async () => {
  const db = {
    from: () => ({
      select: () => ({ gt: () => ({ order: () => ({ limit: async () => ({ data: null, error: { code: "42703", message: "column does not exist" } }) }) }) }),
    }),
  };
  assert.deepEqual(await recentQuestionUse(db, new Date()), { supported: false, uses: {} });
});
