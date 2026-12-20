/**
 * Geometry of the OMR answer sheet, in millimetres on an A4 page.
 *
 * This is a line-for-line port of the scanner app's lib/core/sheet_layout.dart
 * (layout version 1). The app reads a sheet by computing the same layout from
 * the exam's settings, so the two must never disagree. If the app's layout
 * changes, bump SHEET_LAYOUT_VERSION in both places.
 */

export const SHEET_LAYOUT_VERSION = 1;

export const PAGE_W = 210;
export const PAGE_H = 297;
export const MARKER_SIZE = 12;
export const MARKER_INSET = 6;
export const BUBBLE_RADIUS = 2.1;
const ID_COL_PITCH = 6.0;
const ID_ROW_PITCH = 5.0;
const Q_ROW_PITCH = 6.0;
const Q_OPTION_PITCH = 6.6;
const MAX_ROWS_PER_COLUMN = 25;
const TIMING_MARK_X = 9.5;
const TIMING_MARK_W = 4.0;
const TIMING_MARK_H = 1.6;

export const BANGLA_OPTIONS = ["ক", "খ", "গ", "ঘ", "ঙ"];
export const BANGLA_DIGITS = ["০", "১", "২", "৩", "৪", "৫", "৬", "৭", "৮", "৯"];

export function toBanglaNumber(n: number): string {
  return String(n)
    .split("")
    .map((c) => (/\d/.test(c) ? BANGLA_DIGITS[Number(c)] : c))
    .join("");
}

export interface SheetConfig {
  institution?: string;
  examTitle?: string;
  subject?: string;
  className?: string;
  questionCount: number;
  optionCount?: number;
  rollDigits: number;
  subjectCodeDigits?: number;
  /** 0 = no set code on the sheet. */
  setCount: number;
}

export interface Pt { x: number; y: number }
export interface RectMm { x: number; y: number; w: number; h: number }
export type FieldKind = "roll" | "subjectCode" | "setCode" | "question";
export interface Bubble { center: Pt; value: number; label: string }
export interface BubbleGroup { kind: FieldKind; index: number; bubbles: Bubble[]; timingMark?: number }
export type TextAlignMm = "left" | "center" | "right";
export interface TextLabel {
  text: string;
  anchor: Pt;
  sizeMm: number;
  bold: boolean;
  align: TextAlignMm;
  width: number;
}

export interface SheetLayout {
  config: Required<SheetConfig>;
  markers: RectMm[];
  timingMarks: RectMm[];
  groups: BubbleGroup[];
  frames: RectMm[];
  labels: TextLabel[];
  /** Where the app prints its QR code; the site prints the sheet code here. */
  qrRect: RectMm;
}

/** The site's OMR settings as the app's SheetConfig sees them. */
export function sheetConfigForExam(opts: {
  questionCount: number;
  rollDigits: number;
  setCount: number;
  institution?: string;
  examTitle?: string;
  subject?: string;
  className?: string;
}): SheetConfig {
  return {
    institution: opts.institution ?? "",
    examTitle: opts.examTitle ?? "",
    subject: opts.subject ?? "",
    className: opts.className ?? "",
    questionCount: opts.questionCount,
    optionCount: 4,
    rollDigits: opts.rollDigits,
    subjectCodeDigits: 0,
    // One set means no set code on the sheet.
    setCount: opts.setCount > 1 ? opts.setCount : 0,
  };
}

function label(
  text: string,
  anchor: Pt,
  sizeMm: number,
  opts: { bold?: boolean; align?: TextAlignMm; width?: number } = {}
): TextLabel {
  return { text, anchor, sizeMm, bold: opts.bold ?? false, align: opts.align ?? "left", width: opts.width ?? 60 };
}

