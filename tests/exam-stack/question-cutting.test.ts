import test from "node:test";
import assert from "node:assert/strict";

// Cutting questions from a printed paper: light-gray a b c d circles inside the lines, as on the
// Shifat's Tales papers (Vector, Ideal Gas).
import { cropGray, findOptions, refineBoxes, stackParts } from "../../src/features/question-sets/lib/crop";
import type { Box } from "../../src/features/question-sets/lib/types";
import { answerMarks, takeOutSolutions, type TextItem } from "../../src/features/question-sets/lib/solution";

type Paint = (x: number, y: number) => number | null; // a gray level, or null for paper

/** A paper page (tone 250) with print painted by the functions; the darkest wins. */
function page(w: number, h: number, ...fs: Paint[]) {
  const data = new Uint8Array(w * h).fill(250);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      for (const f of fs) {
        const v = f(x, y);
        if (v != null && v < data[y * w + x]) data[y * w + x] = v;
      }
  return { w, h, data };
}
/** an option circle printed light gray, with a small letter inside */
const ring = (cx: number, cy: number, r: number, tone = 222): Paint => (x, y) => {
  const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
  if (d <= r && d >= r - 2) return tone;
  if (Math.abs(x + 0.5 - cx) < 4 && Math.abs(y + 0.5 - cy) < 5 && (x + y) % 3 !== 0) return 40;
  return null;
};
/** a dark round letter of the option text (the Q of "P − Q"): a thick ring a bit smaller than the circles */
const letterQ = (cx: number, cy: number, r: number): Paint => (x, y) => {
  const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
  if (d <= r && d >= r - 4) return 20;
  if (x > cx && y > cy && Math.abs(x - cx - (y - cy)) < 2 && d < r + 4) return 20; // its tail
  return null;
};
const bar = (x0: number, y0: number, x1: number, y1: number): Paint => (x, y) => (x >= x0 && x < x1 && y >= y0 && y < y1 ? 20 : null);

const PAGE_W = 2125; // a letter page at about 250 dpi, as the upload reads PDFs

/** one question: a stem line, then 2x2 options with faint circles at the given rows */
function question(top: number, withQ = false) {
  const fs: Paint[] = [bar(60, top, 700, top + 26)]; // the stem
  const rows = [top + 70, top + 130];
  for (const cy of rows)
    for (const cx of [80, 500]) {
      fs.push(ring(cx, cy, 18));
      fs.push(bar(cx + 30, cy - 12, cx + 70, cy + 12));
      if (withQ) fs.push(letterQ(cx + 110, cy + 2, 14));
      fs.push(bar(cx + 140, cy - 12, cx + 220, cy + 12));
    }
  return fs;
}

test("light-gray circles inside the lines are found as the options, and print dark", () => {
  const g = page(PAGE_W, 200, ...question(10));
  const box: Box = { id: "q", x: 0, y: 0, w: PAGE_W, h: 200, type: "question", numx: null, groupSize: 0, col: 0 };
  const r = cropGray(g, box, false, true);
  assert.ok(r.opts, "options found");
  assert.equal(r.opts.arrangement, "grid");
  // after the crop is trimmed the circles keep their size and sit at the starts of the rows
  for (const m of r.opts.markers) assert.ok(Math.abs(m[2] - m[0] - 36) <= 6, `marker ${JSON.stringify(m)}`);
  // the stored image shows the circle that was printed light
  const m = r.opts.markers[0];
  let dark = 0;
  for (let y = m[1]; y < m[3]; y++) for (let x = m[0]; x < m[2]; x++) if (r.clean.data[y * r.clean.w + x] < 140) dark++;
  assert.ok(dark > 60, `circle drawn dark (${dark} px)`);
});

test("round letters inside the option texts lose to the circles that start the rows", () => {
  const g = page(PAGE_W, 200, ...question(10, true));
  const opts = findOptions({ ...g, data: g.data.slice() }, g, PAGE_W).opts;
  assert.ok(opts, "options found");
  assert.equal(opts.arrangement, "grid");
  const xs = opts.markers.map((m) => Math.round((m[0] + m[2]) / 2));
  assert.deepEqual(xs.map((x) => (Math.abs(x - 80) < 8 ? "a" : Math.abs(x - 500) < 8 ? "b" : x)), ["a", "b", "a", "b"]);
});

test("a box that ends at the text baseline grows over the faint circles below it", () => {
  const g = page(PAGE_W, 400, ...question(20));
  // detection saw the stem and the option texts, but cut the circles' bottom and left
  const box: Box = { id: "q", x: 100, y: 15, w: 650, h: 135, type: "question", numx: null, groupSize: 0, col: 0 };
  refineBoxes(g, [box], [[0, 1000]]);
  assert.ok(box.x <= 60, `left edge reaches the circles (x ${box.x})`);
  assert.ok(box.y + box.h >= 20 + 130 + 18, `bottom reaches the last circles (bottom ${box.y + box.h})`);
  assert.ok(box.y + box.h < 400, "stops on paper");
});

