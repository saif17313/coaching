import { darkenFaint } from "./crop";
import { findRings, leftClear, pickGrid, type Rect } from "./options";
/**
 * Question auto-detection for scanned MCQ pages.
 * Pure TypeScript (no DOM, no dependencies) so it runs in the browser and in node tests.
 * Port of the validated Python prototype (qcrop2.py).
 *
 * Input: an 8-bit grayscale image. Output: blocks in reading order (column by column).
 */

export type BlockType = "question" | "stimulus" | "continuation";

export interface Gray {
  data: Uint8Array; // length w*h
  w: number;
  h: number;
}

export interface DetectedBlock {
  col: number;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  type: BlockType;
  weak: boolean;
  /** right edge (absolute x) of the printed question number, if found */
  numx: number | null;
  /** option rows at the top of a column, before its first question: the end of a question from the column or page before */
  carried?: boolean;
  /** for a question on a page that prints its answers: the option the "উত্তর:" line after it names (0 = ক … 3 = ঘ) */
  answer?: number;
  /** a printed answer line starts here (y): the box must not grow down into it */
  stopAt?: number;
}

export interface DetectResult {
  cols: [number, number][];
  blocks: DetectedBlock[];
}

type Run = [number, number];

function runs(mask: ArrayLike<boolean>, n = mask.length): Run[] {
  const out: Run[] = [];
  let s = -1;
  for (let i = 0; i < n; i++) {
    const v = mask[i];
    if (v && s < 0) s = i;
    if (!v && s >= 0) {
      out.push([s, i]);
      s = -1;
    }
  }
  if (s >= 0) out.push([s, n]);
  return out;
}

function percentile(arr: number[], p: number): number {
  if (!arr.length) return 0;
  const a = [...arr].sort((x, y) => x - y);
  const idx = (p / 100) * (a.length - 1);
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  return a[lo] + (a[hi] - a[lo]) * (idx - lo);
}
const median = (arr: number[]) => percentile(arr, 50);

/** Area-average downscale of a gray image by integer-free factor. */
export function resizeGray(src: Gray, w: number, h: number): Gray {
  const out = new Uint8Array(w * h);
  const sx = src.w / w;
  const sy = src.h / h;
  for (let y = 0; y < h; y++) {
    const ya = Math.floor(y * sy);
    const yb = Math.max(ya + 1, Math.floor((y + 1) * sy));
    for (let x = 0; x < w; x++) {
      const xa = Math.floor(x * sx);
      const xb = Math.max(xa + 1, Math.floor((x + 1) * sx));
      let s = 0;
      let c = 0;
      for (let yy = ya; yy < yb && yy < src.h; yy++) {
        const row = yy * src.w;
        for (let xx = xa; xx < xb && xx < src.w; xx++) {
          s += src.data[row + xx];
          c++;
        }
      }
      out[y * w + x] = c ? s / c : 255;
    }
  }
  return { data: out, w, h };
}

/** Estimate page skew in degrees (positive = rotate counter-clockwise to fix), range ±3°. */
export function estimateSkew(g: Gray): number {
  const sc = Math.min(1, 700 / g.w);
  const sm = sc < 1 ? resizeGray(g, Math.round(g.w * sc), Math.round(g.h * sc)) : g;
  const pts: number[] = [];
  for (let y = 0; y < sm.h; y++)
    for (let x = 0; x < sm.w; x++) if (sm.data[y * sm.w + x] < 140) pts.push(x - sm.w / 2, y - sm.h / 2);
  if (pts.length < 100) return 0;
  let best = 0;
  let bestV = -1;
  const bins = new Float64Array(sm.h * 2 + 10);
  for (let a = -3; a <= 3.0001; a += 0.1) {
    const r = (a * Math.PI) / 180;
    const sn = Math.sin(r);
    const cs = Math.cos(r);
    bins.fill(0);
    for (let i = 0; i < pts.length; i += 2) {
      // y after rotating the image by +a degrees (OpenCV convention)
      const yy = Math.round(sn * pts[i] + cs * pts[i + 1] + sm.h / 2 + 5);
      if (yy >= 0 && yy < bins.length) bins[yy]++;
    }
    // sharp line edges score high; plain variance was fooled by dense three-column pages
    let v = 0;
    for (let i = 1; i < bins.length; i++) v += (bins[i] - bins[i - 1]) ** 2;
    if (v > bestV) {
      bestV = v;
      best = Math.round(a * 10) / 10;
    }
  }
  return best;
}

interface CC {
  labels: Int32Array;
  n: number; // number of components incl. background 0
  x: number[];
  y: number[];
  w: number[];
  h: number[];
  area: number[];
  cx: number[];
  cy: number[];
}

/** 8-connected components on a binary mask (1 = ink) of size w*h. */
function connected(mask: Uint8Array, w: number, h: number): CC {
  const labels = new Int32Array(w * h);
  const parent: number[] = [0];
  const find = (a: number) => {
    while (parent[a] !== a) {
      parent[a] = parent[parent[a]];
      a = parent[a];
    }
    return a;
  };
  const union = (a: number, b: number) => {
    a = find(a);
    b = find(b);
    if (a !== b) parent[Math.max(a, b)] = Math.min(a, b);
  };
  let next = 1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (!mask[i]) continue;
      let l = 0;
      const nb = [
        x > 0 ? labels[i - 1] : 0,
        y > 0 && x > 0 ? labels[i - w - 1] : 0,
        y > 0 ? labels[i - w] : 0,
        y > 0 && x < w - 1 ? labels[i - w + 1] : 0,
      ];
      for (const v of nb) {
        if (!v) continue;
        if (!l) l = v;
        else if (v !== l) union(l, v);
      }
      if (!l) {
        l = next++;
        parent.push(l);
      }
      labels[i] = l;
    }
  }
  // compact
  const map = new Int32Array(next);
  let n = 1;
  for (let i = 1; i < next; i++) {
    const r = find(i);
    if (r === i) map[i] = n++;
  }
  for (let i = 1; i < next; i++) map[i] = map[find(i)];
  const x0 = new Array(n).fill(Infinity);
  const y0 = new Array(n).fill(Infinity);
  const x1 = new Array(n).fill(-1);
  const y1 = new Array(n).fill(-1);
  const area = new Array(n).fill(0);
  const sx = new Array(n).fill(0);
  const sy = new Array(n).fill(0);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (!labels[i]) continue;
      const l = map[labels[i]];
      labels[i] = l;
      if (x < x0[l]) x0[l] = x;
      if (x > x1[l]) x1[l] = x;
      if (y < y0[l]) y0[l] = y;
      if (y > y1[l]) y1[l] = y;
      area[l]++;
      sx[l] += x;
      sy[l] += y;
    }
  }
  const W: number[] = [];
  const H: number[] = [];
  const cx: number[] = [];
  const cy: number[] = [];
  for (let l = 0; l < n; l++) {
    W.push(x1[l] - x0[l] + 1);
    H.push(y1[l] - y0[l] + 1);
    cx.push(area[l] ? sx[l] / area[l] : 0);
    cy.push(area[l] ? sy[l] / area[l] : 0);
  }
  return { labels, n, x: x0, y: y0, w: W, h: H, area, cx, cy };
}

function maxFilter1D(src: Uint8Array, w: number, h: number, r: number, horizontal: boolean): Uint8Array {
  const out = new Uint8Array(w * h);
  const L = horizontal ? w : h;
  const M = horizontal ? h : w;
  for (let m = 0; m < M; m++) {
    for (let i = 0; i < L; i++) {
      let mx = 0;
      const a = Math.max(0, i - r);
      const b = Math.min(L - 1, i + r);
      for (let k = a; k <= b; k++) {
        const v = horizontal ? src[m * w + k] : src[k * w + m];
        if (v > mx) mx = v;
      }
      if (horizontal) out[m * w + i] = mx;
      else out[i * w + m] = mx;
    }
  }
  return out;
}

/** Square median filter (Huang sliding histogram), border replicated. */
function medianFilter(src: Uint8Array, w: number, h: number, r: number): Uint8Array {
  const out = new Uint8Array(w * h);
  const hist = new Int32Array(256);
  const n = (2 * r + 1) * (2 * r + 1);
  const half = (n + 1) >> 1;
  const at = (x: number, y: number) => src[Math.min(h - 1, Math.max(0, y)) * w + Math.min(w - 1, Math.max(0, x))];
  for (let y = 0; y < h; y++) {
    hist.fill(0);
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) hist[at(dx, y + dy)]++;
    for (let x = 0; x < w; x++) {
      if (x > 0) {
        for (let dy = -r; dy <= r; dy++) {
          hist[at(x - r - 1, y + dy)]--;
          hist[at(x + r, y + dy)]++;
        }
      }
      let c = 0;
      let v = 0;
      while (v < 255) {
        c += hist[v];
        if (c >= half) break;
        v++;
      }
      out[y * w + x] = v;
    }
  }
  return out;
}

