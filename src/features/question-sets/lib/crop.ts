/**
 * Cutting question images out of a page, on plain grayscale buffers (no DOM), so the browser and
 * the tests run the very same steps. image.ts turns the results into PNGs.
 */
import { detectOptions, optionAreas, pickGrid, rowStartsClear, type GrayBuf, type OptionLayout, type Rect } from "./options";
import type { Box } from "./types";

/** [srcY0, srcY1, dstY0]: rows of the crop that were kept, and where they went after blank gaps shrank */
export type Band = [number, number, number];

export interface CropResult {
  /** the crop as stored: paper white, print darkened, the old number whited out */
  clean: GrayBuf;
  /** the crop as printed (paper not whitened), cut the same way: faint print still there */
  raw: GrayBuf;
  numberW: number;
  lineTop: number;
  lineH: number;
  opts: OptionLayout | null;
  /** the gray the options were found on (for matching markers on other questions) */
  optsGray?: GrayBuf;
  bands: Band[];
}

export function subRect(g: GrayBuf, x: number, y: number, w: number, h: number): GrayBuf {
  const out = new Uint8Array(Math.max(1, w * h)).fill(255);
  for (let yy = 0; yy < h; yy++) {
    const sy = y + yy;
    if (sy < 0 || sy >= g.h) continue;
    for (let xx = 0; xx < w; xx++) {
      const sx = x + xx;
      if (sx >= 0 && sx < g.w) out[yy * w + xx] = g.data[sy * g.w + sx];
    }
  }
  return { data: out, w, h };
}

/** Paper level: the 85th percentile of brightness (sampled every `step` pixels). */
export function paperLevel(g: GrayBuf, step = 1): number {
  const hist = new Uint32Array(256);
  let total = 0;
  for (let i = 0; i < g.data.length; i += step) {
    hist[g.data[i]]++;
    total++;
  }
  let n = 0;
  for (let v = 0; v < 256; v++) {
    n += hist[v];
    if (n >= total * 0.85) return v;
  }
  return 255;
}

/** Paper to pure white: light-gray watermarks, shadows and paper tint vanish; dark print stays. */
export function cleanBackground(g: GrayBuf): void {
  const d = g.data;
  const cut = paperLevel(g, 4) * 0.8;
  for (let i = 0; i < d.length; i++) {
    const l = d[i];
    if (l >= cut) d[i] = 255;
    else {
      // stretch the remaining tones so text keeps its weight
      const k = Math.max(0, Math.min(1, l / cut));
      d[i] = Math.round(255 * k * k);
    }
  }
}

/** Scale a gray crop so its paper is white (255): print keeps its tone, however faint. */
export function paperToWhite(g: GrayBuf): GrayBuf {
  const paper = paperLevel(g);
  const k = 255 / Math.max(1, paper);
  const d = new Uint8Array(g.data.length);
  for (let i = 0; i < d.length; i++) d[i] = Math.min(255, Math.round(g.data[i] * k));
  return { data: d, w: g.w, h: g.h };
}

/**
 * Very light print (option circles printed light gray, about 220 on white paper) made dark, so the
 * ring search sees it. Paper and the faintest specks stay white. On a clean scan or PDF the paper
 * is one tone; on a phone photo it is shaded and grainy, so the paper is first evened out and the
 * cut set above its grain.
 */
export function darkenFaint(g: GrayBuf): GrayBuf {
  const flat = flattenPaper(g);
  const grain = paperGrain(flat.g);
  if (grain < 1.5 && flat.spread < 12) {
    const w = paperToWhite(g);
    const lut = new Uint8Array(256);
    for (let v = 0; v < 256; v++) lut[v] = v >= 245 ? 255 : Math.round(255 * Math.pow(v / 255, 8));
    const d = new Uint8Array(w.data.length);
    for (let i = 0; i < d.length; i++) d[i] = lut[w.data[i]];
    return { data: d, w: w.w, h: w.h };
  }
  // grainy paper: smooth the grain a little first, then cut above what is left of it
  const sm = grain >= 3 ? boxBlur3(flat.g) : flat.g;
  const sg = grain >= 3 ? paperGrain(sm) : grain;
  const hi = 255 - Math.max(4, 2.5 * sg);
  const lo = hi - Math.max(24, 5 * sg);
  const lut = new Uint8Array(256);
  for (let v = 0; v < 256; v++) lut[v] = v >= hi ? 255 : v <= lo ? 0 : Math.round(255 * Math.pow((v - lo) / (hi - lo), 2));
  const d = new Uint8Array(sm.data.length);
  for (let i = 0; i < d.length; i++) d[i] = lut[sm.data[i]];
  return { data: d, w: sm.w, h: sm.h };
}

