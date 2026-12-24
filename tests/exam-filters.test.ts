import test from "node:test";
import assert from "node:assert/strict";
import { examBatches, filterExams, isFiltered, parseExamFilter } from "../src/features/exam-manage/exam-filters";

const B1 = "11111111-1111-4111-8111-111111111111", B2 = "22222222-2222-4222-8222-222222222222";
const E = [
  { name: "অধ্যায় ৫ ক্লাস টেস্ট", batch_id: B1, batch: { id: B1, name: "Class 9 Alpha", code: "" }, exam_type: "class_test", status: "SCHEDULED" as const, exam_date: "2026-12-28" },
  { name: "মাসিক পরীক্ষা ডিসেম্বর", batch_id: B1, batch: { id: B1, name: "Class 9 Alpha", code: "" }, exam_type: "monthly", status: "RESULT_PUBLISHED" as const, exam_date: "2026-12-10" },
  { name: "Model test 1", batch_id: B2, batch: { id: B2, name: "Class 6 Beta", code: "" }, exam_type: "model_test", status: "DRAFT" as const, exam_date: "2026-11-30" },
];

test("the exam list filters by batch, type, status, date range and name words", () => {
  const f = (sp: Record<string, string>) => filterExams(E, parseExamFilter(sp)).map((e) => e.name);
  assert.equal(f({}).length, 3);
  assert.deepEqual(f({ batch: B2 }), ["Model test 1"]);
  assert.deepEqual(f({ type: "monthly" }), ["মাসিক পরীক্ষা ডিসেম্বর"]);
  assert.deepEqual(f({ status: "DRAFT" }), ["Model test 1"]);
  assert.deepEqual(f({ from: "2026-12-01", to: "2026-12-31" }), ["অধ্যায় ৫ ক্লাস টেস্ট", "মাসিক পরীক্ষা ডিসেম্বর"]);
  assert.deepEqual(f({ q: "model" }), ["Model test 1"]);
  assert.deepEqual(f({ q: "অধ্যায় ৫", batch: B1 }), ["অধ্যায় ৫ ক্লাস টেস্ট"]);
});

test("malformed filters are dropped, and the batch list counts each batch's exams", () => {
  const p = parseExamFilter({ batch: "x", type: "DROP TABLE", status: "nope", from: "2026-1-1", q: "  a  " });
  assert.deepEqual(p, { batch: "", type: "", status: "", from: "", to: "", q: "a" });
  assert.equal(isFiltered(parseExamFilter({})), false);
  assert.deepEqual(examBatches(E), [{ id: B2, name: "Class 6 Beta", count: 1 }, { id: B1, name: "Class 9 Alpha", count: 2 }]);
});
