/**
 * Geometry of the CQ answer-script strip, in millimetres.
 *
 * One strip is cut out and stuck (or stapled) on top of a written answer
 * script. The student fills their roll, the teacher fills the marks after
 * checking the script, and the scanner app reads both from a photo:
 *
 *   ┌■──────────── code strip (exam) ────────────■┐
 *   │ institution                     CQ · code    │
 *   │ exam · subject                  name ______  │
 *   │ ┌ roll ──────────┐ ┌ marks ───────────┐ note │
 *   │ │ □ ○○○○○○○○○○   │ │ 100s □ ○○○○○○○○○○ │      │
 *   │ │ □ ○○○○○○○○○○   │ │  10s □ ○○○○○○○○○○ │      │
 *   │ │ ...            │ │   1s □ ○○○○○○○○○○ │ sign │
 *   │ └────────────────┘ │   .5   ○          │      │
 *   └■─────────────────────────────────────────────■┘
 *
 * Each digit is one ROW of ten bubbles (০-৯) with a box at its left for
 * writing the digit, so the strip stays short. Four strips fit on an A4 page.
 *
 * The app does not keep its own copy of this geometry: GET
 * /api/omr/v1/cq-exams sends cqStripScanLayout() for each exam, and the app
 * reads the bubbles at those positions. Bump CQ_STRIP_LAYOUT_VERSION when
 * anything the app reads moves.
 */
import { CODE_STRIP_CELLS, stripBits } from "./code-strip";
import { BANGLA_DIGITS, toBanglaNumber } from "./sheet-layout";

export const CQ_STRIP_LAYOUT_VERSION = 1;

export const CQ_STRIP_W = 194;
export const CQ_STRIP_H = 62;
export const CQ_MARKER_SIZE = 7;
const MARKER_INSET = 2.5;
export const CQ_BUBBLE_RADIUS = 1.9;
const BUBBLE_PITCH = 5.0;
const ROW_PITCH = 5.0;
const BOX_W = 5.0;
const BOX_H = 4.2;

const CODE_PITCH = 4;
const CODE_CELL = 3;

/** A4 page with four strips and dashed cut lines between them. */
export const CQ_PAGE_W = 210;
export const CQ_PAGE_H = 297;
export const CQ_STRIPS_PER_PAGE = 4;
const PAGE_GAP = 8;
export const CQ_STRIP_X = (CQ_PAGE_W - CQ_STRIP_W) / 2;
const PAGE_TOP = (CQ_PAGE_H - CQ_STRIPS_PER_PAGE * CQ_STRIP_H - (CQ_STRIPS_PER_PAGE - 1) * PAGE_GAP) / 2;

/** Top edge of the k-th strip on its page (k = 0..3). */
export function cqStripY(k: number): number {
  return PAGE_TOP + k * (CQ_STRIP_H + PAGE_GAP);
}

/** y of each dashed cut line on a page. */
export function cqCutLines(): number[] {
  const lines = [PAGE_TOP - PAGE_GAP / 2];
  for (let k = 0; k < CQ_STRIPS_PER_PAGE; k++) lines.push(cqStripY(k) + CQ_STRIP_H + PAGE_GAP / 2);
  return lines;
}

export interface Pt { x: number; y: number }
export interface RectMm { x: number; y: number; w: number; h: number }
export type CqGroupKind = "roll" | "marks" | "half";
export interface CqBubble { center: Pt; value: number; label: string }
export interface CqGroup {
  kind: CqGroupKind;
  /** roll: digit position, 0 = leftmost. marks: 0 = hundreds, 1 = tens, 2 = units. half: 0. */
  index: number;
  bubbles: CqBubble[];
  /** Box where the digit is written by hand (none for the half mark). */
  box: RectMm | null;
}
export interface CqLabel {
  text: string;
  anchor: Pt;
  sizeMm: number;
  bold: boolean;
  align: "left" | "center" | "right";
}

export interface CqStripInput {
  rollDigits: number;
  /** 20-bit number printed in the code strip, from omr_cq_configs.strip_code. */
  stripCode: number;
  institution?: string;
  examTitle?: string;
  subject?: string;
  batchName?: string;
  /** Full CQ marks, printed so the teacher sees the limit. */
  cqFullMarks?: number | null;
}

export interface CqStripLayout {
  input: CqStripInput;
  markers: RectMm[];
  codeCells: Array<RectMm & { filled: boolean }>;
  frames: RectMm[];
  groups: CqGroup[];
  labels: CqLabel[];
  /** Writing lines [x1, y, x2]: name, examiner's signature. */
  lines: Array<[number, number, number]>;
  /** Where a printed name goes (on the name line). */
  nameAnchor: Pt;
}