/** Binary ink mask: background-normalised threshold, specks/solid blobs/vertical rules removed. */
export function inkMask(g: Gray): Uint8Array {
  const { w: W, h: H } = g;
  // background estimate at 1/4 scale (paper tone, shadows, light watermarks)
  const bw = Math.max(8, Math.round(W / 4));
  const bh = Math.max(8, Math.round(H / 4));
  const small = resizeGray(g, bw, bh);
  const bg = medianFilter(small.data, bw, bh, 15);
  const ink = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) {
    const by = Math.min(bh - 1, Math.floor((y * bh) / H));
    for (let x = 0; x < W; x++) {
      const bx = Math.min(bw - 1, Math.floor((x * bw) / W));
      const b = Math.max(1, bg[by * bw + bx]);
      const norm = (g.data[y * W + x] / b) * 255;
      ink[y * W + x] = norm < 150 ? 1 : 0;
    }
  }
  const cc = connected(ink, W, H);
  const keep = new Uint8Array(cc.n);
  const speck = Math.max(6, (0.0015 * W) ** 2);
  // typical glyph height: most small components are letters
  const hs: number[] = [];
  for (let l = 1; l < cc.n; l++) if (cc.area[l] >= speck && cc.h[l] < 0.05 * W && cc.w[l] < 0.05 * W) hs.push(cc.h[l]);
  hs.sort((a, b) => a - b);
  const glyphH = hs.length ? hs[Math.floor(hs.length * 0.9)] : 0.02 * W;
  for (let l = 1; l < cc.n; l++) {
    const box = cc.w[l] * cc.h[l];
    // solid blobs (logos, photos, black bars). A bold word is just as dense (more so under a
    // watermark, which fills its loops) but only one glyph tall, so it stays.
    const fill = cc.area[l] / box;
    const big = box > (0.02 * W) ** 2 && fill > 0.5 && (cc.h[l] > 1.8 * glyphH || (cc.w[l] > 0.2 * W && fill > 0.8));
    // marks cut by the left/right edge of the photo (book spine, a neighbouring page) are not text of this page
    const edge = cc.x[l] <= 0.006 * W || cc.x[l] + cc.w[l] >= W - 0.006 * W;
    keep[l] = cc.area[l] >= speck && !big && !edge ? 1 : 0;
  }
  for (let i = 0; i < W * H; i++) ink[i] = cc.labels[i] && keep[cc.labels[i]] ? 1 : 0;
  // vertical rules / scan streaks
  const minRun = Math.floor(0.06 * H);
  const kill = new Uint8Array(W);
  // runs are measured on the mask as it was, so removing one rule column does not cut the next one into short pieces
  const src = ink.slice();
  for (let x = 0; x < W; x++) {
    let run = 0;
    for (let y = 0; y <= H; y++) {
      // a 3-px band, so a rule that leans slightly (a photo that is not quite straight) still counts as one run
      const v = y < H ? src[y * W + x] | (x > 0 ? src[y * W + x - 1] : 0) | (x + 1 < W ? src[y * W + x + 1] : 0) : 0;
      if (v) run++;
      else {
        if (run >= minRun) {
          for (let yy = y - run; yy < y; yy++)
            for (let dx = -3; dx <= 3; dx++) {
              const xx = x + dx;
              if (xx >= 0 && xx < W) ink[yy * W + xx] = 0;
            }
          kill[x] = 1;
        }
        run = 0;
      }
    }
  }
  // a dotted or patterned rule (dots, dashes, tiny ornaments) never makes a long run, but a thin
  // strip of it is inked on almost every row; a text column at most on two rows in three
  {
    let ya = 0;
    let yb = H;
    const rowHas = (y: number) => { for (let x = 0; x < W; x++) if (ink[y * W + x]) return true; return false; };
    while (ya < H && !rowHas(ya)) ya++;
    while (yb > ya && !rowHas(yb - 1)) yb--;
    const span = yb - ya;
    const cov = new Float64Array(W);
    if (span > 0.3 * H)
      for (let x = 3; x < W - 3; x++) {
        let n = 0;
        for (let y = ya; y < yb; y++) {
          const r = y * W + x;
          if (ink[r - 3] | ink[r - 2] | ink[r - 1] | ink[r] | ink[r + 1] | ink[r + 2] | ink[r + 3]) n++;
        }
        cov[x] = n / span;
      }
    const strip = Math.round(0.007 * W);
    for (let x = 0; x < W; x++) {
      if (cov[x] < 0.8) continue;
      const l = x - strip >= 0 ? cov[x - strip] : 0;
      const r = x + strip < W ? cov[x + strip] : 0;
      if (Math.min(l, r) > 0.7 * cov[x]) continue; // wide and dense: a picture, not a rule
      for (let y = 0; y < H; y++) for (let dx = -4; dx <= 4; dx++) if (x + dx >= 0 && x + dx < W) ink[y * W + x + dx] = 0;
    }
  }
  // the same rule between two columns, when it runs down the question area only (a header, an
  // answer grid or a photo's dark border above or below make it short of the page): inked on almost
  // every row of a long stretch, with nearly blank strips on both sides
  {
    const gapMax = Math.round(0.006 * W);
    const strip = Math.round(0.007 * W);
    const band = (x: number, y: number) => {
      const r = y * W + x;
      return ink[r - 3] | ink[r - 2] | ink[r - 1] | ink[r] | ink[r + 1] | ink[r + 2] | ink[r + 3];
    };
    const kills: [number, number, number][] = [];
    for (let x = strip + 3; x < W - strip - 3; x++) {
      let a = -1;
      let last = -1;
      let n = 0;
      const check = () => {
        const len = last + 1 - a;
        if (a < 0 || len < 0.3 * H || n < 0.85 * len) return;
        let nl = 0;
        let nr = 0;
        for (let y = a; y <= last; y++) {
          nl += band(x - strip, y);
          nr += band(x + strip, y);
        }
        if (Math.max(nl, nr) <= 0.35 * n) kills.push([x, a, last + 1]);
      };
      for (let y = 0; y < H; y++) {
        if (!band(x, y)) continue;
        if (a >= 0 && y - last > gapMax) {
          check();
          a = -1;
        }
        if (a < 0) {
          a = y;
          n = 0;
        }
        n++;
        last = y;
      }
      check();
    }
    for (const [x, ya, yb] of kills) for (let y = ya; y < yb; y++) for (let dx = -4; dx <= 4; dx++) ink[y * W + x + dx] = 0;
  }
  return ink;
}

function colProfile(ink: Uint8Array, W: number, y0: number, y1: number, x0 = 0, x1 = W): number[] {
  const p = new Array(x1 - x0).fill(0);
  for (let y = y0; y < y1; y++) {
    const row = y * W;
    for (let x = x0; x < x1; x++) p[x - x0] += ink[row + x];
  }
  return p;
}
function rowProfile(ink: Uint8Array, W: number, y0: number, y1: number, x0: number, x1: number): number[] {
  const p = new Array(y1 - y0).fill(0);
  for (let y = y0; y < y1; y++) {
    const row = y * W;
    let s = 0;
    for (let x = x0; x < x1; x++) s += ink[row + x];
    p[y - y0] = s;
  }
  return p;
}

