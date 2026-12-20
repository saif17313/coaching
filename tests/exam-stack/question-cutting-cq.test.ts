import test from "node:test";
import assert from "node:assert/strict";

// Cutting creative questions (সৃজনশীল) from a printed paper, as on the Shifat's Tales CQ papers:
// two columns, numbers 01-04 with a stem and ক খ গ ঘ under each, a picture printed before the number
// whose stem asks for it, and in the solution papers "উত্তর:" / "সমাধান:" after each question.
import { cqBoxes, isCqPaper, type CqPage } from "../../src/features/question-sets/lib/cq";
import type { Box } from "../../src/features/question-sets/lib/types";
import type { TextItem } from "../../src/features/question-sets/lib/solution";

const PAGE_W = 2125; // a letter page at about 250 dpi, as the upload reads PDFs
const PAGE_H = 2750;
const COLS: [number, number][] = [
  [40, 1050],
  [1080, 2090],
];
const LINE = 40; // text height
const STEP = 52; // line pitch

/** A paper page (tone 250) with dark rectangles where something is printed. */
function paper(rects: [number, number, number, number][]) {
  const data = new Uint8Array(PAGE_W * PAGE_H).fill(250);
  for (const [x0, y0, x1, y1] of rects)
    for (let y = Math.max(0, y0); y < Math.min(PAGE_H, y1); y++) data.fill(20, y * PAGE_W + Math.max(0, x0), y * PAGE_W + Math.min(PAGE_W, x1));
  return { w: PAGE_W, h: PAGE_H, data };
}

/** Text written line by line: each line's words become text items, and their ink a bar. */
class Writer {
  text: TextItem[] = [];
  ink: [number, number, number, number][] = [];
  line(x: number, y: number, words: string[]) {
    let cx = x;
    for (const w of words) {
      const width = 22 * Math.max(2, [...w].length);
      this.text.push({ str: w, x: cx, y, w: width, h: LINE });
      this.ink.push([cx, y + 6, cx + width, y + LINE - 4]);
      cx += width + 18;
    }
  }
  /** a question: its number, a stem of `stem` lines, then ক খ গ ঘ; returns the y after it */
  question(col: number, y: number, no: number, stem: string[][]) {
    const x = COLS[col][0] + 20;
    stem.forEach((words, i) => this.line(i === 0 ? x : x + 70, y + i * STEP, i === 0 ? [`0${no}.`, ...words] : words));
    let at = y + stem.length * STEP;
    for (const p of ["ক.", "খ.", "গ.", "ঘ."]) {
      this.line(x + 70, at, [p, "প্রশ্নের", "অংশ", "লেখা"]);
      at += STEP;
    }
    return at;
  }
}

const STEM = [
  ["একটি", "নদীর", "প্রস্থ", "দেওয়া", "আছে"],
  ["স্রোতের", "বেগ", "আর", "নৌকার", "বেগ"],
];

/** The detector's boxes: here, one rough box per question as the picture alone would find them. */
const box = (x: number, y: number, x1: number, y1: number, type: Box["type"] = "question"): Box => ({
  id: `b${x}_${y}`,
  x,
  y,
  w: x1 - x,
  h: y1 - y,
  type,
  numx: null,
  groupSize: 2,
  col: x < 1060 ? 0 : 1,
});

let ids = 0;
const newId = (p: string) => `${p}_${ids++}`;

/** The test paper: header, heading, Q1 and Q2 (with Q3's river picture under it) in column 1, Q3 and Q4 in column 2. */
function cqPaper(opts: { printedOrder?: boolean } = {}) {
  const w = new Writer();
  w.line(700, 80, ["SHIFAT'S", "TALES"]);
  w.line(1500, 200, ["FULL", "MARKS:", "20"]);
  w.line(60, 300, ["সৃজনশীল", "প্রশ্ন"]);
  let y = w.question(0, 380, 1, STEM);
  y = w.question(0, y + 60, 2, STEM);
  const picture: [number, number, number, number] = [150, y + 80, 900, y + 420];
  w.ink.push(picture);
  // a printed-order text layer puts ি/ে before the letter: "িচেত্র" for "চিত্রে"
  const askStem = opts.printedOrder
    ? [["িচেত্র", "েদখােনা", "নদীেত", "েনৗকা"], ["েবগ", "েদওয়া", "আেছ"]]
    : [["চিত্রে", "দেখানো", "নদীতে", "নৌকা"], ["বেগ", "দেওয়া", "আছে"]];
  const y2 = w.question(1, 380, 3, askStem);
  w.question(1, y2 + 60, 4, STEM);
  const boxes = [box(50, 290, 1040, y - 200), box(50, y - 200, 1040, picture[3] + 10), box(1090, 370, 2080, y2), box(1090, y2 + 50, 2080, y2 + 520)];
  const page: CqPage = { w: PAGE_W, h: PAGE_H, cols: COLS, boxes, text: w.text, gray: paper(w.ink) };
  return { page, picture };
}

test("a CQ paper is told apart from an MCQ one", () => {
  const { page } = cqPaper();
  assert.equal(isCqPaper([page]), true);
  const mcq = { ...page, text: page.text.map((t) => (t.str === "সৃজনশীল" ? { ...t, str: "বহুনির্বাচনী" } : t)) };
  assert.equal(isCqPaper([mcq]), false);
});

