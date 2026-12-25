import test from "node:test";
import assert from "node:assert/strict";

// Phone speed: the heavy steps go through offload.ts, which uses a Web Worker in the browser and
// runs the same function inline where there is none (as here). The answers must be identical.
import { detectQuestions, estimateSkew, type Gray } from "../../src/features/question-sets/lib/detect";
import { scanClean, warpRGBA, type Quad } from "../../src/features/question-sets/lib/flatten";
import { detectBlocks, flattenPixels, skewOf } from "../../src/features/question-sets/lib/offload";

function page(): Gray {
  const w = 1500;
  const h = 2000;
  const data = new Uint8Array(w * h).fill(255);
  // a few lines of "print" with numbers at the left
  for (let k = 0; k < 12; k++) {
    const y0 = 120 + k * 140;
    for (let y = y0; y < y0 + 22; y++) for (let x = 80; x < 900; x++) if ((x >> 3) % 3) data[y * w + x] = 20;
  }
  return { data, w, h };
}

test("detectBlocks and skewOf give what detectQuestions and estimateSkew give, and leave the input alone", async () => {
  const g = page();
  const before = g.data.slice();
  assert.deepEqual(await detectBlocks(g, null), detectQuestions(g, null));
  assert.equal(await skewOf(g), estimateSkew(g));
  assert.deepEqual(g.data, before);
});

test("flattenPixels matches warpRGBA + scanClean", async () => {
  const sw = 200;
  const sh = 300;
  const src = new Uint8ClampedArray(sw * sh * 4);
  for (let i = 0; i < src.length; i++) src[i] = (i * 37) % 256;
  const quad: Quad = [
    { x: 10, y: 12 },
    { x: 190, y: 8 },
    { x: 195, y: 290 },
    { x: 5, y: 285 },
  ];
  const want = warpRGBA(src, sw, sh, quad, 150, 220);
  scanClean(want, 150, 220);
  assert.deepEqual(await flattenPixels(src, sw, sh, quad, 150, 220, true), want);
  const plain = new Uint8ClampedArray(src);
  scanClean(plain, sw, sh);
  assert.deepEqual(await flattenPixels(src, sw, sh, null, sw, sh, true), plain);
});
