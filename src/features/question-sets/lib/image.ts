"use client";
/**
 * Browser-side image helpers: load JPG/PNG/PDF pages, deskew, gray extraction,
 * run detection, and crop question images.
 */
import { resizeGray, type Gray } from "./detect";
import { OPTIONS, isErase, type Box, type PageDoc, type Part } from "./types";
import { cropGray, refineBoxes } from "./crop";
import type { GrayBuf } from "./options";
import { answerMarks, takeOutSolutions, type TextItem } from "./solution";
import { cqBoxes, isCqPaper, type CqResult } from "./cq";
import { findPageCorners, flatSize, type Quad } from "./flatten";
import { detectBlocks, flattenPixels, skewOf } from "./offload";

export const DETECT_WIDTH = 1500; // detection runs at this canonical width (tuned on real scans)
/**
 * A photo is read at most this many px on its long side. Phone cameras give 12-48 MP pictures;
 * at full size every step (and the browser's memory on a phone or iPad) is several times slower,
 * while detection works at 1500 px and a printed question needs far less. A scan or screenshot
 * smaller than this is used as it is.
 */
export const MAX_PHOTO_SIDE = 3000;

let uid = 0;
export const newId = (p = "id") => `${p}_${Date.now().toString(36)}_${(uid++).toString(36)}`;

function canvasOf(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}

async function fileToImageCanvas(file: File): Promise<HTMLCanvasElement> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = "async";
    img.src = url;
    await img.decode();
    const k = Math.min(1, MAX_PHOTO_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
    const c = canvasOf(Math.max(1, Math.round(img.naturalWidth * k)), Math.max(1, Math.round(img.naturalHeight * k)));
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, 0, 0, c.width, c.height);
    return c;
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function pdfToCanvases(file: File): Promise<HTMLCanvasElement[]> {
  const pdfjs = await import("pdfjs-dist");
  // pdfjs-dist 6.x; its worker is bundled from the package. (6.x no longer evaluates font code,
  // so the 3.x isEvalSupported guard against CVE-2024-4367 is not needed.)
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
  const doc = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
  const out: HTMLCanvasElement[] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const base = page.getViewport({ scale: 1 });
    // render at ~250 dpi for A4-ish pages (PDF units are 72 per inch)
    const scale = Math.min(4, 250 / 72, 3000 / base.width);
    const vp = page.getViewport({ scale });
    const c = canvasOf(Math.round(vp.width), Math.round(vp.height));
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, c.width, c.height);
    await page.render({ canvasContext: ctx, viewport: vp, canvas: c } as never).promise;
    // the page's own text, where it has one: answer lines of papers with solutions are found by it
    try {
      const tc = await page.getTextContent();
      const items: TextItem[] = [];
      for (const raw of tc.items) {
        const it = raw as unknown as { str?: string; transform?: number[]; width?: number };
        if (!it.str || !it.transform) continue;
        const t = pdfjs.Util.transform(vp.transform, it.transform) as number[];
        const h = Math.hypot(t[2], t[3]);
        if (!(h > 0)) continue;
        items.push({ str: it.str, x: t[4], y: t[5] - h, w: (it.width ?? 0) * vp.scale, h });
      }
      PAGE_TEXT.set(c, items);
    } catch {
      // a page whose text can't be read is cut from its picture alone
    }
    out.push(c);
  }
  return out;
}

const PAGE_TEXT = new WeakMap<HTMLCanvasElement, TextItem[]>();

/** The PDF text of a page canvas (empty for photos and scans). */
export function pageText(c: HTMLCanvasElement): TextItem[] {
  return PAGE_TEXT.get(c) ?? [];
}

/**
 * Take solutions ("উত্তর: d", "সমাধান: ...") out of the boxes of pages that come in order, and
 * give their questions those answers. Changes the pages' boxes in place.
 */
