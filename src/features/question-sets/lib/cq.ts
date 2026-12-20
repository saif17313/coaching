/**
 * Creative questions (সৃজনশীল, CQ): one number, a stem with its pictures, then ক খ গ ঘ. A CQ is
 * cut whole, from its number down to the next number, with no options to find. A PDF's own text
 * says where each number starts, where a paper with solutions has its "উত্তর:"/"সমাধান:" lines
 * (dropped up to the next number), and when a picture printed just before a number belongs to it
 * (its stem says "চিত্রে..."). Photos have no text: their boxes come from the picture alone.
 * Pure: no DOM, so it runs in tests.
 */
import type { GrayBuf } from "./options";
import type { TextItem } from "./solution";
import type { Box } from "./types";

const norm = (s: string) => s.replace(/[\u0000-\u001f\u200b-\u200d\ufeff]/g, "").normalize("NFC").trim();

// Some PDFs keep Bengali in printed order, with ি ে ৈ before their letter ("িচেত্র" for "চিত্রে").
const PRE_VOWEL = /([িেৈ])((?:[ক-হড়ঢ়য়ৎ]\u09bc?)(?:্[ক-হড়ঢ়য়]\u09bc?)*)/g;
const toSpoken = (s: string) => s.replace(PRE_VOWEL, "$2$1").normalize("NFC");
/** Text in printed order: words that start with ি ে ৈ give it away. */
const isPrintedOrder = (items: { str: string }[]) => items.filter((t) => /^[িেৈ]/.test(t.str)).length >= 3;

// "01.", "3।", "12." at the start of a line; "1. km" inside a sentence never starts one
const NUM_RE = /^0?([1-9]\d?)\s*[.।]/;
// what starts a solution: "উত্তর:", "সমাধান:", "Ans:", "Solution:"
const SOL_RE = /^(?:উত্তর|সমাধান|ans(?:wer)?|solution)\s*[:ঃ]/i;
const PART_RE = /^([কখগঘ])\s*[.।)]/;
// a section heading printed over the questions ("সৃজনশীল প্রশ্ন", "খ বিভাগ")
const HEADING_RE = /^(?:সৃজনশীল|বহুনির্বাচনী|সংক্ষিপ্ত|রচনামূলক|[কখগঘ]\s*-?\s*বিভাগ|section|part\b|creative)/i;
const PICTURE_RE = /চিত্র|figure|diagram/i;

export interface CqPage {
  w: number;
  h: number;
  cols: [number, number][];
  /** the boxes the picture-based detection found (any type) */
  boxes: Box[];
  text: TextItem[];
  gray: GrayBuf | null;
}

interface Line {
  col: number;
  y: number;
  h: number;
  items: TextItem[];
  first: TextItem;
  text: string;
}

interface Anchor {
  page: number;
  col: number;
  n: number;
  item: TextItem;
}

interface Seg {
  page: number;
  col: number;
  kind: "q" | "sol" | "pre";
  anchor?: Anchor;
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  /** a picture moved to the question after this segment */
  nextPicture?: boolean;
}

export interface CqResult {
  /** new boxes, one list per page */
  boxes: Box[][];
  /** the page text gave the numbers (false: photos, boxes from the picture alone) */
  fromText: boolean;
  questions: number;
  /** pages that had solutions left out */
  solutions: boolean;
  /** pictures printed before a question's number that went with it */
  movedPictures: number;
}

function colOf(cols: [number, number][], x: number): number {
  if (!cols.length) return 0;
  let best = 0;
  let bd = Infinity;
  cols.forEach(([a, z], i) => {
    const d = x < a ? a - x : x > z ? x - z : 0;
    if (d < bd) {
      bd = d;
      best = i;
    }
  });
  return best;
}

