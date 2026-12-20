"use client";
/** Builds shuffled question sets as A4 page images (200 dpi) on a canvas. */
import { OPTIONS, type Answer, type BankItem, type ExamConfig, type GeneratedSet, type Part } from "./types";
import type { Rect } from "./options";
import { inkOf, optionChoices, trimmed, type Arranged, type Ink } from "./option-arrange";
import { commonScale, countPages, flowColumns, type FlowOptions } from "./flow";
import { cqSectionConfig } from "@/lib/question-sets/cq";
import { SCAN_BOTTOM, SCAN_SIDE, SCAN_TOP, drawMarkers, drawRollBoxes, toPaperLayout, type ScanCapture } from "./scan";

export const PAGE_W = 1654; // A4 @ 200 dpi
export const PAGE_H = 2339;
const M = 70;
export const FONT = "QSBangla, 'Nirmala UI', 'Noto Sans Bengali', 'Hind Siliguri', sans-serif";

const BN = "০১২৩৪৫৬৭৮৯";
export const toBn = (n: number | string) => String(n).replace(/[0-9]/g, (d) => BN[Number(d)]);
export const setCodes = (cfg: ExamConfig) =>
  Array.from({ length: cfg.setCount }, (_, i) => (cfg.setLabels === "bn" ? ["ক", "খ", "গ", "ঘ", "ঙ", "চ", "ছ", "জ"][i] : toBn(i + 1)));

let fontReady: Promise<void> | null = null;
export function ensureFont(): Promise<void> {
  if (fontReady) return fontReady;
  fontReady = (async () => {
    try {
      const f = new FontFace("QSBangla", "url('/fonts/Li%20Alinur%20Banglaborno%20Unicode.ttf')");
      await f.load();
      document.fonts.add(f);
    } catch {
      /* system Bangla font is used instead */
    }
  })();
  return fontReady;
}

function mulberry32(a: number) {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function shuffled<T>(arr: T[], seed: number): T[] {
  const r = mulberry32(seed);
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const imgCache = new Map<string, Promise<HTMLImageElement>>();
function loadImg(src: string): Promise<HTMLImageElement> {
  let p = imgCache.get(src);
  if (!p) {
    p = new Promise((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = rej;
      i.src = src;
    });
    imgCache.set(src, p);
  }
  return p;
}


/** Bangla list of question numbers: ৭ / ৭ ও ৮ / ৭, ৮ ও ৯ */
export function numberList(nums: number[]): string {
  const b = nums.map((n) => toBn(n));
  if (b.length <= 1) return b.join("");
  return `${b.slice(0, -1).join(", ")} ও ${b[b.length - 1]}`;
}

export const DEFAULT_STIMULUS_TEXT = "নিচের তথ্যের আলোকে {q} নং প্রশ্নের উত্তর দাও:";

/** Where print is in a cut image, measured once per image. */
const inkCache = new WeakMap<Part, Promise<Ink>>();
function inkFor(part: Part): Promise<Ink> {
  let p = inkCache.get(part);
  if (!p) {
    p = loadImg(part.src).then((im) => {
      const c = document.createElement("canvas");
      c.width = part.w;
      c.height = part.h;
      const ctx = c.getContext("2d", { willReadFrequently: true })!;
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, part.w, part.h);
      ctx.drawImage(im, 0, 0, part.w, part.h);
      // the red channel of a gray picture is its gray level
      return inkOf(ctx.getImageData(0, 0, part.w, part.h).data, part.w, part.h, part.opts, 4);
    });
    inkCache.set(part, p);
  }
  return p;
}

/** A question image with its options re-laid as `a` says. */
async function drawArranged(part: Part, a: Arranged): Promise<CanvasImageSource> {
  const im = await loadImg(part.src);
  const c = document.createElement("canvas");
  c.width = a.w;
  c.height = a.h;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, a.w, a.h);
  if (a.same) {
    ctx.drawImage(im, 0, 0, a.w, a.h, 0, 0, a.w, a.h);
    return c;
  }
  const sw = Math.min(part.w, a.w);
  // above the options: as it was; left of the markers inside the block: as it was; below: moved by the change in height
  if (a.blockTop > 0) ctx.drawImage(im, 0, 0, sw, a.blockTop, 0, 0, sw, a.blockTop);
  const blockH = Math.min(a.blockBot, a.blockBot + a.delta) - a.blockTop;
  if (a.left > 0 && blockH > 0) ctx.drawImage(im, 0, a.blockTop, a.left, blockH, 0, a.blockTop, a.left, blockH);
  const belowH = Math.min(part.h - a.blockBot, a.h - (a.blockBot + a.delta));
  if (belowH > 0) ctx.drawImage(im, 0, a.blockBot, sw, belowH, 0, a.blockBot + a.delta, sw, belowH);
  for (const m of [...a.markers, ...a.texts]) {
    const [x0, y0, x1, y1] = m.from;
    ctx.drawImage(im, x0, y0, x1 - x0, y1 - y0, m.x, m.y, x1 - x0, y1 - y0);
  }
  return c;
}