export function findColumns(ink: Uint8Array, W: number, H: number): [number, number][] {
  const a = Math.floor(0.25 * H);
  const b = Math.floor(0.75 * H);
  const prof = colProfile(ink, W, a, b);
  const empty = prof.map((v) => v <= 0.004 * (b - a));
  const gaps = runs(empty).filter(([s, e]) => e - s >= 0.006 * W);
  const edges = [0, ...gaps.flat(), W];
  let segs: Run[] = [];
  for (let i = 0; i + 1 < edges.length; i += 2) if (edges[i + 1] - edges[i] > 2) segs.push([edges[i], edges[i + 1]]);
  segs = segs.filter(([s, e]) => prof.slice(s, e).some((v) => v > 0));
  // a book's side tab can stand so close to the question numbers that the gap between them is
  // narrower than a column gap: tab and numbers make one strip too narrow for a column, and the
  // numbers would be lost with it. Split off the numbers at the last narrow blank channel.
  {
    const split: Run[] = [];
    segs.forEach(([s, e], i) => {
      const nx = segs[i + 1];
      if (e - s < 0.15 * W && nx && nx[1] - nx[0] >= 0.15 * W && nx[0] - e < 0.03 * W) {
        let g1 = -1;
        let g0 = -1;
        for (let x = e - 1, run = 0; x > s; x--) {
          if (empty[x]) run++;
          else {
            if (run >= 0.003 * W) {
              g0 = x + 1;
              g1 = x + 1 + run;
              break;
            }
            run = 0;
          }
        }
        if (g0 > s && e - g1 < 0.04 * W && g0 - s >= 0.02 * W) {
          split.push([s, g0], [g1, e]);
          return;
        }
      }
      split.push([s, e]);
    });
    segs = split;
  }
  // a book's side tab (sideways chapter name, an icon) is a narrow strip of one tall block of ink;
  // a number gutter holds short marks, one per question line, with blank rows between them. A gutter
  // can still hold one tall block below the questions (the answer grid's sideways label), so it is
  // the many short marks that keep it
  segs = segs.filter(([s, e]) => {
    if (e - s >= 0.08 * W) return true;
    const on: boolean[] = new Array(H).fill(false);
    for (let y = 0; y < H; y++) for (let x = s; x < e && !on[y]; x++) if (ink[y * W + x]) on[y] = true;
    const rr = runs(on);
    const best = Math.max(0, ...rr.map(([p, q]) => q - p));
    const marks = rr.filter(([p, q]) => q - p >= 0.004 * H && q - p < 0.03 * H).length;
    return best < 0.05 * H || marks >= 5;
  });
  // a narrow segment (question-number gutter) joins the wide text column right of it;
  // narrow junk next to another narrow segment (margin marks, punch holes) is not chained
  const out: Run[] = [];
  for (let i = segs.length - 1; i >= 0; i--) {
    const [s, e] = segs[i];
    const nxt = out[0];
    // ...unless it sits closer to the wide column on its left: then it is that column's ragged
    // right edge, cut off by a narrow white channel (an option column, say)
    const prv = segs[i - 1];
    const leftCloser = prv && prv[1] - prv[0] >= 0.08 * W && s - prv[1] < (nxt ? nxt[0] - e : Infinity);
    if (e - s < 0.08 * W && !leftCloser && nxt && nxt[1] - nxt[0] >= 0.08 * W && nxt[0] - e < 0.03 * W) {
      out[0] = [s, nxt[1]];
      continue;
    }
    if (e - s < 0.08 * W && leftCloser && s - prv[1] < 0.03 * W) {
      segs[i - 1] = [prv[0], e];
      continue;
    }
    out.unshift([s, e]);
  }
  // tight columns: the next column's numbers can hang out to the left of its text, right up
  // against this column's line ends ("দেখানো ৩২. n(A) ..."). The white channel between number and
  // text then looks like the column gap. Hanging numbers sit past a fainter valley, are a short
  // mark each (a few per column) and end with their full stop, so the gap moves to that valley.
  for (let i = 0; i + 1 < out.length; i++) {
    const [s, e] = out[i];
    const nx = out[i + 1];
    if (e - s < 0.15 * W || nx[1] - nx[0] < 0.15 * W) continue;
    let v = -1;
    for (let x = e - Math.floor(0.05 * W); x <= e - Math.floor(0.008 * W); x++) if (x > s && (v < 0 || prof[x] < prof[v])) v = x;
    if (v < 0 || prof[v] > 0.01 * (b - a)) continue;
    const xa = v + 1;
    const sw = e - xa;
    const sub = new Uint8Array(sw * H);
    const on: boolean[] = new Array(H).fill(false);
    let nxRows = 0;
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < sw; x++) if (ink[y * W + xa + x]) { sub[y * sw + x] = 1; on[y] = true; }
      for (let x = nx[0]; x < nx[1]; x++) if (ink[y * W + x]) { nxRows++; break; }
    }
    const rr = runs(on).filter(([p, q]) => q - p >= 0.006 * W);
    if (rr.length < 3 || rr.some(([p, q]) => q - p > 0.03 * W)) continue;
    if (on.filter(Boolean).length > 0.35 * nxRows) continue;
    const cc = connected(sub, sw, H);
    let numbers = 0;
    let numL = sw;
    for (const [p, q] of rr) {
      const cs: number[] = [];
      for (let l = 1; l < cc.n; l++) if (cc.y[l] >= p && cc.y[l] + cc.h[l] <= q) cs.push(l);
      if (!cs.length || cs.some((l) => cc.x[l] === 0)) continue;
      const last = cs.reduce((m, l) => (cc.x[l] + cc.w[l] > cc.x[m] + cc.w[m] ? l : m), cs[0]);
      const rest = cs.filter((l) => l !== last);
      if (!rest.length) continue;
      const ot = Math.min(...rest.map((l) => cc.y[l]));
      const ob = Math.max(...rest.map((l) => cc.y[l] + cc.h[l]));
      const oh = ob - ot;
      const dot = cc.w[last] <= 0.4 * oh && cc.h[last] <= 0.4 * oh && cc.cy[last] > (ot + ob) / 2 && cc.y[last] + cc.h[last] <= ob + Math.max(3, 0.12 * oh);
      if (dot) {
        numbers++;
        numL = Math.min(numL, ...cs.map((l) => cc.x[l]));
      }
    }
    if (numbers < 3 || numbers < 0.6 * rr.length) continue;
    // cut just left of the numbers: a long line end of this column may reach past the valley
    const cut = Math.max(v, xa + numL - 3);
    out[i] = [s, cut];
    out[i + 1] = [cut + 1, nx[1]];
  }
  // options spread along the line can leave a blank channel down the page before the last option
  // (ঘ, or (c) (d) on a book page): that option column is too narrow to be a column of its own, and
  // dropped it would be cut off every question. It joins the column it sits closer to: the one on
  // its left, unless the gap to the right is the smaller (a column's own number gutter).
  return joinNarrow(out, ink, W, H, 0.15 * W);
}

/** Narrow segments (narrower than `min`) that print on several lines join their nearer neighbour. */
/**
 * A column's right edge can fall short of its longest line: one line of text running past the others
 * (the last option "(x + ৩)²" of a long option row) puts too little ink in each pixel column to count
 * as text, so the column ended at "(x +" and the crop cut the option off (owner, 2026-12-26). Each
 * column's edge moves right over any ink in the body's rows, across word gaps, until a blank stretch
 * wider than a word gap, never closer than a small margin to the next column.
 */
export function reachRaggedEdge(cols: Run[], ink: Uint8Array, W: number, y0: number, y1: number): Run[] {
  const gapMax = Math.max(4, Math.round(0.02 * W));
  const any = (x: number) => {
    for (let y = y0; y < y1; y++) if (ink[y * W + x]) return true;
    return false;
  };
  return cols.map(([c0, c1], i) => {
    const limit = i + 1 < cols.length ? cols[i + 1][0] - Math.round(0.01 * W) : W;
    let end = c1;
    for (let x = c1, blank = 0; x < limit; x++) {
      if (any(x)) {
        end = x + 1;
        blank = 0;
      } else if (++blank > gapMax) break;
    }
    return [c0, Math.max(c1, end)] as Run;
  });
}

export function joinNarrow(segs: Run[], ink: Uint8Array, W: number, H: number, min: number): Run[] {
  const out = segs.map(([s, e]) => [s, e] as Run);
  const lineCount = ([s, e]: Run) => {
    const on: boolean[] = new Array(H).fill(false);
    for (let y = 0; y < H; y++) for (let x = s; x < e && !on[y]; x++) if (ink[y * W + x]) on[y] = true;
    return runs(on).filter(([p, q]) => q - p >= 0.004 * H).length;
  };
  for (;;) {
    const i = out.findIndex(([s, e]) => e - s < min);
    if (i < 0 || out.length < 2) break;
    const gl = i > 0 ? out[i][0] - out[i - 1][1] : Infinity;
    const gr = i + 1 < out.length ? out[i + 1][0] - out[i][1] : Infinity;
    // stray marks (a page number, a punch hole) are not an option column: they stay out
    if (lineCount(out[i]) < 3) {
      out.splice(i, 1);
      continue;
    }
    if (gl <= gr) out.splice(i - 1, 2, [out[i - 1][0], out[i][1]]);
    else out.splice(i, 2, [out[i][0], out[i + 1][1]]);
  }
  return out.filter(([s, e]) => e - s >= min);
}

export function bodyRange(ink: Uint8Array, W: number, H: number, cols: Run[]): Run {
  // a row crosses a column gap when it has print on both sides of the gap's middle. The footer is
  // where rows cross every gap, and so is the header; but the header also ends with the last row at
  // the very top of the page that crosses any one gap: a title over a three-column page can stop
  // short of the last gap, and a dotted rule under a book's running head crosses a gap too narrow
  // to split in thirds. Missed, the set name or the running head joins the first question.
  const cross = new Array(H).fill(true);
  const crossAny = new Array(H).fill(false);
  const reach = Math.max(2, Math.round(0.01 * W));
  for (let i = 0; i + 1 < cols.length; i++) {
    const b0 = cols[i][1];
    const a1 = cols[i + 1][0];
    const sx0 = a1 - b0 > 6 ? b0 + 2 : b0;
    const sx1 = a1 - b0 > 6 ? a1 - 2 : a1;
    const sw = sx1 - sx0;
    const third = Math.max(1, Math.floor(sw / 3));
    const narrow = a1 - b0 < 0.015 * W;
    const has = (row: number, x0: number, x1: number) => {
      for (let x = Math.max(0, x0); x < Math.min(W, x1); x++) if (ink[row + x]) return true;
      return false;
    };
    for (let y = 0; y < H; y++) {
      const row = y * W;
      let hit: boolean;
      if (sw >= 6) hit = has(row, sx0, sx0 + third) && has(row, sx1 - third, sx1);
      else hit = has(row, sx0, sx1);
      cross[y] = cross[y] && hit;
      // a narrow gap: print in it that runs on into both columns beside it (a rule down the gap does not)
      const any = narrow ? has(row, sx0, sx1) && has(row, b0 - reach, b0) && has(row, a1, a1 + reach) : hit;
      crossAny[y] = crossAny[y] || any;
    }
  }
  if (cols.length < 2) {
    cross.fill(false);
    crossAny.fill(false);
  }
  const k = Math.max(1, Math.floor(0.004 * H));
  const dilate = (on: boolean[]) => {
    const dil = new Array(H).fill(false);
    for (let y = 0; y < H; y++) if (on[y]) for (let d = -Math.floor(k / 2); d <= Math.floor(k / 2); d++) if (y + d >= 0 && y + d < H) dil[y + d] = true;
    return dil;
  };
  const dil = dilate(cross);
  const dilAny = dilate(crossAny);
  // header = crossing rows in the top 35% (crossing one gap: the top 12%), footer = crossing rows in
  // the bottom 35%; a wide line in the middle of the page never splits the body
  let top = 0;
  for (let y = 0; y < Math.floor(0.35 * H); y++) if (dil[y] || (dilAny[y] && y < 0.12 * H)) top = y + 1;
  let bot = H;
  for (let y = H - 1; y > Math.floor(0.65 * H); y--) if (dil[y]) bot = y;
  return [top, bot];
}

