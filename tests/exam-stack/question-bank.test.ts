import test from "node:test";
import assert from "node:assert";
import { FakeDb } from "./helpers/fake-supabase";
import {
  groupIntoCards,
  imageKey,
  imageTypeOfKey,
  imageUrl,
  isImageKey,
  likePattern,
  mergeTags,
  patchColumns,
  questionPatchSchema,
  readyStatus,
  saveItemsSchema,
  type BankQuestion,
  type SaveItemsInput,
} from "../../src/lib/question-bank/model";
import {
  BankError,
  addManualQuestion,
  bulkUpdate,
  checkPlacement,
  deleteQuestions,
  deleteTaxonomyNode,
  listQuestions,
  loadTaxonomy,
  saveCutQuestions,
  saveTaxonomyNode,
  updateQuestion,
} from "../../src/lib/question-bank/service";

const U = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

function part(n: number) {
  return { key: imageKey(U(1000 + n), "image/webp"), w: 400, h: 60, pageWidth: 1240, numberW: 20, lineTop: 4, lineH: 22, opts: null };
}

async function bankWithTree() {
  const db = new FakeDb();
  db.unique = { qb_classes: [["name"]], qb_subjects: [["class_id", "name"]], qb_chapters: [["subject_id", "name"]], qb_topics: [["chapter_id", "name"]] };
  const cls = await saveTaxonomyNode(db, { level: "class", name: "একাদশ-দ্বাদশ (HSC)" });
  const sub = await saveTaxonomyNode(db, { level: "subject", parentId: cls.id, name: "পদার্থবিজ্ঞান ১ম পত্র" });
  const ch = await saveTaxonomyNode(db, { level: "chapter", parentId: sub.id, name: "ভেক্টর", chapterNo: 2 });
  const tp = await saveTaxonomyNode(db, { level: "topic", parentId: ch.id, name: "ডট গুণন" });
  const other = await saveTaxonomyNode(db, { level: "subject", parentId: cls.id, name: "রসায়ন ১ম পত্র" });
  return { db, cls: cls.id, sub: sub.id, ch: ch.id, tp: tp.id, other: other.id };
}

function paper(t: { cls: string; sub: string; ch?: string | null }, extra: Partial<SaveItemsInput> = {}): SaveItemsInput {
  return {
    sourceName: "ভেক্টর মডেল টেস্ট",
    pageCount: 2,
    placement: { classId: t.cls, subjectId: t.sub, chapterId: t.ch ?? null },
    labels: { difficulty: "MEDIUM", tags: ["মডেল টেস্ট"] },
    items: [
      { kind: "single", questions: [{ parts: [part(1)], answer: 0, sourceNo: 1 }] },
      { kind: "single", questions: [{ parts: [part(2)], answer: null, sourceNo: 2 }] },
      {
        kind: "group",
        stimulus: [part(3)],
        questions: [
          { parts: [part(4)], answer: 2, sourceNo: 3 },
          { parts: [part(5)], answer: 3, sourceNo: 4 },
        ],
      },
    ],
    ...extra,
  };
}

// ---------------------------------------------------------------- model

test("image keys stay inside the bank's folder and name a picture type", () => {
  const k = imageKey(U(7), "image/png");
  assert.strictEqual(k, `question-bank/${U(7)}.png`);
  assert.ok(isImageKey(k));
  assert.strictEqual(imageTypeOfKey(k), "image/png");
  assert.strictEqual(imageUrl(k), `/api/question-bank/image/${U(7)}.png`);
  for (const bad of ["question-bank/../x.png", "materials/a.png", `question-bank/${U(7)}.svg`, `question-bank/${U(7)}.png/x`])
    assert.ok(!isImageKey(bad), bad);
});