export function applySolutions(pages: PageDoc[]): { answerLines: number; answered: number } {
  const sp = pages.map((p) => {
    const text = pageText(p.canvas);
    return { ordered: orderBoxes(p), text, marks: answerMarks(text) };
  });
  const answerLines = sp.reduce((n, p) => n + p.marks.length, 0);
  if (!answerLines) return { answerLines: 0, answered: 0 };
  const drop = takeOutSolutions(sp);
  if (drop.size) for (const p of pages) p.boxes = p.boxes.filter((b) => !drop.has(b.id));
  const answered = pages.reduce((n, p) => n + p.boxes.filter((b) => b.type === "question" && b.answer).length, 0);
  return { answerLines, answered };
}

/** True when the pages read as a creative-question (সৃজনশীল) paper: a CQ heading and ক–ঘ parts under numbers. */
export function looksLikeCq(pages: PageDoc[]): boolean {
  return isCqPaper(pages.map((p) => ({ cols: p.cols, text: pageText(p.canvas), w: p.canvas.width })));
}

/** Put back the boxes detection first found (fresh ids), e.g. when the question type changes. */
export function resetBoxes(pages: PageDoc[]): void {
  for (const p of pages) if (p.detected) p.boxes = p.detected.map((b) => ({ ...b, id: newId("box") }));
}

/**
 * Lay the pages out as creative questions: one box per number with its stem and ক–ঘ, the paper's
 * header and any solutions left out, and a picture printed before a number that asks for it
 * marked to go with that question. Changes the pages' boxes in place.
 */
export function applyCq(pages: PageDoc[]): CqResult {
  const res = cqBoxes(
    pages.map((p) => ({
      w: p.canvas.width,
      h: p.canvas.height,
      cols: p.cols,
      boxes: p.detected ?? p.boxes,
      text: pageText(p.canvas),
      gray: pageGray(p.canvas),
    })),
    newId,
  );
  pages.forEach((p, i) => (p.boxes = res.boxes[i]));
  return res;
}

export async function loadFileAsCanvases(file: File): Promise<HTMLCanvasElement[]> {
  if (file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf")) return pdfToCanvases(file);
  return [await fileToImageCanvas(file)];
}

function grayOf(c: HTMLCanvasElement, w: number, h: number): Gray {
  const t = canvasOf(w, h);
  const ctx = t.getContext("2d", { willReadFrequently: true })!;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(c, 0, 0, w, h);
  const d = ctx.getImageData(0, 0, w, h).data;
  const g = new Uint8Array(w * h);
  for (let i = 0, j = 0; j < g.length; i += 4, j++) g[j] = (d[i] * 299 + d[i + 1] * 587 + d[i + 2] * 114) / 1000;
  return { data: g, w, h };
}

function rotateCanvas(c: HTMLCanvasElement, deg: number): HTMLCanvasElement {
  if (!deg) return c;
  const out = canvasOf(c.width, c.height);
  const ctx = out.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, out.width, out.height);
  ctx.translate(out.width / 2, out.height / 2);
  ctx.rotate((deg * Math.PI) / 180);
  ctx.drawImage(c, -c.width / 2, -c.height / 2);
  return out;
}


/** The sheet's corners on a photo of it (page px), or null when the sheet fills the picture. */
export function pageCorners(c: HTMLCanvasElement): Quad | null {
  const s = Math.min(1, 500 / c.width);
  const q = findPageCorners(grayOf(c, Math.max(1, Math.round(c.width * s)), Math.max(1, Math.round(c.height * s))));
  return q ? (q.map((p) => ({ x: p.x / s, y: p.y / s })) as Quad) : null;
}

/** The four corners of the whole picture. */
export function fullQuad(c: HTMLCanvasElement): Quad {
  return [
    { x: 0, y: 0 },
    { x: c.width, y: 0 },
    { x: c.width, y: c.height },
    { x: 0, y: c.height },
  ];
}

/**
 * The page pulled out flat from its corners (a perspective warp; null: the whole picture), and
 * with `scan` cleaned to white paper. Returns the canvas itself when there is nothing to do. The
 * pixel work runs in a worker where the browser has one.
 */
