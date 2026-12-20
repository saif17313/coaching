"use client";
/**
 * What makes a printed question paper scannable by the OMR app, so students mark answers on the paper itself:
 * four solid corner squares, three boxes for a handwritten roll number, and a code strip (exam number + set)
 * between the bottom squares. The page layout records where every ক খ গ ঘ bubble was printed, in millimetres.
 *
 * The OMR app reads the same geometry (lib/core/question_paper.dart in the omr-scanner repo): keep both in step.
 */
import type { Rect } from "./options";

export const PAGE_MM: [number, number] = [210, 297];

/** Page pixels (A4 at 200 dpi, as layout.ts draws it). */
const W = 1654;
const H = 2339;
const sx = PAGE_MM[0] / W;
const sy = PAGE_MM[1] / H;
const px = (mm: number, axis: "x" | "y") => Math.round(mm / (axis === "x" ? sx : sy));

/** Corner squares: 8 mm, 6 mm in from the paper edge (printers leave about 4 mm blank). */
export const MARKER_MM = 8;
export const MARKER_INSET_MM = 6;
export const MARKERS_PX: Rect[] = (() => {
  const s = px(MARKER_MM, "x");
  const ix = px(MARKER_INSET_MM, "x");
  const iy = px(MARKER_INSET_MM, "y");
  return [
    [ix, iy, ix + s, iy + s],
    [W - ix - s, iy, W - ix, iy + s],
    [W - ix - s, H - iy - s, W - ix, H - iy],
    [ix, H - iy - s, ix + s, H - iy],
  ];
})();

/** Content keeps this far from the corner squares. */
export const SCAN_TOP = MARKERS_PX[0][1];
export const SCAN_SIDE = MARKERS_PX[0][2] + 16; // first x right of the top-left square, plus a gap
export const SCAN_BOTTOM = MARKERS_PX[3][1] - 16; // last y above the bottom squares

/**
 * Code strip: 32 cells in a row between the bottom squares, 3 mm squares at a 4 mm pitch, filled = 1.
 * cells 0-1 = 1 0 (start guard) · 2-21 exam code (20 bits, most significant first) · 22-23 set index (2 bits)
 * · 24-29 CRC-6 of bits 2-23 (polynomial x^6 + x + 1, start 0) · 30-31 = 0 1 (end guard).
 */
export const STRIP = { cells: 32, pitchMm: 4, cellMm: 3 };
const stripPitchPx = STRIP.pitchMm / sx;
const stripCellPx = STRIP.cellMm / sx;
const stripX0 = (W - STRIP.cells * stripPitchPx) / 2 + (stripPitchPx - stripCellPx) / 2;
const stripCy = (MARKERS_PX[3][1] + MARKERS_PX[3][3]) / 2;

export function crc6(bits: number[]): number {
  let crc = 0;
  for (const b of bits) {
    const top = (crc >> 5) & 1;
    crc = (crc << 1) & 0x3f;
    if (top ^ b) crc ^= 0x03;
  }
  return crc;
}

export function stripBits(examCode: number, setIndex: number): number[] {
  if (!Number.isInteger(examCode) || examCode < 1 || examCode > 0xfffff) throw new Error("exam code out of range");
  if (!Number.isInteger(setIndex) || setIndex < 0 || setIndex > 3) throw new Error("set index out of range");
  const data: number[] = [];
  for (let i = 19; i >= 0; i--) data.push((examCode >> i) & 1);
  data.push((setIndex >> 1) & 1, setIndex & 1);
  const c = crc6(data);
  const check: number[] = [];
  for (let i = 5; i >= 0; i--) check.push((c >> i) & 1);
  return [1, 0, ...data, ...check, 0, 1];
}

/** Inverse of stripBits, for tests (and the same rules the app applies). */
export function decodeStrip(bits: number[]): { examCode: number; setIndex: number } | null {
  if (bits.length !== STRIP.cells || bits[0] !== 1 || bits[1] !== 0 || bits[30] !== 0 || bits[31] !== 1) return null;
  const data = bits.slice(2, 24);
  const check = bits.slice(24, 30).reduce((v, b) => (v << 1) | b, 0);
  if (crc6(data) !== check) return null;
  const examCode = data.slice(0, 20).reduce((v, b) => (v << 1) | b, 0);
  const setIndex = (data[20] << 1) | data[21];
  return { examCode, setIndex };
}