/** Paper evened out to white: each part of the crop divided by its own paper tone (shade, a phone's light fall-off). */
export function flattenPaper(g: GrayBuf): { g: GrayBuf; spread: number } {
  const { w, h } = g;
  const cell = Math.max(24, Math.min(96, Math.round(Math.min(w, h) / 5)));
  const nx = Math.max(1, Math.ceil(w / cell));
  const ny = Math.max(1, Math.ceil(h / cell));
  const bg = new Float32Array(nx * ny);
  const hist = new Uint32Array(256);
  let lo = 255;
  let hi = 0;
  for (let cy = 0; cy < ny; cy++)
    for (let cx = 0; cx < nx; cx++) {
      hist.fill(0);
      let n = 0;
      for (let y = cy * cell; y < Math.min(h, (cy + 1) * cell); y++)
        for (let x = cx * cell; x < Math.min(w, (cx + 1) * cell); x++) {
          hist[g.data[y * w + x]]++;
          n++;
        }
      // the paper: the brighter part of the cell (a cell full of bold text still has paper between strokes)
      let acc = 0;
      let v = 255;
      for (; v > 0; v--) {
        acc += hist[v];
        if (acc >= 0.1 * n) break;
      }
      bg[cy * nx + cx] = Math.max(40, v);
      lo = Math.min(lo, v);
      hi = Math.max(hi, v);
    }
  const d = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const fy = Math.min(ny - 1, Math.max(0, (y + 0.5) / cell - 0.5));
    const y0 = Math.floor(fy);
    const y1 = Math.min(ny - 1, y0 + 1);
    const ty = fy - y0;
    for (let x = 0; x < w; x++) {
      const fx = Math.min(nx - 1, Math.max(0, (x + 0.5) / cell - 0.5));
      const x0 = Math.floor(fx);
      const x1 = Math.min(nx - 1, x0 + 1);
      const tx = fx - x0;
      const b = (bg[y0 * nx + x0] * (1 - tx) + bg[y0 * nx + x1] * tx) * (1 - ty) + (bg[y1 * nx + x0] * (1 - tx) + bg[y1 * nx + x1] * tx) * ty;
      d[y * w + x] = Math.min(255, Math.round((255 * g.data[y * w + x]) / b));
    }
  }
  return { g: { data: d, w, h }, spread: hi - lo };
}

/** How grainy the paper is: a robust spread of the paper tones below white (0 on a clean PDF). */
function paperGrain(g: GrayBuf): number {
  const hist = new Uint32Array(256);
  let n = 0;
  for (let i = 0; i < g.data.length; i += 2)
    if (g.data[i] >= 200) {
      hist[255 - g.data[i]]++;
      n++;
    }
  if (!n) return 0;
  let acc = 0;
  for (let v = 0; v < 56; v++) {
    acc += hist[v];
    if (acc >= 0.5 * n) return 1.4826 * v;
  }
  return 1.4826 * 55;
}

function boxBlur3(g: GrayBuf): GrayBuf {
  const { w, h } = g;
  const d = new Uint8Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let s = 0;
      let n = 0;
      for (let yy = Math.max(0, y - 1); yy <= Math.min(h - 1, y + 1); yy++)
        for (let xx = Math.max(0, x - 1); xx <= Math.min(w - 1, x + 1); xx++) {
          s += g.data[yy * w + xx];
          n++;
        }
      d[y * w + x] = Math.round(s / n);
    }
  return { data: d, w, h };
}

/**
 * Is what darkenFaint adds real print (light-gray rings, thin lines) rather than shadow and paper
 * grain? A photo with uneven light turns half its paper dark there: then it is not used.
 */
export function faintIsPrint(clean: GrayBuf, faint: GrayBuf): boolean {
  let a = 0;
  let b = 0;
  for (let i = 0; i < clean.data.length; i++) {
    if (clean.data[i] < 140) a++;
    if (faint.data[i] < 140) b++;
  }
  return b <= 2.5 * a + 0.01 * clean.data.length;
}

function fill(g: GrayBuf, x0: number, y0: number, w: number, h: number) {
  for (let y = Math.max(0, y0); y < Math.min(g.h, y0 + h); y++) g.data.fill(255, y * g.w + Math.max(0, x0), y * g.w + Math.min(g.w, x0 + w));
}

