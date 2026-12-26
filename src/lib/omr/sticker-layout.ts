/**
 * The handwritten roll / marks sticker for CQ scripts, small layout (2):
 * 62 x 26 mm, 30 to an A4 page (owner, 2026-12-26: "শুধু হাতে লেখার স্টিকার",
 * one line of boxes, smaller corner squares and code strip).
 *
 *   ┌■ ▪▪▪▪▪▪▪ code strip ▪▪▪▪▪▪▪ ■┐
 *   │      রোল: ID-র শেষ ৩ অঙ্ক   নম্বর  ½ │
 *   │         [ ][ ][ ]      [ ][ ] [ ]│
 *   │ পরীক্ষকের সই ______  ইংরেজি অঙ্কে │
 *   └■           exam name            ■┘
 *
 * The student writes the roll in the roll boxes (as many as the exam's roll
 * digits, the last digits of the Student ID), the examiner writes the marks in
 * the two marks boxes and ticks "½" for half a mark. A box is about one and a
 * half times a written digit.
 *
 * Same geometry as StickerLayoutV2 in lib/core/sticker/sticker_layout.dart of
 * the omr-scanner app; change both together. The app still reads stickers of
 * the old 99 x 38 mm layout (1), so stickers printed before keep working.
 *
 * The code strip is the 32-cell strip of the question paper and the CQ strip.
 * A sticker made for an exam carries that exam's CQ strip code with set 2, so
 * the app sends its marks to this exam (the CQ strip uses set 0, the old
 * sticker set 1).
 */

import { stripBits } from "./code-strip";

export const STICKER_LAYOUT_VERSION = 2;
export const STICKER_EXAM_SET = 2;

export const STICKER_W = 62;
export const STICKER_H = 26;
const MARKER = 3.5;
const INSET = 1.5;

export const STICKER_BOX_GREY = "#B4B4B4";
export const STICKER_BOX_LINE = 0.3;
export const STICKER_BOX_RADIUS = 0.6;
const BOX_W = 5.6;
const BOX_H = 8;
const BOX_PITCH = 6.6;
const ROLL_X0 = 1.6;
const BOX_Y = 7.8;
const MARKS_X0 = 42.2;
const HALF = 4.4;
const HALF_X = 55.6;
/** Places for the roll: a sticker prints only the last `rollDigits` of them. */
export const STICKER_ROLL_PLACES = 6;
const MARKS_BOXES = 2;

const STRIP_PITCH = 1.5;
const STRIP_CELL = 1.2;
const STRIP_X0 = STICKER_W / 2 - 15.5 * STRIP_PITCH;
const STRIP_Y = INSET + MARKER / 2;

export interface MmRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface StickerLabel {
  text: string;
  /** Left edge, centre or right edge (per align), at the text's vertical middle. */
  x: number;
  y: number;
  sizeMm: number;
  bold?: boolean;
  align?: "left" | "center" | "right";
}

export interface StickerLayout {
  markers: MmRect[];
  /** Filled cells of the code strip. */
  codeCells: MmRect[];
  /** The printed roll boxes (the last ones of the six places). */
  roll: MmRect[];
  marks: MmRect[];
  /** The "½" box the examiner ticks for half a mark. */
  half: MmRect;
  signLine: [number, number, number];
  labels: StickerLabel[];
}

export const STICKER_MARKERS: MmRect[] = [
  { x: INSET, y: INSET, w: MARKER, h: MARKER },
  { x: STICKER_W - INSET - MARKER, y: INSET, w: MARKER, h: MARKER },
  { x: STICKER_W - INSET - MARKER, y: STICKER_H - INSET - MARKER, w: MARKER, h: MARKER },
  { x: INSET, y: STICKER_H - INSET - MARKER, w: MARKER, h: MARKER },
];

/** All six roll places, left to right. */
export const STICKER_ROLL_PLACE_RECTS: MmRect[] = Array.from({ length: STICKER_ROLL_PLACES }, (_, i) => ({
  x: ROLL_X0 + i * BOX_PITCH,
  y: BOX_Y,
  w: BOX_W,
  h: BOX_H,
}));

const MARKS_RECTS: MmRect[] = Array.from({ length: MARKS_BOXES }, (_, i) => ({ x: MARKS_X0 + i * BOX_PITCH, y: BOX_Y, w: BOX_W, h: BOX_H }));
const HALF_RECT: MmRect = { x: HALF_X, y: BOX_Y + (BOX_H - HALF) / 2, w: HALF, h: HALF };