export function stripCellsPx(): Rect[] {
  return Array.from({ length: STRIP.cells }, (_, i) => {
    const x = stripX0 + i * stripPitchPx;
    return [x, stripCy - stripCellPx / 2, x + stripCellPx, stripCy + stripCellPx / 2] as Rect;
  });
}

export function drawMarkers(ctx: CanvasRenderingContext2D) {
  ctx.fillStyle = "#000";
  for (const [x0, y0, x1, y1] of MARKERS_PX) ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
}

/** Roll number: three boxes, one English digit each. Returns the boxes (page px) and the block's right edge. */
export function drawRollBoxes(ctx: CanvasRenderingContext2D, x: number, y: number, font: string): { boxes: Rect[]; right: number; bottom: number } {
  ctx.fillStyle = "#111";
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.font = `bold 26px ${font}`;
  ctx.fillText("রোল", x, y + 44);
  const bx0 = x + Math.ceil(ctx.measureText("রোল").width) + 12;
  const bw = 60;
  const bh = 70;
  const gap = 8;
  const boxes: Rect[] = [];
  ctx.strokeStyle = "#222";
  ctx.lineWidth = 2;
  for (let i = 0; i < 3; i++) {
    const bx = bx0 + i * (bw + gap);
    ctx.strokeRect(bx, y, bw, bh);
    boxes.push([bx, y, bx + bw, y + bh]);
  }
  const right = bx0 + 3 * bw + 2 * gap;
  ctx.font = `17px ${font}`;
  ctx.fillStyle = "#444";
  ctx.fillText("ইংরেজি অঙ্কে লেখো (0-9)", bx0, y + bh + 21);
  return { boxes, right, bottom: y + bh + 26 };
}

/** One printed question's bubbles: ক খ গ ঘ in order, page px. */
export interface QuestionBubbles {
  rects: Rect[];
  /** drawn by us because the scan's own markers were not found */
  own: boolean;
}

export interface ScanCapture {
  roll: Rect[];
  questions: (QuestionBubbles | null)[];
}

/** Share of dark pixels inside a bubble on the blank page, so the app can tell a mark from the printed letter. */
function inkOf(ctx: CanvasRenderingContext2D, r: Rect): number {
  const [x0, y0, x1, y1] = r;
  const w = Math.max(1, Math.round(x1 - x0));
  const h = Math.max(1, Math.round(y1 - y0));
  const d = ctx.getImageData(Math.round(x0), Math.round(y0), w, h).data;
  let dark = 0;
  for (let i = 0; i < d.length; i += 4) if (d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114 < 128) dark++;
  return dark / (w * h);
}

/** Cells per side of a bubble's print mask. */
export const MASK_N = 16;

/**
 * Where the bubble's own print (its ring and letter) is, as a MASK_N x MASK_N grid over its box, row by row,
 * 1 = printed: 64 hex digits, the first cell in the high bit of the first digit. The app removes these cells
 * and reads only pen ink on the rest of the circle, so a tick, slash or cross is told apart from the letter.
 */
function maskOf(ctx: CanvasRenderingContext2D, r: Rect): string {
  const [x0, y0, x1, y1] = r;
  const w = Math.max(1, Math.round(x1 - x0));
  const h = Math.max(1, Math.round(y1 - y0));
  const d = ctx.getImageData(Math.round(x0), Math.round(y0), w, h).data;
  const bits: number[] = [];
  for (let cy = 0; cy < MASK_N; cy++) {
    for (let cx = 0; cx < MASK_N; cx++) {
      const ya = Math.floor((cy * h) / MASK_N), yb = Math.max(ya + 1, Math.floor(((cy + 1) * h) / MASK_N));
      const xa = Math.floor((cx * w) / MASK_N), xb = Math.max(xa + 1, Math.floor(((cx + 1) * w) / MASK_N));
      let dark = 0;
      let n = 0;
      for (let y = ya; y < yb && y < h; y++) {
        for (let x = xa; x < xb && x < w; x++) {
          const i = (y * w + x) * 4;
          n++;
          if (d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114 < 160) dark++;
        }
      }
      bits.push(n > 0 && dark / n > 0.15 ? 1 : 0);
    }
  }
  let hex = "";
  for (let i = 0; i < bits.length; i += 4) hex += ((bits[i] << 3) | (bits[i + 1] << 2) | (bits[i + 2] << 1) | bits[i + 3]).toString(16);
  return hex;
}