interface Piece {
  part?: Part;
  text?: string; // our own stimulus instruction line
  number?: number; // printed number for a question's first part
  /** this part holds the ক খ গ ঘ markers of question `q` (0-based); `choices` = ways to print its options */
  q?: number;
  choices?: Arranged[];
  /** a part without options: its size with the blank paper around the print dropped */
  plain?: { w: number; h: number };
  /** a row of our own ক খ গ ঘ bubbles for question `own` (its markers were not found on the scan) */
  own?: number;
  /** practice PDF: a chapter heading across the column */
  heading?: string;
  /** practice PDF: the answer (and its explanation) printed under a question */
  note?: string;
  /** a typed creative question: a paragraph of text beside the number column, with its marks at the right */
  para?: string;
  mark?: string;
}

/** The sizes a part can be printed at (one for a plain part, one for each way of laying its options). */
const dimsOf = (pc: Piece): { w: number; h: number }[] => pc.choices ?? (pc.plain ? [pc.plain] : [{ w: pc.part!.w, h: pc.part!.h }]);
const MX = 46; // page side margin

const TOP0 = 34;

function wrapText(text: string, width: number, fontPx: number, bold = true): string[] {
  const probe = document.createElement("canvas").getContext("2d")!;
  probe.font = `${bold ? "bold " : ""}${fontPx}px ${FONT}`;
  const lines: string[] = [];
  let cur = "";
  for (const w of text.split(/\s+/)) {
    const t = cur ? `${cur} ${w}` : w;
    if (probe.measureText(t).width > width && cur) {
      lines.push(cur);
      cur = w;
    } else cur = t;
  }
  if (cur) lines.push(cur);
  return lines;
}

/** Like wrapText, but keeps the line breaks the text was typed with (regular weight). */
function wrapParas(text: string, width: number, fontPx: number): string[] {
  return text
    .split(/\n+/)
    .map((t) => t.trim())
    .filter(Boolean)
    .flatMap((t) => wrapText(t, width, fontPx, false));
}

/** Height of the header block, so the layout knows where questions start. */
const SCAN_ROW = 100; // scannable first row: roll boxes, title, set box

const INSTRUCTION_H = 44;
const hasInstruction = (cfg: ExamConfig) => !!cfg.instruction?.trim();

function headerBottom(cfg: ExamConfig, pageNo: number): number {
  if (pageNo > 1) return TOP0 + 34 + 12;
  const two = !!(cfg.institution && cfg.title);
  const extra = hasInstruction(cfg) ? INSTRUCTION_H : 0;
  if (cfg.scannable) return SCAN_TOP + SCAN_ROW + (two ? 40 : 0) + 48 + 14 + extra;
  return TOP0 + 54 + (two ? 40 : 0) + 48 + 14 + extra;
}

/** The instruction line under the black band (page 1), shrunk to fit one line. */
function drawInstruction(ctx: CanvasRenderingContext2D, cfg: ExamConfig, bandBottom: number) {
  if (!hasInstruction(cfg)) return;
  const text = cfg.instruction!.trim();
  const room = PAGE_W - 2 * MX;
  let fs = 24;
  ctx.font = `${fs}px ${FONT}`;
  while (fs > 16 && ctx.measureText(text).width > room) ctx.font = `${--fs}px ${FONT}`;
  ctx.fillStyle = "#222";
  ctx.textAlign = "left";
  ctx.fillText(text, MX, bandBottom + 32);
  ctx.fillStyle = "#111";
}