interface Start {
  y: number;
  kind: "question" | "stimulus";
  weak: boolean;
  numend: number | null;
}

function detectPass(g: Gray, inkFull: Uint8Array, topCut: number | null, expected: number | null): { cols: Run[]; blocks: DetectedBlock[]; top: number | null; head: number } {
  const { w: W, h: H } = g;
  const ink = topCut != null ? inkFull.slice() : inkFull;
  if (topCut != null) ink.fill(0, 0, Math.max(0, topCut) * W);
  let cols = findColumns(ink, W, H);
  const [y0b, y1b] = bodyRange(ink, W, H, cols);
  cols = reachRaggedEdge(cols, ink, W, y0b, y1b);
  const body = new Uint8Array(W * H);
  body.set(ink.subarray(y0b * W, y1b * W), y0b * W);
  // a book's side tab (an icon, the chapter name printed sideways) at a column's left edge: a band
  // left of the question numbers, set off by a blank (or nearly blank) strip, holding only a few
  // tall blocks of ink. Numbers there would be one short mark per question instead. It hides the
  // numbers from the gutter search, so it goes.
  for (const [c0, c1] of cols) {
    const cp = colProfile(body, W, 0, H, c0, c1);
    const lim = Math.min(cp.length - 1, Math.floor(0.1 * W));
    // rows whose first ink in the column lies left of c0 + xt
    const lead: number[] = new Array(H).fill(-1);
    let colRows = 0;
    for (let y = 0; y < H; y++)
      for (let x = c0; x < c1; x++)
        if (body[y * W + x]) {
          lead[y] = x - c0;
          colRows++;
          break;
        }
    const isTab = (xt: number) => {
      const band = lead.map((v) => v >= 0 && v < xt);
      const bandRows = band.filter(Boolean).length;
      if (!bandRows || cp[xt] > 0.03 * bandRows || bandRows > 0.35 * colRows) return false;
      const merged: Run[] = [];
      for (const r of runs(band)) {
        if (merged.length && r[0] - merged[merged.length - 1][1] <= 0.006 * W) merged[merged.length - 1][1] = r[1];
        else merged.push([r[0], r[1]]);
      }
      return merged.length <= 4 && merged.every(([p, q]) => q - p >= 0.03 * W) && merged.some(([p, q]) => q - p >= (merged.length <= 2 ? 0.04 : 0.06) * W);
    };
    // try each low point of the profile, widest band first (it must take in the whole tab)
    let cut = -1;
    for (let x = lim - 1; x >= Math.floor(0.015 * W) && cut < 0; x--) {
      if (cp[x] > cp[x - 1] || cp[x] >= cp[x + 1]) continue;
      if (isTab(x)) cut = x;
    }
    if (cut < 0) continue;
    if ((globalThis as any).DBG) console.log("TAB", c0, cut, cp[cut]);
    for (let y = 0; y < H; y++) body.fill(0, y * W + c0, y * W + c0 + cut);
  }

  let blocks: DetectedBlock[] = [];
  cols.forEach(([x0, x1], ci) => {
    const cw = x1 - x0;
    const prof = rowProfile(body, W, 0, H, x0, x1);
    const rowsIdx: number[] = [];
    const lefts: number[] = [];
    for (let y = 0; y < H; y++) {
      if (!prof[y]) continue;
      rowsIdx.push(y);
      const row = y * W;
      for (let x = x0; x < x1; x++) if (body[row + x]) { lefts.push(x - x0); break; }
    }
    if (!rowsIdx.length) return;
    const gut = Math.floor(percentile(lefts, 3));
    const tol = Math.floor(0.008 * W);
    const pos = prof.filter((v) => v > 0);
    const thr = pos.length ? Math.max(1, 0.1 * percentile(pos, 75)) : 1;
    let lines = runs(prof.map((v) => v > thr)).filter(([p, q]) => q - p >= 0.004 * W);
    if (lines.length) {
      const mh = median(lines.map(([p, q]) => q - p));
      const out: Run[] = [];
      const stack = [...lines];
      while (stack.length) {
        const [p, q] = stack.shift()!;
        if (q - p > 1.7 * mh) {
          const a_ = p + Math.floor(0.6 * mh);
          const b_ = q - Math.floor(0.6 * mh);
          if (b_ > a_) {
            let k = a_;
            for (let i = a_; i < b_; i++) if (prof[i] < prof[k]) k = i;
            if (prof[k] < 0.35 * median(prof.slice(p, q))) {
              stack.unshift([p, k], [k + 1, q]);
              continue;
            }
          }
        }
        out.push([p, q]);
      }
      lines = out.filter(([p, q]) => q - p >= 0.004 * W);
      // a line with very little ink ("৭." alone above a figure) can fall apart at a thin stroke:
      // two short pieces a row or two apart that together are no taller than a line are one line
      for (let i = lines.length - 1; i > 0; i--) {
        const [p0, q0] = lines[i - 1];
        const [p1, q1] = lines[i];
        if (p1 - q0 <= 2 && q1 - p0 <= 1.3 * mh) lines.splice(i - 1, 2, [p0, q1]);
      }
    }
    // numbers may be right-aligned (১০. starts left of ৪.): the gutter tolerance covers the
    // whole first cluster of line starts, as long as it stays clear of the indented text
    let tolG = tol;
    {
      const leftAt = new Map<number, number>();
      rowsIdx.forEach((y, i) => leftAt.set(y, lefts[i]));
      const xs: number[] = [];
      for (const [p, q] of lines) {
        let m = Infinity;
        for (let y = p; y < q; y++) {
          const v = leftAt.get(y);
          if (v != null && v < m) m = v;
        }
        if (m < Infinity) xs.push(m);
      }
      xs.sort((a, b) => a - b);
      const first = xs.filter((v) => v >= gut);
      let end = first.length ? first[0] : gut;
      for (const v of first) {
        if (v - end > 0.006 * W) break;
        end = v;
      }
      tolG = Math.max(tol, Math.min(Math.floor(0.02 * W), end - gut + 2));
    }
    // typical text line height of this column (a line next to a figure can be much taller)
    const lineH = lines.length ? median(lines.map(([p, q]) => q - p)) : 0;
    const starts: Start[] = [];
    const candInfo: { i: number; cw: number; t: number | null; end: number }[] = [];
    for (const [p, q] of lines) {
      const lh = q - p;
      // column occupancy of this line
      const occ = new Array(cw).fill(false);
      for (let y = p; y < q; y++) {
        const row = y * W + x0;
        for (let x = 0; x < cw; x++) if (body[row + x]) occ[x] = true;
      }
      let x = occ.indexOf(true);
      // the end of a line of the column to the left, run across a tight column gap (the two columns
      // touch: see the hanging numbers in findColumns), is not this line's start
      if (x === 0 && ci > 0 && cols[ci - 1][1] >= x0 - 1) {
        let tied = false;
        for (let y = p; y < q && !tied; y++) if (body[y * W + x0 - 1] && body[y * W + x0]) tied = true;
        if (tied) {
          let e = 0;
          while (e < cw && occ[e]) occ[e++] = false;
          x = occ.indexOf(true);
        }
      }
      // a speck of dust left of a line is not a question number: skip marks far smaller than a digit
      while (x >= 0 && x <= gut + tolG) {
        let e = x;
        while (e + 1 < cw && occ[e + 1]) e++;
        let top = q;
        let bot = p;
        for (let y = p; y < q; y++)
          for (let xx = x; xx <= e; xx++)
            if (body[y * W + x0 + xx]) {
              if (y < top) top = y;
              if (y + 1 > bot) bot = y + 1;
            }
        if (e - x + 1 > 0.3 * lineH || bot - top > 0.3 * lineH) break;
        for (let xx = x; xx <= e; xx++) occ[xx] = false;
        x = occ.indexOf(true);
      }
      if (x < 0 || x > gut + tolG) continue;
      // connected components in the left window: is the first mark a question number?
      const readNumber = (at: (y: number, xa: number) => number, digitsOnly = false): { isq: boolean; numend: number | null } => {
        const ww = Math.min(cw - x, Math.floor(0.05 * W));
        const win = new Uint8Array(ww * lh);
        for (let y = 0; y < lh; y++) for (let xx = 0; xx < ww; xx++) win[y * ww + xx] = at(p + y, x0 + x + xx);
        const cc = connected(win, ww, lh);
        const comps: number[] = [];
        for (let l = 1; l < cc.n; l++) comps.push(l);
        comps.sort((a, b) => cc.x[a] - cc.x[b]);
        let isq = false;
        let numend: number | null = null;
        for (let k = 1; k < comps.length; k++) {
          const prev = comps.slice(0, k);
          const c2 = comps[k];
          const ot = Math.min(...prev.map((i) => cc.y[i]));
          const ob = Math.max(...prev.map((i) => cc.y[i] + cc.h[i]));
          const oh = ob - ot;
          if (oh < 0.006 * W) continue;
          // a question number is no taller than the text around it (a logo or picture is)
          if (lineH && oh > 1.6 * lineH) break;
          const w_ = cc.w[c2];
          const h_ = cc.h[c2];
          const right = cc.x[c2] + w_;
          const tallPrev = prev.filter((i) => cc.h[i] > 0.5 * oh).length;
          // the digits of a number sit close together; a mark, a space, then "0." is a heading like "❖ 0.6"
          let spread = false;
          for (let t = 1; t < prev.length; t++) {
            const l = Math.max(...prev.slice(0, t).map((i) => cc.x[i] + cc.w[i]));
            if (cc.x[prev[t]] - l > 0.35 * oh) spread = true;
          }
          const after = cc.cx[c2] >= Math.max(...prev.map((i) => cc.x[i] + 0.55 * cc.w[i]));
          // a colon ("দাও:" closing a stimulus line) has a second dot right above: not a number's full stop
          const colon = comps.some((o) => o !== c2 && cc.w[o] <= 0.4 * oh && cc.h[o] <= 0.4 * oh && cc.y[o] + cc.h[o] <= cc.y[c2] && Math.abs(cc.cx[o] - cc.cx[c2]) <= Math.max(2, w_));
          const dot = !colon && w_ <= 0.4 * oh && h_ <= 0.4 * oh && h_ <= 1.8 * w_ + 2 && cc.y[c2] + h_ <= ob + Math.max(3, 0.12 * oh) && cc.cy[c2] > (ot + ob) / 2;
          // "২।" style: a dari, a thin upright bar standing on the digits' baseline
          // (a photo blurs it a little wider)
          const dari = w_ <= 0.3 * oh && h_ >= 0.45 * oh && h_ <= 1.15 * oh && h_ >= 3 * w_ && Math.abs(cc.y[c2] + h_ - ob) <= 0.15 * oh;
          // a solid square bullet ("■ উদ্দীপকটি পড়ে...") with a speck of print noise beside it is a
          // stimulus heading: no digit is a filled square, and a full stop sits close to its digits
          const bullet = prev.length === 1 && cc.area[prev[0]] >= 0.75 * cc.w[prev[0]] * cc.h[prev[0]] && cc.w[prev[0]] >= 0.7 * oh;
          const near = cc.x[c2] - Math.max(...prev.map((i) => cc.x[i] + cc.w[i])) <= 0.8 * oh;
          // on the second, lighter look only narrow marks may stand before the stop: digits, not a
          // word tied by its headline ("দাও:" whose colon loses its upper dot to the word)
          const digits = !digitsOnly || prev.every((i) => cc.w[i] <= oh);
          if (!spread && tallPrev <= 3 && after && (dot || dari) && !bullet && near && digits) {
            // blank strip right after the dot
            let blank = true;
            const ax0 = x0 + x + right;
            const ax1 = Math.min(x1, ax0 + Math.floor(0.003 * W));
            for (let y = p; y < q && blank; y++) for (let xx = ax0; xx < ax1; xx++) if (at(y, xx)) { blank = false; break; }
            if (!blank) {
              // "২৩.খাদ্য": no space after the dot, but the dot stands alone and a word starts right
              // after it. A word's first letters, tied by the headline, are wide; a digit ("6.3") or a letter ("S.S.C") is not.
              let gap1 = true;
              for (let y = p; y < q && gap1; y++) if (at(y, ax0)) gap1 = false;
              const nx = comps.filter((o) => cc.x[o] >= right).sort((a, b) => cc.x[a] - cc.x[b])[0];
              if (gap1 && nx != null && cc.w[nx] >= 1.3 * oh && cc.y[nx] <= ot + 0.15 * oh && cc.h[nx] >= 0.6 * oh) blank = true;
            }
            if (blank && right <= 0.04 * W) {
              isq = true;
              numend = x + right;
            }
            break;
          }
          if (cc.x[c2] > 0.035 * W) break;
        }
        return { isq, numend };
      };
      let { isq, numend } = readNumber((y, xa) => body[y * W + xa]);
      if (!isq) {
        // faint print: the full stop or dari after the digits can be too light for the ink mask
        // ("২১ ।" with a grey bar). Look again at this line alone with a lighter ink level.
        const xa0 = x0 + x;
        const xa1 = Math.min(x1, xa0 + Math.floor(0.05 * W) + Math.floor(0.003 * W));
        const vals: number[] = [];
        for (let y = p; y < q; y++) for (let xa = xa0; xa < xa1; xa++) vals.push(g.data[y * W + xa]);
        const paper = percentile(vals, 90);
        const cut = 0.85 * paper;
        if (paper > 120) {
          const r = readNumber((y, xa) => (xa >= xa0 && xa < xa1 && g.data[y * W + xa] < cut ? 1 : body[y * W + xa]), true);
          if (r.isq) ({ isq, numend } = r);
        }
      }
      // boundary in the middle of the gap above
      let gapn = 0;
      while (p - 1 - gapn >= 0 && prof[p - 1 - gapn] <= thr && gapn < 0.02 * W) gapn++;
      // first cluster width and text start
      let xx = x;
      let run = 0;
      let end = x;
      let tst: number | null = null;
      while (xx < cw) {
        if (occ[xx]) {
          if (run >= Math.floor(0.006 * W)) { tst = xx; break; }
          run = 0;
          end = xx;
        } else run++;
        xx++;
      }
      candInfo.push({ i: starts.length, cw: end - x, t: tst, end });
      starts.push({ y: p - Math.floor(gapn / 2), kind: isq ? "question" : "stimulus", weak: false, numend });
    }
    // second chance: same hanging indent as dot-confirmed numbers
    const ts = candInfo.filter((c) => starts[c.i].kind === "question" && c.t != null).map((c) => c.t as number);
    if (ts.length) {
      const ind = median(ts);
      for (const c of candInfo) {
        const s = starts[c.i];
        if (s.kind === "stimulus" && c.t != null && c.cw <= 0.03 * W && Math.abs(c.t - ind) <= 0.006 * W) {
          s.kind = "question";
          s.weak = true;
          s.numend = c.end + 1;
        }
      }
    }
    type Bound = { a: number; b: number; kind: BlockType; weak: boolean; numend: number | null };
    let bounds: Bound[] = starts.map((s, i) => ({ a: s.y, b: i + 1 < starts.length ? starts[i + 1].y : H, kind: s.kind, weak: s.weak, numend: s.numend }));
    const topRow = rowsIdx[0];
    if (starts.length && topRow < starts[0].y - Math.floor(0.012 * W)) {
      bounds = [{ a: topRow, b: starts[0].y, kind: "continuation", weak: false, numend: null }, ...bounds];
    } else if (bounds.length) {
      bounds[0].a = Math.min(topRow, bounds[0].a);
    }
    for (const bd of bounds) {
      let r0 = -1;
      let r1 = -1;
      for (let y = Math.max(0, bd.a); y < Math.min(H, bd.b); y++) if (prof[y]) { if (r0 < 0) r0 = y; r1 = y; }
      if (r0 < 0) continue;
      blocks.push({ col: ci, x0, x1, y0: r0, y1: r1 + 1, type: bd.kind, weak: bd.weak, numx: bd.numend != null ? x0 + bd.numend : null });
    }
  });
  const qs = blocks.filter((b) => b.type === "question");
  let top: number | null = null;
  if (qs.length) {
    const q0 = qs.filter((b) => b.col === 0);
    top = Math.min(...(q0.length ? q0 : qs).map((b) => b.y0)) - 2;
    // other columns may start higher than the first one: a little (the first line of col 1 has a
    // tall root sign), or a lot (column 1 runs on with the solution of the question before, and the
    // other column starts with a question near the top): the header ends above every column's first question
    for (let ci = 1; ci < cols.length; ci++) {
      const f = qs.filter((b) => b.col === ci && !b.weak);
      if (!f.length) continue;
      const fy = Math.min(...f.map((b) => b.y0)) - 2;
      if (fy < top) top = fy;
    }
    blocks = blocks.filter((b) => b.y1 > top!);
    for (const b of blocks) b.y0 = Math.max(b.y0, top);
  }
  for (const b of blocks) {
    const cp = colProfile(body, W, b.y0, b.y1, b.x0, b.x1);
    const f = cp.findIndex((v) => v > 0);
    let l = cp.length - 1;
    while (l > 0 && !cp[l]) l--;
    if (f >= 0) {
      const nx0 = b.x0 + f;
      b.x1 = b.x0 + l + 1;
      b.x0 = nx0;
    }
  }
  if (expected) {
    let nq = blocks.filter((b) => b.type === "question").length;
    while (nq > expected) {
      const cand = blocks.map((b, k) => k).filter((k) => blocks[k].type === "question" && blocks[k].weak);
      if (!cand.length) break;
      cand.sort((a, b) => (a > 0 && blocks[a - 1].type === "stimulus" ? 0 : 1) - (b > 0 && blocks[b - 1].type === "stimulus" ? 0 : 1));
      blocks[cand[0]].type = "stimulus";
      blocks[cand[0]].numx = null;
      nq--;
    }
  }
  return { cols, blocks, top, head: y0b };
}