/** Text items grouped into lines, column by column. */
function linesOf(page: { cols: [number, number][]; text: TextItem[] }): Line[] {
  let its = page.text.map((t) => ({ ...t, str: norm(t.str) })).filter((t) => t.str && t.h > 0 && t.w >= 0);
  if (isPrintedOrder(its)) its = its.map((t) => ({ ...t, str: toSpoken(t.str) }));
  const byCol = new Map<number, TextItem[]>();
  for (const t of its) {
    const c = colOf(page.cols, t.x + Math.min(t.w, t.h) / 2);
    if (!byCol.has(c)) byCol.set(c, []);
    byCol.get(c)!.push(t);
  }
  const out: Line[] = [];
  for (const [col, list] of byCol) {
    list.sort((a, b) => a.y + a.h / 2 - (b.y + b.h / 2));
    let cur: TextItem[] = [];
    let cy = -Infinity;
    const flush = () => {
      if (!cur.length) return;
      cur.sort((a, b) => a.x - b.x);
      const y = Math.min(...cur.map((t) => t.y));
      const h = Math.max(...cur.map((t) => t.y + t.h)) - y;
      out.push({ col, y, h, items: cur, first: cur[0], text: cur.map((t) => t.str).join(" ") });
    };
    for (const t of list) {
      const c = t.y + t.h / 2;
      if (cur.length && Math.abs(c - cy) > 0.5 * Math.min(t.h, cur[0].h)) {
        flush();
        cur = [];
      }
      if (!cur.length) cy = c;
      cur.push(t);
    }
    flush();
  }
  return out.sort((a, b) => a.col - b.col || a.y - b.y);
}

const median = (v: number[]) => {
  if (!v.length) return 0;
  const s = [...v].sort((a, b) => a - b);
  return s[s.length >> 1];
};

/**
 * Question numbers that start lines near a column's left edge, kept only where they run on one
 * by one (01, 02, 03...) in reading order: a "1." in a solution's working is not a question.
 */
function anchorsOf(pages: { lines: Line[]; cols: [number, number][]; w: number }[]): Anchor[] {
  const cands: Anchor[] = [];
  pages.forEach((p, pi) => {
    for (const l of p.lines) {
      const m = NUM_RE.exec(l.first.str);
      if (!m) continue;
      const left = p.cols[l.col]?.[0] ?? 0;
      if (l.first.x - left > 0.05 * p.w) continue;
      cands.push({ page: pi, col: l.col, n: Number(m[1]), item: l.first });
    }
  });
  // longest run n, n+1, n+2... in reading order
  const len = cands.map(() => 1);
  const prev = cands.map(() => -1);
  for (let i = 0; i < cands.length; i++)
    for (let j = 0; j < i; j++)
      if (cands[j].n + 1 === cands[i].n && len[j] + 1 > len[i]) {
        len[i] = len[j] + 1;
        prev[i] = j;
      }
  let end = -1;
  len.forEach((v, i) => {
    if (end < 0 || v > len[end]) end = i;
  });
  const chain: Anchor[] = [];
  for (let i = end; i >= 0; i = prev[i]) chain.unshift(cands[i]);
  return chain;
}

/** Rows with ink in a rectangle, as [top, bottom) runs. */
function inkRuns(g: GrayBuf, x0: number, x1: number, y0: number, y1: number): [number, number][] {
  const out: [number, number][] = [];
  const xa = Math.max(0, Math.floor(x0));
  const xb = Math.min(g.w, Math.ceil(x1));
  let start = -1;
  for (let y = Math.max(0, Math.floor(y0)); y < Math.min(g.h, Math.ceil(y1)); y++) {
    let ink = false;
    const row = y * g.w;
    for (let x = xa; x < xb; x++)
      if (g.data[row + x] < 150) {
        ink = true;
        break;
      }
    if (ink && start < 0) start = y;
    if (!ink && start >= 0) {
      out.push([start, y]);
      start = -1;
    }
  }
  if (start >= 0) out.push([start, Math.min(g.h, Math.ceil(y1))]);
  return out;
}

/** The picture just above a segment's bottom: a block apart from the text above it, mostly not text. */
function trailingPicture(seg: Seg, page: CqPage, lines: Line[], lineH: number): { y0: number; y1: number } | null {
  if (!page.gray) return null;
  const runs = inkRuns(page.gray, seg.x0, seg.x1, seg.y0, seg.y1).filter(([a, b]) => b - a > 1);
  if (runs.length < 2) return null;
  const gap = 0.85 * lineH;
  let i = runs.length - 1;
  while (i > 0 && runs[i][0] - runs[i - 1][1] < gap) i--;
  if (i === 0) return null; // nothing printed above it in the segment
  const y0 = runs[i][0];
  const y1 = runs[runs.length - 1][1];
  if (y1 - y0 < 3 * lineH) return null;
  // rows of the block covered by text: a picture has only a few labels
  let covered = 0;
  for (const l of lines) {
    if (l.col !== seg.col) continue;
    const a = Math.max(y0, l.y);
    const b = Math.min(y1, l.y + l.h);
    if (b > a) covered += b - a;
  }
  if (covered > 0.4 * (y1 - y0)) return null;
  return { y0, y1 };
}