test("an MCQ is ready only with an answer and a chapter, a CQ only with a chapter", () => {
  assert.strictEqual(readyStatus({ qtype: "MCQ", answer: 1, chapterId: U(1) }), "READY");
  assert.strictEqual(readyStatus({ qtype: "MCQ", answer: null, chapterId: U(1) }), "DRAFT");
  assert.strictEqual(readyStatus({ qtype: "MCQ", answer: 1, chapterId: null }), "DRAFT");
  assert.strictEqual(readyStatus({ qtype: "CQ", answer: null, chapterId: U(1) }), "READY");
});

test("a passage needs its picture and a single question is one question", () => {
  const base = { sourceName: "x", placement: { classId: U(1), subjectId: U(2) } };
  assert.ok(!saveItemsSchema.safeParse({ ...base, items: [{ kind: "group", questions: [{ parts: [part(1)] }] }] }).success);
  assert.ok(
    !saveItemsSchema.safeParse({ ...base, items: [{ kind: "single", questions: [{ parts: [part(1)] }, { parts: [part(2)] }] }] }).success
  );
  assert.ok(saveItemsSchema.safeParse({ ...base, items: [{ kind: "single", questions: [{ parts: [part(1)] }] }] }).success);
});

test("moving a question to another subject clears its chapter, topic and subtopic", () => {
  const cols = patchColumns(questionPatchSchema.parse({ subjectId: U(3) }));
  assert.deepStrictEqual(cols, { subject_id: U(3), chapter_id: null, topic_id: null, subtopic_id: null });
  const keep = patchColumns(questionPatchSchema.parse({ chapterId: U(4), topicId: U(5), subtopicId: U(6) }));
  assert.deepStrictEqual(keep, { chapter_id: U(4), topic_id: U(5), subtopic_id: U(6) });
  const newTopic = patchColumns(questionPatchSchema.parse({ topicId: U(5) }));
  assert.deepStrictEqual(newTopic, { topic_id: U(5), subtopic_id: null });
});

test("tags merge without repeats and removals win", () => {
  assert.deepStrictEqual(mergeTags(["বোর্ড", "সহজ"], ["বোর্ড", "নতুন"], ["সহজ"]), ["বোর্ড", "নতুন"]);
});

test("search text can't add its own wildcards to the filter", () => {
  assert.strictEqual(likePattern("50%_a,b"), "%50\\%\\_a\\,b%");
});

test("questions that share a passage come out as one card in passage order", () => {
  const q = (id: string, stim: string | null, order: number | null): BankQuestion =>
    ({ id, stimulusId: stim, stimulusOrder: order, uploadId: U(9), parts: [] }) as unknown as BankQuestion;
  const cards = groupIntoCards([q("a", null, null), q("c", "s", 1), q("b", "s", 0), q("d", null, null)], new Map(), new Map([[U(9), "পেপার"]]));
  assert.deepStrictEqual(
    cards.map((c) => [c.kind, c.questions.map((x) => x.id)]),
    [
      ["single", ["a"]],
      ["group", ["b", "c"]],
      ["single", ["d"]],
    ]
  );
  assert.strictEqual(cards[0].sourceName, "পেপার");
});

// ---------------------------------------------------------------- taxonomy

test("the tree loads in order with question counts", async () => {
  const t = await bankWithTree();
  await saveCutQuestions(t.db, paper({ cls: t.cls, sub: t.sub, ch: t.ch }), null);
  const tax = await loadTaxonomy(t.db);
  assert.strictEqual(tax.classes.length, 1);
  assert.strictEqual(tax.classes[0].questionCount, 4);
  assert.deepStrictEqual(
    tax.subjects.map((s) => [s.name, s.questionCount]),
    [
      ["পদার্থবিজ্ঞান ১ম পত্র", 4],
      ["রসায়ন ১ম পত্র", 0],
    ]
  );
  assert.strictEqual(tax.chapters[0].chapterNo, 2);
  assert.strictEqual(tax.chapters[0].parentId, t.sub);
});

