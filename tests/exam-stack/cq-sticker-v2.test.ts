import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  buildStickerLayout,
  STICKER_H,
  STICKER_ROLL_PLACE_RECTS,
  STICKER_W,
  STICKERS_PER_PAGE,
  stickerOrigin,
  stickerRollHint,
} from "../../src/lib/omr/sticker-layout";

// The small CQ sticker (owner 2026-12-26): one line of boxes, 62 x 26 mm, 30 to a page. The phone app reads
// it with its own copy of the geometry; helpers/sticker-v2-app.json is that copy, dumped by the app's
// tool/dump_sticker_layout.dart (v2, 3 roll digits, exam code 4242).
const app = JSON.parse(readFileSync(new URL("./helpers/sticker-v2-app.json", import.meta.url), "utf8"));
const close = (a: number, b: number) => Math.abs(a - b) < 1e-6;
const rect = (r: { x: number; y: number; w: number; h: number }) => [r.x, r.y, r.w, r.h];

test("the website prints the sticker the app reads", () => {
  const l = buildStickerLayout({ stripCode: 4242, title: "CT", rollDigits: 3 });
  assert.equal(STICKER_W, app.w);
  assert.equal(STICKER_H, app.h);
  l.markers.forEach((m, i) => rect(m).forEach((v, j) => assert.ok(close(v, app.markers[i][j]), `marker ${i}`)));
  STICKER_ROLL_PLACE_RECTS.forEach((m, i) => rect(m).forEach((v, j) => assert.ok(close(v, app.roll[i][j]), `roll ${i}`)));
  l.marks.forEach((m, i) => rect(m).forEach((v, j) => assert.ok(close(v, app.marks[i][j]), `marks ${i}`)));
  rect(l.half).forEach((v, j) => assert.ok(close(v, app.half[j]), "half"));
  // code strip: the filled cells sit where the app samples the 1-bits
  const s = app.strip;
  const ones = (app.strip.bits as number[]).flatMap((b, i) => (b ? [i] : []));
  assert.equal(l.codeCells.length, ones.length);
  l.codeCells.forEach((c, k) => {
    assert.ok(close(c.x + c.w / 2, s.x0 + ones[k] * s.pitch), `cell ${k} x`);
    assert.ok(close(c.y + c.h / 2, s.y), `cell ${k} y`);
    assert.ok(close(c.w, s.cell));
  });
});

test("roll boxes follow the exam's roll digits; the sticker says which digits to write", () => {
  assert.equal(buildStickerLayout({ stripCode: 1, title: "", rollDigits: 3 }).roll.length, 3);
  assert.equal(buildStickerLayout({ stripCode: 1, title: "", rollDigits: 5 }).roll.length, 5);
  assert.equal(buildStickerLayout({ stripCode: 1, title: "", rollDigits: null }).roll.length, 6);
  // the printed boxes are the last places, next to the marks
  assert.deepEqual(buildStickerLayout({ stripCode: 1, title: "", rollDigits: 3 }).roll.at(-1), STICKER_ROLL_PLACE_RECTS[5]);
  assert.equal(stickerRollHint(3), "রোল: ID-র শেষ ৩ অঙ্ক");
  assert.equal(stickerRollHint(6), "রোল");
  const l = buildStickerLayout({ stripCode: 1, title: "", rollDigits: 3 });
  assert.equal(l.labels[0].text, "রোল: ID-র শেষ ৩ অঙ্ক");
  // one line: roll, marks and ½ share a middle
  const mid = (r: { y: number; h: number }) => r.y + r.h / 2;
  for (const r of [...l.roll, ...l.marks, l.half]) assert.ok(close(mid(r), mid(l.roll[0])));
});

test("30 stickers on an A4 page, inside the page, none overlapping", () => {
  assert.equal(STICKERS_PER_PAGE, 30);
  const boxes = Array.from({ length: 30 }, (_, k) => stickerOrigin(k));
  for (const o of boxes) {
    assert.ok(o.x >= 5 && o.y >= 5 && o.x + STICKER_W <= 205 && o.y + STICKER_H <= 292);
  }
  for (let a = 0; a < 30; a++)
    for (let b = a + 1; b < 30; b++) {
      const p = boxes[a];
      const q = boxes[b];
      assert.ok(p.x + STICKER_W <= q.x || q.x + STICKER_W <= p.x || p.y + STICKER_H <= q.y || q.y + STICKER_H <= p.y);
    }
});