function label(text: string, x: number, y: number, sizeMm: number, bold = false, align: CqLabel["align"] = "left"): CqLabel {
  return { text, anchor: { x, y }, sizeMm, bold, align };
}

export function buildCqStripLayout(input: CqStripInput): CqStripLayout {
  if (!Number.isInteger(input.rollDigits) || input.rollDigits < 3 || input.rollDigits > 6) {
    throw new Error("rollDigits must be 3-6");
  }
  const bits = stripBits(input.stripCode, 0);
  const W = CQ_STRIP_W;
  const H = CQ_STRIP_H;
  const s = CQ_MARKER_SIZE;
  const i = MARKER_INSET;

  const markers: RectMm[] = [
    { x: i, y: i, w: s, h: s },
    { x: W - i - s, y: i, w: s, h: s },
    { x: W - i - s, y: H - i - s, w: s, h: s },
    { x: i, y: H - i - s, w: s, h: s },
  ];

  // Code strip between the top corner squares, on the squares' centre line.
  const codeY = i + s / 2;
  const codeX0 = W / 2 - ((CODE_STRIP_CELLS - 1) / 2) * CODE_PITCH;
  const codeCells = bits.map((b, k) => ({
    x: codeX0 + k * CODE_PITCH - CODE_CELL / 2,
    y: codeY - CODE_CELL / 2,
    w: CODE_CELL,
    h: CODE_CELL,
    filled: b === 1,
  }));

  const labels: CqLabel[] = [];
  const lines: Array<[number, number, number]> = [];
  const left = 12;
  const right = W - 12;

  // ---- Header ----
  labels.push(label(input.institution ?? "", left, 13, 3.4, true));
  labels.push(label(`CQ খাতা · কোড ${toBanglaNumber(input.stripCode)}`, right, 13, 3.0, true, "right"));
  const examLine = [input.examTitle, input.subject, input.batchName].filter((t) => t && t.trim()).join(" · ");
  labels.push(label(examLine, left, 18, 2.9));
  labels.push(label("নাম:", 112, 18, 2.9));
  lines.push([120, 19.2, right]);
  const nameAnchor = { x: 121, y: 18 };

  // ---- Bubble blocks ----
  const frameTop = 21.5;
  const frameBottom = 58.8;
  const titleY = 25;
  const firstRowY = 30.5;
  const frames: RectMm[] = [];
  const groups: CqGroup[] = [];

  const digitRow = (kind: CqGroupKind, index: number, rowX: number, y: number): CqGroup => {
    const box: RectMm = { x: rowX, y: y - BOX_H / 2, w: BOX_W, h: BOX_H };
    const b0 = rowX + BOX_W + 2.5 + CQ_BUBBLE_RADIUS;
    return {
      kind,
      index,
      box,
      bubbles: Array.from({ length: 10 }, (_, v) => ({
        center: { x: b0 + v * BUBBLE_PITCH, y },
        value: v,
        label: BANGLA_DIGITS[v],
      })),
    };
  };
  const rowWidth = BOX_W + 2.5 + 9 * BUBBLE_PITCH + 2 * CQ_BUBBLE_RADIUS;

  // Roll: one row per digit, filled by the student.
  const rollX = left;
  const rollW = 3 + rowWidth + 3;
  frames.push({ x: rollX, y: frameTop, w: rollW, h: frameBottom - frameTop });
  labels.push(label("রোল নম্বর (শিক্ষার্থী পূরণ করবে)", rollX + 3, titleY, 2.8, true));
  for (let d = 0; d < input.rollDigits; d++) {
    groups.push(digitRow("roll", d, rollX + 3, firstRowY + d * ROW_PITCH));
  }

  // Marks: hundreds, tens, units, then a half mark; filled by the teacher.
  const marksX = rollX + rollW + 4;
  const placeW = 8;
  const marksW = 2 + placeW + rowWidth + 3;
  frames.push({ x: marksX, y: frameTop, w: marksW, h: frameBottom - frameTop });
  const full =
    input.cqFullMarks !== null && input.cqFullMarks !== undefined ? ` · পূর্ণমান ${toBanglaNumber(input.cqFullMarks)}` : "";
  labels.push(label(`প্রাপ্ত নম্বর (শিক্ষক পূরণ করবেন)${full}`, marksX + 2, titleY, 2.8, true));
  const places = ["শতক", "দশক", "একক"];
  for (let p = 0; p < 3; p++) {
    const y = firstRowY + p * ROW_PITCH;
    labels.push(label(places[p], marksX + 2, y, 2.5));
    groups.push(digitRow("marks", p, marksX + 2 + placeW, y));
  }
  const halfY = firstRowY + 3 * ROW_PITCH;
  labels.push(label("অর্ধেক", marksX + 2, halfY, 2.5));
  const halfX = marksX + 2 + placeW + BOX_W + 2.5 + CQ_BUBBLE_RADIUS;
  groups.push({
    kind: "half",
    index: 0,
    box: null,
    bubbles: [{ center: { x: halfX, y: halfY }, value: 1, label: "½" }],
  });
  labels.push(label("১২½ = দশকে ১, এককে ২, অর্ধেক ভরাট", halfX + 4, halfY, 2.3));
  // The total written in figures too, so a misread can be checked by eye.
  const totalY = firstRowY + 4.6 * ROW_PITCH;
  labels.push(label("মোট (অঙ্কে):", marksX + 2, totalY, 2.6, true));
  lines.push([marksX + 20, totalY + 1.2, marksX + 50]);

  // Notes and the examiner's signature in the space that is left.
  const noteX = marksX + marksW + 3;
  const notes = ["নির্দেশনা:", "বক্সে অঙ্ক লিখে", "একই সারিতে সেই", "বৃত্ত ভরাট করো।", "কালো/নীল কলম।", "ভাঁজ করবে না।"];
  notes.forEach((t, k) => labels.push(label(t, noteX, titleY + k * 4, 2.4, k === 0)));
  lines.push([noteX, 53, right]);
  labels.push(label("পরীক্ষকের স্বাক্ষর", noteX, 56, 2.3));

  return { input, markers, codeCells, frames, groups, labels, lines, nameAnchor };
}

