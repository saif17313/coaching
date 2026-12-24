import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { centreTaxonomy, isCentreClass } from "../src/lib/question-bank/class-scope";

// Owner 2026-12-24: only Class 6–10 (SSC) anywhere on the site; no HSC or admission prep.
test("only Class 6–10 classes are offered from the question-bank list", () => {
  for (const n of ["ষষ্ঠ শ্রেণি", "সপ্তম শ্রেণি", "অষ্টম শ্রেণি", "নবম-দশম (SSC)", "Class 9"]) assert.ok(isCentreClass(n), n);
  for (const n of ["একাদশ-দ্বাদশ (HSC)", "ভর্তি প্রস্তুতি", "HSC 2027", "Admission", "Class 11"]) assert.ok(!isCentreClass(n), n);
  const t = centreTaxonomy({
    classes: [{ id: "c9", parentId: null, name: "নবম-দশম (SSC)" }, { id: "hsc", parentId: null, name: "একাদশ-দ্বাদশ (HSC)" }],
    subjects: [{ id: "s1", parentId: "c9" }, { id: "s2", parentId: "hsc" }],
    chapters: [{ id: "ch1", parentId: "s1" }, { id: "ch2", parentId: "s2" }],
    topics: [{ id: "t1", parentId: "ch1" }, { id: "t2", parentId: "ch2" }],
    subtopics: [{ id: "x1", parentId: "t1" }, { id: "x2", parentId: "t2" }],
  });
  assert.deepEqual([t.classes, t.subjects, t.chapters, t.topics, t.subtopics].map((l) => l.map((n) => n.id)), [["c9"], ["s1"], ["ch1"], ["t1"], ["x1"]]);
});

test("no HSC or admission choices are offered in website and batch forms", () => {
  for (const f of ["src/components/portal/WebsiteQuickContent.tsx", "src/components/website/ReviewSubmit.tsx", "src/components/portal/TeacherBatchStudio.tsx", "src/components/portal/TeacherManagement.tsx", "src/lib/question-bank/model.ts"]) {
    const s = readFileSync(f, "utf8");
    assert.ok(!/HSC|ভর্তি পরীক্ষা/.test(s), f);
  }
  // Results editor: the exam list has no HSC or admission test (an "Admission" notice category is about joining the centre).
  assert.match(readFileSync("src/components/portal/WebsiteQuickContent.tsx", "utf8"), /\['SSC','JSC','Olympiad','Board scholarship'\]/);
});
