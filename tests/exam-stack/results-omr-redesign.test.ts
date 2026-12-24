import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

/**
 * The exam results sheet, the exam OMR page and the OMR scanner page now use
 * the UI kit and Bengali labels. These checks keep the page guides in step
 * with the buttons, and keep the pages on kit tokens.
 */

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");

// EduCentre: marks are checked and published in the portal's result sheet; the exam studio shows the scanned parts.
const RESULTS = ["src/app/portal/exam-studio/exams/[examId]/page.tsx", "src/features/exam-manage/ResultEntry.tsx"];
const EXAM_OMR = [
  "src/app/portal/exam-studio/exams/[examId]/omr/page.tsx",
  "src/app/portal/exam-studio/exams/[examId]/omr/omr-setup-form.tsx",
  "src/app/portal/exam-studio/exams/[examId]/omr/cq-strip-form.tsx",
  "src/components/omr/omr-scan-list.tsx",
];
const SCANNER = ["src/app/portal/exam-studio/scanner/page.tsx", "src/app/portal/exam-studio/scanner/device-panel.tsx", "src/components/omr/omr-scan-list.tsx"];
const ALL = [...new Set([...RESULTS, ...EXAM_OMR, ...SCANNER])];

const source = (files: string[]) => files.map(read).join("\n");

/** The text of one guide entry (from its id to the next id) in a guide file. */
function guideBlock(file: string, id: string): string {
  const text = read(file);
  const start = text.indexOf(`id: "${id}"`);
  assert.ok(start >= 0, `guide ${id} not found`);
  const next = text.indexOf("\n    id: ", start + 1);
  return text.slice(start, next < 0 ? undefined : next);
}

const boldLabels = (text: string) => [...text.matchAll(/\*\*(.+?)\*\*/g)].map((m) => m[1]);

describe("results and OMR redesign: guides name the real buttons", () => {
  const cases: Array<[string, string[]]> = [
    ["t-exam-results", RESULTS],
    ["t-exam-omr", EXAM_OMR],
    ["t-omr-scanner", SCANNER],
  ];
  for (const [id, files] of cases) {
    it(`every bold label in ${id} is on its page`, () => {
      const code = source(files);
      // App screens are named in the guide but live in the scanner app, not here.
      const appOnly = new Set(["Shifat's Tale", "Scan QR"]);
      for (const label of boldLabels(guideBlock("src/content/guides/teacher.ts", id))) {
        if (appOnly.has(label)) continue;
        assert.ok(code.includes(label), `"${label}" from guide ${id} is not in ${files.join(", ")}`);
      }
    });
  }

  it("system guide uses the new names", () => {
    const system = read("src/content/guides/system.ts");
    for (const old of ["Print OMR sheets", "Pair a phone", "Publish Results to Students", "Scans that need you"]) {
      assert.ok(!system.includes(`**${old}**`), `system guide still says ${old}`);
    }
    for (const label of ["OMR শিট প্রিন্ট", "ফোন জোড়া লাগান", "ফল প্রকাশ করুন"]) {
      assert.ok(system.includes(`**${label}**`), `system guide is missing ${label}`);
    }
  });
});

describe("results and OMR redesign: UI kit rules", () => {
  it("uses tokens, not raw colours or old palette classes", () => {
    for (const file of ALL) {
      const code = read(file).replace(/^\s*(\/\/|\*).*$/gm, "");
      assert.ok(!/#[0-9a-fA-F]{3,8}\b/.test(code), `${file} has a raw hex colour`);
      assert.ok(
        !/\b(?:bg|text|border)-(?:gray|slate|zinc|red|green|emerald|amber|yellow|blue)-\d{2,3}\b/.test(code),
        `${file} has an old palette class`
      );
      assert.ok(!/\bbg-white\b/.test(code), `${file} uses bg-white instead of bg-card`);
    }
  });

  it("asks before removing a phone or discarding a scan", () => {
    assert.ok(!read("src/app/portal/exam-studio/scanner/device-panel.tsx").includes("window.confirm"));
    assert.ok(read("src/app/portal/exam-studio/scanner/device-panel.tsx").includes("<ConfirmDialog"));
    assert.ok(read("src/components/omr/omr-scan-list.tsx").includes("<ConfirmDialog"));
  });

  it("keeps the old English headers off these pages", () => {
    const code = source(ALL);
    for (const old of ["Results Sheet", "Back to Examinations", "Scanner phones", "Save OMR settings", "Scans that need you", "DashboardPageHeader"]) {
      assert.ok(!code.includes(old), `"${old}" is still on a redesigned page`);
    }
  });
});
