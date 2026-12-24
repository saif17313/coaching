import test from "node:test";
import assert from "node:assert/strict";

// Cutting questions from a photo of a book that prints its answers: the "উত্তর: ⓚ ..." line after
// each question, and the "ব্যাখ্যা: ..." lines under it, are cut away and never become a stimulus.
import { answerLines, type DetectedBlock } from "../../src/features/question-sets/lib/detect";

const W = 1500;
const H = 1400;

type Paint = (x: number, y: number) => number | null;
const bar = (x0: number, y0: number, x1: number, y1: number): Paint => (x, y) => (x >= x0 && x < x1 && y >= y0 && y < y1 ? 20 : null);
/** an option circle with its letter inside: `k` picks the letter's shape (ক খ গ ঘ stand-ins) */
const ring = (cx: number, cy: number, k: number): Paint => (x, y) => {
  const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
  if (d <= 13 && d >= 11) return 20;
  const dx = x + 0.5 - cx;
  const dy = y + 0.5 - cy;
  const inside = [Math.abs(dx) < 2 && Math.abs(dy) < 6, Math.abs(dy) < 2 && Math.abs(dx) < 6, Math.abs(dx - dy) < 2 && Math.abs(dx) < 5, Math.abs(dx + dy) < 2 && Math.abs(dx) < 5][k];
  return inside ? 20 : null;
};

function page(...fs: Paint[]) {
  const data = new Uint8Array(W * H).fill(245);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++)
      for (const f of fs) {
        const v = f(x, y);
        if (v != null) {
          data[y * W + x] = v;
          break;
        }
      }
  return { w: W, h: H, data };
}

/** a question at `top` in the column x 60..700: a stem line, then a row of four options */
function question(top: number): Paint[] {
  const fs: Paint[] = [bar(60, top, 600, top + 24)];
  [0, 1, 2, 3].forEach((k) => {
    const cx = 100 + k * 150;
    fs.push(ring(cx, top + 60, k), bar(cx + 22, top + 50, cx + 90, top + 70));
  });
  return fs;
}
/** "উত্তর: ⓚ text": a short word, the marker of option `k`, the answer text */
const answer = (top: number, k: number): Paint[] => [bar(60, top, 118, top + 24), ring(140, top + 12, k), bar(162, top, 300, top + 24)];
/** "ব্যাখ্যা: ..." lines */
const explanation = (top: number, n: number): Paint[] => Array.from({ length: n }, (_, i) => bar(60, top + i * 34, 640, top + i * 34 + 24));

const block = (y0: number, y1: number, type: DetectedBlock["type"]): DetectedBlock => ({ col: 0, x0: 50, x1: 710, y0, y1, type, weak: false, numx: null });

function inkOf(g: { data: Uint8Array }) {
  const ink = new Uint8Array(g.data.length);
  for (let i = 0; i < ink.length; i++) ink[i] = g.data[i] < 140 ? 1 : 0;
  return ink;
}

test("answer and explanation lines are cut from the questions and never left as a stimulus", () => {
  const g = page(
    ...question(20), ...answer(112, 1), ...explanation(150, 2), // Q1: answer and explanation inside its box
    ...question(300), ...answer(392, 2), // Q2: the answer as a block of its own
    ...question(520), ...answer(612, 0), ...explanation(650, 3), // Q3: answer, then an explanation block
    ...question(900), ...answer(992, 3), // Q4: the answer just under its box
  );
  const mb = [block(10, 230, "question"), block(290, 380, "question"), block(388, 420, "stimulus"), block(510, 600, "question"), block(608, 640, "stimulus"), block(646, 760, "stimulus"), block(890, 985, "question")];
  answerLines(g, inkOf(g), mb);
  assert.deepEqual(mb.map((b) => b.type), ["question", "question", "question", "question"], "only the questions are left");
  assert.ok(mb[0].y1 < 112, `Q1 stops above its answer (y1 ${mb[0].y1})`);
  assert.ok((mb[3].stopAt ?? Infinity) < 992, `Q4 does not grow into its answer (stopAt ${mb[3].stopAt})`);
  assert.deepEqual(mb.map((b) => b.answer), [1, 2, 0, 3], "the answer letters are read from the markers");
});

test("a page of plain questions is left as it was", () => {
  const g = page(...question(20), ...question(200), ...question(380), bar(60, 470, 640, 494));
  const mb = [block(10, 100, "question"), block(190, 280, "question"), block(370, 500, "question")];
  const before = JSON.stringify(mb);
  answerLines(g, inkOf(g), mb);
  assert.equal(JSON.stringify(mb), before);
});