export async function flattenCanvas(c: HTMLCanvasElement, quad: Quad | null, scan: boolean): Promise<HTMLCanvasElement> {
  if (!quad && !scan) return c;
  const src = c.getContext("2d", { willReadFrequently: true })!.getImageData(0, 0, c.width, c.height);
  const { w, h } = quad ? flatSize(quad) : { w: c.width, h: c.height };
  const px = await flattenPixels(src.data, c.width, c.height, quad, w, h, scan);
  const out = canvasOf(w, h);
  const ctx = out.getContext("2d")!;
  const im = ctx.createImageData(w, h);
  im.data.set(px);
  ctx.putImageData(im, 0, 0);
  return out;
}

/** Deskew a page and return it straightened. */
export async function straighten(c: HTMLCanvasElement): Promise<{ canvas: HTMLCanvasElement; skew: number }> {
  const s = Math.min(1, 900 / c.width);
  const g = grayOf(c, Math.round(c.width * s), Math.round(c.height * s));
  const skew = await skewOf(g);
  const out = rotateCanvas(c, skew);
  const text = PAGE_TEXT.get(c);
  if (text && out !== c) {
    // the text turns with the page, about its centre
    const a = (skew * Math.PI) / 180;
    const cx = c.width / 2;
    const cy = c.height / 2;
    PAGE_TEXT.set(
      out,
      text.map((t) => {
        const dx = t.x - cx;
        const dy = t.y - cy;
        return { ...t, x: cx + dx * Math.cos(a) - dy * Math.sin(a), y: cy + dx * Math.sin(a) + dy * Math.cos(a) };
      }),
    );
  }
  return { canvas: out, skew };
}

/** Run detection on a (straightened) page canvas; boxes are returned in page pixel coordinates. */
export async function detectOnCanvas(c: HTMLCanvasElement, expected: number | null): Promise<{ boxes: Box[]; cols: [number, number][] }> {
  const s = DETECT_WIDTH / c.width; // detection is tuned at this width, so small scans are scaled up too
  const dw = Math.round(c.width * s);
  const dh = Math.round(c.height * s);
  const g: Gray = grayOf(c, dw, dh);
  const res = await detectBlocks(g, expected);
  const k = 1 / s;
  const pad = Math.round(4 * k);
  const cols = res.cols.map(([a, b]) => [Math.round(a * k), Math.round(b * k)] as [number, number]);
  const boxes: Box[] = res.blocks.map((b) => ({
    id: newId("box"),
    x: Math.max(0, Math.round(b.x0 * k) - pad),
    y: Math.max(0, Math.round(b.y0 * k) - pad),
    w: Math.min(c.width, Math.round((b.x1 - b.x0) * k) + 2 * pad),
    h: Math.min(c.height, Math.round((b.y1 - b.y0) * k) + 2 * pad),
    type: b.type,
    numx: b.numx != null ? Math.round(b.numx * k) + Math.round(1 * k) : null,
    groupSize: 2,
    col: b.col,
    // the answer a printed "উত্তর:" line gives (a picture of a book with solutions)
    ...(b.answer != null ? { answer: OPTIONS[b.answer] } : {}),
  }));
  // light-gray print the detection does not see (option circles) is taken into the boxes
  refineBoxes(pageGray(c), boxes, cols);
  // a box stops above a printed answer line ("উত্তর: ..."), which was cut away from it
  res.blocks.forEach((b, i) => {
    if (b.stopAt == null) return;
    const lim = Math.round(b.stopAt * k);
    const bx = boxes[i];
    if (bx.y + bx.h > lim && lim > bx.y + 10) bx.h = lim - bx.y;
  });
  for (const b of boxes) if (b.type === "stimulus") b.headY = autoHeadY({ canvas: c }, b);
  return { boxes, cols };
}

export function resizeGrayExport(g: Gray, w: number, h: number) {
  return resizeGray(g, w, h);
}