test("a subject must sit under a class that exists, and names don't repeat", async () => {
  const t = await bankWithTree();
  await assert.rejects(saveTaxonomyNode(t.db, { level: "subject", parentId: U(99), name: "গণিত" }), BankError);
  await assert.rejects(saveTaxonomyNode(t.db, { level: "subject", parentId: t.cls, name: "রসায়ন ১ম পত্র" }), BankError);
});

test("renaming keeps the place; something with questions or children can't be deleted", async () => {
  const t = await bankWithTree();
  await saveTaxonomyNode(t.db, { level: "chapter", id: t.ch, name: "ভেক্টর ও স্কেলার", chapterNo: 2 });
  assert.strictEqual(t.db.rows("qb_chapters").find((r) => r.id === t.ch)?.name, "ভেক্টর ও স্কেলার");
  await assert.rejects(deleteTaxonomyNode(t.db, "subject", t.sub), BankError);
  await saveCutQuestions(t.db, paper({ cls: t.cls, sub: t.other }), null);
  await assert.rejects(deleteTaxonomyNode(t.db, "subject", t.other), BankError);
  await deleteTaxonomyNode(t.db, "topic", t.tp);
  assert.strictEqual(t.db.rows("qb_topics").length, 0);
});

test("a placement that mixes up the levels is refused", async () => {
  const t = await bankWithTree();
  await checkPlacement(t.db, { classId: t.cls, subjectId: t.sub, chapterId: t.ch, topicId: t.tp });
  await assert.rejects(checkPlacement(t.db, { classId: U(50), subjectId: t.sub }), BankError);
  await assert.rejects(checkPlacement(t.db, { classId: t.cls, subjectId: t.other, chapterId: t.ch }), BankError);
  await assert.rejects(checkPlacement(t.db, { classId: t.cls, subjectId: t.sub, topicId: t.tp }), BankError);
});

// ---------------------------------------------------------------- saving and listing

test("a cut paper goes in with its passage, labels and draft status", async () => {
  const t = await bankWithTree();
  const res = await saveCutQuestions(t.db, paper({ cls: t.cls, sub: t.sub, ch: t.ch }), U(500));
  assert.strictEqual(res.questionCount, 4);
  assert.strictEqual(res.readyCount, 3, "the question with no answer stays a draft");
  const qs = t.db.rows("qb_questions");
  assert.strictEqual(qs.length, 4);
  assert.ok(qs.every((q) => q.difficulty === "MEDIUM" && q.tags.includes("মডেল টেস্ট") && q.upload_id === res.uploadId && q.created_by === U(500)));
  const stim = t.db.rows("qb_stimuli");
  assert.strictEqual(stim.length, 1);
  assert.deepStrictEqual(
    qs.filter((q) => q.stimulus_id === stim[0].id).map((q) => [q.stimulus_order, q.answer]),
    [
      [1, 2],
      [2, 3],
    ]
  );
  assert.strictEqual(t.db.rows("qb_uploads")[0].question_count, 4);
});

test("cut creative questions go in as সৃজনশীল, one picture each, ready with a chapter", async () => {
  const t = await bankWithTree();
  const cq = (n: number) => ({ kind: "single" as const, questions: [{ parts: [part(n), part(n + 10)], answer: null, sourceNo: n }] });
  const res = await saveCutQuestions(t.db, paper({ cls: t.cls, sub: t.sub, ch: t.ch }, { qtype: "CQ", items: [cq(1), cq(2)] }), null);
  assert.strictEqual(res.questionCount, 2);
  assert.strictEqual(res.readyCount, 2, "a CQ needs no answer");
  const qs = t.db.rows("qb_questions");
  assert.ok(qs.every((q) => q.qtype === "CQ" && q.answer === null && q.status === "READY" && q.parts.length === 2));
  assert.strictEqual(t.db.rows("qb_stimuli").length, 0);
  // a CQ is not split into a passage and questions, and has no option answer
  const base = { sourceName: "x", qtype: "CQ" as const, placement: { classId: U(1), subjectId: U(2) } };
  assert.ok(!saveItemsSchema.safeParse({ ...base, items: [{ kind: "group", stimulus: [part(1)], questions: [{ parts: [part(2)] }] }] }).success);
  assert.ok(!saveItemsSchema.safeParse({ ...base, items: [{ kind: "single", questions: [{ parts: [part(1)], answer: 1 }] }] }).success);
});