test("one box per number, stem and ক–ঘ together, the header and heading left out", () => {
  const { page } = cqPaper();
  const res = cqBoxes([page], newId);
  assert.equal(res.fromText, true);
  assert.equal(res.questions, 4);
  const qs = res.boxes[0].filter((b) => b.type === "question");
  // the heading ends at y 340: the first question starts below it
  assert.ok(qs[0].y > 340, `Q1 starts at ${qs[0].y}`);
  for (const q of qs) assert.ok(q.h >= 5 * STEP + 20, `a question box holds its stem and ক–ঘ (h ${q.h})`);
  // nothing from the paper's header becomes a box
  assert.ok(res.boxes[0].every((b) => b.y > 280), "no box over the header");
});

test("a picture printed before a number that asks for it goes with that question", () => {
  for (const printedOrder of [false, true]) {
    const { page, picture } = cqPaper({ printedOrder });
    const res = cqBoxes([page], newId);
    assert.equal(res.movedPictures, 1, `printed order: ${printedOrder}`);
    const pic = res.boxes[0].find((b) => b.cqNext);
    assert.ok(pic, "the picture is its own box");
    assert.equal(pic!.type, "continuation");
    assert.ok(Math.abs(pic!.y - picture[1]) < 10 && Math.abs(pic!.y + pic!.h - picture[3]) < 10);
    const q2 = res.boxes[0].filter((b) => b.type === "question")[1];
    assert.ok(q2.y + q2.h <= picture[1], "Q2 stops above the picture");
  }
});

test("a solution paper: the answers and working are left out", () => {
  const w = new Writer();
  w.line(60, 300, ["সৃজনশীল", "প্রশ্ন"]);
  const y = w.question(0, 380, 1, STEM);
  w.line(60, y + 20, ["উত্তর:"]);
  w.line(60, y + 20 + STEP, ["সমাধান:"]);
  for (let i = 0; i < 6; i++) w.line(100, y + 20 + (2 + i) * STEP, ["সমাধানের", "লাইন", "এখানে"]);
  const solEnd = y + 20 + 8 * STEP;
  const y2 = w.question(0, solEnd + 40, 2, STEM);
  w.line(60, y2 + 20, ["উত্তর:"]);
  for (let i = 0; i < 4; i++) w.line(100, y2 + 20 + (1 + i) * STEP, ["আরও", "সমাধান"]);
  const boxes = [box(50, 290, 1040, solEnd), box(50, solEnd, 1040, y2 + 20 + 5 * STEP)];
  const page: CqPage = { w: PAGE_W, h: PAGE_H, cols: COLS, boxes, text: w.text, gray: paper(w.ink) };
  assert.equal(isCqPaper([page]), true);
  const res = cqBoxes([page], newId);
  assert.equal(res.questions, 2);
  assert.equal(res.solutions, true);
  const all = res.boxes[0];
  assert.equal(all.length, 2, "only the two questions");
  assert.ok(all[0].y + all[0].h < y + 20, "Q1 stops before its উত্তর line");
  assert.ok(all[1].y + all[1].h < y2 + 20, "Q2 stops before its উত্তর line");
});

test("a question running on to the next page as plain text keeps that part", () => {
  const w1 = new Writer();
  w1.line(60, 300, ["সৃজনশীল", "প্রশ্ন"]);
  w1.question(0, 380, 1, STEM);
  // Q2 starts at the bottom of the second column, its ক–ঘ go to the next page
  const x = COLS[1][0] + 20;
  w1.line(x, 2500, ["02.", "একটি", "গ্যাসের", "চাপ"]);
  w1.line(x + 70, 2500 + STEP, ["আয়তন", "দেওয়া", "আছে"]);
  const p1: CqPage = { w: PAGE_W, h: PAGE_H, cols: COLS, boxes: [box(50, 290, 1040, 900)], text: w1.text, gray: paper(w1.ink) };
  const w2 = new Writer();
  for (const [i, p] of ["ক.", "খ.", "গ.", "ঘ."].entries()) w2.line(130, 100 + i * STEP, [p, "প্রশ্নের", "অংশ"]);
  w2.line(60, 100 + 4 * STEP + 30, ["উত্তর:"]);
  // the picture-based boxes on this page start only at the solution
  const p2: CqPage = { w: PAGE_W, h: PAGE_H, cols: COLS, boxes: [box(50, 100 + 4 * STEP + 20, 1040, 900)], text: w2.text, gray: paper(w2.ink) };
  const res = cqBoxes([p1, p2], newId);
  assert.equal(res.questions, 2);
  const cont = res.boxes[1];
  assert.equal(cont.length, 1);
  assert.equal(cont[0].type, "continuation");
  assert.ok(cont[0].y <= 110 && cont[0].y + cont[0].h < 100 + 4 * STEP + 30, "ক–ঘ kept, the solution left out");
});

test("a photo (no text): the picture's boxes, with no separate passages", () => {
  const { page } = cqPaper();
  const boxes = [...page.boxes.slice(0, 3), { ...page.boxes[3], type: "stimulus" as const }];
  const res = cqBoxes([{ ...page, boxes, text: [] }], newId);
  assert.equal(res.fromText, false);
  assert.equal(res.boxes[0].length, 4);
  assert.ok(res.boxes[0].every((b) => b.type !== "stimulus" && b.groupSize === 1));
});