/** Option-marker helpers for a page: a block's crop, the ring views of a crop, a block's option grid. */
function ringTools(g: Gray) {
  const subOf = (b: DetectedBlock) => {
    const w = b.x1 - b.x0;
    const h = b.y1 - b.y0;
    if (w <= 0 || h <= 0) return null;
    const sub = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) sub.set(g.data.subarray((b.y0 + y) * g.w + b.x0, (b.y0 + y) * g.w + b.x1), y * w);
    return { data: sub, w, h };
  };
  // option markers of a block, as printed (bold, then thin rings) and with faint print darkened
  // (rings printed light gray): the first view that gives any
  const ringViews = (sg: { data: Uint8Array; w: number; h: number }): (() => Rect[])[] => [
    () => findRings(sg, g.w, false).filter((r) => leftClear(sg, r)),
    () => findRings(sg, g.w, true).filter((r) => leftClear(sg, r)),
    () => {
      const f = darkenFaint(sg);
      return findRings(f, g.w, false).filter((r) => leftClear(f, r));
    },
  ];
  const gridOf = (b: DetectedBlock) => {
    const sg = subOf(b);
    if (!sg) return null;
    for (const v of ringViews(sg)) {
      const grid = pickGrid(v());
      if (grid) return grid;
    }
    return null;
  };
  return { subOf, ringViews, gridOf };
}

