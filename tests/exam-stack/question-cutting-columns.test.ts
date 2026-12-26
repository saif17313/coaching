import test from "node:test";
import assert from "node:assert/strict";

// Cutting questions from a page: the last option printed apart from the others (SSC sheets of
// Basic Math, "ঘ" far right of "গ") must stay in its question's column.
import { findColumns } from "../../src/features/question-sets/lib/detect";

const W = 1500;
const H = 2000;

function mask(...rects: [number, number, number, number][]) {
  const ink = new Uint8Array(W * H);
  for (const [x0, y0, x1, y1] of rects) for (let y = y0; y < y1; y++) ink.fill(1, y * W + x0, y * W + x1);
  return ink;
}

/** two columns of questions; in the left one the ঘ option sits past a blank channel down the page */
function sheet() {
  const r: [number, number, number, number][] = [];
  for (let k = 0; k < 15; k++) {
    const y = 100 + 120 * k;
    r.push([40, y, 60, y + 20], [80, y, 400, y + 20]); // number, stem (short: it ends before ঘ)
    for (const x of [80, 200, 320]) r.push([x, y + 50, x + 60, y + 70]); // ক খ গ
    r.push([470, y + 50, 620, y + 70]); // ঘ, far right
    r.push([800, y, 820, y + 20], [840, y, 1400, y + 20], [840, y + 50, 1400, y + 70]); // right column
  }
  return r;
}

test("the last option, printed past a blank channel, stays in its column", () => {
  const cols = findColumns(mask(...sheet()), W, H);
  assert.equal(cols.length, 2, JSON.stringify(cols));
  assert.ok(cols[0][0] <= 40 && cols[0][1] >= 620, `left column takes in ঘ: ${JSON.stringify(cols)}`);
  assert.ok(cols[1][0] >= 780, `right column starts at its numbers: ${JSON.stringify(cols)}`);
});

test("a lone mark in the margin does not widen a column", () => {
  const cols = findColumns(mask(...sheet(), [1470, 1000, 1490, 1020]), W, H);
  assert.equal(cols.length, 2, JSON.stringify(cols));
  assert.ok(cols[1][1] <= 1410, `right column ends at its text: ${JSON.stringify(cols)}`);
});

import { reachRaggedEdge } from "../../src/features/question-sets/lib/detect";
test("a column reaches a line that runs past the others (owner 2026-12-26: option ঘ cut to \"(x +\")", () => {
  const W = 1000, H = 20;
  const ink = new Uint8Array(W * H);
  // body text up to x=600 on every row; one row runs on to x=750 after a word gap at 600-610
  for (let y = 2; y < 18; y++) for (let x = 10; x < 600; x++) ink[y * W + x] = 1;
  for (let x = 611; x < 750; x++) ink[8 * W + x] = 1;
  // far away, past a wide blank: not this column's
  for (let x = 950; x < 960; x++) ink[8 * W + x] = 1;
  assert.deepEqual(reachRaggedEdge([[10, 600]], ink, W, 0, H), [[10, 750]]);
  // never into the next column's margin
  assert.deepEqual(reachRaggedEdge([[10, 600], [700, 990]], ink, W, 0, H), [[10, 690], [700, 990]]);
});