/** Header in the style of a printed coaching sheet: big title, then a black band with time, subject and marks. */
function newPage(cfg: ExamConfig, code: string, pageNo: number) {
  const c = document.createElement("canvas");
  c.width = PAGE_W;
  c.height = PAGE_H;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, PAGE_W, PAGE_H);
  ctx.fillStyle = "#111";
  ctx.textBaseline = "alphabetic";
  let y = TOP0;
  let roll: Rect[] = [];
  if (pageNo === 1 && cfg.scannable) {
    drawMarkers(ctx);
    y = SCAN_TOP;
    const two = !!(cfg.institution && cfg.title);
    // left: roll boxes · right: set box · middle: the title, shrunk if it would run into either
    const rb = drawRollBoxes(ctx, SCAN_SIDE, y + 4, FONT);
    roll = rb.boxes;
    const setX = PAGE_W - SCAN_SIDE - 118;
    ctx.lineWidth = 3;
    ctx.strokeStyle = "#111";
    ctx.strokeRect(setX, y + 4, 118, 64);
    ctx.fillStyle = "#111";
    ctx.textAlign = "center";
    ctx.font = `22px ${FONT}`;
    ctx.fillText("সেট", setX + 36, y + 46);
    ctx.font = `bold 44px ${FONT}`;
    ctx.fillText(code, setX + 86, y + 52);
    const room = 2 * Math.min(PAGE_W / 2 - rb.right - 20, setX - 20 - PAGE_W / 2);
    let fs = 46;
    const name = cfg.institution || cfg.title || "পরীক্ষা";
    ctx.font = `bold ${fs}px ${FONT}`;
    while (fs > 24 && ctx.measureText(name).width > room) ctx.font = `bold ${--fs}px ${FONT}`;
    ctx.fillText(name, PAGE_W / 2, y + 50);
    y += SCAN_ROW;
    if (two) {
      ctx.font = `bold 30px ${FONT}`;
      ctx.fillText(cfg.title, PAGE_W / 2, y + 30);
      y += 40;
    }
    ctx.fillStyle = "#111";
    ctx.fillRect(MX, y, PAGE_W - 2 * MX, 48);
    ctx.fillStyle = "#fff";
    ctx.font = `bold 28px ${FONT}`;
    ctx.textAlign = "left";
    ctx.fillText(`সময়: ${cfg.duration || "-"}`, MX + 16, y + 34);
    ctx.textAlign = "center";
    ctx.fillText([`বিষয়: ${cfg.subject || "-"}`, cfg.className ? `শ্রেণি: ${cfg.className}` : ""].filter(Boolean).join("   "), PAGE_W / 2, y + 34);
    ctx.textAlign = "right";
    ctx.fillText(`পূর্ণমান: ${cfg.fullMarks || "-"}`, PAGE_W - MX - 16, y + 34);
    ctx.fillStyle = "#111";
    drawInstruction(ctx, cfg, y + 48);
  } else if (pageNo === 1) {
    const two = !!(cfg.institution && cfg.title);
    ctx.textAlign = "center";
    ctx.font = `bold 46px ${FONT}`;
    ctx.fillText(cfg.institution || cfg.title || "পরীক্ষা", PAGE_W / 2, y + 42);
    if (cfg.className && !cfg.practice) {
      ctx.textAlign = "left";
      ctx.font = `bold 26px ${FONT}`;
      ctx.fillText(`শ্রেণি: ${cfg.className}`, MX, y + 38);
    }
    if (!cfg.practice && !cfg.cqSection) {
      // set code box (top right)
      ctx.lineWidth = 3;
      ctx.strokeStyle = "#111";
      ctx.strokeRect(PAGE_W - MX - 118, y, 118, 52);
      ctx.textAlign = "center";
      ctx.font = `20px ${FONT}`;
      ctx.fillText("সেট", PAGE_W - MX - 82, y + 34);
      ctx.font = `bold 38px ${FONT}`;
      ctx.fillText(code, PAGE_W - MX - 34, y + 40);
    }
    y += 54;
    if (two) {
      ctx.textAlign = "center";
      ctx.font = `bold 30px ${FONT}`;
      ctx.fillText(cfg.title, PAGE_W / 2, y + 30);
      y += 40;
    }
    // black band
    ctx.fillStyle = "#111";
    ctx.fillRect(MX, y, PAGE_W - 2 * MX, 48);
    ctx.fillStyle = "#fff";
    ctx.font = `bold 28px ${FONT}`;
    if (cfg.practice) {
      ctx.textAlign = "left";
      ctx.fillText(`বিষয়: ${cfg.subject || "-"}`, MX + 16, y + 34);
      if (cfg.className) {
        ctx.textAlign = "center";
        ctx.fillText(`শ্রেণি: ${cfg.className}`, PAGE_W / 2, y + 34);
      }
      ctx.textAlign = "right";
      ctx.fillText(cfg.fullMarks, PAGE_W - MX - 16, y + 34);
    } else {
      ctx.textAlign = "left";
      ctx.fillText(`সময়: ${cfg.duration || "-"}`, MX + 16, y + 34);
      ctx.textAlign = "center";
      ctx.fillText(`বিষয়: ${cfg.subject || "-"}`, PAGE_W / 2, y + 34);
      ctx.textAlign = "right";
      ctx.fillText(`পূর্ণমান: ${cfg.fullMarks || "-"}`, PAGE_W - MX - 16, y + 34);
    }
    ctx.fillStyle = "#111";
    drawInstruction(ctx, cfg, y + 48);
  } else {
    ctx.textAlign = "left";
    ctx.font = `22px ${FONT}`;
    ctx.fillText(
      cfg.practice
        ? [cfg.institution, cfg.title].filter(Boolean).join(" · ") || "প্র্যাকটিস"
        : cfg.cqSection
          ? `${cfg.institution || cfg.title || "পরীক্ষা"} · সৃজনশীল`
          : `${cfg.institution || cfg.title || "পরীক্ষা"} · সেট ${code}`,
      MX,
      y + 24,
    );
    ctx.fillRect(MX, y + 32, PAGE_W - 2 * MX, 2);
  }
  return { c, ctx, roll };
}