/** Text rows of a crop: runs of rows with ink, separated by blank gaps. */
export function rowSegments(g: GrayBuf, x0 = 0, x1 = g.w): [number, number][] {
  const { w, h, data } = g;
  const prof = new Array<number>(h).fill(0);
  for (let y = 0; y < h; y++) {
    let s = 0;
    for (let x = x0; x < x1; x++) if (data[y * w + x] < 140) s++;
    prof[y] = s;
  }
  const thr = Math.max(1, Math.round((x1 - x0) * 0.002));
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

/** Copy rect r of src into dst at the same place (both crops of the same size). */
function paste(dst: GrayBuf, src: GrayBuf, r: Rect) {
  for (let y = Math.max(0, r[1]); y < Math.min(dst.h, r[3]); y++)
    for (let x = Math.max(0, r[0]); x < Math.min(dst.w, r[2]); x++) dst.data[y * dst.w + x] = Math.min(dst.data[y * dst.w + x], src.data[y * src.w + x]);
}

/**
 * Find the ক খ গ ঘ / a b c d markers of a crop: on the stored image, then on the print as it was
 * (a faint ring loses its thin sides to the whitening), then with faint print darkened (rings
 * printed light gray). Markers found only in faint print are drawn dark into the stored image,
 * so the printed paper shows them.
 */
export function findOptions(clean: GrayBuf, raw: GrayBuf, pageW: number, faint = true): { opts: OptionLayout | null; gray?: GrayBuf } {
  // each view in turn; markers that start their rows win over round letters inside the text
  // (the Q of "P − Q − R" on a page whose real rings are printed too faint for the first views)
  let best: { opts: OptionLayout; gray: GrayBuf; score: number; i: number } | null = null;
  const views: (() => GrayBuf)[] = [() => clean, () => paperToWhite(raw)];
  if (faint) views.push(() => darkenFaint(raw));
  for (let i = 0; i < views.length; i++) {
    const g = views[i]();
    const opts = detectOptions(g, pageW);
    if (!opts) continue;
    const score = (rowStartsClear(g, opts.markers) ? 2 : 0) + (opts.via !== "scan" ? 1 : 0);
    if (!best || score > best.score) best = { opts, gray: g, score, i };
    if (score === 3) break;
  }
  if (!best || best.score < 2) {
    // last: a phone photo can lose a light-gray circle in its grain, while the dark letter inside
    // it stays. Small letters that each sit inside a faint circle are the markers then.
    const opts = letterRingOptions(clean, raw, pageW);
    if (opts) return { opts, gray: clean };
  }
  if (!best) return { opts: null };
  const { via, ...opts } = best.opts;
  void via;
  if (best.i === 2) showFaint(clean, best.gray, opts);
  return { opts, gray: best.gray };
}

/**
 * Option markers from the letters inside faint circles: small dark marks with nothing just left of
 * them, each ringed by print a little darker than the paper around it (averaged round the whole
 * circle, so grain does not count). The marker is the circle, as the other ways find it.
 */
export function letterRingOptions(clean: GrayBuf, raw: GrayBuf, pageW: number): OptionLayout | null {
  const { w, h } = clean;
  const flat = flattenPaper(raw).g;
  const seen = new Uint8Array(w * h);
  const cands: Rect[] = [];
  const minH = 0.003 * pageW;
  const maxH = 0.011 * pageW;
  const stack: number[] = [];
  for (let i = 0; i < w * h; i++) {
    if (seen[i] || clean.data[i] >= 140) continue;
    let x0 = w;
    let y0 = h;
    let x1 = 0;
    let y1 = 0;
    let n = 0;
    seen[i] = 1;
    stack.push(i);
    while (stack.length) {
      const j = stack.pop()!;
      const x = j % w;
      const y = (j - x) / w;
      n++;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const xx = x + dx;
        const yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
        const k = yy * w + xx;
        if (!seen[k] && clean.data[k] < 140) {
          seen[k] = 1;
          stack.push(k);
        }
      }
    }
    const bw = x1 - x0 + 1;
    const bh = y1 - y0 + 1;
    if (bh < minH || bh > maxH || bw > 1.4 * bh || bw < 0.3 * bh || n < 0.15 * bw * bh) continue;
    const ring = faintRingAround(flat, clean, (x0 + x1 + 1) / 2, (y0 + y1 + 1) / 2, Math.max(bw, bh) / 2);
    if (ring) cands.push(ring);
  }
  if (cands.length < 4) return null;
  const pick = pickGrid(cands, true, clean);
  if (!pick || !rowStartsClear(clean, pick.order)) return null;
  const areas = optionAreas(clean, pick.order);
  if (!areas) return null;
  return { arrangement: pick.arrangement, markers: pick.order, ...areas };
}

/** The faint circle round a letter at (cx, cy), if there is one: its box, else null. */
function faintRingAround(flat: GrayBuf, clean: GrayBuf, cx: number, cy: number, r0: number): Rect | null {
  const mean = (r: number, rr: number) => {
    let s = 0;
    let n = 0;
    const steps = Math.max(24, Math.round(2 * Math.PI * r));
    for (let t = 0; t < steps; t++) {
      const a = (2 * Math.PI * t) / steps;
      for (let d = r; d <= rr; d += 1) {
        const x = Math.round(cx + d * Math.cos(a));
        const y = Math.round(cy + d * Math.sin(a));
        if (x < 0 || y < 0 || x >= flat.w || y >= flat.h) return null;
        // dark text crossing the circle (the option's own words) is not the circle's tone
        if (clean.data[y * clean.w + x] < 140) continue;
        s += flat.data[y * flat.w + x];
        n++;
      }
    }
    return n >= 0.6 * steps ? s / n : null;
  };
  let best: { r: number; score: number } | null = null;
  for (let r = Math.round(1.5 * r0); r <= Math.round(3.4 * r0); r++) {
    const ring = mean(r - 1, r + 1);
    const inner = mean(Math.round(r0 + 2), r - 3);
    const outer = mean(r + 3, r + 5);
    if (ring == null || inner == null || outer == null) continue;
    const score = Math.min(inner, outer) - ring;
    if (!best || score > best.score) best = { r, score };
  }
  if (!best || best.score < 4) return null;
  const r = best.r + 1;
  return [Math.round(cx - r), Math.round(cy - r), Math.round(cx + r), Math.round(cy + r)];
}

