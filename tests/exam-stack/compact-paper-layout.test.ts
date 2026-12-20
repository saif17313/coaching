import test from "node:test";
import assert from "node:assert";
import { arrangeOptions, inkOf, optionChoices, printedGrid, trimmed, type Ink } from "../../src/features/question-sets/lib/option-arrange";
import { commonScale, countPages, flowColumns, type FlowOptions } from "../../src/features/question-sets/lib/flow";
import type { OptionLayout, Rect } from "../../src/features/question-sets/lib/options";

// A cut question 800 wide: stem on top, options printed 2 × 2, blank paper right of x 520.
const marker = (x: number, y: number): Rect => [x, y, x + 30, y + 30];
const grid: OptionLayout = {
  arrangement: "grid",
  markers: [marker(20, 120), marker(300, 120), marker(20, 180), marker(300, 180)],
  slots: [
    [56, 118, 290, 152],
    [336, 118, 560, 152],
    [56, 178, 290, 212],
    [336, 178, 560, 212],
  ],
  content: [
    [56, 120, 140, 150],
    [336, 120, 400, 150],
    [56, 180, 160, 210],
    [336, 180, 420, 210],
  ],
};
const part = { w: 800, h: 260, opts: grid };
const ink: Ink = { right: 520, bottom: 220, topRight: 520, botRight: -1, blockRight: 420 };
const same = [0, 1, 2, 3];

test("the printed 2 × 2 option grid is read from the markers", () => {
  const g = printedGrid(grid);
  assert.deepEqual(g.rowOf, [0, 0, 1, 1]);
  assert.deepEqual(g.colOf, [0, 1, 0, 1]);
  assert.equal(g.uniform, 2);
});

test("as printed, a question keeps its image and only the blank paper on the right is cut", () => {
  const a = arrangeOptions(part, same, 0, ink);
  assert.equal(a.same, true);
  assert.ok(a.w < part.w, "blank right margin is trimmed");
  assert.ok(a.w >= ink.right + 1, "no print is cut");
  assert.deepEqual(a.marks, grid.markers);
});

test("four options in one row make the question one option row shorter", () => {
  const asPrinted = arrangeOptions(part, same, 0, ink);
  const oneRow = arrangeOptions(part, same, 4, ink);
  assert.equal(oneRow.same, false);
  assert.ok(oneRow.h < asPrinted.h, `${oneRow.h} < ${asPrinted.h}`);
  // markers stay in reading order, left to right, on one line
  const ys = new Set(oneRow.marks.map((m) => m[1]));
  assert.equal(ys.size, 1);
  for (let j = 1; j < 4; j++) assert.ok(oneRow.marks[j][0] > oneRow.marks[j - 1][0]);
});

test("one option per row makes the question narrower and taller", () => {
  const asPrinted = arrangeOptions(part, same, 0, ink);
  const stacked = arrangeOptions(part, same, 1, ink);
  assert.ok(stacked.h > asPrinted.h);
  assert.ok(new Set(stacked.marks.map((m) => m[0])).size === 1, "markers in one column");
});

test("shuffled options keep the markers' order: the option text moves, ক stays first", () => {
  const a = arrangeOptions(part, [2, 0, 3, 1], 4, ink);
  assert.equal(a.texts[0].from, grid.content[2]);
  assert.ok(a.marks[0][0] < a.marks[1][0]);
});

test("the choices skip the layout that is the same as printed", () => {
  const cs = optionChoices(part, same, ink);
  assert.deepEqual(
    cs.map((c) => c.cols),
    [0, 4, 1],
  );
});

test("a picture beside the options keeps the question as printed", () => {
  const cs = optionChoices(part, same, { ...ink, blockRight: 700 });
  assert.equal(cs.length, 1);
});

test("ink is found in a gray image and blank paper is trimmed", () => {
  const w = 100;
  const h = 50;
  const gray = new Uint8Array(w * h).fill(255);
  for (let y = 5; y < 20; y++) for (let x = 3; x < 40; x++) gray[y * w + x] = 0;
  const found = inkOf(gray, w, h, null);
  assert.equal(found.right, 39);
  assert.equal(found.bottom, 19);
  assert.deepEqual(trimmed({ w, h }, found), { w: 46, h: 26 });
});

const flow = (cols: number, extra = 0): FlowOptions => ({
  cols,
  top: (p) => (p === 0 ? 200 : 50),
  bottom: 1000,
  pieceGap: 0,
  unitGap: 10,
  maxExtra: extra,
});

test("the last page's columns end at about the same height", () => {
  const units = Array.from({ length: 8 }, () => [100]);
  const r = flowColumns(units, flow(2));
  assert.equal(r.pages, 1);
  const ends = [0, 1].map((c) => Math.max(...r.spots.filter((s) => s[0].col === c).map((s) => s[0].y + 100)));
  assert.ok(Math.abs(ends[0] - ends[1]) <= 110, `column ends ${ends}`);
  // without balancing the first column would take 7 and the second only 1
  assert.ok(r.spots.filter((s) => s[0].col === 1).length >= 3);
});

test("the flow never uses more pages than plain filling", () => {
  for (const n of [5, 17, 40, 101]) {
    const units = Array.from({ length: n }, (_, i) => [60 + (i % 5) * 30]);
    for (const cols of [1, 2, 3]) {
      const o = flow(cols, 12);
      const r = flowColumns(units, o);
      assert.equal(r.pages, countPages(units, o), `${n} units, ${cols} cols`);
      r.spots.forEach((row, i) => row.forEach((s) => assert.ok(s.y + units[i][0] <= o.bottom + 0.5, `unit ${i} ends below the page`)));
    }
  }
});

test("a unit that fits a column is not split across columns", () => {
  const units = [[300], [300], [200, 200]];
  const r = flowColumns(units, { ...flow(2), balance: false });
  const last = r.spots[2];
  assert.equal(last[0].col, last[1].col);
  assert.equal(last[0].page, last[1].page);
});

test("stretching shares the room at the foot of a column but never more than maxExtra a gap", () => {
  const units = Array.from({ length: 4 }, () => [100]);
  const r = flowColumns(units, { ...flow(1, 20), stretchOnePage: true });
  const ys = r.spots.map((s) => s[0].y);
  for (let i = 1; i < ys.length; i++) {
    const gap = ys[i] - ys[i - 1] - 100;
    assert.ok(gap >= 10 && gap <= 30, `gap ${gap}`);
  }
});

test("one common text size: a few long questions shrink, the rest print alike", () => {
  assert.equal(commonScale([], 1.2), 1.2);
  // 18 questions could go to 1.0, two only to 0.6: they shrink, the rest stay at 1.0
  const caps = [...Array(18).fill(1), 0.6, 0.6];
  assert.equal(commonScale(caps, 1), 1);
  // when most questions need 0.8, everything prints at 0.8, not at the size of the short few
  assert.equal(commonScale([0.8, 0.8, 0.8, 0.8, 0.8, 1.4], 1.4), 0.8);
});