function footer(ctx: CanvasRenderingContext2D, code: string, pageNo: number, total: number, practice = false, cq = false) {
  if (total < 2) return;
  ctx.fillStyle = "#555";
  ctx.textAlign = "center";
  ctx.font = `18px ${FONT}`;
  const page = `পৃষ্ঠা ${toBn(pageNo)}/${toBn(total)}`;
  ctx.fillText(practice ? page : cq ? `সৃজনশীল · ${page}` : `সেট ${code} · ${page}`, PAGE_W / 2, PAGE_H - 18);
}

/** Hooks for long papers (practice PDFs): each page is handed over as it is drawn instead of kept. */
export interface BuildHooks {
  /** called with every finished page; when given, the result's `pages` stays empty */
  onPage?: (page: HTMLCanvasElement, index: number, total: number) => Promise<void> | void;
  onProgress?: (done: number, total: number) => void;
}

/** The answer line printed under a practice question: "উত্তর: খ · <explanation, shortened>". */
export function inlineAnswer(answer: Answer, explanation: string | undefined, max = 260): string {
  const ex = (explanation ?? "").replace(/\s+/g, " ").trim();
  const short = ex.length > max ? `${ex.slice(0, max - 1).trimEnd()}…` : ex;
  return [`উত্তর: ${answer || "-"}`, short].filter(Boolean).join(" · ");
}

/**
 * Loads and measures every picture of these questions ahead, a few at a time, so a long paper does
 * not wait on its pictures one by one. Reports how many are done.
 */
export async function preloadItems(items: BankItem[], onProgress?: (done: number, total: number) => void, concurrency = 6): Promise<void> {
  const parts = items.flatMap((it) => [...it.stimulus, ...it.questions.flatMap((q) => q.parts)]);
  let next = 0;
  let done = 0;
  const worker = async () => {
    while (next < parts.length) {
      const p = parts[next++];
      try {
        await inkFor(p);
      } catch {
        /* a missing picture fails later, where it is drawn */
      }
      onProgress?.(++done, parts.length);
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, parts.length) }, worker));
}

/** Lets go of the pictures loaded for drawing (a long practice PDF holds many). */
export function clearImageCache(): void {
  imgCache.clear();
}

/**
 * Lay out one set. Returns page images and the printed answer key.
 *
 * Every question gets the same text size where it can (the size most questions reach), and its
 * options are printed as on the source sheet or 4, 2 or 1 per row, whichever keeps that size and
 * takes the least height. With "fit on one page" the size is the largest at which everything fits.
 * Columns are filled top to bottom; the last page is balanced and left-over room is shared out.
 */
