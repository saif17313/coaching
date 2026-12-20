import test from "node:test";
import assert from "node:assert/strict";

// Ported with the question set generator from the Effy demo.
import { findRings, detectOptions } from "../../src/features/question-sets/lib/options";

type Ink = (x: number, y: number) => boolean;

/** A white page with ink painted by f(x, y) -> true. */
function page(w: number, h: number, f: Ink) {
  const data = new Uint8Array(w * h).fill(255);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (f(x, y)) data[y * w + x] = 0;
  return { w, h, data };
}
// an option marker: a ring with a letter joined to it, crossing its middle
const marker = (cx: number, cy: number, r: number): Ink => (x, y) => {
  const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
  if (d <= r && d >= r - 2.5) return true;
  return d < r && (Math.abs(x + 0.5 - cx) < 1.5 || Math.abs(y + 0.5 - cy - 2) < 1.5);
};
// a bold "o" of the text (as in "log"): a thick ring with only paper in the middle
const textO = (cx: number, cy: number, r: number): Ink => (x, y) => {
  const nx = (x + 0.5 - cx) / r, ny = (y + 0.5 - cy) / (1.1 * r);
  const d = Math.hypot(nx, ny);
  return d <= 1 && d >= 0.55;
};
const any = (...fs: Ink[]): Ink => (x, y) => fs.some((f) => f(x, y));

test("a ring with its letter is an option marker, a round letter of the text is not", () => {
  const g = page(200, 80, any(marker(40, 40, 16), textO(140, 42, 8)));
  const rings = findRings(g, 1500);
  assert.equal(rings.length, 1);
  assert.ok(rings[0][0] < 60, `found ${JSON.stringify(rings)}`);
});

test("options whose text reads log... are found at their rings, not at the o of log", () => {
  // 2x2 options: marker, a gap, then "l" and a bold "o" lower on the line, as in "log₁₀8"
  const parts: Ink[] = [];
  for (const [mx, my] of [[30, 30], [330, 30], [30, 90], [330, 90]]) {
    parts.push(marker(mx, my, 16));
    parts.push((x, y) => x >= mx + 26 && x < mx + 29 && y >= my - 14 && y < my + 12); // l
    parts.push(textO(mx + 40, my + 4, 8)); // o
    parts.push((x, y) => x >= mx + 54 && x < mx + 110 && y >= my - 6 && y < my + 12); // g10 8
  }
  const g = page(500, 130, any(...parts));
  const opts = detectOptions(g, 1500);
  assert.ok(opts, "options found");
  assert.equal(opts.arrangement, "grid");
  for (const m of opts.markers) assert.ok(m[2] - m[0] >= 28, `marker ${JSON.stringify(m)} is a ring, not the o`);
});

test("rings that touch the text before them, or print broken, are still found", () => {
  // a row "(ক) i ও ii(খ) i ও iii (গ) ..." where the text runs into the next ring, and one ring
  // lost two stretches of its line; neither is a clean ring component of its own
  const xs = [30, 160, 290, 420];
  const parts: Ink[] = [];
  xs.forEach((mx, i) => {
    const m = marker(mx, 40, 16);
    if (i === 2) parts.push((x, y) => m(x, y) && !(Math.abs(y + 0.5 - 40) < 2 && x > mx + 10)); // a short break in its right side
    else parts.push(m);
    parts.push((x, y) => x >= mx + 22 && x < mx + (i === 0 ? 116 : 100) && y >= 32 && y < 50); // text; ক's runs into খ
  });
  const g = page(560, 80, any(...parts));
  const opts = detectOptions(g, 1500);
  assert.ok(opts, "options found");
  assert.equal(opts.arrangement, "row");
  opts.markers.forEach((m, i) => assert.ok(Math.abs((m[0] + m[2]) / 2 - xs[i]) <= 3, `marker ${i} at ${JSON.stringify(m)}`));
});