/** Markers found only in faint print are drawn dark into the stored image, so the paper shows them. */
function showFaint(clean: GrayBuf, g3: GrayBuf, opts: OptionLayout) {
  for (const m of opts.markers) paste(clean, g3, m);
  // the option texts are drawn from the stored image: when they too were faint, they come from g3
  for (const c of opts.content) {
    let inkC = 0;
    let inkF = 0;
    for (let y = c[1]; y < c[3]; y++)
      for (let x = c[0]; x < c[2]; x++) {
        if (clean.data[y * clean.w + x] < 140) inkC++;
        if (g3.data[y * g3.w + x] < 140) inkF++;
      }
    if (inkC < 0.5 * inkF) paste(clean, g3, c);
  }
}

/**
 * Crop a box from a page (full-size gray). For a question's first part the printed number is
 * whited out. Blank gaps between lines shrink; blank space around the text is cut off.
 */
export function cropGray(page: GrayBuf, box: Box, eraseNumber: boolean, findOpts: boolean): CropResult {
  // a stimulus loses its instruction line; the set prints a new one with the new question numbers
  const b = box.type === "stimulus" && box.headY != null && box.headY > box.y + 4 && box.headY < box.y + box.h - 4 ? { ...box, y: box.headY, h: box.y + box.h - box.headY } : box;
  const bx = Math.round(b.x);
  const by = Math.round(b.y);
  const bw = Math.max(1, Math.round(b.w));
  const bh = Math.max(1, Math.round(b.h));
  let c = subRect(page, bx, by, bw, bh);
  // the crop as printed, before the paper is whitened; it follows every cut below
  let raw: GrayBuf = { data: c.data.slice(), w: c.w, h: c.h };
  cleanBackground(c);
  let numberW = 0;
  let line = { top: 0, height: 0 };
  const minLine = page.w * 0.009; // a real text line is at least this tall
  if (eraseNumber) {
    const nx = b.numx != null ? b.numx - bx : Math.round(page.w * 0.025);
    numberW = Math.max(0, Math.min(c.w * 0.3, nx + 2));
    // the number gutter: whiten its full height (old number, stray marks, rules); text lines are indented past it
    fill(c, 0, 0, Math.round(numberW), c.h);
    fill(raw, 0, 0, Math.round(numberW), c.h);
  }
  // the column's rule caught at the box's side edge: a thin upright line down most of the crop
  wipeSideRules(c, raw);
  // the board and year a question was set in ("[CUET 13-14; RUET 12-13]"), printed at the right
  // end of its first lines in a book of past questions, is not part of the question
  if (eraseNumber && findOpts && box.type === "question") {
    const o = findOptions(c, raw, page.w, faintIsPrint(c, darkenFaint(raw))).opts;
    if (o && o.markers.length) eraseYearTags(c, raw, Math.min(...o.markers.map((m) => m[1])), minLine);
  }
  let segs = rowSegments(c);
  // slivers of the neighbouring line cut by the box edge are whited out
  const edge = Math.max(3, Math.round(page.w * 0.002));
  const wipe = (sg: [number, number]) => {
    fill(c, 0, Math.max(0, sg[0] - 1), c.w, sg[1] - sg[0] + 3);
    fill(raw, 0, Math.max(0, sg[0] - 1), c.w, sg[1] - sg[0] + 3);
  };
  if (segs.length > 1 && segs[0][0] <= edge && segs[0][1] - segs[0][0] < minLine) {
    wipe(segs[0]);
    segs = segs.slice(1);
  }
  // a dotted rule at the top (under a book's running head, with the page number at its end)
  if (segs.length > 1 && lowMarks(c, segs[0], page.w)) {
    wipe(segs[0]);
    segs = segs.slice(1);
  }
  const last = segs[segs.length - 1];
  if (segs.length > 1 && last[1] >= c.h - 1 - edge && last[1] - last[0] < minLine) {
    wipe(last);
    segs = segs.slice(0, -1);
  }
  // faint print (light-gray option circles) counts as content when the gaps are measured,
  // so a ring that hangs below its text line is not cut off
  const fr = darkenFaint(raw);
  const useFaint = faintIsPrint(c, fr);
  const segsAll = useFaint ? mergeSegs(segs, rowSegments(fr)) : segs;
  let bands: Band[] = [[0, c.h - 1, 0]];
  // compact: big blank gaps between lines shrink, blank space above/below and at the right is cut off
  if (segsAll.length) {
    const hs0 = segs
      .map((sg) => sg[1] - sg[0] + 1)
      .filter((v) => v >= minLine)
      .sort((x, y) => x - y);
    const typ0 = hs0.length ? hs0[Math.floor(hs0.length / 2)] : minLine * 2;
    const maxGap = Math.max(4, Math.round(typ0 * 0.45));
    const pad = 3;
    const bs: Band[] = [];
    let yy = pad;
    segsAll.forEach((sg, i) => {
      const y0 = i === 0 ? Math.max(0, sg[0] - pad) : sg[0];
      const y1 = Math.min(c.h - 1, sg[1] + (i === segsAll.length - 1 ? pad : 0));
      if (i > 0) yy += Math.min(maxGap, sg[0] - segsAll[i - 1][1] - 1);
      bs.push([y0, y1, i === 0 ? 0 : yy]);
      yy = (i === 0 ? 0 : yy) + (y1 - y0 + 1);
    });
    const newH = Math.max(1, yy);
    // right edge of the ink (faint print included)
    let maxX = 0;
    for (let p = 0; p < c.data.length; p++) if ((c.data[p] < 140 || (useFaint && fr.data[p] < 140)) && p % c.w > maxX) maxX = p % c.w;
    const newW = Math.max(Math.round(numberW) + 10, Math.min(c.w, maxX + 8));
    if (newH < c.h - 2 || newW < c.w - 2) {
      const remap = (src: GrayBuf): GrayBuf => {
        const o = new Uint8Array(newW * newH).fill(255);
        for (const [a, z, t] of bs)
          for (let y = a; y <= z; y++) {
            const dy = t + (y - a);
            if (dy < 0 || dy >= newH) continue;
            o.set(src.data.subarray(y * src.w, y * src.w + newW), dy * newW);
          }
        return { data: o, w: newW, h: newH };
      };
      const map = (y: number) => {
        for (const [a, z, t] of bs) if (y >= a && y <= z) return t + (y - a);
        return null;
      };
      segs = segs.map((sg) => [map(Math.max(sg[0], bs[0][0])) ?? 0, map(sg[1]) ?? newH - 1] as [number, number]);
      c = remap(c);
      raw = remap(raw);
      bands = bs;
    }
  }
  if (eraseNumber) {
    const first = segs.find((sg) => sg[1] - sg[0] >= minLine) || segs[0] || [0, Math.round(c.h * 0.2)];
    // include the tops of tall letters above the matra
    const t0 = Math.max(0, first[0] - Math.round((first[1] - first[0]) * 0.15));
    line = { top: t0, height: first[1] - t0 + 1 };
    // a first line with a fraction is tall: the number goes at its middle, at normal line height
    const hs = segs
      .map((sg) => sg[1] - sg[0] + 1)
      .filter((v) => v >= minLine)
      .sort((x, y) => x - y);
    const pw = page.w;
    // typical line height; merged lines (tight scans) can make the median too big, so keep it to a sane range
    const typ = Math.min(pw * 0.02, Math.max(pw * 0.012, hs.length ? hs[Math.floor(hs.length / 2)] * 1.15 : line.height));
    if (line.height > typ * 1.6) {
      // the number goes on the densest text band of the tall line: its middle for a fraction,
      // the real text when marks of the line above touch it
      const h = Math.round(typ);
      const rows = new Array(line.height).fill(0);
      for (let y = 0; y < line.height; y++) for (let x = 0; x < c.w; x++) if (c.data[(line.top + y) * c.w + x] < 140) rows[y]++;
      let sum = 0;
      for (let y = 0; y < h; y++) sum += rows[y];
      let best = sum;
      let at = 0;
      for (let y = h; y < rows.length; y++) {
        sum += rows[y] - rows[y - h];
        if (sum > best) {
          best = sum;
          at = y - h + 1;
        }
      }
      line = { top: line.top + at, height: h };
    }
  }
  let opts: OptionLayout | null = null;
  let optsGray: GrayBuf | undefined;
  if (findOpts) {
    const f = findOptions(c, raw, page.w, useFaint);
    opts = f.opts;
    optsGray = f.gray;
  }
  return { clean: c, raw, numberW, lineTop: line.top, lineH: line.height, opts, optsGray, bands };
}