test("with no chapter yet, every question is a draft", async () => {
  const t = await bankWithTree();
  const res = await saveCutQuestions(t.db, paper({ cls: t.cls, sub: t.sub }), null);
  assert.strictEqual(res.readyCount, 0);
});

test("the same picture twice in one save is refused before anything is written", async () => {
  const t = await bankWithTree();
  const p = paper({ cls: t.cls, sub: t.sub });
  p.items[1].questions[0].parts = [part(1)];
  await assert.rejects(saveCutQuestions(t.db, p, null), BankError);
  assert.strictEqual(t.db.rows("qb_uploads").length, 0);
});

test("listing filters by place, type, tag, draft and text, and pages through", async () => {
  const t = await bankWithTree();
  await saveCutQuestions(t.db, paper({ cls: t.cls, sub: t.sub, ch: t.ch }), null);
  await saveCutQuestions(t.db, paper({ cls: t.cls, sub: t.other }, { labels: { difficulty: "HARD", tags: ["বোর্ড"] } }), null);
  await addManualQuestion(
    t.db,
    {
      qtype: "CQ",
      placement: { classId: t.cls, subjectId: t.sub, chapterId: t.ch },
      questionText: "একটি কণার বেগ 5 m/s",
      cqParts: [{ label: "ক", marks: 1, text: "বেগ কাকে বলে?" }],
    },
    null
  );

  const all = await listQuestions(t.db, {});
  assert.strictEqual(all.cards.reduce((s, c) => s + c.questions.length, 0), 9);
  const physics = await listQuestions(t.db, { subjectId: t.sub });
  assert.strictEqual(physics.cards.reduce((s, c) => s + c.questions.length, 0), 5);
  const cq = await listQuestions(t.db, { qtype: "CQ" });
  assert.strictEqual(cq.cards.length, 1);
  assert.strictEqual(cq.cards[0].questions[0].cqParts[0].text, "বেগ কাকে বলে?");
  const board = await listQuestions(t.db, { tag: "বোর্ড" });
  assert.ok(board.cards.every((c) => c.questions.every((q) => q.subjectId === t.other)));
  const noChapter = await listQuestions(t.db, { chapterNone: true });
  assert.ok(noChapter.cards.every((c) => c.questions.every((q) => q.chapterId === null)));
  const drafts = await listQuestions(t.db, { status: "DRAFT", subjectId: t.sub });
  assert.strictEqual(drafts.cards.length, 1);
  const found = await listQuestions(t.db, { search: "কণার বেগ" });
  assert.strictEqual(found.cards.length, 1);
  const group = all.cards.find((c) => c.kind === "group");
  assert.ok(group?.stimulus?.parts.length, "the passage picture comes with its card");
  assert.strictEqual(group?.sourceName, "ভেক্টর মডেল টেস্ট");
  assert.strictEqual(all.hasMore, false);
});

test("more than one page of questions says there is more", async () => {
  const t = await bankWithTree();
  const items = Array.from({ length: 45 }, (_, i) => ({ kind: "single" as const, questions: [{ parts: [part(100 + i)], answer: 1, sourceNo: i + 1 }] }));
  await saveCutQuestions(t.db, { ...paper({ cls: t.cls, sub: t.sub, ch: t.ch }), items }, null);
  const p0 = await listQuestions(t.db, { page: 0 });
  const p1 = await listQuestions(t.db, { page: 1 });
  assert.strictEqual(p0.cards.length, 40);
  assert.ok(p0.hasMore);
  assert.strictEqual(p1.cards.length, 5);
  assert.ok(!p1.hasMore);
  assert.strictEqual(p0.cards[0].questions[0].sourceNo, 1, "a paper keeps its printed order");
});

