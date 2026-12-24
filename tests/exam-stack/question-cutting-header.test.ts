import test from "node:test";
import assert from "node:assert/strict";

// Cutting questions from a page: the page's header (set name, title, a "Time: 50 Min" bar, a running
// head with a dotted rule) never joins the first question.
import { bodyRange } from "../../src/features/question-sets/lib/detect";
import { refineBoxes } from "../../src/features/question-sets/lib/crop";
import type { Box } from "../../src/features/question-sets/lib/types";

const W = 1500;
const H = 2000;

function mask(...rects: [number, number, number, number][]) {
  const ink = new Uint8Array(W * H);
  for (const [x0, y0, x1, y1] of rects) for (let y = y0; y < y1; y++) ink.fill(1, y * W + x0, y * W + x1);
  return ink;
}

/** question lines in each column, from y = 150 down the page */
function body(cols: [number, number][], inset = 0) {
  const r: [number, number, number, number][] = [];
  for (const [a, b] of cols) for (let y = 150; y < 1950; y += 60) r.push([a + inset, y, b - inset, y + 22]);
  return r;
}

test("a title that runs across only the first gap of a three-column page is header", () => {
  const cols: [number, number][] = [[30, 480], [520, 970], [1010, 1460]];
  const [top, bot] = bodyRange(mask([400, 20, 950, 50], ...body(cols)), W, H, cols);
  assert.ok(top >= 50 && top < 150, `header ends under the title (top ${top})`);
  assert.equal(bot, H);
});

test("a dotted rule across a narrow gap is header; a rule down the gap is not", () => {
  const cols: [number, number][] = [[30, 740], [752, 1460]];
  const dots: [number, number, number, number][] = [];
  for (let x = 30; x < 1460; x += 8) dots.push([x, 100, x + 3, 104]);
  const [top] = bodyRange(mask(...dots, ...body(cols, 30)), W, H, cols);
  assert.ok(top >= 104 && top < 150, `header ends under the dotted rule (top ${top})`);
  const [top2, bot2] = bodyRange(mask([744, 150, 748, 1950], ...body(cols, 30)), W, H, cols);
  assert.equal(top2, 0);
  assert.equal(bot2, H);
});

test("a box never grows up into the header's black bar", () => {
  const w = 1500;
  const h = 300;
  const data = new Uint8Array(w * h).fill(250);
  const paint = (x0: number, y0: number, x1: number, y1: number) => {
    for (let y = y0; y < y1; y++) data.fill(20, y * w + x0, y * w + x1);
  };
  paint(0, 20, w, 62); // the bar
  paint(100, 66, 700, 90); // the first line of the column, just under it
  paint(100, 130, 160, 150);
  paint(300, 130, 360, 150);
  const box: Box = { id: "c", x: 95, y: 64, w: 610, h: 90, type: "continuation", numx: null, groupSize: 0, col: 0 };
  refineBoxes({ w, h, data }, [box], [[0, w]]);
  assert.ok(box.y >= 62, `box stops under the bar (y ${box.y})`);
});