/**
 * White out a thin upright rule near a side edge of a crop that runs down nearly all of its height,
 * past two lines of text or more and beyond them (the line between a book's columns, caught by the
 * box). A matrix's bracket, which has ticks at its ends, stays.
 */
export function wipeSideRules(c: GrayBuf, raw: GrayBuf) {
  const { w, h } = c;
  if (h < 20) return;
  const edge = Math.max(4, Math.round(0.04 * w));
  const tall = (x: number) => {
    let n = 0;
    for (let y = 0; y < h; y++) if (c.data[y * w + x] < 140) n++;
    return n >= 0.85 * h;
  };
  const xs = [...Array.from({ length: edge }, (_, i) => i), ...Array.from({ length: edge }, (_, i) => w - 1 - i)].filter((x) => x >= 0 && x < w);
  const hit = xs.filter(tall);
  if (!hit.length) return;
  // a rule is thin: a few columns side by side
  for (const side of [hit.filter((x) => x < edge), hit.filter((x) => x >= w - edge)]) {
    if (!side.length || side.length > Math.max(3, Math.round(0.012 * w))) continue;
    const x0 = Math.min(...side) - 1;
    const x1 = Math.max(...side) + 1;
    const left = side[0] < edge;
    // a rule runs past two lines of text or more
    const inner = left ? rowSegments(c, x1 + 1, w) : rowSegments(c, 0, x0);
    if (inner.length < 2) continue;
    let top = h;
    let bot = -1;
    for (let y = 0; y < h; y++)
      if (side.some((x) => c.data[y * w + x] < 140)) {
        top = Math.min(top, y);
        bot = y;
      }
    // a bracket (of a matrix) has a short tick pointing in at its top or its bottom; a rule has none
    const tick = (y0: number, step: number) => {
      let best = 0;
      for (let i = 0; i < 3; i++) {
        const y = y0 + i * step;
        if (y < 0 || y >= h) continue;
        let n = 0;
        if (left) while (x1 + 1 + n < w && c.data[y * w + x1 + 1 + n] < 140) n++;
        else while (x0 - 1 - n >= 0 && c.data[y * w + x0 - 1 - n] < 140) n++;
        best = Math.max(best, n);
      }
      return best;
    };
    // (one tick is enough: the box can cut the other end off)
    if (tick(top, 1) >= 3 || tick(bot, -1) >= 3) continue;
    fill(c, x0, 0, x1 - x0 + 1, h);
    fill(raw, x0, 0, x1 - x0 + 1, h);
  }
}