test("a typed question needs text or a picture, and a CQ has no option answer", async () => {
  const t = await bankWithTree();
  await assert.rejects(addManualQuestion(t.db, { qtype: "MCQ", placement: { classId: t.cls, subjectId: t.sub } }, null), BankError);
  await assert.rejects(
    addManualQuestion(t.db, { qtype: "CQ", placement: { classId: t.cls, subjectId: t.sub }, questionText: "x", answer: 1 }, null),
    BankError
  );
});

// ---------------------------------------------------------------- changing and deleting

test("giving a draft its answer makes it ready; taking the chapter away makes it a draft again", async () => {
  const t = await bankWithTree();
  await saveCutQuestions(t.db, paper({ cls: t.cls, sub: t.sub, ch: t.ch }), null);
  const draft = t.db.rows("qb_questions").find((q) => q.answer === null)!;
  const q1 = await updateQuestion(t.db, draft.id, { answer: 1, tags: ["গুরুত্বপূর্ণ"] }, U(500));
  assert.strictEqual(q1.status, "READY");
  assert.deepStrictEqual(q1.tags, ["গুরুত্বপূর্ণ"]);
  const q2 = await updateQuestion(t.db, draft.id, { chapterId: null }, null);
  assert.strictEqual(q2.status, "DRAFT");
  await assert.rejects(updateQuestion(t.db, draft.id, { status: "READY" }, null), BankError);
  await assert.rejects(updateQuestion(t.db, draft.id, { subjectId: t.sub, chapterId: U(77) }, null), BankError);
});

test("bulk moves, labels and readies; questions that can't be ready stay drafts", async () => {
  const t = await bankWithTree();
  await saveCutQuestions(t.db, paper({ cls: t.cls, sub: t.sub }), null);
  const ids = t.db.rows("qb_questions").map((q) => q.id);
  const moved = await bulkUpdate(t.db, { ids, placement: { classId: t.cls, subjectId: t.sub, chapterId: t.ch, topicId: null } }, null);
  assert.strictEqual(moved.changed, 4);
  assert.deepStrictEqual(
    t.db.rows("qb_questions").map((q) => q.status).sort(),
    ["DRAFT", "READY", "READY", "READY"]
  );
  const ready = await bulkUpdate(t.db, { ids, status: "READY" }, null);
  assert.strictEqual(ready.keptDraft, 1);
  await bulkUpdate(t.db, { ids, difficulty: "EASY", addTags: ["বোর্ড"], removeTags: ["মডেল টেস্ট"] }, null);
  assert.ok(t.db.rows("qb_questions").every((q) => q.difficulty === "EASY" && q.tags.join() === "বোর্ড"));
  await assert.rejects(bulkUpdate(t.db, { ids, placement: { classId: t.cls, subjectId: t.other, chapterId: t.ch, topicId: null } }, null), BankError);
});

test("deleting the last question of a passage removes the passage and frees its pictures", async () => {
  const t = await bankWithTree();
  await saveCutQuestions(t.db, paper({ cls: t.cls, sub: t.sub, ch: t.ch }), null);
  const grouped = t.db.rows("qb_questions").filter((q) => q.stimulus_id);
  const first = await deleteQuestions(t.db, [grouped[0].id]);
  assert.strictEqual(first.deleted, 1);
  assert.deepStrictEqual(first.unusedKeys, [part(4).key]);
  assert.strictEqual(t.db.rows("qb_stimuli").length, 1, "the passage still has a question");
  const second = await deleteQuestions(t.db, [grouped[1].id]);
  assert.deepStrictEqual(second.unusedKeys.sort(), [part(3).key, part(5).key].sort());
  assert.strictEqual(t.db.rows("qb_stimuli").length, 0);
  assert.deepStrictEqual(await deleteQuestions(t.db, [U(404)]), { deleted: 0, unusedKeys: [] });
});