/**
 * Print masks for a layout saved before masks existed, read from the page as it was printed (the saved
 * PDF's page image, drawn at full page size on ctx). Null for a question the layout has no bubbles for.
 */
export function masksForLayout(ctx: CanvasRenderingContext2D, layout: PaperLayout): (string[] | null)[] {
  return layout.questions.map((q) =>
    q.b.length === 4 ? q.b.map(([x, y, w, h]) => maskOf(ctx, [x / sx, y / sy, (x + w) / sx, (y + h) / sy])) : null,
  );
}

/** A mask that is blank or all print cannot be a printed bubble (a wrong page). */
export const plausibleMask = (hex: string) => {
  const set = [...hex].reduce((n, c) => n + ((parseInt(c, 16) >>> 0).toString(2).split("1").length - 1), 0);
  return set >= 12 && set <= MASK_N * MASK_N - 40;
};

export const PAGE_PX: [number, number] = [W, H];

const mm2 = (v: number) => Math.round(v * 100) / 100;
const rectMm = (r: Rect) => [mm2(r[0] * sx), mm2(r[1] * sy), mm2((r[2] - r[0]) * sx), mm2((r[3] - r[1]) * sy)];

/** Stored per set in qs_exam_sets.layout. Every length is in millimetres from the paper's top-left corner. */
export interface PaperLayout {
  v: 1;
  page: [number, number];
  markerSize: number;
  /** corner square centres: top-left, top-right, bottom-right, bottom-left */
  markers: [number, number][];
  strip: { cells: number; x0: number; y: number; pitch: number; cell: number };
  /** the three roll boxes [x, y, w, h] */
  roll: number[][];
  /** per printed question: its four bubbles [x, y, w, h, ink] (ink = dark share on the blank page) */
  questions: { b: number[][]; own: boolean; m?: string[] }[];
}

export function toPaperLayout(ctx: CanvasRenderingContext2D, cap: ScanCapture): PaperLayout {
  const cells = stripCellsPx();
  return {
    v: 1,
    page: PAGE_MM,
    markerSize: MARKER_MM,
    markers: MARKERS_PX.map((r) => [mm2(((r[0] + r[2]) / 2) * sx), mm2(((r[1] + r[3]) / 2) * sy)]),
    strip: { cells: STRIP.cells, x0: mm2(((cells[0][0] + cells[0][2]) / 2) * sx), y: mm2(stripCy * sy), pitch: STRIP.pitchMm, cell: STRIP.cellMm },
    roll: cap.roll.map(rectMm),
    questions: cap.questions.map((q) => ({
      b: q ? q.rects.map((r) => [...rectMm(r), Math.round(inkOf(ctx, r) * 1000) / 1000]) : [],
      own: q?.own ?? false,
      // print masks (newer papers); the app falls back to the ink share without them
      ...(q ? { m: q.rects.map((r) => maskOf(ctx, r)) } : {}),
    })),
  };
}

/** Draw the code strip (and a small readable label) on a finished page image. */
export async function stampStrip(pageUrl: string, examCode: number, setIndex: number, setLabel: string, font: string): Promise<string> {
  const img = await new Promise<HTMLImageElement>((res, rej) => {
    const i = new Image();
    i.onload = () => res(i);
    i.onerror = rej;
    i.src = pageUrl;
  });
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const ctx = c.getContext("2d")!;
  ctx.drawImage(img, 0, 0, W, H);
  const bits = stripBits(examCode, setIndex);
  const cells = stripCellsPx();
  ctx.fillStyle = "#000";
  bits.forEach((b, i) => {
    if (!b) return;
    const [x0, y0, x1, y1] = cells[i];
    ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
  });
  ctx.fillStyle = "#333";
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";
  ctx.font = `18px ${font}`;
  ctx.fillText(`কোড ${examCode} · সেট ${setLabel}`, cells[0][0] - 18, stripCy);
  return c.toDataURL("image/jpeg", 0.92);
}