/**
 * White out a year tag: on a text line above the options (`above`), the last group of print when it
 * stands at the right end of the lines, after a wide blank gap (or alone on its line), and is closed
 * by brackets at both ends. Returns whether any was erased.
 */
export function eraseYearTags(c: GrayBuf, raw: GrayBuf, above: number, minLine: number): boolean {
  const { w } = c;
  const dark = (x: number, y: number) => c.data[y * w + x] < 140;
  /** groups of print on a line, split by gaps wider than a word space; a thin mark at the end of
   * the line (the column's rule, a speck) is no group */
  const groupsOf = (a: number, z: number): [number, number][] => {
    const lh = z - a + 1;
    const col = new Array(w).fill(false);
    for (let y = a; y <= z; y++) for (let x = 0; x < w; x++) if (dark(x, y)) col[x] = true;
    const gapMin = Math.max(4, Math.round(0.6 * lh));
    const groups: [number, number][] = [];
    let s0 = -1;
    let last = -1;
    for (let x = 0; x < w; x++) {
      if (!col[x]) continue;
      if (s0 < 0) s0 = x;
      else if (x - last - 1 > gapMin) {
        groups.push([s0, last]);
        s0 = x;
      }
      last = x;
    }
    if (s0 >= 0) groups.push([s0, last]);
    while (groups.length && groups[groups.length - 1][1] - groups[groups.length - 1][0] < Math.max(3, 0.25 * lh)) groups.pop();
    return groups;
  };
  const all = rowSegments(c).filter(([a, z]) => z - a + 1 >= minLine * 0.8);
  const lines = all.filter(([a]) => a < above);
  if (!lines.length) return false;
  // the right end of the print of the lines: a tag is set flush with it
  let right = 0;
  for (const [a, z] of all) {
    const gs = groupsOf(a, z);
    if (gs.length) right = Math.max(right, gs[gs.length - 1][1]);
  }
  let erased = false;
  for (const [a, z] of lines) {
    const lh = z - a + 1;
    const groups = groupsOf(a, z);
    if (!groups.length) continue;
    const [g0, g1] = groups[groups.length - 1];
    if (g1 < right - Math.max(6, 0.03 * w) || g1 - g0 > 0.45 * w) continue;
    const before = groups.length > 1 ? groups[groups.length - 2][1] : -1;
    if (before >= 0 ? g0 - before < 1.2 * lh : g0 < 0.4 * w) continue;
    // a bracket at each end ("[" … "]"): a thin upright stroke as tall as all the print of the tag;
    // a digit or letter at the end of a formula ("c > 0") is round, dotted or shorter than its neighbours
    // the rows the tag's print fills (a speck of the paper above or below does not count)
    let gt = z + 1;
    let gb = a - 1;
    for (let y = a; y <= z; y++) {
      let n = 0;
      for (let x = g0; x <= g1; x++) if (dark(x, y)) n++;
      if (n >= 3) {
        gt = Math.min(gt, y);
        gb = Math.max(gb, y);
      }
    }
    /** the bottom row of a bracket's stroke, or -1 when the end is no bracket */
    const bracket = (edge: number, dir: 1 | -1): number => {
      const xs = [edge, edge + dir, edge + 2 * dir];
      let top = z + 1;
      let bot = a - 1;
      for (let y = a; y <= z; y++)
        if (xs.some((x) => dark(x, y))) {
          top = Math.min(top, y);
          bot = Math.max(bot, y);
        }
      if (bot - top + 1 < 0.5 * lh || top > gt + 2 || bot < gb - 2) return -1;
      let miss = 0;
      for (let y = top; y <= bot; y++) if (!xs.some((x) => dark(x, y))) miss++;
      if (miss > Math.max(2, 0.12 * (bot - top + 1))) return -1;
      // the stroke is thin in its middle, the ticks reach in at its ends
      const reach = (y: number) => {
        let x = edge;
        while (x !== edge + dir * 12 && !dark(x, y)) x += dir;
        let n = 0;
        while (n < 12 && dark(x + n * dir, y)) n++;
        return n;
      };
      const h = bot - top + 1;
      const mid = [Math.round(top + 0.35 * h), Math.round(top + 0.5 * h), Math.round(top + 0.65 * h)].map(reach);
      return Math.max(...mid) <= Math.max(4, 0.25 * lh) ? bot : -1;
    };
    const bl = bracket(g0, 1);
    const br = bracket(g1, -1);
    if (bl < 0 || br < 0) continue;
    // brackets reach below the baseline of the letters and digits inside them (a semicolon's tail
    // or a comma is too small to count), at least one of them by a row
    let inner = a - 1;
    for (let y = a; y <= z; y++) {
      let n = 0;
      for (let x = g0 + 5; x <= g1 - 5; x++) if (dark(x, y)) n++;
      if (n >= Math.max(4, 0.004 * w + 3)) inner = y;
    }
    if (inner > Math.max(bl, br) - 1) continue;
    fill(c, Math.max(0, g0 - 2), Math.max(0, a - 2), g1 - g0 + 5, lh + 4);
    fill(raw, Math.max(0, g0 - 2), Math.max(0, a - 2), g1 - g0 + 5, lh + 4);
    erased = true;
  }
  return erased;
}

