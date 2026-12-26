import test from "node:test";
import assert from "node:assert/strict";
import { bankPlaceFor, classNumberOf } from "../../src/features/exam-wizard/bank-place";

const classes = [
  { id: "ssc", parentId: null, name: "নবম-দশম (SSC)" },
  { id: "hsc", parentId: null, name: "একাদশ-দ্বাদশ (HSC)" },
  { id: "c6", parentId: null, name: "ষষ্ঠ শ্রেণি" },
  { id: "c8", parentId: null, name: "অষ্টম শ্রেণি" },
];
const subjects = [
  { id: "gm", parentId: "ssc", name: "সাধারণ গণিত" },
  { id: "hm", parentId: "ssc", name: "উচ্চতর গণিত" },
  { id: "m8", parentId: "c8", name: "গণিত" },
  { id: "s8", parentId: "c8", name: "বিজ্ঞান" },
  { id: "m6", parentId: "c6", name: "গণিত" },
];

test("class numbers are read from English, Bangla digits and Bangla ordinals", () => {
  assert.equal(classNumberOf("Class 8"), 8);
  assert.equal(classNumberOf("class_10"), 10);
  assert.equal(classNumberOf("অষ্টম শ্রেণি"), 8);
  assert.equal(classNumberOf("৯ম শ্রেণি"), 9);
  assert.equal(classNumberOf("HSC"), null);
});

test("a batch opens the bank at its own class and subject", () => {
  assert.deepEqual(bankPlaceFor({ level: "Class 8", batchName: "", subjectTitle: "Mathematics" }, classes, subjects), { classId: "c8", subjectId: "m8" });
  assert.deepEqual(bankPlaceFor({ level: "Class 9", batchName: "", subjectTitle: "General Mathematics" }, classes, subjects), { classId: "ssc", subjectId: "gm" });
  assert.deepEqual(bankPlaceFor({ level: "Class 10", batchName: "", subjectTitle: "Higher Mathematics" }, classes, subjects), { classId: "ssc", subjectId: "hm" });
  assert.deepEqual(bankPlaceFor({ level: "Class 9", batchName: "", subjectTitle: "Mathematics" }, classes, subjects), { classId: "ssc", subjectId: "gm" });
  assert.deepEqual(bankPlaceFor({ level: "", batchName: "Class 6 Mathematics (Demo)", subjectTitle: "Mathematics" }, classes, subjects), { classId: "c6", subjectId: "m6" });
  assert.deepEqual(bankPlaceFor({ level: "Class 7", batchName: "", subjectTitle: "Mathematics" }, classes, subjects), { classId: null, subjectId: null });
});