/** Order boxes column by column, top to bottom. Column of a box = the detected column containing its centre. */
export function orderBoxes(page: PageDoc): Box[] {
  const colOf = (b: Box) => {
    const cx = b.x + b.w / 2;
    if (!page.cols.length) return 0;
    let best = 0;
    let bd = Infinity;
    page.cols.forEach(([a, z], i) => {
      const d = cx < a ? a - cx : cx > z ? cx - z : 0;
      if (d < bd) {
        bd = d;
        best = i;
      }
    });
    return best;
  };
  return page.boxes
    .filter((b) => !isErase(b))
    .map((b) => ({ ...b, col: colOf(b) }))
    .sort((a, b) => a.col - b.col || a.y - b.y);
}

/** Text rows of a crop: runs of rows with ink, separated by blank gaps. */
function rowSegments(ctx: CanvasRenderingContext2D, w: number, h: number): [number, number][] {
  const d = ctx.getImageData(0, 0, w, h).data;
  return segmentsOf(d, w, h);
}

function segmentsOf(d: Uint8ClampedArray, w: number, h: number): [number, number][] {
  const prof = new Array<number>(h).fill(0);
  for (let y = 0; y < h; y++) {
    let s = 0;
    for (let x = 0, i = y * w * 4; x < w; x++, i += 4) if (d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114 < 140) s++;
    prof[y] = s;
  }
  const thr = Math.max(1, Math.round(w * 0.002));
  const segs: [number, number][] = [];
  let st = -1;
  let gap = 0;
  for (let y = 0; y < h; y++) {
    if (prof[y] >= thr) {
      if (st < 0) st = y;
      gap = 0;
    } else if (st >= 0 && ++gap > 2) {
      segs.push([st, y - gap]);
      st = -1;
      gap = 0;
    }
  }
  if (st >= 0) segs.push([st, h - 1 - gap]);
  return segs;
}

/** Paper to pure white: light-gray watermarks, shadows and paper tint vanish; dark print stays. */
function cleanBackground(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const im = ctx.getImageData(0, 0, w, h);
  const d = im.data;
  const hist = new Uint32Array(256);
  for (let i = 0; i < d.length; i += 16) hist[(d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114) | 0]++;
  // paper level = the 85th percentile of brightness
  let n = 0;
  const total = d.length / 16;
  let paper = 255;
  for (let v = 0; v < 256; v++) {
    n += hist[v];
    if (n >= total * 0.85) {
      paper = v;
      break;
    }
  }
  const cut = paper * 0.8;
  for (let i = 0; i < d.length; i += 4) {
    const l = d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114;
    if (l >= cut) d[i] = d[i + 1] = d[i + 2] = 255;
    else {
      // stretch the remaining tones so text keeps its weight
      const k = Math.max(0, Math.min(1, l / cut));
      const v = Math.round(255 * k * k);
      d[i] = d[i + 1] = d[i + 2] = v;
    }
  }
  ctx.putImageData(im, 0, 0);
}

/** Right end of the text that starts at the left of rows [y0, y1] (stops at a wide blank gap, e.g. before a figure). */
function textEnd(ctx: CanvasRenderingContext2D, w: number, y0: number, y1: number): number {
  const h = Math.max(1, y1 - y0 + 1);
  const d = ctx.getImageData(0, y0, w, h).data;
  const colInk = new Uint8Array(w);
  for (let i = 0, p = 0; i < d.length; i += 4, p++) if (d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114 < 140) colInk[p % w] = 1;
  let last = 0;
  let gap = 0;
  let started = false;
  for (let x = 0; x < w; x++) {
    if (colInk[x]) {
      last = x;
      started = true;
      gap = 0;
    } else if (started && ++gap > 2.5 * h) break;
  }
  return last;
}