/**
 * A band of rows that holds only low marks across most of the crop: a dotted rule (a photo tilts it
 * over a few rows). Letters and digits have tall strokes; a page number at the rule's end may stand
 * with it.
 */
export function lowMarks(c: GrayBuf, [a, z]: [number, number], pageW: number): boolean {
  // (tilted over a few rows, with the page number's height at its end)
  if (z - a + 1 > 0.025 * pageW) return false;
  const d = Math.max(5, 0.005 * pageW);
  let cols = 0;
  let tall = 0;
  let first = -1;
  let last = -1;
  for (let x = 0; x < c.w; x++) {
    let run = 0;
    let best = 0;
    for (let y = a; y <= z; y++) {
      run = c.data[y * c.w + x] < 140 ? run + 1 : 0;
      best = Math.max(best, run);
    }
    if (!best) continue;
    cols++;
    if (best > d) tall++;
    if (first < 0) first = x;
    last = x;
  }
  return cols >= 0.2 * c.w && last - first >= 0.7 * c.w && tall <= 0.12 * cols;
}

/** Union of two sets of row runs, merged where they touch or overlap. */
function mergeSegs(a: [number, number][], b: [number, number][]): [number, number][] {
  const all = [...a, ...b].sort((p, q) => p[0] - q[0]);
  const out: [number, number][] = [];
  for (const s of all) {
    const l = out[out.length - 1];
    if (l && s[0] <= l[1] + 1) l[1] = Math.max(l[1], s[1]);
    else out.push([s[0], s[1]]);
  }
  return out;
}

/** Left edge of the text of a crop, past its number gutter: the column most lines start at. */
function textLeft(g: GrayBuf, from: number): number {
  const f = darkenFaint(g);
  const starts: number[] = [];
  for (const [a, z] of rowSegments(f, from)) {
    let lx = g.w;
    for (let y = a; y <= z; y++)
      for (let x = from; x < lx; x++)
        if (f.data[y * g.w + x] < 140) {
          lx = x;
          break;
        }
    if (lx < g.w) starts.push(lx);
  }
  if (!starts.length) return from;
  return Math.min(...starts);
}

/**
 * One image for a question (or a stimulus) whose parts were cut from different columns or pages:
 * the parts stacked, the later ones lined up with the text of the first. Returns the stacked clean
 * and raw grays. `numberW` is the first part's erased number gutter.
 */
export function stackParts(parts: { clean: GrayBuf; raw: GrayBuf }[], numberW: number, pageW: number): { clean: GrayBuf; raw: GrayBuf; shifts: number[]; tops: number[] } {
  const first = parts[0];
  // the first part's text starts at its indent (lines after the first one, past the number)
  const left0 = textLeft(first.clean, Math.round(numberW));
  const gap = Math.max(6, Math.round(pageW * 0.006));
  const shifts = parts.map((p, i) => (i === 0 ? 0 : Math.max(0, left0 - textLeft(p.clean, 0))));
  const W = Math.max(...parts.map((p, i) => p.clean.w + shifts[i]));
  const H = parts.reduce((s, p) => s + p.clean.h, 0) + gap * (parts.length - 1);
  const mk = (key: "clean" | "raw"): GrayBuf => {
    const o = new Uint8Array(W * H).fill(255);
    let y0 = 0;
    parts.forEach((p, i) => {
      const g = p[key];
      for (let y = 0; y < g.h; y++) o.set(g.data.subarray(y * g.w, (y + 1) * g.w), (y0 + y) * W + shifts[i]);
      y0 += g.h + gap;
    });
    // the raw copy's paper is not white: fill the new margins with its paper tone
    if (key === "raw") {
      const paper = Math.round(parts.reduce((s, p) => s + paperLevel(p.raw, 7), 0) / parts.length);
      let yy = 0;
      parts.forEach((p, i) => {
        const g = p.raw;
        for (let y = yy; y < Math.min(H, yy + g.h + (i < parts.length - 1 ? gap : 0)); y++)
          for (let x = 0; x < W; x++) if (y >= yy + g.h || x < shifts[i] || x >= shifts[i] + g.w) o[y * W + x] = paper;
        yy += g.h + gap;
      });
    }
    return { data: o, w: W, h: H };
  };
  const tops: number[] = [];
  let t = 0;
  for (const p of parts) {
    tops.push(t);
    t += p.clean.h + gap;
  }
  return { clean: mk("clean"), raw: mk("raw"), shifts, tops };
}