/**
 * Marks from what the teacher filled: hundreds, tens and units (a blank
 * place counts as 0) plus 0.5 for the half bubble. Null when nothing at all
 * is filled. The app applies the same rule before sending a scan.
 */
export function marksFromPlaces(hundreds: number | null, tens: number | null, units: number | null, half: boolean): number | null {
  if (hundreds === null && tens === null && units === null && !half) return null;
  return (hundreds ?? 0) * 100 + (tens ?? 0) * 10 + (units ?? 0) + (half ? 0.5 : 0);
}

/** What the scanner app needs to read a strip: positions only, no text. */
export interface CqStripScanLayout {
  v: number;
  /** Strip size [w, h] in mm. */
  size: [number, number];
  markerSize: number;
  /** Corner square centres: top-left, top-right, bottom-right, bottom-left. */
  markers: Array<[number, number]>;
  /** Code strip: cell centres at (x0 + i * pitch, y), each a `cell` mm square, filled = 1. */
  strip: { cells: number; x0: number; y: number; pitch: number; cell: number };
  bubbleRadius: number;
  /** Roll digits, leftmost first; each is 10 bubble centres for 0-9. */
  roll: Array<Array<[number, number]>>;
  /** Hundreds, tens, units; each is 10 bubble centres for 0-9. */
  marks: Array<Array<[number, number]>>;
  /** The half-mark bubble centre. */
  half: [number, number];
}

const r2 = (n: number) => Math.round(n * 100) / 100;

export function cqStripScanLayout(layout: CqStripLayout): CqStripScanLayout {
  const centres = (kind: CqGroupKind) =>
    layout.groups
      .filter((g) => g.kind === kind)
      .sort((a, b) => a.index - b.index)
      .map((g) => g.bubbles.map((b) => [r2(b.center.x), r2(b.center.y)] as [number, number]));
  const c0 = layout.codeCells[0];
  return {
    v: CQ_STRIP_LAYOUT_VERSION,
    size: [CQ_STRIP_W, CQ_STRIP_H],
    markerSize: CQ_MARKER_SIZE,
    markers: layout.markers.map((m) => [r2(m.x + m.w / 2), r2(m.y + m.h / 2)]),
    strip: {
      cells: CODE_STRIP_CELLS,
      x0: r2(c0.x + c0.w / 2),
      y: r2(c0.y + c0.h / 2),
      pitch: CODE_PITCH,
      cell: CODE_CELL,
    },
    bubbleRadius: CQ_BUBBLE_RADIUS,
    roll: centres("roll"),
    marks: centres("marks"),
    half: centres("half")[0][0],
  };
}