/** Where a stimulus's instruction ends ("নিচের তথ্যের আলোকে ... নং প্রশ্নের উত্তর দাও:"): its first line, plus a short second line. */
export function autoHeadY(page: PageDoc | { canvas: HTMLCanvasElement }, b: Box): number | null {
  const c = canvasOf(Math.max(1, Math.round(b.w)), Math.max(1, Math.round(b.h)));
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(page.canvas, b.x, b.y, b.w, b.h, 0, 0, b.w, b.h);
  cleanBackground(ctx, c.width, c.height);
  const minLine = page.canvas.width * 0.006;
  // lines are read on a strip at the left, so a figure beside the text does not merge with it
  const sw = Math.max(1, Math.round(c.width * 0.22));
  let segs = segmentsOf(ctx.getImageData(0, 0, sw, c.height).data, sw, c.height).filter((sg) => sg[1] - sg[0] >= minLine);
  // a sliver of the line above, cut by the box edge, is not the instruction
  if (segs.length > 2 && segs[0][0] <= 3) {
    const hs = segs.map((sg) => sg[1] - sg[0]).sort((x, y) => x - y);
    if (segs[0][1] - segs[0][0] < 0.6 * hs[Math.floor(hs.length / 2)]) segs = segs.slice(1);
  }
  if (!segs.length) return null;
  if (segs.length === 1) {
    // only the instruction is at the left (a figure sits in the middle below it)
    const full = rowSegments(ctx, c.width, c.height).filter((sg) => sg[0] > segs[0][1]);
    if (!full.length) return null;
    return Math.round(b.y + Math.min((segs[0][1] + full[0][0]) / 2, segs[0][1] + (segs[0][1] - segs[0][0]) * 0.5));
  }
  let end = 0;
  const h0 = segs[0][1] - segs[0][0];
  if (textEnd(ctx, c.width, segs[0][0], segs[0][1]) > c.width * 0.6 && segs.length > 2) {
    // a long first line: the instruction usually wraps onto a short second line ("উত্তর দাও:")
    const s1 = segs[1];
    if (s1[1] - s1[0] < 1.7 * h0 && textEnd(ctx, c.width, s1[0], s1[1]) < c.width * 0.6) end = 1;
  }
  const next = segs[end + 1];
  return Math.round(b.y + Math.min((segs[end][1] + next[0]) / 2, segs[end][1] + h0 * 0.5));
}

/** Full-size gray of a page canvas, made once per canvas. */
const grayCache = new WeakMap<HTMLCanvasElement, GrayBuf>();
export function pageGray(c: HTMLCanvasElement): GrayBuf {
  let g = grayCache.get(c);
  if (!g) {
    g = grayOf(c, c.width, c.height);
    grayCache.set(c, g);
  }
  return g;
}

/**
 * Where to split a box in two: the middle of the blank gap between lines that lies closest to the
 * box's middle (not in its top or bottom fifth), so neither half cuts through a line of print.
 * Falls back to the middle when the box has no such gap. Page px.
 */
export function splitPoint(page: PageDoc, b: Box): number {
  const g = pageGray(page.canvas);
  const x0 = Math.max(0, Math.round(b.x));
  const x1 = Math.min(g.w, Math.round(b.x + b.w));
  const y0 = Math.max(0, Math.round(b.y));
  const y1 = Math.min(g.h, Math.round(b.y + b.h));
  const mid = (y0 + y1) / 2;
  if (y1 - y0 < 10 || x1 <= x0) return Math.round(mid);
  const blank: boolean[] = [];
  for (let y = y0; y < y1; y++) {
    let n = 0;
    for (let x = x0; x < x1; x++) if (g.data[y * g.w + x] < 140) n++;
    blank.push(n <= 1);
  }
  const lo = y0 + (y1 - y0) * 0.2;
  const hi = y1 - (y1 - y0) * 0.2;
  let best = -1;
  let bestD = Infinity;
  for (let i = 0; i < blank.length; ) {
    if (!blank[i]) {
      i++;
      continue;
    }
    let j = i;
    while (j < blank.length && blank[j]) j++;
    const c = y0 + (i + j) / 2;
    if (j - i >= 2 && c > lo && c < hi && Math.abs(c - mid) < bestD) {
      bestD = Math.abs(c - mid);
      best = c;
    }
    i = j;
  }
  return Math.round(best >= 0 ? best : mid);
}

