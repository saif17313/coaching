import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { isActive, type XsNavItem } from "../../src/features/exam-stack-shell/XsNav";

const S = "/portal/exam-studio";
// the same three items as src/app/portal/exam-studio/layout.tsx (owner, 2026-12-26: 8 items to 3)
const ITEMS: XsNavItem[] = [
  { key: "exams", href: `${S}/exams`, label: "", alsoOn: [`${S}?tab=generate`, `${S}?tab=exams`, `${S}/scanner`] },
  { key: "bank", href: `${S}?tab=bank`, label: "", tabs: ["bank", "extract", "answer"], defaultTab: "bank" },
  { key: "practice", href: `${S}?tab=practice`, label: "", tabs: ["practice"] },
];
const lit = (path: string, tab: string | null) => ITEMS.filter((it) => isActive(path, tab, it, ITEMS)).map((it) => it.key);

test("exactly one of the three menu items lights for each exam page", () => {
  assert.deepEqual(lit(S, null), ["bank"]);
  assert.deepEqual(lit(S, "bank"), ["bank"]);
  assert.deepEqual(lit(S, "extract"), ["bank"]);
  assert.deepEqual(lit(S, "answer"), ["bank"]);
  assert.deepEqual(lit(S, "generate"), ["exams"]);
  assert.deepEqual(lit(S, "exams"), ["exams"]);
  assert.deepEqual(lit(S, "practice"), ["practice"]);
  assert.deepEqual(lit(`${S}/exams`, null), ["exams"]);
  assert.deepEqual(lit(`${S}/exams/abc/omr/sheet`, null), ["exams"]);
  assert.deepEqual(lit(`${S}/scanner`, null), ["exams"]);
  assert.deepEqual(lit(`${S}/scannerx`, null), []);
});

test("the menu has three items, and no exam page is deleted: scanner and guide stay reachable", () => {
  const layout = readFileSync("src/app/portal/exam-studio/layout.tsx", "utf8");
  const items = layout.slice(layout.indexOf("const ITEMS"), layout.indexOf("];", layout.indexOf("const ITEMS")));
  assert.equal((items.match(/\{ key:/g) ?? []).length, 3);
  for (const page of ["scanner", "guide", "exams"]) assert.ok(existsSync(`src/app/portal/exam-studio/${page}/page.tsx`), page);
  const settings = readFileSync("src/components/portal/ScannerPhoneSettings.tsx", "utf8");
  assert.ok(settings.includes('"/portal/exam-studio/scanner"'));
  const launcher = readFileSync("src/components/portal/ExamStudioLauncher.tsx", "utf8");
  assert.ok(launcher.includes("/portal/exam-studio/guide"));
});
