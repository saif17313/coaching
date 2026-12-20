/**
 * The handwritten roll / marks sticker: a 99 x 38 mm label for any answer
 * script. The student writes the roll in six boxes, the examiner writes the
 * marks in three, one English digit per box, and the phone app reads both.
 *
 * Same geometry as lib/core/sticker/sticker_layout.dart in the omr-scanner
 * repo (stickerLayoutVersion 1); change both together.
 *
 * The code strip is the 32-cell strip of the question paper and the CQ strip.
 * A sticker made for an exam carries that exam's CQ strip code with set 1, so
 * the app sends its marks to this exam (the CQ strip itself uses set 0).
 */

import { stripBits } from "./code-strip";

export const STICKER_LAYOUT_VERSION = 1;
export const STICKER_EXAM_SET = 1;

export const STICKER_W = 99;
export const STICKER_H = 38;
const MARKER = 5;
const INSET = 2;

export const STICKER_BOX_GREY = "#B4B4B4";
export const STICKER_BOX_LINE = 0.3;
const BOX_W = 8.4;
const BOX_H = 10;
const BOX_PITCH = 9.8;
const BOX_X0 = 8.5;
const ROLL_Y = 10.2;
const MARKS_Y = 23.6;
const ROLL_BOXES = 6;
const MARKS_BOXES = 3;

const STRIP_PITCH = 2.4;
const STRIP_CELL = 1.9;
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
  /** Left edge or right edge (per align), at the text's vertical middle. */
  x: number;
  y: number;
  sizeMm: number;
  bold?: boolean;
  align?: "left" | "right";
}

export interface StickerLayout {
  markers: MmRect[];
  /** Filled cells of the code strip. */
  codeCells: MmRect[];
  roll: MmRect[];
  marks: MmRect[];
  signLine: [number, number, number];
  labels: StickerLabel[];
}

export const STICKER_MARKERS: MmRect[] = [
  { x: INSET, y: INSET, w: MARKER, h: MARKER },
  { x: STICKER_W - INSET - MARKER, y: INSET, w: MARKER, h: MARKER },
  { x: STICKER_W - INSET - MARKER, y: STICKER_H - INSET - MARKER, w: MARKER, h: MARKER },
  { x: INSET, y: STICKER_H - INSET - MARKER, w: MARKER, h: MARKER },
];

function boxes(n: number, y: number): MmRect[] {
  return Array.from({ length: n }, (_, i) => ({ x: BOX_X0 + i * BOX_PITCH, y, w: BOX_W, h: BOX_H }));
}

/** Keeps a long exam name inside the 40 mm the title has. */
function fitTitle(title: string): string {
  const t = title.trim();
  if (!t) return "OMR · হাতে লেখা";
  return t.length > 30 ? `${t.slice(0, 29)}…` : t;
}

export function buildStickerLayout({ stripCode, title }: { stripCode: number; title: string }): StickerLayout {
  const bits = stripBits(stripCode, STICKER_EXAM_SET);
  const codeCells: MmRect[] = [];
  bits.forEach((b, i) => {
    if (!b) return;
    const cx = STRIP_X0 + i * STRIP_PITCH;
    codeCells.push({ x: cx - STRIP_CELL / 2, y: STRIP_Y - STRIP_CELL / 2, w: STRIP_CELL, h: STRIP_CELL });
  });
  return {
    markers: STICKER_MARKERS,
    codeCells,
    roll: boxes(ROLL_BOXES, ROLL_Y),
    marks: boxes(MARKS_BOXES, MARKS_Y),
    signLine: [40, 32.4, 89],
    labels: [
      { text: "রোল", x: BOX_X0, y: 8.6, sizeMm: 2.2, bold: true },
      { text: fitTitle(title), x: 90.5, y: 8.6, sizeMm: 2.2, align: "right" },
      { text: "ইংরেজি অঙ্কে লিখুন", x: 68.5, y: 12.6, sizeMm: 2.0 },
      { text: "এক ঘরে একটা অঙ্ক", x: 68.5, y: 15.6, sizeMm: 2.0 },
      { text: "0 1 2 3 4 5 6 7 8 9", x: 68.5, y: 18.8, sizeMm: 2.2 },
      { text: "প্রাপ্ত নম্বর", x: BOX_X0, y: 22.0, sizeMm: 2.2, bold: true },
      { text: "পরীক্ষকের সই", x: 40, y: 27.6, sizeMm: 2.2 },
    ],
  };
}

/**
 * A4 page of 14 stickers, placed like the common 2 x 7 label sheets
 * (99.1 x 38.1 mm labels, 4.65 mm side and 15.15 mm top margin, 2.5 mm
 * between the columns), so the page prints on label paper or plain paper.
 */
export const STICKER_PAGE_W = 210;
export const STICKER_PAGE_H = 297;
export const STICKER_COLS = 2;
export const STICKER_ROWS = 7;
export const STICKERS_PER_PAGE = STICKER_COLS * STICKER_ROWS;
export const STICKER_SHEET_LEFT = 4.65;
export const STICKER_SHEET_TOP = 15.15;
export const STICKER_COL_PITCH = 99.1 + 2.5;
export const STICKER_ROW_PITCH = 38.1;

export function stickerOrigin(k: number): { x: number; y: number } {
  return {
    x: STICKER_SHEET_LEFT + (k % STICKER_COLS) * STICKER_COL_PITCH,
    y: STICKER_SHEET_TOP + Math.floor(k / STICKER_COLS) * STICKER_ROW_PITCH,
  };
}