/**
 * Where a question starts above its number's line: in the widest blank gap between that line and
 * the one before, so marks printed over the line (vector arrows, powers) stay with it.
 */
function cutAbove(g: GrayBuf | null, x0: number, x1: number, y: number, h: number): number {
  const fallback = y - 0.1 * h;
  if (!g) return fallback;
  const top = y - 1.5 * h;
  const runs = inkRuns(g, x0, x1, top, y + 0.3 * h).filter(([a, z]) => z - a > 1);
  if (!runs.length) return fallback;
  let best = fallback;
  let wide = 0;
  let prev = top;
  for (const [a, z] of runs) {
    // a gap that ends at the window's top may be the middle of a wider one: still fine to cut in
    if (a - prev > wide && a <= y + 0.2 * h) {
      wide = a - prev;
      best = (a + prev) / 2;
    }
    prev = z;
  }
  return wide >= 2 ? best : fallback;
}

/** Shrink a box to its ink, top and bottom. */
function trim(g: GrayBuf | null, b: { x0: number; x1: number; y0: number; y1: number }): { y0: number; y1: number } | null {
  if (!g) return { y0: b.y0, y1: b.y1 };
  const runs = inkRuns(g, b.x0, b.x1, b.y0, b.y1).filter(([a, z]) => z - a > 1);
  if (!runs.length) return null;
  return { y0: runs[0][0], y1: runs[runs.length - 1][1] };
}

/** Is this a paper of creative questions? Its header says so, and its numbers have ক খ গ ঘ under them. */
export function isCqPaper(pages: { cols: [number, number][]; text: TextItem[]; w: number }[]): boolean {
  if (!pages.length) return false;
  const all = pages.map((p) => linesOf(p));
  const head = all[0].map((l) => l.text).join(" ");
  if (!/সৃজনশীল|\bCQ\b/i.test(head) || /বহুনির্বাচনী|\bMCQ\b/i.test(head)) return false;
  const anchors = anchorsOf(pages.map((p, i) => ({ lines: all[i], cols: p.cols, w: p.w })));
  if (!anchors.length) return false;
  // parts ক and ঘ, at the start of lines after each number
  let withParts = 0;
  const flat = all.flatMap((ls, pi) => ls.map((l) => ({ pi, l })));
  const pos = (a: Anchor) => flat.findIndex((f) => f.pi === a.page && f.l.first === a.item);
  anchors.forEach((a, k) => {
    const from = pos(a);
    const to = k + 1 < anchors.length ? pos(anchors[k + 1]) : flat.length;
    const labels = new Set(flat.slice(from, to).map((f) => PART_RE.exec(f.l.first.str)?.[1]).filter(Boolean));
    if (labels.has("ক") && labels.has("ঘ")) withParts++;
  });
  return withParts >= Math.min(2, anchors.length);
}

/**
 * Boxes for a paper of creative questions, pages in order. With the PDF's text: one question box
 * per number, "আগের অংশ" boxes where a question runs into the next column or page, solutions and
 * section headings left out, and a picture printed just before a number that its stem asks for
 * ("চিত্রে...") marked to go with that question. Without text: the picture's boxes, with no
 * passages (a CQ's stem is part of its question).
 */
