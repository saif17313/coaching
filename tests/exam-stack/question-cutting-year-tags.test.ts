import test from "node:test";
import assert from "node:assert/strict";

// Cutting questions from a book of past questions: the board and year printed at the right end of
// a question ("[CUET 13-14]") is wiped, and so is the column's rule caught at the box's edge.
// Brackets inside the question or its options stay.
import { eraseYearTags, wipeSideRules } from "../../src/features/question-sets/lib/crop";

const W = 600;
const H = 140;
type Rect = [number, number, number, number];

function crop(...rects: Rect[]) {
  const data = new Uint8Array(W * H).fill(255);
  for (const [x0, y0, x1, y1] of rects) for (let y = y0; y < y1; y++) data.fill(20, y * W + x0, y * W + x1);
  return { w: W, h: H, data };
}
const copy = (g: { w: number; h: number; data: Uint8Array }) => ({ ...g, data: g.data.slice() });
const inkIn = (g: { data: Uint8Array }, [x0, y0, x1, y1]: Rect) => {
  let n = 0;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (g.data[y * W + x] < 140) n++;
  return n;
};
/** "[ ... ]" from x0 to x1 on the line y0..y1: tall thin strokes with ticks, smaller text inside */
function tag(x0: number, x1: number, y0: number, y1: number): Rect[] {
  return [
    [x0, y0, x0 + 2, y1], [x0, y0, x0 + 6, y0 + 2], [x0, y1 - 2, x0 + 6, y1],
    [x1 - 2, y0, x1, y1], [x1 - 6, y0, x1, y0 + 2], [x1 - 6, y1 - 2, x1, y1],
    [x0 + 8, y0 + 3, x1 - 8, y1 - 5], // the letters and digits, on their baseline above the brackets' feet
  ];
}
// the question's stem (Bangla text) and its row of options below
const stem: Rect = [40, 10, 300, 34];
const options: Rect[] = [[40, 80, 140, 104], [200, 80, 300, 104], [360, 80, 460, 104], [470, 80, 580, 104]];

test("a year tag at the right end of the stem is wiped; the stem and options stay", () => {
  const c = crop(stem, ...tag(470, 580, 12, 34), ...options);
  const raw = copy(c);
  assert.equal(eraseYearTags(c, raw, 80, 12), true);
  assert.equal(inkIn(c, [460, 8, 590, 40]), 0, "the tag is gone");
  assert.equal(inkIn(raw, [460, 8, 590, 40]), 0, "from the print as it was too");
  assert.ok(inkIn(c, stem) > 0, "the stem stays");
  for (const o of options) assert.ok(inkIn(c, o) > 0, "the options stay");
});

test("brackets in the options, and a formula that ends the stem, stay", () => {
  // "[MLT]" options below the first option row are never touched
  const c = crop(stem, ...options, ...tag(470, 580, 82, 104));
  assert.equal(eraseYearTags(c, copy(c), 80, 12), false);
  // a formula at the right end ("c > 0"): no brackets
  const f = crop(stem, [470, 14, 580, 34], ...options);
  assert.equal(eraseYearTags(f, copy(f), 80, 12), false);
  // a tag that does not reach the right end of the lines is not one
  const n = crop(stem, ...tag(330, 420, 12, 34), ...options);
  assert.equal(eraseYearTags(n, copy(n), 80, 12), false);
});

test("the column's rule at the edge is wiped; a matrix bracket at the edge stays", () => {
  const lines: Rect[] = [[40, 10, 560, 30], [40, 50, 560, 70], [40, 90, 560, 110]];
  const c = crop(...lines, [596, 0, 598, H]);
  wipeSideRules(c, copy(c));
  assert.equal(inkIn(c, [590, 0, W, H]), 0, "the rule is gone");
  for (const l of lines) assert.ok(inkIn(c, l) > 0, "the text stays");
  const m = crop([40, 20, 560, 40], [40, 70, 560, 90], [596, 0, 598, H]);
  wipeSideRules(m, copy(m));
  assert.ok(inkIn(m, [590, 0, W, H]) > 0, "a bracket closing two rows stays");
});