export async function buildSet(
  items: BankItem[],
  cfg: ExamConfig,
  code: string,
  optionSeed: number | null = null,
  hooks: BuildHooks = {},
): Promise<GeneratedSet> {
  await ensureFont();
  const cols = Math.min(3, Math.max(1, cfg.columns || 2));
  const gap = 26;
  const colW = (PAGE_W - 2 * MX - (cols - 1) * gap) / cols;
  const bottom = cfg.scannable ? SCAN_BOTTOM : PAGE_H - 44;
  const rnd = optionSeed != null ? mulberry32(optionSeed) : null;
  const pieces: Piece[][] = [];
  const answers: Answer[] = [];
  let qn = 0;
  let lastChapter: string | null = null;
  for (const it of items) {
    const unit: Piece[] = [];
    // a practice PDF names each chapter where it starts; the heading moves with the first question
    if (cfg.practice?.chapterHeadings && it.chapter !== lastChapter) unit.push({ heading: it.chapter || "অন্যান্য" });
    lastChapter = it.chapter;
    if (it.kind === "group") {
      const nums = it.questions.map((_, i) => qn + 1 + i);
      unit.push({ text: (cfg.stimulusText || DEFAULT_STIMULUS_TEXT).replace("{q}", numberList(nums)) });
    }
    for (const p of it.stimulus) unit.push({ part: p, plain: trimmed(p, await inkFor(p)) });
    for (const q of it.questions) {
      qn++;
      const parts = q.parts;
      let answer = q.answer;
      const oi = parts.findIndex((p) => p.opts);
      // perm[j] = option (as printed) shown at position j
      const perm = [0, 1, 2, 3];
      if (rnd && cfg.shuffleOptions && oi >= 0) {
        for (let i = 3; i > 0; i--) {
          const j = Math.floor(rnd() * (i + 1));
          [perm[i], perm[j]] = [perm[j], perm[i]];
        }
        const a = OPTIONS.indexOf(q.answer as (typeof OPTIONS)[number]);
        answer = a >= 0 ? OPTIONS[perm.indexOf(a)] : "";
      }
      answers.push(answer);
      const qi = qn - 1;
      if (!parts.length && q.typed) {
        // a typed creative question: the stem, then ক-ঘ, each a paragraph with its marks at the right
        if (q.typed.stem) unit.push({ para: q.typed.stem, number: qn });
        q.typed.parts.forEach((tp, j) =>
          unit.push({ para: `${tp.label}. ${tp.text}`, mark: tp.marks ? toBn(tp.marks) : undefined, number: j === 0 && !q.typed!.stem ? qn : undefined }),
        );
        continue;
      }
      for (let i = 0; i < parts.length; i++) {
        const p = parts[i];
        const ink = await inkFor(p);
        const pc: Piece = { part: p, number: i === 0 ? qn : undefined };
        if (i === oi) {
          pc.q = qi;
          pc.choices = optionChoices({ w: p.w, h: p.h, opts: p.opts! }, perm, ink);
        } else pc.plain = trimmed(p, ink);
        unit.push(pc);
      }
      // a scannable paper needs bubbles for every question: our own row when the scan's were not found
      if (cfg.scannable && oi < 0) unit.push({ own: qi });
      if (cfg.practice?.answers === "INLINE") unit.push({ note: inlineAnswer(answer, q.explanation) });
    }
    pieces.push(unit);
  }

  type Measured = { k: number; h: number; choice: number; lines?: string[]; fontPx?: number; bubble?: number; kind?: "heading" | "note" | "para" };
  const probe = document.createElement("canvas").getContext("2d")!;
  const gutterOf = (ts: number) => {
    probe.font = `bold ${Math.round(27 * ts)}px ${FONT}`;
    return Math.ceil(probe.measureText(`${toBn(Math.max(qn, 10))}.`).width) + Math.round(8 * ts);
  };
  const isQ = (pc: Piece) => !!pc.part && (pc.number != null || pc.part.numberW > 0);
  /** sizes of every piece at text size `size`, and the gaps and number size that go with it */
  const measureAll = (size: number) => {
    // wide scans are shrunk to the column width, so the scanned text is smaller than `size` says;
    // our own numbers and instruction lines follow the size the scanned text actually gets
    const ks: number[] = [];
    for (const unit of pieces)
      for (const pc of unit) {
        const p = pc.part;
        if (!p) continue;
        const nominal = (PAGE_W / p.pageWidth) * size;
        const avail = colW - (isQ(pc) ? gutterOf(size) : 0);
        let best = 0;
        for (const d of dimsOf(pc)) {
          const eff = Math.max(1, isQ(pc) ? d.w - p.numberW : d.w);
          best = Math.max(best, eff * nominal > avail ? (avail / eff / nominal) * size : size);
        }
        ks.push(best);
      }
    const ts = commonScale(ks, size);
    // our numbers and instruction lines match the scanned text as it will be printed:
    // measured from the first-line height of the questions at this scale
    const lhs: number[] = [];
    for (const unit of pieces)
      for (const pc of unit) {
        const p = pc.part;
        if (!p || pc.number == null || !p.lineH) continue;
        const eff = Math.max(1, dimsOf(pc)[0].w - p.numberW);
        const k = Math.min((PAGE_W / p.pageWidth) * ts, (colW - gutterOf(ts)) / eff);
        lhs.push(p.lineH * k);
      }
    lhs.sort((a, b) => a - b);
    const textPx = lhs.length ? Math.max(14, Math.min(40, Math.round(lhs[Math.floor(lhs.length / 2)] * 0.8))) : Math.round(24 * ts);
    const numSize = Math.round(textPx * 1.1);
    const gutter = gutterOf(numSize / 27);
    const pieceGap = Math.max(2, Math.round(3 * ts));
    const unitGap = Math.max(4, Math.round(10 * ts));
    const measure = (pc: Piece): Measured => {
      if (pc.heading != null) {
        const fontPx = Math.round(textPx * 1.05);
        const lines = wrapText(pc.heading, colW - 24, fontPx);
        return { k: 1, h: lines.length * Math.round(fontPx * 1.35) + Math.round(fontPx * 0.7), choice: 0, lines, fontPx, kind: "heading" };
      }
      if (pc.note != null) {
        const fontPx = Math.max(13, Math.round(textPx * 0.82));
        const lines = wrapText(pc.note, colW - gutter, fontPx, false);
        return { k: 1, h: lines.length * Math.round(fontPx * 1.35) + 2, choice: 0, lines, fontPx, kind: "note" };
      }
      if (pc.own != null) return { k: 1, h: Math.round(textPx * 1.7), choice: 0, bubble: Math.round(textPx * 1.25) };
      if (pc.para != null) {
        const markW = pc.mark ? Math.round(textPx * 2) : 0;
        const lines = wrapParas(pc.para, colW - gutter - markW, textPx);
        return { k: 1, h: lines.length * Math.round(textPx * 1.45) + Math.round(textPx * 0.2), choice: 0, lines, fontPx: textPx, kind: "para" };
      }
      if (pc.text != null) {
        const lines = wrapText(pc.text, colW, textPx);
        return { k: 1, h: lines.length * Math.round(textPx * 1.4) + Math.round(textPx * 0.25), choice: 0, lines, fontPx: textPx };
      }
      const p = pc.part!;
      const avail = colW - (isQ(pc) ? gutter : 0);
      // one scale for all (the size most pieces get), so text looks the same everywhere; the way of
      // laying the options that keeps that scale and takes the least height wins; only pieces still
      // too wide for the column shrink further
      const kn = (PAGE_W / p.pageWidth) * ts;
      let best: Measured | null = null;
      dimsOf(pc).forEach((d, i) => {
        const eff = Math.max(1, isQ(pc) ? d.w - p.numberW : d.w);
        const k = Math.min(kn, avail / eff);
        const m = { k, h: d.h * k, choice: i };
        if (!best) best = m;
        else {
          const full = k >= kn * 0.98;
          const bestFull = best.k >= kn * 0.98;
          // a re-laid version has to save a little height to be used, so most questions look as printed
          if ((full && !bestFull) || (full === bestFull && (full ? m.h < best.h * 0.97 : k > best.k * 1.02))) best = m;
        }
      });
      return best!;
    };
    const ms = pieces.map((unit) => unit.map(measure));
    return { ms, numSize, gutter, pieceGap, unitGap, heights: ms.map((u) => u.map((m) => m.h)) };
  };
  // a one-page paper may share out more room between its questions than the pages of a long paper
  const flowOpts = (m: ReturnType<typeof measureAll>): FlowOptions => ({
    cols,
    top: (p) => headerBottom(cfg, p + 1),
    bottom,
    pieceGap: m.pieceGap,
    unitGap: m.unitGap,
    maxExtra: Math.round(m.numSize * (cfg.fitOnePage ? 2.2 : 1.2)),
    stretchOnePage: true,
  });
  const pagesAt = (size: number) => {
    const m = measureAll(size);
    return countPages(m.heights, flowOpts(m));
  };

  let size = cfg.sizePct / 100;
  if (cfg.fitOnePage) {
    // the largest size that still fits on one page (questions get as big as the page allows)
    const fit = () => {
      let lo = 0.3;
      let hi = 2.5;
      if (pagesAt(lo) > 1) return lo;
      if (pagesAt(hi) === 1) return hi;
      for (let i = 0; i < 12; i++) {
        const mid = (lo + hi) / 2;
        if (pagesAt(mid) === 1) lo = mid;
        else hi = mid;
      }
      return lo;
    };
    // the teacher's column count is kept: the page is filled by the text size and the option rows
    size = fit();
  } else {
    // a last page with only a few questions on it: a slightly smaller size (up to 8% smaller) that
    // saves that page is taken instead
    const n = pagesAt(size);
    if (n > 1 && pagesAt(size * 0.92) < n) {
      let lo = size * 0.92;
      let hi = size;
      for (let i = 0; i < 8; i++) {
        const mid = (lo + hi) / 2;
        if (pagesAt(mid) < n) lo = mid;
        else hi = mid;
      }
      size = lo;
    }
  }
  const m = measureAll(size);
  const flowed = flowColumns(m.heights, flowOpts(m));
  const total = flowed.pages;
  // how full the last page is before its gaps are stretched: low when the questions are held back
  // by the width of the columns (a cut question cannot wrap its lines), so fewer columns would print bigger
  const tight = flowColumns(m.heights, { ...flowOpts(m), maxExtra: 0 });
  const lastPage = tight.pages - 1;
  const ends = Array.from({ length: cols }, () => 0);
  tight.spots.forEach((row, u) =>
    row.forEach((s, i) => {
      if (s.page === lastPage) ends[s.col] = Math.max(ends[s.col], s.y + m.heights[u][i]);
    }),
  );
  const lastTop = flowOpts(m).top(lastPage);
  const fillPct = Math.round((100 * ends.reduce((t, e) => t + Math.max(0, e - lastTop), 0)) / (cols * (bottom - lastTop)));
  type Placed = { piece: Piece; x: number; y: number; w: number; h: number; numBase: number; me: Measured };
  const pagesPlaced: Placed[][][] = Array.from({ length: total }, () => Array.from({ length: cols }, () => []));
  pieces.forEach((unit, u) =>
    unit.forEach((pc, i) => {
      const s = flowed.spots[u][i];
      const me = m.ms[u][i];
      const x0 = MX + s.col * (colW + gap);
      const p = pc.part;
      const d = p ? dimsOf(pc)[me.choice] : null;
      const left = pc.own != null || pc.note != null || pc.para != null ? x0 + m.gutter : p && isQ(pc) ? Math.max(x0, x0 + m.gutter - p.numberW * me.k) : x0;
      pagesPlaced[s.page][s.col].push({
        piece: pc,
        x: left,
        y: s.y,
        w: d ? d.w * me.k : colW,
        h: me.h,
        numBase: p ? s.y + (p.lineTop + p.lineH) * me.k - Math.min(p.lineH * me.k * 0.12, 6) : 0,
        me,
      });
    }),
  );
  const urls: string[] = [];
  let scan: GeneratedSet["scan"] = null;
  const printedTotal = total + (cfg.practice?.extraPages ?? 0);
  for (let pi = 0; pi < total; pi++) {
    const { c, ctx, roll } = newPage(cfg, code, pi + 1);
    const cap: ScanCapture = { roll, questions: answers.map(() => null) };
    const top = headerBottom(cfg, pi + 1);
    // column rules
    ctx.fillStyle = "#999";
    for (let ci = 1; ci < cols; ci++) ctx.fillRect(MX + ci * (colW + gap) - gap / 2, top, 1.5, bottom - top);
    for (let ci = 0; ci < cols; ci++) {
      for (const p of pagesPlaced[pi][ci]) {
        if (p.piece.own != null) {
          // our own bubbles: ক খ গ ঘ in circles, in one row
          const d = p.me.bubble!;
          const cy = p.y + p.h / 2;
          const rects: Rect[] = [];
          OPTIONS.forEach((lab, j) => {
            const cx = p.x + d / 2 + j * d * 2.1;
            ctx.strokeStyle = "#111";
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(cx, cy, d / 2, 0, Math.PI * 2);
            ctx.stroke();
            ctx.fillStyle = "#111";
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.font = `${Math.round(d * 0.6)}px ${FONT}`;
            ctx.fillText(lab, cx, cy + d * 0.04);
            ctx.textBaseline = "alphabetic";
            rects.push([cx - d / 2, cy - d / 2, cx + d / 2, cy + d / 2]);
          });
          cap.questions[p.piece.own] = { rects, own: true };
          continue;
        }
        if (p.me.kind === "heading") {
          const fs = p.me.fontPx!;
          const lh = Math.round(fs * 1.35);
          ctx.fillStyle = "#e6e6e6";
          ctx.fillRect(MX + ci * (colW + gap), p.y, colW, p.h - Math.round(fs * 0.2));
          ctx.fillStyle = "#111";
          ctx.textAlign = "center";
          ctx.font = `bold ${fs}px ${FONT}`;
          p.me.lines!.forEach((l, i) => ctx.fillText(l, MX + ci * (colW + gap) + colW / 2, p.y + Math.round(fs * 0.25) + i * lh + fs * 1.02));
          continue;
        }
        if (p.me.kind === "para") {
          const fs = p.me.fontPx!;
          const lh = Math.round(fs * 1.45);
          ctx.fillStyle = "#111";
          ctx.textAlign = "left";
          ctx.font = `${fs}px ${FONT}`;
          p.me.lines!.forEach((l, i) => ctx.fillText(l, p.x, p.y + i * lh + fs * 1.02));
          if (p.piece.mark) {
            ctx.textAlign = "right";
            ctx.fillText(p.piece.mark, MX + ci * (colW + gap) + colW, p.y + fs * 1.02);
          }
          if (p.piece.number != null) {
            ctx.textAlign = "left";
            ctx.font = `bold ${m.numSize}px ${FONT}`;
            ctx.fillText(`${toBn(p.piece.number)}.`, MX + ci * (colW + gap), p.y + fs * 1.02);
          }
          continue;
        }
        if (p.me.kind === "note") {
          const fs = p.me.fontPx!;
          const lh = Math.round(fs * 1.35);
          ctx.fillStyle = "#333";
          ctx.textAlign = "left";
          ctx.font = `${fs}px ${FONT}`;
          p.me.lines!.forEach((l, i) => ctx.fillText(l, p.x, p.y + i * lh + fs * 1.02));
          continue;
        }
        if (p.me.lines) {
          ctx.fillStyle = "#111";
          ctx.textAlign = "left";
          ctx.font = `bold ${p.me.fontPx}px ${FONT}`;
          const lh = Math.round(p.me.fontPx! * 1.4);
          p.me.lines.forEach((l, i) => ctx.fillText(l, p.x, p.y + i * lh + p.me.fontPx! * 1.02));
          continue;
        }
        const part = p.piece.part!;
        ctx.imageSmoothingQuality = "high";
        const k = p.me.k;
        if (p.piece.choices) {
          const a = p.piece.choices[p.me.choice];
          ctx.drawImage(await drawArranged(part, a), p.x, p.y, a.w * k, a.h * k);
          cap.questions[p.piece.q!] = { rects: a.marks.map(([x0, y0, x1, y1]) => [p.x + x0 * k, p.y + y0 * k, p.x + x1 * k, p.y + y1 * k] as Rect), own: false };
        } else {
          const d = dimsOf(p.piece)[0];
          ctx.drawImage(await loadImg(part.src), 0, 0, d.w, d.h, p.x, p.y, d.w * k, d.h * k);
        }
        if (p.piece.number != null) {
          ctx.fillStyle = "#111";
          ctx.textAlign = "left";
          ctx.font = `bold ${m.numSize}px ${FONT}`;
          ctx.fillText(`${toBn(p.piece.number)}.`, MX + ci * (colW + gap), p.numBase);
        }
      }
    }
    footer(ctx, code, pi + 1, printedTotal, !!cfg.practice, !!cfg.cqSection);
    if (cfg.scannable && total === 1) scan = toPaperLayout(ctx, cap);
    if (hooks.onPage) await hooks.onPage(c, pi, total);
    else urls.push(c.toDataURL("image/jpeg", 0.92));
    hooks.onProgress?.(pi + 1, total);
  }
  return {
    code,
    pages: urls,
    answers,
    order: items.map((it) => ({ itemId: it.id, questionIds: it.questions.map((q) => q.id) })),
    scan,
    sizePct: Math.round(size * 100),
    columns: cols,
    fillPct,
  };
}
/** Set number i (0-based) of a paper: the question order and option shuffle come from the seed. */
export function buildSetAt(items: BankItem[], cfg: ExamConfig, i: number): Promise<GeneratedSet> {
  const code = setCodes(cfg)[i];
  const original = i === 0 && cfg.firstSetOriginal;
  const order = original || cfg.shuffleQuestions === false ? items : shuffled(items, cfg.seed + i * 7919);
  return buildSet(order, cfg, code, original ? null : cfg.seed + i * 104729);
}