/** Full detection. `expected` = number of questions the teacher says the page has (optional). */
export function detectQuestions(g: Gray, expected: number | null = null): DetectResult {
  const ink = inkMask(g);
  const first = detectPass(g, ink, null, expected);
  // the second pass cuts away everything above the first question, and the header's last rows too
  // (a dotted rule under a running head, just above the first line of the next column)
  const res = first.top != null ? detectPass(g, ink, Math.max(first.top, first.head), expected) : first;
  let blocks = res.blocks;
  const H = g.h;
  // one-line stimulus at the very bottom of a column = footer
  blocks = blocks.filter((b, k) => {
    const last = k + 1 === blocks.length || blocks[k + 1].col !== b.col;
    return !(b.type === "stimulus" && last && b.y1 - b.y0 < 0.03 * H);
  });
  // merge consecutive stimulus blocks in the same column
  const mb: DetectedBlock[] = [];
  for (const b of blocks) {
    const p = mb[mb.length - 1];
    if (p && b.type === "stimulus" && p.type === "stimulus" && p.col === b.col) {
      p.y1 = b.y1;
      p.x0 = Math.min(p.x0, b.x0);
      p.x1 = Math.max(p.x1, b.x1);
    } else mb.push(b);
  }
  const textLines = (b: DetectedBlock) => {
    const on: boolean[] = [];
    for (let y = b.y0; y < b.y1; y++) {
      let a = false;
      for (let x = b.x0; x < b.x1 && !a; x++) if (ink[y * g.w + x]) a = true;
      on.push(a);
    }
    return runs(on).filter(([p, q]) => q - p >= 0.006 * g.w).length;
  };
  // a narrow "question" right after a stimulus is usually a formula line of that stimulus
  // that begins with a digit and a dot (e.g. "6 . 3^n"): real questions carry their options and are wider
  for (let k = mb.length - 1; k > 0; k--) {
    const b = mb[k];
    const p = mb[k - 1];
    if (b.type !== "question" || p.col !== b.col) continue;
    if (p.type === "question") {
      // a lone line between two questions (an option row taken for a number) belongs to the one above
      // (a one-line question with its options on the next line is two lines of text: not lone)
      if (b.y1 - b.y0 <= 0.022 * H && k + 1 < mb.length && mb[k + 1].col === b.col && textLines(b) < 2) {
        p.y1 = b.y1;
        p.x0 = Math.min(p.x0, b.x0);
        p.x1 = Math.max(p.x1, b.x1);
        mb.splice(k, 1);
      }
      continue;
    }
    if (p.type !== "stimulus") continue;
    const [cx0, cx1] = res.cols[b.col] ?? [b.x0, b.x1];
    const narrow = b.x1 - b.x0 < 0.5 * (cx1 - cx0) && b.y1 - b.y0 <= 0.05 * H;
    // a single line with more blocks after it in the column: the stimulus' last line, not a question
    const oneLine = b.y1 - b.y0 <= 0.022 * H && k + 1 < mb.length && mb[k + 1].col === b.col;
    if (!narrow && !oneLine) continue;
    p.y1 = b.y1;
    p.x0 = Math.min(p.x0, b.x0);
    p.x1 = Math.max(p.x1, b.x1);
    mb.splice(k, 1);
  }
  // a "question" found only by its indent must carry options (ক খ গ ঘ); without them it is a
  // heading or instruction line ("❖ নিচের তথ্যের ভিত্তিতে ...")
  // a "question" found only by its indent must carry options (ক খ গ ঘ); without them it is a
  // heading or instruction line ("❖ নিচের তথ্যের ভিত্তিতে ...")
  const { subOf, ringViews, gridOf } = ringTools(g);
  // a "question" found only by its indent must carry options (ক খ গ ঘ); without them it is a
  // heading or instruction line ("❖ নিচের তথ্যের ভিত্তিতে ...")
  const hasOptions = (b: DetectedBlock) => {
    const sg = subOf(b);
    if (!sg) return false;
    return ringViews(sg).some((v) => {
      const rings = v();
      return rings.length >= 3 || pickGrid(rings) != null;
    });
  };
  const hasGrid = (b: DetectedBlock) => gridOf(b) != null;
  for (let k = 0; k < mb.length; k++) {
    const b = mb[k];
    if (b.type === "question" && b.weak && !hasOptions(b)) {
      b.type = "stimulus";
      b.numx = null;
    } else if (b.type === "stimulus" && hasGrid(b)) {
      // options are never part of a stimulus: the rest of the question above, or of the one
      // at the end of the previous column
      const p = mb[k - 1];
      if (p && p.col === b.col && p.type === "question") {
        p.y1 = b.y1;
        p.x0 = Math.min(p.x0, b.x0);
        p.x1 = Math.max(p.x1, b.x1);
        mb.splice(k, 1);
        k--;
      } else if (!p || p.col !== b.col) b.type = "continuation";
      else {
        b.type = "question";
        b.weak = true;
      }
    }
  }
  // a question ends with its options: text that starts below the last row of option markers,
  // before the next question, is the next stimulus ("নিচের তথ্যের আলোকে ৪ ও ৫ ...") even when the
  // page leaves no gap above it
  for (let k = mb.length - 2; k >= 0; k--) {
    const b = mb[k];
    const n = mb[k + 1];
    if (b.type !== "question" || n.type !== "question" || n.col !== b.col) continue;
    const w = b.x1 - b.x0;
    const h = b.y1 - b.y0;
    if (w <= 0 || h <= 0) continue;
    const grid = gridOf(b);
    if (!grid) continue;
    const last = grid.order[grid.order.length - 1];
    const firstX1 = Math.min(...grid.order.map((r) => r[2]));
    const on: boolean[] = [];
    for (let y = 0; y < h; y++) {
      let a = false;
      for (let x = b.x0; x < b.x1 && !a; x++) if (ink[(b.y0 + y) * g.w + x]) a = true;
      on.push(a);
    }
    const rr = runs(on);
    // the option row: every run that overlaps the last row of markers
    const optEnd = Math.max(last[3], ...rr.filter(([p, q]) => p < last[3] && q > last[1]).map(([, q]) => q));
    let split = -1;
    for (const [p, q] of rr) {
      if (p < optEnd || q - p < 0.008 * g.w) continue;
      let lx = w;
      let rx = 0;
      for (let y = p; y < q; y++)
        for (let x = 0; x < w; x++)
          if (ink[(b.y0 + y) * g.w + b.x0 + x]) {
            if (x < lx) lx = x;
            if (x > rx) rx = x;
          }
      // a fraction's denominator under an option is narrow and sits right of its marker; a line of text starts at the indent and runs on
      // (and it is a whole line: not the top of the next question's tall bracket, cut by the block edge)
      if (lx <= firstX1 && rx - lx >= 0.3 * w && q < h && h - p >= 0.015 * g.w) {
        split = p;
        break;
      }
    }
    if (split < 0) continue;
    const cut = b.y0 + Math.floor((optEnd + split) / 2);
    const tail: DetectedBlock = { col: b.col, x0: b.x0, x1: b.x1, y0: cut, y1: b.y1, type: "stimulus", weak: false, numx: null };
    b.y1 = cut;
    mb.splice(k + 1, 0, tail);
  }
  // merge stimulus blocks that became neighbours
  for (let k = mb.length - 1; k > 0; k--) {
    const b = mb[k];
    const p = mb[k - 1];
    if (b.type === "stimulus" && p.type === "stimulus" && p.col === b.col) {
      p.y1 = b.y1;
      p.x0 = Math.min(p.x0, b.x0);
      p.x1 = Math.max(p.x1, b.x1);
      mb.splice(k, 1);
    }
  }
  // a one-line "stimulus" with no question before it in its column is a heading
  // ("❖ 0.6, 0.3 আবৃত্ত দশমিক সংখ্যা", "বহুনির্বাচনি প্রশ্ন"): a real one has its instruction and its data
  for (let k = mb.length - 1; k >= 0; k--) {
    const b = mb[k];
    const p = mb[k - 1];
    // (a heading set beside an icon is taller than a line, but still one line of text)
    if (b.type === "stimulus" && (b.y1 - b.y0 <= 0.026 * H || textLines(b) <= 1) && (!p || p.col !== b.col)) mb.splice(k, 1);
  }
  carriedRows(g, res.cols, mb, ringViews);
  answerLines(g, ink, mb);
  // leading continuation with nothing before it is header noise
  while (mb.length && mb[0].type === "continuation" && !mb[0].carried) mb.shift();
  // trailing stimulus with nothing after it
  while (mb.length && mb[mb.length - 1].type === "stimulus") mb.pop();
  return { cols: res.cols, blocks: mb };
}

