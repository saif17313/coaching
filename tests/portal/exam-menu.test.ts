import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { isActive, type XsNavItem } from "../../src/features/exam-stack-shell/XsNav";

const S = "/portal/exam-studio";
const ITEMS: XsNavItem[] = [
  { key: "bank", href: `${S}?tab=bank`, label: "", tabs: ["bank"], defaultTab: "bank" },
  { key: "upload", href: `${S}?tab=extract`, label: "", tabs: ["extract", "answer"] },
  { key: "generate", href: `${S}?tab=generate`, label: "", tabs: ["generate"] },
  { key: "exams", href: `${S}/exams`, label: "" },
  { key: "scanner", href: `${S}/scanner`, label: "" },
  { key: "results", href: `${S}?tab=exams`, label: "", tabs: ["exams"] },
  { key: "guide", href: `${S}/guide`, label: "" },
];
const lit = (path: string, tab: string | null) => ITEMS.filter((it) => isActive(path, tab, it, ITEMS)).map((it) => it.key);

test("exactly one menu item lights for each exam page", () => {
  assert.deepEqual(lit(S, null), ["bank"]);
  assert.deepEqual(lit(S, "bank"), ["bank"]);
  assert.deepEqual(lit(S, "answer"), ["upload"]);
  assert.deepEqual(lit(S, "generate"), ["generate"]);
  assert.deepEqual(lit(S, "exams"), ["results"]);
  assert.deepEqual(lit(`${S}/exams`, null), ["exams"]);
  assert.deepEqual(lit(`${S}/exams/abc/omr/sheet`, null), ["exams"]);
  assert.deepEqual(lit(`${S}/scanner`, null), ["scanner"]);
  assert.deepEqual(lit(`${S}/guide`, null), ["guide"]);
});

test("the teacher menu lists every exam page, including the ones that only had portal cards before", () => {
  const layout = readFileSync("src/app/portal/exam-studio/layout.tsx", "utf8");
  for (const href of ["?tab=bank", "?tab=extract", "?tab=generate", "/exams`", "/scanner`", "?tab=exams", "?tab=practice", "/guide`"]) assert.ok(layout.includes(href), href);
});
