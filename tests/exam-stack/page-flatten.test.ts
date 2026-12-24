import test from "node:test";
import assert from "node:assert/strict";

// A phone photo of a question paper on a desk: the sheet's corners are found, the sheet is pulled
// out flat between them, and shadows are cleaned away (as a phone scanner app does).
import { findPageCorners, flatSize, homography, scanClean, warpRGBA, type Quad } from "../../src/features/question-sets/lib/flatten";

const inside = (q: Quad, x: number, y: number) => {
  // point in a convex quadrilateral (corners in order)
  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const a = q[i];
    const b = q[(i + 1) % 4];
    const c = (b.x - a.x) * (y - a.y) - (b.y - a.y) * (x - a.x);
    if (c === 0) continue;
    const s = Math.sign(c);
    if (sign && s !== sign) return false;
    sign = s;
  }
  return true;
};

/** a gray photo: a dark desk with a light sheet (some dark text on it) inside the quadrilateral */
function photo(w: number, h: number, q: Quad) {
  const data = new Uint8Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const on = inside(q, x + 0.5, y + 0.5);
      const text = on && y % 20 < 4 && x % 30 < 18;
      data[y * w + x] = !on ? 60 : text ? 30 : 225;
    }
  return { data, w, h };
}

const near = (a: { x: number; y: number }, b: { x: number; y: number }, tol: number) => Math.hypot(a.x - b.x, a.y - b.y) <= tol;

test("the corners of a tilted sheet on a desk are found", () => {
  const q: Quad = [
    { x: 80, y: 60 },
    { x: 400, y: 40 },
    { x: 430, y: 560 },
    { x: 50, y: 520 },
  ];
  const found = findPageCorners(photo(500, 620, q));
  assert.ok(found, "corners found");
  found.forEach((p, i) => assert.ok(near(p, q[i], 6), `corner ${i}: ${JSON.stringify(p)} vs ${JSON.stringify(q[i])}`));
});

test("a sheet that fills the picture (a scan, a PDF page) has nothing to cut away", () => {
  const q: Quad = [
    { x: 0, y: 0 },
    { x: 500, y: 0 },
    { x: 500, y: 620 },
    { x: 0, y: 620 },
  ];
  assert.equal(findPageCorners(photo(500, 620, q)), null);
  // a white page with only print on it: no desk at all
  const flat = new Uint8Array(500 * 620).fill(240);
  for (let i = 0; i < flat.length; i += 7) flat[i] = 20;
  assert.equal(findPageCorners({ data: flat, w: 500, h: 620 }), null);
});

test("the flat page maps its corners onto the sheet's corners", () => {
  const q: Quad = [
    { x: 80, y: 60 },
    { x: 400, y: 40 },
    { x: 430, y: 560 },
    { x: 50, y: 520 },
  ];
  const { w, h } = flatSize(q);
  assert.ok(w > 300 && h > 450, `size ${w}x${h}`);
  const [a, b, c, d, e, f, g, hh] = homography(q, w, h);
  const map = (u: number, v: number) => {
    const den = g * u + hh * v + 1;
    return { x: (a * u + b * v + c) / den, y: (d * u + e * v + f) / den };
  };
  [map(0, 0), map(w, 0), map(w, h), map(0, h)].forEach((p, i) => assert.ok(near(p, q[i], 0.01), `corner ${i}`));
});

test("pulled out flat, the sheet fills the picture and the desk is gone", () => {
  const W = 500;
  const H = 620;
  const q: Quad = [
    { x: 80, y: 60 },
    { x: 400, y: 40 },
    { x: 430, y: 560 },
    { x: 50, y: 520 },
  ];
  const g = photo(W, H, q);
  const rgba = new Uint8ClampedArray(W * H * 4);
  for (let i = 0; i < W * H; i++) {
    rgba[i * 4] = rgba[i * 4 + 1] = rgba[i * 4 + 2] = g.data[i];
    rgba[i * 4 + 3] = 255;
  }
  const { w, h } = flatSize(q);
  const out = warpRGBA(rgba, W, H, q, w, h);
  let desk = 0;
  for (let y = 3; y < h - 3; y++) for (let x = 3; x < w - 3; x++) if (Math.abs(out[(y * w + x) * 4] - 60) < 8) desk++;
  assert.ok(desk < 0.01 * w * h, `desk pixels left: ${desk}`);
});

test("scan clean-up whitens a shadowed page and keeps the print dark", () => {
  const w = 400;
  const h = 400;
  const px = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const paper = 240 - (120 * x) / w; // a shadow falling across the page
      const text = y % 25 < 4 && x % 20 < 12;
      const v = text ? paper * 0.25 : paper;
      const j = (y * w + x) * 4;
      px[j] = v;
      px[j + 1] = v;
      px[j + 2] = v * 0.85; // a yellow cast
      px[j + 3] = 255;
    }
  scanClean(px, w, h);
  const at = (x: number, y: number) => px[(y * w + x) * 4];
  assert.ok(at(30, 12) >= 235 && at(370, 12) >= 235, `paper is white on both sides: ${at(30, 12)}, ${at(370, 12)}`);
  assert.ok(at(30, 1) < 120 && at(370, 1) < 120, `print stays dark on both sides: ${at(30, 1)}, ${at(370, 1)}`);
  assert.equal(px[(12 * w + 370) * 4], px[(12 * w + 370) * 4 + 2], "gray: the yellow is gone");
});