/** Rows of a block's region that hold ink, as runs [y0, y1) in page px (runs at least `minH` tall). */
function inkLines(ink: Uint8Array, W: number, x0: number, x1: number, y0: number, y1: number, minH: number): Run[] {
  const on: boolean[] = [];
  for (let y = y0; y < y1; y++) {
    let a = false;
    for (let x = x0; x < x1 && !a; x++) if (ink[y * W + x]) a = true;
    on.push(a);
  }
  return runs(on)
    .filter(([p, q]) => q - p >= minH)
    .map(([p, q]) => [y0 + p, y0 + q] as Run);
}

/** Normalised cross-correlation of two gray patches, both resampled to n×n. */
function patchNcc(a: Gray, ra: Rect, b: Gray, rb: Rect, n = 20): number {
  const sample = (g: Gray, r: Rect) => {
    const out = new Float64Array(n * n);
    const w = r[2] - r[0];
    const h = r[3] - r[1];
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        const sx = Math.min(g.w - 1, Math.max(0, Math.floor(r[0] + ((x + 0.5) * w) / n)));
        const sy = Math.min(g.h - 1, Math.max(0, Math.floor(r[1] + ((y + 0.5) * h) / n)));
        out[y * n + x] = g.data[sy * g.w + sx];
      }
    return out;
  };
  const pa = sample(a, ra);
  const pb = sample(b, rb);
  const mean = (v: Float64Array) => v.reduce((s, x) => s + x, 0) / v.length;
  const ma = mean(pa);
  const mbb = mean(pb);
  let num = 0;
  let da = 0;
  let db = 0;
  for (let i = 0; i < pa.length; i++) {
    num += (pa[i] - ma) * (pb[i] - mbb);
    da += (pa[i] - ma) ** 2;
    db += (pb[i] - mbb) ** 2;
  }
  return da && db ? num / Math.sqrt(da * db) : 0;
}

/**
 * A page that prints its answers as a picture (a photo or scan of a book with solutions): after a
 * question's options comes "উত্তর: ⓚ ...", often with a "ব্যাখ্যা: ..." under it. Such a line is
 * known by the one option marker near its start (a stimulus never starts so). The answer and the
 * explanation under it are cut away: out of the question's box, or dropped where they were found as
 * a block of their own. The option the line names is matched against the question's own markers and
 * kept as the question's answer. Print after a wide gap below the answer stays (the next question,
 * when its number was missed).
 */
export function answerLines(g: Gray, ink: Uint8Array, mb: DetectedBlock[]) {
  const { ringViews, gridOf } = ringTools(g);
  const W = g.w;
  const minH = Math.max(3, Math.round(0.006 * W));
  const sub = (x0: number, y0: number, x1: number, y1: number): Gray => {
    const w = Math.max(1, x1 - x0);
    const h = Math.max(1, y1 - y0);
    const data = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) data.set(g.data.subarray((y0 + y) * W + x0, (y0 + y) * W + x0 + w), y * w);
    return { data, w, h };
  };
  /** the one marker near the start of a line, or null */
  const markerOf = (b: DetectedBlock, [p, q]: Run): Rect | null => {
    const lh = q - p;
    // the line must start at the block's left edge (an answer line is not indented like the options)
    let lx = -1;
    for (let x = b.x0; x < b.x1 && lx < 0; x++) for (let y = p; y < q; y++) if (ink[y * W + x]) { lx = x; break; }
    if (lx < 0 || lx - b.x0 > 0.08 * (b.x1 - b.x0)) return null;
    const pad = Math.round(0.3 * lh);
    const ya = Math.max(0, p - pad);
    const yb = Math.min(g.h, q + pad);
    // the whole line: an answer has its one marker, a row of options has more
    const sg = sub(b.x0, ya, b.x1, yb);
    for (const v of ringViews(sg)) {
      const rings = v().filter(([, y0, , y1]) => y1 - y0 >= 0.5 * lh && y1 - y0 <= 1.8 * lh);
      if (!rings.length) continue;
      if (rings.length > 1) return null;
      const r = rings[0];
      // the marker follows a short word ("উত্তর:"); it does not open the line (an option does),
      // and it is not far along it (the second option of a row whose first ring was missed)
      const off = r[0] + b.x0 - lx;
      if (off < 1.2 * lh || off > 0.18 * (b.x1 - b.x0)) return null;
      return [r[0] + b.x0, r[1] + ya, r[2] + b.x0, r[3] + ya];
    }
    return null;
  };
  // the letter inside the ring tells the options apart; the ring itself is the same in all four
  const inner = (r: Rect, ox = 0, oy = 0): Rect => {
    const dx = (r[2] - r[0]) * 0.22;
    const dy = (r[3] - r[1]) * 0.22;
    return [Math.round(r[0] + ox + dx), Math.round(r[1] + oy + dy), Math.round(r[2] + ox - dx), Math.round(r[3] + oy - dy)];
  };
  /** best match over small shifts (the ring boxes are found a pixel or two apart) */
  const match = (m: Rect, r: Rect) => {
    let best = -1;
    for (const sx of [-4, -2, 0, 2, 4]) for (const sy of [-4, -2, 0, 2, 4]) best = Math.max(best, patchNcc(g, inner(m, sx, sy), g, inner(r), 16));
    return best;
  };
  /** the answers found, read once every question's options are known */
  const pend: { q: DetectedBlock; m: Rect }[] = [];
  /**
   * The option an answer's marker names: matched against ক খ গ ঘ as every question of the page
   * prints them (the best few matches of each letter count), so one blurred ring does not decide.
   * A wrong answer is worse than none: only a clear match counts.
   */
  const readAnswers = () => {
    if (!pend.length) return;
    const marks: Rect[][] = [[], [], [], []];
    for (const q of mb) {
      if (q.type !== "question") continue;
      const grid = gridOf(q);
      if (!grid || grid.order.length !== 4) continue;
      grid.order.forEach((r, i) => marks[i].push([r[0] + q.x0, r[1] + q.y0, r[2] + q.x0, r[3] + q.y0]));
    }
    if (marks.some((l) => !l.length)) return;
    for (const { q, m } of pend) {
      const sc = marks.map((l) => {
        const v = l.map((r) => match(m, r)).sort((x, y) => y - x);
        const top = v.slice(0, 3);
        return top.reduce((s, x) => s + x, 0) / top.length;
      });
      const best = sc.indexOf(Math.max(...sc));
      const second = Math.max(...sc.filter((_, i) => i !== best));
      if (sc[best] > 0.75 && sc[best] - second > 0.03) q.answer = best;
    }
  };
  // the start of an answer line ("উত্তর:") looks the same all over the page: the lines whose
  // marker was found teach how it looks, and find the lines whose marker was missed (a faint ring)
  const startOf = (b: DetectedBlock, [p, q]: Run): number => {
    for (let x = b.x0; x < b.x1; x++) for (let y = p; y < q; y++) if (ink[y * W + x]) return x;
    return -1;
  };
  const words: { g: Gray; r: Rect; m: Rect }[] = [];
  for (const b of mb)
    for (const ln of inkLines(ink, W, b.x0, b.x1, b.y0, b.y1, minH)) {
      const m = markerOf(b, ln);
      const lx = startOf(b, ln);
      if (m && lx >= 0 && m[0] - lx > 4 && words.length < 8) words.push({ g, r: [lx, ln[0], m[0] - 2, ln[1]], m });
    }
  // a page that prints its answers prints one after every question: a stray match is not one
  if (words.length < 3) return;
  const looksLikeAnswer = (b: DetectedBlock, ln: Run): boolean => {
    const lx = startOf(b, ln);
    if (lx < 0 || lx - b.x0 > 0.08 * (b.x1 - b.x0)) return false;
    let best = -1;
    for (const w of words) {
      const ww = w.r[2] - w.r[0];
      const lh = ln[1] - ln[0];
      if (Math.abs(lh - (w.r[3] - w.r[1])) > 0.35 * lh) continue;
      best = Math.max(best, patchNcc(g, [lx, ln[0], Math.min(b.x1, lx + ww), ln[1]], w.g, w.r));
    }
    return best > 0.6;
  };
  /** where the marker of an answer line found by its word shape sits: as far past the line's start,
   * and as big, as on the lines whose marker was found */
  const guessMark = (b: DetectedBlock, ln: Run): Rect | null => {
    const lx = startOf(b, ln);
    if (lx < 0 || !words.length) return null;
    const dx = median(words.map((w) => w.m[0] - w.r[0]));
    const sz = median(words.map((w) => w.m[2] - w.m[0]));
    const dy = median(words.map((w) => (w.m[1] + w.m[3]) / 2 - (w.r[1] + w.r[3]) / 2));
    const cy = (ln[0] + ln[1]) / 2 + dy;
    return [Math.round(lx + dx), Math.round(cy - sz / 2), Math.round(lx + dx + sz), Math.round(cy + sz / 2)];
  };
  // where the last answer cut away in each column ended: a "ব্যাখ্যা:" block right under it goes too
  const ansEnd = new Map<number, number>();
  for (let k = 0; k < mb.length; k++) {
    const b = mb[k];
    const lines = inkLines(ink, W, b.x0, b.x1, b.y0, b.y1, minH);
    if (!lines.length) continue;
    const prevEnd = ansEnd.get(b.col);
    ansEnd.delete(b.col);
    if (b.type === "stimulus" && prevEnd != null && lines[0][0] - prevEnd < 2.2 * median(lines.map(([p, q]) => q - p))) {
      const lh = median(lines.map(([p, q]) => q - p));
      let end = 0;
      while (end + 1 < lines.length && lines[end + 1][0] - lines[end][1] < 1.0 * lh) end++;
      const restTop = end + 1 < lines.length ? lines[end + 1][0] : -1;
      const rest: DetectedBlock | null = restTop >= 0 ? { ...b, y0: restTop, type: "question", weak: true, numx: null, carried: false, answer: undefined, stopAt: undefined } : null;
      mb.splice(k, 1, ...(rest ? [rest] : []));
      if (!rest) ansEnd.set(b.col, lines[end][1]);
      k--;
      continue;
    }
    // a question's answer comes after its first line; a block of its own starts with it
    const from = b.type === "stimulus" ? 0 : 1;
    const upto = b.type === "stimulus" ? 1 : lines.length;
    let at = -1;
    let mark: Rect | null = null;
    for (let i = from; i < upto && at < 0; i++) {
      const m = markerOf(b, lines[i]);
      if (m || looksLikeAnswer(b, lines[i])) {
        at = i;
        mark = m ?? guessMark(b, lines[i]);
      }
    }
    if (at < 0) {
      // the answer line can sit just under the question's box, outside every block
      if (b.type === "stimulus") continue;
      const lh0 = median(lines.map(([p, q]) => q - p));
      const next = mb.slice(k + 1).find((o) => o.col === b.col);
      const below = inkLines(ink, W, b.x0, b.x1, b.y1, Math.min(g.h, next ? next.y0 : b.y1 + Math.round(4 * lh0)), minH);
      const ln = below[0];
      if (!ln || ln[0] - b.y1 > 1.2 * lh0) continue;
      const m = markerOf(b, ln);
      if (!m && !looksLikeAnswer(b, ln)) continue;
      b.stopAt = Math.min(b.stopAt ?? Infinity, ln[0] - 1);
      const mk = m ?? guessMark(b, ln);
      if (mk && b.type === "question") pend.push({ q: b, m: mk });
      let e = 0;
      while (e + 1 < below.length && below[e + 1][0] - below[e][1] < 1.0 * lh0) e++;
      ansEnd.set(b.col, below[e][1]);
      continue;
    }
    const lh = median(lines.map(([p, q]) => q - p));
    // the answer runs on (ব্যাখ্যা, its formula lines) until a blank gap of a line or more
    let end = at;
    while (end + 1 < lines.length && lines[end + 1][0] - lines[end][1] < 1.0 * lh) end++;
    const cutTop = lines[at][0] - 1;
    const restTop = end + 1 < lines.length ? lines[end + 1][0] : -1;
    if (restTop < 0) ansEnd.set(b.col, lines[end][1]);
    const rest: DetectedBlock | null = restTop >= 0 ? { ...b, y0: restTop, type: "question", weak: true, numx: null, carried: false, answer: undefined, stopAt: undefined } : null;
    if (b.type !== "stimulus") {
      // the question keeps what is above its answer line, and its box never grows into it
      b.y1 = cutTop;
      b.stopAt = cutTop;
      if (mark) pend.push({ q: b, m: mark });
      mb.splice(k + 1, 0, ...(rest ? [rest] : []));
    } else {
      const owner = mb
        .slice(0, k)
        .reverse()
        .find((o) => o.col === b.col);
      if (owner && (owner.type === "question" || owner.type === "continuation")) {
        owner.stopAt = Math.min(owner.stopAt ?? Infinity, cutTop);
        if (mark && owner.type === "question") pend.push({ q: owner, m: mark });
      }
      mb.splice(k, 1, ...(rest ? [rest] : []));
      k--;
    }
  }
  readAnswers();
}

