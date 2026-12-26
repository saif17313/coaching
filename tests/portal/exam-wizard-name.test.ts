import test from "node:test";
import assert from "node:assert/strict";
import { fullMarks, nameIsBatch, readWizardDraft } from "../../src/features/exam-wizard/wizard-rules";

test("a batch's name in the exam name box is caught", () => {
  const batches = [{ name: "Class 8 Mathematics (Demo)" }];
  assert.equal(nameIsBatch("Class 8 Mathematics (Demo)", batches), true);
  assert.equal(nameIsBatch("  class 8 mathematics (demo) ", batches), true);
  assert.equal(nameIsBatch("অধ্যায় ৫ ক্লাস টেস্ট", batches), false);
  assert.equal(nameIsBatch("", batches), false);
});

test("full marks are MCQ plus CQ", () => {
  assert.deepEqual(fullMarks(20, 1, null), { mcq: 20, cq: 0, total: 20 });
  assert.deepEqual(fullMarks(25, 1, 50), { mcq: 25, cq: 50, total: 75 });
  assert.deepEqual(fullMarks(30, 0.5, 0), { mcq: 15, cq: 0, total: 15 });
});

test("a broken draft falls back to good defaults", () => {
  assert.equal(readWizardDraft(null).setCount, 4);
  assert.equal(readWizardDraft("{bad").shuffle, true);
  const d = readWizardDraft(JSON.stringify({ v: 1, questionIds: ["a", 3], setCount: 9, rollDigits: 3, hasCq: true, cqMarks: 40 }));
  assert.deepEqual([d.questionIds, d.setCount, d.rollDigits, d.hasCq, d.cqMarks], [["a"], 4, 3, true, 40]);
});

import { deleteBlocker } from "../../src/features/exam-wizard/wizard-rules";
test("an exam can be deleted only while nothing of a Student's is in it", () => {
  const none = { scans: 0, marked: 0, published: false, oldPapers: 0 };
  assert.equal(deleteBlocker(none), null);
  assert.match(deleteBlocker({ ...none, scans: 1 }) ?? "", /স্ক্যান/);
  assert.match(deleteBlocker({ ...none, marked: 2 }) ?? "", /নম্বর/);
  assert.match(deleteBlocker({ ...none, published: true }) ?? "", /ফল প্রকাশ/);
  assert.match(deleteBlocker({ ...none, oldPapers: 1 }) ?? "", /পুরনো/);
});