test("refined boxes never grow into the next question", () => {
  const g = page(PAGE_W, 420, ...question(20), ...question(210));
  const a: Box = { id: "a", x: 100, y: 15, w: 650, h: 135, type: "question", numx: null, groupSize: 0, col: 0 };
  const b: Box = { id: "b", x: 55, y: 205, w: 700, h: 170, type: "question", numx: null, groupSize: 0, col: 0 };
  refineBoxes(g, [a, b], [[0, 1000]]);
  assert.ok(a.y + a.h <= b.y, `first ends (${a.y + a.h}) before the second starts (${b.y})`);
});

test("parts of a question split over a column are stacked, text lined up", () => {
  const mk = (w: number, h: number, x0: number) => {
    const p = page(w, h, bar(x0, 10, x0 + 200, 30));
    return { clean: p, raw: { ...p, data: p.data.slice() } };
  };
  const s = stackParts([mk(500, 40, 40), mk(400, 40, 10)], 0, PAGE_W);
  assert.equal(s.tops.length, 2);
  assert.ok(s.clean.h >= 80, "both parts in one image");
  assert.ok(s.shifts[1] > 0, "the second part moves right to the first part's indent");
});

// Papers with solutions: "উত্তর: d" and "সমাধান: ..." after each question's options.

const word = (str: string, x: number, y: number, w = 60): TextItem => ({ str, x, y, w, h: 40 });
const box = (id: string, type: Box["type"], y: number, h: number, x = 160): Box => ({ id, x, y, w: 820, h, type, numx: null, groupSize: 2, col: 0 });

test("answer lines are read with their letter, and only where a line starts with them", () => {
  const marks = answerMarks([
    word("উত্তর:", 170, 500), word("d", 245, 500, 14), // the answer line
    word("উত্তরঃ", 170, 900), word("(খ)", 250, 900, 30),
    word("Ans:", 170, 1300), word("c", 230, 1300, 14),
    word("নিচের", 170, 1700), word("প্রশ্নের", 240, 1700), word("উত্তর", 310, 1700), word("দাও", 380, 1700), // inside a sentence
    word("উত্তর", 170, 2100), word("দাও।", 240, 2100), // a wrapped "উত্তর দাও"
    word("উত্তর:", 1100, 2300), word("a", 1175, 2300, 14), // right column, with the left column's text ending well before it
    word("দুটি", 1000, 2300, 40),
  ]);
  assert.deepEqual(
    marks.map((m) => [Math.round(m.y), m.answer]),
    [[500, "ঘ"], [900, "খ"], [1300, "গ"], [2300, "ক"]],
  );
});

test("solutions are taken out, questions keep their options and get the answer", () => {
  // Q1 runs on into its answer and solution; then a solution block; Q2's options go over the page
  // break, and the next page starts with them, then the answer and solution
  const q1 = box("q1", "question", 100, 600);
  const sol1 = box("s1", "stimulus", 720, 400);
  const q2 = box("q2", "question", 1200, 300);
  const top = box("c2", "continuation", 60, 500);
  const q3 = box("q3", "question", 700, 300);
  const drop = takeOutSolutions([
    { ordered: [q1, sol1, q2], marks: answerMarks([word("উত্তর:", 170, 420), word("b", 245, 420, 14)]), text: [] },
    { ordered: [top, q3], marks: answerMarks([word("উত্তর:", 170, 160), word("d", 245, 160, 14)]), text: [] },
  ]);
  assert.deepEqual([...drop].sort(), ["s1"]);
  assert.ok(q1.y + q1.h <= 420, "the first question ends above its answer line");
  assert.equal(q1.answer, "খ");
  assert.equal(top.type, "continuation");
  assert.ok(top.y + top.h <= 160, "the carried options stay, the answer and solution go");
  assert.equal(q2.answer, "ঘ");
  assert.equal(q3.answer, undefined);
});

test("a real stimulus after a solution stays", () => {
  const q1 = box("q1", "question", 100, 300);
  const sol = box("s", "stimulus", 420, 300);
  const stim = box("st", "stimulus", 760, 200);
  const q2 = box("q2", "question", 980, 300);
  const drop = takeOutSolutions([
    {
      ordered: [q1, sol, stim, q2],
      marks: answerMarks([word("উত্তর:", 170, 430), word("a", 245, 430, 14)]),
      text: [word("নিচের", 170, 770), word("উদ্দীপকটি", 240, 770, 90), word("পড়ে", 340, 770)],
    },
  ]);
  assert.deepEqual([...drop], ["s"]);
});

test("a paper without answer lines is left as it is", () => {
  const q = box("q", "question", 100, 300);
  const s = box("s", "stimulus", 420, 300);
  assert.equal(takeOutSolutions([{ ordered: [q, s], marks: [], text: [] }]).size, 0);
  assert.equal(s.type, "stimulus");
});