/**
 * Option rows at the top of a column, above its first block: the end of a question that began in the
 * column or page before (its গ ঘ row after a page break). The page's header was cut away with
 * everything above the first question, so these rows come back as a continuation when they hold
 * option markers. Text that holds none stays out (a header, a heading).
 */
/** Two or more option markers of one size side by side on a line. */
function optionRow(sub: Gray, ringViews: (sg: Gray) => (() => Rect[])[]): boolean {
  let rings: Rect[] = [];
  for (const v of ringViews(sub)) {
    rings = v();
    if (rings.length >= 2) break;
  }
  const row = rings.filter((r) =>
    rings.some((o) => o !== r && Math.abs((o[1] + o[3]) / 2 - (r[1] + r[3]) / 2) < 0.4 * (r[3] - r[1]) && Math.abs(o[2] - o[0] - (r[2] - r[0])) < 0.35 * (r[2] - r[0]) && Math.abs(o[0] - r[0]) > 2 * (r[2] - r[0])),
  );
  return row.length >= 2;
}

function carriedRows(g: Gray, cols: [number, number][], mb: DetectedBlock[], ringViews: (sg: Gray) => (() => Rect[])[]) {
  const W = g.w;
  const H = g.h;
  for (let ci = 0; ci < cols.length; ci++) {
    const at = mb.findIndex((b) => b.col === ci);
    const firstY = at >= 0 ? mb[at].y0 : H;
    const [c0, c1] = cols[ci];
    // the column already starts with a block of carried print (the last options, then the answer
    // and solution on a paper with solutions): it is kept when it holds an option row
    const lead = at >= 0 ? mb[at] : null;
    if (lead && lead.type === "continuation" && !lead.carried && (at === 0 || mb[at - 1].col !== ci)) {
      const rh = Math.min(lead.y1, lead.y0 + Math.round(0.12 * H)) - lead.y0;
      if (rh > 0) {
        const sub: Gray = { data: new Uint8Array((c1 - c0) * rh), w: c1 - c0, h: rh };
        for (let y = 0; y < rh; y++) sub.data.set(g.data.subarray((lead.y0 + y) * W + c0, (lead.y0 + y) * W + c1), y * sub.w);
        if (optionRow(sub, ringViews)) lead.carried = true;
      }
    }
    if (firstY < 0.012 * H) continue;
    // lines just above the first block, walking up until a wide blank gap
    const region = { data: new Uint8Array((c1 - c0) * firstY), w: c1 - c0, h: firstY };
    for (let y = 0; y < firstY; y++) region.data.set(g.data.subarray(y * W + c0, y * W + c1), y * region.w);
    const f = darkenFaint(region);
    const rowInk = (y: number) => {
      let n = 0;
      for (let x = 0; x < region.w; x++) if (f.data[y * region.w + x] < 140) n++;
      return n >= 2;
    };
    const maxGap = Math.round(0.03 * H);
    let ya = -1;
    let yb = -1;
    let gap = 0;
    for (let y = firstY - 1; y >= 0; y--) {
      if (rowInk(y)) {
        if (yb < 0) yb = y;
        ya = y;
        gap = 0;
      } else if (yb >= 0 && ++gap > maxGap) break;
      else if (yb < 0 && firstY - y > maxGap) break;
    }
    if (yb < 0 || yb - ya < 0.008 * W) continue;
    // a page's header (logo, title, name boxes) is taller than a row or two of options
    if (yb - ya > 0.12 * H) continue;
    const sub: Gray = { data: new Uint8Array(region.w * (yb - ya + 1)), w: region.w, h: yb - ya + 1 };
    sub.data.set(region.data.subarray(ya * region.w, (yb + 1) * region.w));
    if (!optionRow(sub, ringViews)) continue;
    let x0 = region.w;
    let x1 = 0;
    for (let y = ya; y <= yb; y++)
      for (let x = 0; x < region.w; x++)
        if (f.data[y * region.w + x] < 140) {
          if (x < x0) x0 = x;
          if (x > x1) x1 = x;
        }
    const blk: DetectedBlock = { col: ci, x0: c0 + x0, x1: c0 + x1 + 1, y0: ya, y1: yb + 1, type: "continuation", weak: false, numx: null, carried: true };
    const next = at >= 0 ? mb[at] : null;
    if (next && next.type === "continuation" && next.y0 - blk.y1 < maxGap) {
      next.y0 = blk.y0;
      next.x0 = Math.min(next.x0, blk.x0);
      next.x1 = Math.max(next.x1, blk.x1);
      next.carried = true;
      continue;
    }
    // into reading order: before the column's first block, after the columns before it
    let pos = at;
    if (pos < 0) {
      pos = mb.findIndex((b) => b.col > ci);
      if (pos < 0) pos = mb.length;
    }
    mb.splice(pos, 0, blk);
  }
}
