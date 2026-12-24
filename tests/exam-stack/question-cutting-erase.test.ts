import test from "node:test";
import assert from "node:assert/strict";

// The teacher's erase box: an area whited out of every crop it overlaps, and no question itself.
import { orderBoxes, whiteOut } from "../../src/features/question-sets/lib/image";
import { cropGray } from "../../src/features/question-sets/lib/crop";
import { isErase, type Box, type PageDoc } from "../../src/features/question-sets/lib/types";

const box = (id: string, y: number, extra: Partial<Box> = {}): Box => ({ id, x: 20, y, w: 560, h: 60, type: "question", numx: null, groupSize: 2, col: 0, ...extra });

test("an erase box is no question and is left out of the order", () => {
  const page = { cols: [[0, 600]], boxes: [box("a", 10), box("e", 30, { type: "continuation", role: "erase", w: 80, h: 20 }), box("b", 100)] } as unknown as PageDoc;
  assert.deepEqual(orderBoxes(page).map((b) => b.id), ["a", "b"]);
  assert.equal(isErase(page.boxes[1]), true);
});

test("the area under an erase box is white in the crop; the rest of the question stays", () => {
  const w = 600;
  const h = 100;
  const data = new Uint8Array(w * h).fill(250);
  const paint = (x0: number, y0: number, x1: number, y1: number) => {
    for (let y = y0; y < y1; y++) data.fill(20, y * w + x0, y * w + x1);
  };
  paint(40, 20, 400, 44); // the question's text
  paint(470, 20, 580, 44); // a leftover tag
  const page = { w, h, data };
  const er = whiteOut(page, [{ x: 460, y: 15, w: 130, h: 35 }]);
  assert.equal(page.data[30 * w + 500], 20, "the page itself is not changed");
  const q = box("q", 0, { x: 0, w, h });
  const r = cropGray(er, q, false, false);
  let tag = 0;
  let text = 0;
  for (let y = 0; y < r.clean.h; y++)
    for (let x = 0; x < r.clean.w; x++)
      if (r.clean.data[y * r.clean.w + x] < 140) {
        if (x >= 460) tag++;
        else text++;
      }
  assert.equal(tag, 0, "the tag is gone");
  assert.ok(text > 0, "the text stays");
});