/** Roll digits the sticker has boxes for (1-6; anything else: all six). */
export function stickerRollBoxes(rollDigits: number | null | undefined): number {
  const n = Number(rollDigits);
  return Number.isInteger(n) && n >= 1 && n <= STICKER_ROLL_PLACES ? n : STICKER_ROLL_PLACES;
}

const BN = "০১২৩৪৫৬৭৮৯";
const bn = (n: number) => String(n).replace(/\d/g, (d) => BN[Number(d)]);

/** "রোল: ID-র শেষ ৩ অঙ্ক" when the roll is the last digits of the Student ID; just "রোল" for a whole ID. */
export function stickerRollHint(rollDigits: number | null | undefined): string {
  const n = stickerRollBoxes(rollDigits);
  return n >= STICKER_ROLL_PLACES ? "রোল" : `রোল: ID-র শেষ ${bn(n)} অঙ্ক`;
}

/** Keeps a long exam name inside the 48 mm the title has. */
function fitTitle(title: string): string {
  const t = title.trim();
  if (!t) return "OMR · হাতে লেখা";
  return t.length > 30 ? `${t.slice(0, 29)}…` : t;
}

export function buildStickerLayout({
  stripCode,
  title,
  rollDigits,
}: {
  stripCode: number;
  title: string;
  rollDigits?: number | null;
}): StickerLayout {
  const bits = stripBits(stripCode, STICKER_EXAM_SET);
  const codeCells: MmRect[] = [];
  bits.forEach((b, i) => {
    if (!b) return;
    const cx = STRIP_X0 + i * STRIP_PITCH;
    codeCells.push({ x: cx - STRIP_CELL / 2, y: STRIP_Y - STRIP_CELL / 2, w: STRIP_CELL, h: STRIP_CELL });
  });
  const n = stickerRollBoxes(rollDigits);
  const roll = STICKER_ROLL_PLACE_RECTS.slice(STICKER_ROLL_PLACES - n);
  return {
    markers: STICKER_MARKERS,
    codeCells,
    roll,
    marks: MARKS_RECTS,
    half: HALF_RECT,
    signLine: [17.5, 19.0, 35.0],
    labels: [
      { text: stickerRollHint(rollDigits), x: roll[0].x, y: 6.5, sizeMm: 1.8, bold: true },
      { text: "নম্বর", x: MARKS_X0, y: 6.5, sizeMm: 1.8, bold: true },
      { text: "½", x: HALF_X + HALF / 2, y: 6.5, sizeMm: 2.0, bold: true, align: "center" },
      { text: "পরীক্ষকের সই", x: ROLL_X0, y: 18.4, sizeMm: 1.8 },
      { text: "ইংরেজি অঙ্কে লিখুন", x: STICKER_W - 1.6, y: 18.4, sizeMm: 1.8, align: "right" },
      { text: fitTitle(title), x: STICKER_W / 2, y: STICKER_H - INSET - MARKER / 2, sizeMm: 1.9, align: "center" },
    ],
  };
}

/**
 * A4 page of 30 stickers, 3 across and 10 down, 4 mm between the columns and
 * 2 mm between the rows, for plain paper and scissors (a dashed line round each).
 */
export const STICKER_PAGE_W = 210;
export const STICKER_PAGE_H = 297;
export const STICKER_COLS = 3;
export const STICKER_ROWS = 10;
export const STICKERS_PER_PAGE = STICKER_COLS * STICKER_ROWS;
export const STICKER_COL_PITCH = STICKER_W + 4;
export const STICKER_ROW_PITCH = STICKER_H + 2;
export const STICKER_SHEET_LEFT = (STICKER_PAGE_W - STICKER_COLS * STICKER_W - (STICKER_COLS - 1) * 4) / 2;
export const STICKER_SHEET_TOP = (STICKER_PAGE_H - STICKER_ROWS * STICKER_H - (STICKER_ROWS - 1) * 2) / 2;

export function stickerOrigin(k: number): { x: number; y: number } {
  return {
    x: STICKER_SHEET_LEFT + (k % STICKER_COLS) * STICKER_COL_PITCH,
    y: STICKER_SHEET_TOP + Math.floor(k / STICKER_COLS) * STICKER_ROW_PITCH,
  };
}