export function buildSheetLayout(input: SheetConfig): SheetLayout {
  const c: Required<SheetConfig> = {
    institution: input.institution ?? "",
    examTitle: input.examTitle ?? "",
    subject: input.subject ?? "",
    className: input.className ?? "",
    questionCount: input.questionCount,
    optionCount: input.optionCount ?? 4,
    rollDigits: input.rollDigits,
    subjectCodeDigits: input.subjectCodeDigits ?? 3,
    setCount: input.setCount,
  };
  if (c.questionCount < 1 || c.questionCount > 100) throw new Error("questionCount must be 1-100");
  if (c.optionCount < 2 || c.optionCount > 5) throw new Error("optionCount must be 2-5");
  if (c.rollDigits < 1 || c.rollDigits > 10) throw new Error("rollDigits must be 1-10");
  if (c.setCount < 0 || c.setCount > 4) throw new Error("setCount must be 0-4");

  const s = MARKER_SIZE;
  const i = MARKER_INSET;
  const markers: RectMm[] = [
    { x: i, y: i, w: s, h: s },
    { x: PAGE_W - i - s, y: i, w: s, h: s },
    { x: PAGE_W - i - s, y: PAGE_H - i - s, w: s, h: s },
    { x: i, y: PAGE_H - i - s, w: s, h: s },
  ];

  const timing: RectMm[] = [];
  const addTiming = (y: number) => {
    timing.push({ x: TIMING_MARK_X, y: y - TIMING_MARK_H / 2, w: TIMING_MARK_W, h: TIMING_MARK_H });
    return timing.length - 1;
  };

  const groups: BubbleGroup[] = [];
  const frames: RectMm[] = [];
  const labels: TextLabel[] = [];

  // ---- Header ----
  const headerCx = 95.0;
  labels.push(label(c.institution, { x: headerCx, y: 15 }, 5.0, { bold: true, align: "center", width: 140 }));
  labels.push(label(c.examTitle, { x: headerCx, y: 21.5 }, 3.8, { bold: true, align: "center", width: 140 }));
  const sub = [
    ...(c.subject ? [`বিষয়: ${c.subject}`] : []),
    ...(c.className ? [`শ্রেণি: ${c.className}`] : []),
    `প্রশ্ন: ${toBanglaNumber(c.questionCount)}`,
  ].join("     ");
  labels.push(label(sub, { x: headerCx, y: 27 }, 3.2, { align: "center", width: 140 }));
  const qrRect: RectMm = { x: 172, y: 19, w: 22, h: 22 };

  frames.push({ x: 20, y: 32, w: 146, h: 13 });
  labels.push(label("শিক্ষার্থীর নাম:", { x: 23, y: 36 }, 3.2));
  labels.push(label("শাখা:", { x: 23, y: 41.5 }, 3.2));
  labels.push(label("স্বাক্ষর:", { x: 95, y: 41.5 }, 3.2));

  // ---- Identity block ----
  const idTop = 50.0;
  const firstRowY = idTop + 10;
  const idRowY = Array.from({ length: 10 }, (_, r) => firstRowY + r * ID_ROW_PITCH);
  for (let r = 0; r < 10; r++) addTiming(idRowY[r]);
  const idBottom = firstRowY + 9 * ID_ROW_PITCH + 4;

  let x = 20.0;
  const digitSection = (title: string, kind: FieldKind, digits: number) => {
    if (digits === 0) return;
    const w = Math.max(digits * ID_COL_PITCH + 6, 22.0);
    frames.push({ x, y: idTop, w, h: idBottom - idTop });
    labels.push(label(title, { x: x + w / 2, y: idTop + 3.6 }, 3.0, { bold: true, align: "center", width: w }));
    const x0 = x + (w - digits * ID_COL_PITCH) / 2 + ID_COL_PITCH / 2;
    for (let d = 0; d < digits; d++) {
      groups.push({
        kind,
        index: d,
        bubbles: Array.from({ length: 10 }, (_, v) => ({
          center: { x: x0 + d * ID_COL_PITCH, y: idRowY[v] },
          value: v,
          label: BANGLA_DIGITS[v],
        })),
      });
    }
    x += w + 4;
  };

  digitSection("রোল নম্বর", "roll", c.rollDigits);
  digitSection("বিষয় কোড", "subjectCode", c.subjectCodeDigits);
  if (c.setCount > 0) {
    const w = 22.0;
    frames.push({ x, y: idTop, w, h: idBottom - idTop });
    labels.push(label("সেট কোড", { x: x + w / 2, y: idTop + 3.6 }, 3.0, { bold: true, align: "center", width: w }));
    groups.push({
      kind: "setCode",
      index: 0,
      bubbles: Array.from({ length: c.setCount }, (_, v) => ({
        center: { x: x + w / 2, y: idRowY[v] },
        value: v,
        label: BANGLA_OPTIONS[v],
      })),
    });
    x += w + 4;
  }

  const instrX = x + 2;
  const instr = [
    "নির্দেশনা:",
    "• শুধু কালো/নীল বলপেন ব্যবহার করো।",
    "• বৃত্ত সম্পূর্ণ ভরাট করো।",
    "• প্রতি প্রশ্নে একটি মাত্র বৃত্ত।",
    "• শিট ভাঁজ করবে না।",
  ];
  for (let k = 0; k < instr.length; k++) {
    labels.push(label(instr[k], { x: instrX, y: idTop + 6 + k * 5.5 }, 3.0, { bold: k === 0, width: 196 - instrX }));
  }

  // ---- Questions ----
  const qTop = idBottom + 6;
  const cols = Math.ceil(c.questionCount / MAX_ROWS_PER_COLUMN);
  const rows = Math.ceil(c.questionCount / cols);
  const qLeft = 20.0;
  const qRight = 196.0;
  const colW = (qRight - qLeft) / cols;
  const optSpan = (c.optionCount - 1) * Q_OPTION_PITCH;
  const firstQY = qTop + 9;
  const qRowTiming: number[] = [];
  for (let r = 0; r < rows; r++) qRowTiming.push(addTiming(firstQY + r * Q_ROW_PITCH));
  const qBottom = firstQY + (rows - 1) * Q_ROW_PITCH + 5;
  frames.push({ x: qLeft, y: qTop, w: qRight - qLeft, h: qBottom - qTop });

  for (let col = 0; col < cols; col++) {
    const blockW = 11 + optSpan + 2 * BUBBLE_RADIUS;
    const bx = qLeft + col * colW + (colW - blockW) / 2;
    const opt0 = bx + 11 + BUBBLE_RADIUS;
    for (let o = 0; o < c.optionCount; o++) {
      labels.push(label(BANGLA_OPTIONS[o], { x: opt0 + o * Q_OPTION_PITCH, y: qTop + 4 }, 3.0, { bold: true, align: "center", width: 6 }));
    }
    for (let r = 0; r < rows; r++) {
      const q = col * rows + r;
      if (q >= c.questionCount) break;
      const y = firstQY + r * Q_ROW_PITCH;
      labels.push(label(toBanglaNumber(q + 1), { x: opt0 - BUBBLE_RADIUS - 1.2, y }, 3.2, { bold: true, align: "right", width: 10 }));
      groups.push({
        kind: "question",
        index: q,
        bubbles: Array.from({ length: c.optionCount }, (_, o) => ({
          center: { x: opt0 + o * Q_OPTION_PITCH, y },
          value: o,
          label: BANGLA_OPTIONS[o],
        })),
        timingMark: qRowTiming[r],
      });
    }
  }

  return { config: c, markers, timingMarks: timing, groups, frames, labels, qrRect };
}

/** Name and signature writing lines, as the app's PDF draws them: [x1, y, x2]. */
export const WRITING_LINES: Array<[number, number, number]> = [
  [52.0, 36.5, 164.0],
  [34.0, 42.0, 92.0],
  [110.0, 42.0, 164.0],
];
