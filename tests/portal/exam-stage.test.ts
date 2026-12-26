import test from "node:test";
import assert from "node:assert/strict";
import { examStage, stageLine } from "../../src/features/exam-manage/exam-stage";

test("an exam card shows one plain stage", () => {
  const base = { status: "COMPLETED" as const, students: 8, marked: 0, hasPaper: false };
  assert.equal(examStage(base), "PAPER");
  assert.equal(examStage({ ...base, hasPaper: true }), "SCAN");
  assert.equal(examStage({ ...base, hasPaper: true, marked: 5 }), "SCAN");
  assert.equal(examStage({ ...base, marked: 3 }), "SCAN");
  assert.equal(examStage({ ...base, hasPaper: true, marked: 8 }), "PUBLISH");
  assert.equal(examStage({ ...base, status: "RESULT_PUBLISHED", marked: 8 }), "PUBLISHED");
  assert.equal(examStage({ ...base, status: "ARCHIVED" }), "PUT_AWAY");
  assert.equal(examStage({ ...base, students: 0, hasPaper: true }), "SCAN");
  assert.equal(stageLine({ ...base, hasPaper: true, marked: 5 }), "৮ জনের ৫ জনের নম্বর এসেছে");
});