/**
 * The creative (সৃজনশীল) section of a paper: its own pages, the same for every set, with the
 * section's name, time, full marks and "answer any N" line in the header.
 */
export async function buildCqPages(items: BankItem[], cfg: ExamConfig): Promise<string[]> {
  if (!items.length) return [];
  const count = items.reduce((s, it) => s + it.questions.length, 0);
  return (await buildSet(items, cqSectionConfig(cfg, count), "", null)).pages;
}

export async function buildAllSets(items: BankItem[], cfg: ExamConfig): Promise<GeneratedSet[]> {
  const codes = setCodes(cfg);
  const out: GeneratedSet[] = [];
  for (let i = 0; i < codes.length; i++) {
    out.push(await buildSetAt(items, cfg, i));
  }
  return out;
}

/** Answer-key sheet image for all sets (A4). */
export async function buildAnswerKeyPage(sets: GeneratedSet[], cfg: ExamConfig): Promise<string> {
  await ensureFont();
  const c = document.createElement("canvas");
  c.width = PAGE_W;
  c.height = PAGE_H;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, PAGE_W, PAGE_H);
  ctx.fillStyle = "#111";
  ctx.textAlign = "center";
  ctx.font = `bold 38px ${FONT}`;
  ctx.fillText(`উত্তরমালা: ${cfg.title || "পরীক্ষা"}`, PAGE_W / 2, M + 40);
  ctx.font = `24px ${FONT}`;
  ctx.fillText([cfg.subject, cfg.className].filter(Boolean).join(" · "), PAGE_W / 2, M + 80);
  const n = Math.max(...sets.map((s) => s.answers.length));
  const cols = sets.length + 1;
  const tableW = Math.min(PAGE_W - 2 * M, 160 + sets.length * 170);
  const cw = tableW / cols;
  const x0 = (PAGE_W - tableW) / 2;
  const rowH = Math.min(46, (PAGE_H - 260) / (n + 1));
  let y = M + 120;
  ctx.font = `bold 24px ${FONT}`;
  ctx.fillText("প্রশ্ন", x0 + cw / 2, y + rowH * 0.7);
  sets.forEach((s, i) => ctx.fillText(`সেট ${s.code}`, x0 + cw * (i + 1.5), y + rowH * 0.7));
  ctx.fillRect(x0, y + rowH, tableW, 2);
  y += rowH;
  ctx.font = `24px ${FONT}`;
  for (let r = 0; r < n; r++) {
    if (r % 2 === 0) {
      ctx.fillStyle = "#f2f2f2";
      ctx.fillRect(x0, y, tableW, rowH);
    }
    ctx.fillStyle = "#111";
    ctx.fillText(toBn(r + 1), x0 + cw / 2, y + rowH * 0.7);
    sets.forEach((s, i) => ctx.fillText(s.answers[r] || "—", x0 + cw * (i + 1.5), y + rowH * 0.7));
    y += rowH;
  }
  return c.toDataURL("image/png");
}