export function cqBoxes(pages: CqPage[], newId: (p: string) => string): CqResult {
  const lines = pages.map((p) => linesOf(p));
  const anchors = anchorsOf(pages.map((p, i) => ({ lines: lines[i], cols: p.cols, w: p.w })));
  if (!anchors.length) {
    const boxes = pages.map((p) =>
      p.boxes.map((b) => (b.type === "stimulus" ? { ...b, type: "continuation" as const, groupSize: 1, headY: null } : { ...b, groupSize: 1 })),
    );
    return { boxes, fromText: false, questions: boxes.flat().filter((b) => b.type === "question").length, solutions: false, movedPictures: 0 };
  }
  const lineH = median(lines.flat().map((l) => l.first.h)) || 0.018 * (pages[0]?.w ?? 2000);
  // the page the paper starts on: the one with the first number
  const firstPage = Math.min(...anchors.map((a) => a.page));

  // cut every column at its numbers and solution lines
  const segs: Seg[] = [];
  pages.forEach((p, pi) => {
    const cols = p.cols.length ? p.cols : [[0, p.w] as [number, number]];
    // the paper's own header (name, marks, title) sits above the first heading, number or solution
    // line of the page; nothing above that belongs to a question
    const starts = [
      ...anchors.filter((a) => a.page === pi).map((a) => a.item.y),
      ...lines[pi].filter((l) => HEADING_RE.test(l.text) || SOL_RE.test(l.first.str)).map((l) => l.y),
    ];
    const pageStart = pi === firstPage && starts.length ? Math.min(...starts) - 0.5 * lineH : 0;
    cols.forEach((_, c) => {
      const inCol = p.boxes.filter((b) => colOf(cols, b.x + b.w / 2) === c && b.y + b.h > pageStart + lineH);
      const colLines = lines[pi].filter((l) => l.col === c && l.y + l.h / 2 > pageStart);
      if (!inCol.length && !colLines.length) return;
      const cuts: { y: number; kind: "q" | "sol"; anchor?: Anchor }[] = [];
      const cutAt = (t: TextItem) => cutAbove(p.gray, cols[c][0], cols[c][1], t.y, t.h);
      for (const a of anchors) if (a.page === pi && a.col === c) cuts.push({ y: cutAt(a.item), kind: "q", anchor: a });
      for (const l of lines[pi])
        if (l.col === c && SOL_RE.test(l.first.str) && l.first.x - cols[c][0] < 0.05 * p.w) cuts.push({ y: cutAt(l.first), kind: "sol" });
      cuts.sort((a, b) => a.y - b.y);
      // the column starts at its first box, number, solution line or line of text: a number standing
      // alone, or a question running on from the last page as plain text, may be left out of the boxes
      const top = Math.min(...inCol.map((b) => b.y), ...cuts.map((k) => k.y), ...colLines.map((l) => l.y));
      // lines the picture's boxes left out at the bottom of the column (a number and its first lines)
      let bottom = Math.max(...inCol.map((b) => b.y + b.h), ...colLines.map((l) => l.y + l.h));
      for (const l of lines[pi]) if (l.col === c && l.y > top && l.y < bottom + 1.5 * lineH) bottom = Math.max(bottom, l.y + l.h);
      const lastQ = cuts.filter((k) => k.kind === "q").pop();
      if (lastQ && p.gray && lastQ.y > bottom - lineH) {
        // the boxes stop before the last number: follow its ink down while the lines run on
        const runs = inkRuns(p.gray, cols[c][0], cols[c][1], lastQ.y, p.h);
        let end = lastQ.y;
        for (const [a, z] of runs) {
          if (a - end > 1.5 * lineH) break;
          end = z;
        }
        bottom = Math.max(bottom, end);
      }
      const bounds = [{ y: top, kind: "pre" as const, anchor: undefined as Anchor | undefined }, ...cuts.filter((k) => k.y >= top)];
      for (let i = 0; i < bounds.length; i++) {
        const y0 = Math.max(top, bounds[i].y);
        const y1 = i + 1 < bounds.length ? bounds[i + 1].y : bottom;
        if (y1 - y0 < 2) continue;
        const over = inCol.filter((b) => b.y < y1 && b.y + b.h > y0);
        const a = bounds[i].anchor;
        const ls = lines[pi].filter((l) => l.col === c && l.y + l.h / 2 > y0 && l.y + l.h / 2 < y1);
        if (!over.length && !ls.length) continue;
        const x0 = Math.min(...over.map((b) => b.x), ...ls.map((l) => l.first.x - 4));
        const x1 = Math.max(...over.map((b) => b.x + b.w), ...ls.map((l) => Math.max(...l.items.map((t) => t.x + t.w)) + 4));
        const t = trim(p.gray, { x0, x1, y0, y1 });
        if (!t || t.y1 - t.y0 < 0.5 * lineH) continue;
        segs.push({ page: pi, col: c, kind: bounds[i].kind, anchor: a, x0, x1, y0: t.y0, y1: t.y1 });
      }
    });
  });

  // a picture printed before a number whose stem asks for one ("চিত্রে...") goes with that question
  let movedPictures = 0;
  const pictures = new Map<Seg, Seg>();
  for (let i = 1; i < segs.length; i++) {
    const s = segs[i];
    if (s.kind !== "q" || !s.anchor) continue;
    const stem = stemText(s, lines[s.page]);
    if (!PICTURE_RE.test(stem)) continue;
    const prev = segs[i - 1];
    const pic = trailingPicture(prev, pages[prev.page], lines[prev.page], lineH);
    if (!pic) continue;
    const rest = trim(pages[prev.page].gray, { ...prev, y1: pic.y0 });
    if (!rest) continue;
    pictures.set(prev, { ...prev, kind: "pre", anchor: undefined, y0: pic.y0, y1: pic.y1, nextPicture: true });
    prev.y1 = rest.y1;
    movedPictures++;
  }

  const out: Box[][] = pages.map(() => []);
  let solutions = false;
  let inSolution = false;
  let haveQuestion = false;
  let questions = 0;
  const mk = (s: Seg, type: Box["type"], extra: Partial<Box> = {}): Box => ({
    id: newId("box"),
    x: Math.round(s.x0),
    y: Math.round(s.y0),
    w: Math.round(s.x1 - s.x0),
    h: Math.round(s.y1 - s.y0),
    type,
    numx: null,
    groupSize: 1,
    col: s.col,
    ...extra,
  });
  for (const s of segs) {
    if (s.kind === "q" && s.anchor) {
      inSolution = false;
      haveQuestion = true;
      questions++;
      out[s.page].push(mk(s, "question", { numx: numberRight(s.anchor, pages[s.page].boxes, lineH) }));
    } else if (s.kind === "sol") {
      inSolution = true;
      solutions = true;
    } else if (!inSolution && haveQuestion && !isHeading(s, lines[s.page])) {
      out[s.page].push(mk(s, "continuation"));
    }
    const pic = pictures.get(s);
    if (pic) out[pic.page].push(mk(pic, "continuation", { cqNext: true }));
  }
  return { boxes: out, fromText: true, questions, solutions, movedPictures };
}