/** A gray buffer as a PNG data URL. */
export function grayToDataURL(g: GrayBuf): string {
  const c = canvasOf(g.w, g.h);
  const ctx = c.getContext("2d")!;
  const im = ctx.createImageData(g.w, g.h);
  for (let i = 0, j = 0; i < g.data.length; i++, j += 4) {
    im.data[j] = im.data[j + 1] = im.data[j + 2] = g.data[i];
    im.data[j + 3] = 255;
  }
  ctx.putImageData(im, 0, 0);
  return c.toDataURL("image/png");
}

export type Cropped = Part & { gray?: GrayBuf; clean: GrayBuf; raw: GrayBuf };

/**
 * The page as the crops are cut from it: its gray, with the areas the teacher marked to erase
 * whited out. Made again only when those areas change.
 */
const erasedCache = new WeakMap<HTMLCanvasElement, { key: string; g: GrayBuf }>();
export function cropSource(page: PageDoc): GrayBuf {
  const g = pageGray(page.canvas);
  const er = page.boxes.filter(isErase);
  if (!er.length) return g;
  const key = er.map((b) => [b.x, b.y, b.w, b.h].map(Math.round).join(",")).join(";");
  const hit = erasedCache.get(page.canvas);
  if (hit && hit.key === key) return hit.g;
  const out = whiteOut(g, er);
  erasedCache.set(page.canvas, { key, g: out });
  return out;
}

/** A copy of a gray with the given boxes filled white. */
export function whiteOut(g: GrayBuf, boxes: Pick<Box, "x" | "y" | "w" | "h">[]): GrayBuf {
  const data = g.data.slice();
  for (const b of boxes) {
    const x0 = Math.max(0, Math.floor(b.x));
    const x1 = Math.min(g.w, Math.ceil(b.x + b.w));
    for (let y = Math.max(0, Math.floor(b.y)); y < Math.min(g.h, Math.ceil(b.y + b.h)); y++) if (x1 > x0) data.fill(255, y * g.w + x0, y * g.w + x1);
  }
  return { data, w: g.w, h: g.h };
}

/**
 * Whether the question in this box has its ক খ গ ঘ found (the check behind a black number in the
 * box editor). Like cropBox(..., true).opts, but it makes no picture, and the answer is kept per
 * page, box place and erase areas, so boxes that did not move are not looked at again.
 */
const optsCache = new WeakMap<HTMLCanvasElement, Map<string, boolean>>();
export function boxHasOptions(page: PageDoc, box: Box): boolean {
  const er = page.boxes
    .filter(isErase)
    .map((b) => [b.x, b.y, b.w, b.h].map(Math.round).join(","))
    .join(";");
  const key = `${box.type}|${[box.x, box.y, box.w, box.h].map(Math.round).join(",")}|${box.numx ?? ""}|${box.headY ?? ""}|${er}`;
  let m = optsCache.get(page.canvas);
  if (!m) optsCache.set(page.canvas, (m = new Map()));
  const hit = m.get(key);
  if (hit !== undefined) return hit;
  const ok = !!cropGray(cropSource(page), box, true, true).opts;
  if (m.size > 500) m.clear();
  m.set(key, ok);
  return ok;
}

/** Crop a box from a page. For a question's first part, the printed number is whited out. */
export function cropBox(page: PageDoc, box: Box, eraseNumber: boolean, findOptions = false): Cropped {
  const r = cropGray(cropSource(page), box, eraseNumber, findOptions);
  return {
    gray: r.optsGray,
    clean: r.clean,
    raw: r.raw,
    opts: r.opts,
    src: grayToDataURL(r.clean),
    w: r.clean.w,
    h: r.clean.h,
    pageWidth: page.canvas.width,
    numberW: r.numberW,
    lineTop: r.lineTop,
    lineH: r.lineH,
  };
}