/**
 * Grow detected boxes over print the detection could not see: light-gray option circles that hang
 * below the last text line, or sit left of a continuation's text. An edge moves out while the row
 * (or column) just outside it has print, up to a small margin, never into another box or column.
 */
export function refineBoxes(page: GrayBuf, boxes: Box[], cols: [number, number][]): void {
  const W = page.w;
  const m = Math.round(0.025 * W);
  for (const b of boxes) {
    const colOf = cols.find(([a, z]) => b.x + b.w / 2 >= a && b.x + b.w / 2 <= z) ?? [0, W];
    const lim = { x0: Math.max(0, colOf[0] - Math.round(0.01 * W)), x1: Math.min(W, colOf[1] + Math.round(0.01 * W)) };
    const rx = Math.max(lim.x0, b.x - m);
    const ry = Math.max(0, b.y - m);
    const rw = Math.min(lim.x1, b.x + b.w + m) - rx;
    const rh = Math.min(page.h, b.y + b.h + m) - ry;
    if (rw <= 0 || rh <= 0) continue;
    const region = subRect(page, rx, ry, rw, rh);
    const clean: GrayBuf = { data: region.data.slice(), w: rw, h: rh };
    cleanBackground(clean);
    const faint = darkenFaint(region);
    const f = faintIsPrint(clean, faint) ? faint : clean;
    const ink = (x: number, y: number) => f.data[(y - ry) * rw + (x - rx)] < 140;
    // other boxes this one must not run into (the same column, side by side or above/below)
    const others = boxes.filter((o) => o !== b && o.x < b.x + b.w + m && b.x - m < o.x + o.w && o.y < b.y + b.h + m && b.y - m < o.y + o.h);
    const hits = (x0: number, y0: number, x1: number, y1: number) => others.some((o) => x0 < o.x + o.w && o.x < x1 && y0 < o.y + o.h && o.y < y1);
    let x0 = b.x;
    let y0 = b.y;
    let x1 = b.x + b.w;
    let y1 = b.y + b.h;
    const rowHas = (y: number) => {
      for (let x = Math.max(rx, x0); x < Math.min(rx + rw, x1); x++) if (ink(x, y)) return true;
      return false;
    };
    const colHas = (x: number) => {
      for (let y = Math.max(ry, y0); y < Math.min(ry + rh, y1); y++) if (ink(x, y)) return true;
      return false;
    };
    // an edge also jumps a narrow strip of paper to print just beyond it: a circle printed a little
    // apart from the text, which the detection box stopped short of
    const gap = Math.max(2, Math.round(0.006 * W));
    const reach = (has: (v: number) => boolean, from: number, step: 1 | -1, end: number) => {
      for (let k = 0; k < gap; k++) {
        const v = from + step * k;
        if (step > 0 ? v >= end : v < end) return -1;
        if (has(v)) return k;
      }
      return -1;
    };
    // a row that is mostly ink across the box is a bar or a rule of the page (the header's black
    // "Time: 50 Min" band, a footer label): a box never grows into one
    const solid = (ya: number, yb: number) => {
      const n = Math.max(1, Math.min(rx + rw, x1) - Math.max(rx, x0));
      for (let y = Math.max(ry, ya); y < Math.min(ry + rh, yb); y++) {
        let c = 0;
        for (let x = Math.max(rx, x0); x < Math.min(rx + rw, x1); x++) if (ink(x, y)) c++;
        if (c > 0.6 * n) return true;
      }
      return false;
    };
    for (let pass = 0; pass < 2; pass++) {
      for (let k; (k = reach(rowHas, y1, 1, ry + rh)) >= 0 && !hits(x0, y1, x1, y1 + k + 1) && !solid(y1, y1 + k + 1); ) y1 += k + 1;
      for (let k; (k = reach(rowHas, y0 - 1, -1, ry)) >= 0 && !hits(x0, y0 - k - 1, x1, y0) && !solid(y0 - k - 1, y0); ) y0 -= k + 1;
      for (let k; (k = reach(colHas, x0 - 1, -1, rx)) >= 0 && !hits(x0 - k - 1, y0, x0, y1); ) x0 -= k + 1;
      for (let k; (k = reach(colHas, x1, 1, rx + rw)) >= 0 && !hits(x1, y0, x1 + k + 1, y1); ) x1 += k + 1;
    }
    // a little paper around what was added
    const pad = Math.round(0.002 * W);
    if (y1 > b.y + b.h && y1 < ry + rh && !hits(x0, y1, x1, y1 + pad)) y1 = Math.min(ry + rh, y1 + pad);
    if (x0 < b.x && x0 > rx && !hits(x0 - pad, y0, x0, y1)) x0 = Math.max(rx, x0 - pad);
    b.x = x0;
    b.y = y0;
    b.w = x1 - x0;
    b.h = y1 - y0;
  }
}