/** The text of a question's stem: from its number to its ক. */
function stemText(s: Seg, lines: Line[]): string {
  const ls = lines.filter((l) => l.col === s.col && l.y + l.h / 2 >= s.y0 && l.y + l.h / 2 <= s.y1);
  const k = ls.findIndex((l) => PART_RE.test(l.first.str));
  return (k < 0 ? ls : ls.slice(0, k)).map((l) => l.text).join(" ");
}

/** A segment that is only a section heading ("সৃজনশীল প্রশ্ন"). */
function isHeading(s: Seg, lines: Line[]): boolean {
  const ls = lines.filter((l) => l.col === s.col && l.y + l.h / 2 >= s.y0 && l.y + l.h / 2 <= s.y1);
  return ls.length > 0 && ls.length <= 2 && ls.every((l) => HEADING_RE.test(l.text) || l.text.length <= 3) && s.y1 - s.y0 < 3 * ls[0].h + 4;
}

/** Right edge of a question's printed number: the picture's own find where it saw the same line, else the text's. */
function numberRight(a: Anchor, boxes: Box[], lineH: number): number {
  const seen = boxes.find((b) => b.type === "question" && b.numx != null && Math.abs(b.y - a.item.y) < 1.5 * lineH && b.x <= a.item.x + lineH && b.x + b.w > a.item.x);
  if (seen?.numx != null) return seen.numx;
  const s = a.item.str.trim();
  const tok = NUM_RE.exec(s)?.[0] ?? s;
  const share = s.length ? Math.min(1, tok.length / s.length) : 1;
  return Math.round(a.item.x + a.item.w * share + 0.15 * a.item.h);
}
