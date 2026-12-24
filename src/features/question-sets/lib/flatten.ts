/**
 * Flattening a photographed page, as a phone scanner app does: find the sheet's four corners,
 * pull the sheet out to a straight rectangle (a perspective warp, not a crop), and clean it to
 * black print on white paper (shadows and a yellow tint taken out).
 * Pure TypeScript (no DOM), so it runs in the browser and in node tests.
 */
import type { Gray } from "./detect";

export interface Pt {
  x: number;
  y: number;
}
/** corners in order: top-left, top-right, bottom-right, bottom-left */
export type Quad = [Pt, Pt, Pt, Pt];

/** Otsu's threshold of a gray image. */
function otsu(data: Uint8Array): number {
  const hist = new Float64Array(256);
  for (let i = 0; i < data.length; i++) hist[data[i]]++;
  const total = data.length;
  let sum = 0;
  for (let v = 0; v < 256; v++) sum += v * hist[v];
  let sumB = 0;
  let wB = 0;
  let best = 0;
  let thr = 128;
  for (let v = 0; v < 256; v++) {
    wB += hist[v];
    if (!wB) continue;
    const wF = total - wB;
    if (!wF) break;
    sumB += v * hist[v];
    const mB = sumB / wB;
    const mF = (sum - sumB) / wF;
    const between = wB * wF * (mB - mF) ** 2;
    if (between > best) {
      best = between;
      thr = v;
    }
  }
  return thr;
}

const area = (q: Pt[]) => {
  let s = 0;
  for (let i = 0; i < q.length; i++) {
    const a = q[i];
    const b = q[(i + 1) % q.length];
    s += a.x * b.y - b.x * a.y;
  }
  return Math.abs(s) / 2;
};

/**
 * The sheet's corners on a (small) gray picture of the photo, or null when the sheet fills the
 * picture (a scan, a PDF page, a photo taken close): there is nothing around it to cut away.
 * The sheet is the largest connected patch of paper-bright pixels; its corners are the patch's
 * points furthest towards each corner of the picture.
 */
export function findPageCorners(g: Gray): Quad | null {
  const { w, h, data } = g;
  if (w < 20 || h < 20) return null;
  const t = otsu(data);
  // paper and the desk under it must differ clearly, or there is no sheet edge to find
  let nb = 0;
  let sb = 0;
  let nd = 0;
  let sd = 0;
  for (let i = 0; i < data.length; i++) {
    if (data[i] > t) {
      nb++;
      sb += data[i];
    } else {
      nd++;
      sd += data[i];
    }
  }
  if (!nb || !nd || sb / nb - sd / nd < 40) return null;
  const bright = new Uint8Array(w * h);
  for (let i = 0; i < data.length; i++) bright[i] = data[i] > t ? 1 : 0;
  // largest 4-connected bright patch
  const label = new Int32Array(w * h);
  let bestL = 0;
  let bestN = 0;
  const stack = new Int32Array(w * h);
  let next = 0;
  for (let i = 0; i < w * h; i++) {
    if (!bright[i] || label[i]) continue;
    next++;
    let sp = 0;
    stack[sp++] = i;
    label[i] = next;
    let n = 0;
    while (sp) {
      const p = stack[--sp];
      n++;
      const x = p % w;
      const y = (p - x) / w;
      const visit = (o: number) => {
        if (bright[o] && !label[o]) {
          label[o] = next;
          stack[sp++] = o;
        }
      };
      if (x > 0) visit(p - 1);
      if (x < w - 1) visit(p + 1);
      if (y > 0) visit(p - w);
      if (y < h - 1) visit(p + w);
    }
    if (n > bestN) {
      bestN = n;
      bestL = next;
    }
  }
  if (!bestL || bestN < 0.2 * w * h) return null;
  // a sheet that runs off three edges of the picture fills it
  let edges = 0;
  const runOn = (len: number, at: (k: number) => number) => {
    let n = 0;
    for (let k = 0; k < len; k++) if (label[at(k)] === bestL) n++;
    return n > 0.6 * len;
  };
  if (runOn(w, (k) => k)) edges++;
  if (runOn(w, (k) => (h - 1) * w + k)) edges++;
  if (runOn(h, (k) => k * w)) edges++;
  if (runOn(h, (k) => k * w + w - 1)) edges++;
  if (edges >= 3) return null;
  let tl = { x: 0, y: 0, v: Infinity };
  let br = { x: 0, y: 0, v: -Infinity };
  let tr = { x: 0, y: 0, v: -Infinity };
  let bl = { x: 0, y: 0, v: Infinity };
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      if (label[y * w + x] !== bestL) continue;
      const s = x + y;
      const d = x - y;
      if (s < tl.v) tl = { x, y, v: s };
      if (s > br.v) br = { x, y, v: s };
      if (d > tr.v) tr = { x, y, v: d };
      if (d < bl.v) bl = { x, y, v: d };
    }
  const q: Quad = [
    { x: tl.x, y: tl.y },
    { x: tr.x + 1, y: tr.y },
    { x: br.x + 1, y: br.y + 1 },
    { x: bl.x, y: bl.y + 1 },
  ];
  const qa = area(q);
  // a real sheet: a large quadrilateral that the paper patch nearly fills, and not the whole picture
  if (qa < 0.25 * w * h || bestN < 0.8 * qa || qa > 0.97 * w * h) return null;
  return q;
}

/** Width and height of the flat page a quadrilateral pulls out to (the longer of each pair of sides). */
export function flatSize(q: Quad, maxSide = 3200): { w: number; h: number } {
  const d = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);
  let w = Math.max(d(q[0], q[1]), d(q[3], q[2]));
  let h = Math.max(d(q[0], q[3]), d(q[1], q[2]));
  const k = Math.min(1, maxSide / Math.max(w, h));
  w = Math.max(1, Math.round(w * k));
  h = Math.max(1, Math.round(h * k));
  return { w, h };
}

/** The projective map taking the rectangle (0,0)-(w,h) to the quadrilateral: [a b c d e f g h]. */
export function homography(q: Quad, w: number, h: number): number[] {
  const src: [number, number][] = [
    [0, 0],
    [w, 0],
    [w, h],
    [0, h],
  ];
  // solve for x = (a u + b v + c) / (g u + h v + 1), y = (d u + e v + f) / (g u + h v + 1)
  const A: number[][] = [];
  const B: number[] = [];
  for (let i = 0; i < 4; i++) {
    const [u, v] = src[i];
    const { x, y } = q[i];
    A.push([u, v, 1, 0, 0, 0, -u * x, -v * x]);
    B.push(x);
    A.push([0, 0, 0, u, v, 1, -u * y, -v * y]);
    B.push(y);
  }
  // Gaussian elimination with partial pivoting
  const n = 8;
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    [A[c], A[p]] = [A[p], A[c]];
    [B[c], B[p]] = [B[p], B[c]];
    const piv = A[c][c] || 1e-12;
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = A[r][c] / piv;
      if (!f) continue;
      for (let k = c; k < n; k++) A[r][k] -= f * A[c][k];
      B[r] -= f * B[c];
    }
  }
  return B.map((v, i) => v / (A[i][i] || 1e-12));
}

/** Pull the quadrilateral of an RGBA picture out to a flat w×h picture (bilinear; outside the photo: white). */
export function warpRGBA(src: Uint8ClampedArray, sw: number, sh: number, q: Quad, w: number, h: number): Uint8ClampedArray {
  const [a, b, c, d, e, f, g, hh] = homography(q, w, h);
  const out = new Uint8ClampedArray(w * h * 4);
  for (let v = 0; v < h; v++) {
    for (let u = 0; u < w; u++) {
      const uu = u + 0.5;
      const vv = v + 0.5;
      const den = g * uu + hh * vv + 1;
      const x = (a * uu + b * vv + c) / den - 0.5;
      const y = (d * uu + e * vv + f) / den - 0.5;
      const o = (v * w + u) * 4;
      if (x < 0 || y < 0 || x > sw - 1 || y > sh - 1) {
        out[o] = out[o + 1] = out[o + 2] = 255;
        out[o + 3] = 255;
        continue;
      }
      const x0 = Math.floor(x);
      const y0 = Math.floor(y);
      const x1 = Math.min(sw - 1, x0 + 1);
      const y1 = Math.min(sh - 1, y0 + 1);
      const fx = x - x0;
      const fy = y - y0;
      const p00 = (y0 * sw + x0) * 4;
      const p10 = (y0 * sw + x1) * 4;
      const p01 = (y1 * sw + x0) * 4;
      const p11 = (y1 * sw + x1) * 4;
      for (let k = 0; k < 3; k++) {
        const top = src[p00 + k] + (src[p10 + k] - src[p00 + k]) * fx;
        const bot = src[p01 + k] + (src[p11 + k] - src[p01 + k]) * fx;
        out[o + k] = top + (bot - top) * fy;
      }
      out[o + 3] = 255;
    }
  }
  return out;
}

/**
 * Scanner clean-up, in place: the paper's own light level is measured all over the page (it falls
 * off under a shadow, turns yellow under a lamp) and every pixel is set against it, so the paper
 * comes out white and the print keeps its darkness relative to the paper round it. The result is gray.
 * A dark patch larger than a few cells (a solid figure) is not taken for paper: the paper level
 * never drops below 60% of the page's own.
 */
export function scanClean(px: Uint8ClampedArray, w: number, h: number): void {
  const n = w * h;
  const lum = new Uint8Array(n);
  for (let i = 0, j = 0; i < n; i++, j += 4) lum[i] = (px[j] * 299 + px[j + 1] * 587 + px[j + 2] * 114) / 1000;
  const cell = Math.max(8, Math.round(Math.max(w, h) / 80));
  const cw = Math.ceil(w / cell);
  const ch = Math.ceil(h / cell);
  const mx = new Float64Array(cw * ch);
  for (let cy = 0; cy < ch; cy++)
    for (let cx = 0; cx < cw; cx++) {
      let m = 0;
      for (let y = cy * cell; y < Math.min(h, (cy + 1) * cell); y++)
        for (let x = cx * cell; x < Math.min(w, (cx + 1) * cell); x++) if (lum[y * w + x] > m) m = lum[y * w + x];
      mx[cy * cw + cx] = m;
    }
  // the page's paper level: the bright cells
  const sorted = Array.from(mx).sort((p, q) => p - q);
  const paper = sorted[Math.floor(0.9 * (sorted.length - 1))] || 255;
  const floor = 0.6 * paper;
  // spread each cell's light over its neighbours (a dark word or two never makes a cell dark)
  const r = 2;
  const bg = new Float64Array(cw * ch);
  for (let cy = 0; cy < ch; cy++)
    for (let cx = 0; cx < cw; cx++) {
      let m = 0;
      for (let dy = -r; dy <= r; dy++)
        for (let dx = -r; dx <= r; dx++) {
          const yy = cy + dy;
          const xx = cx + dx;
          if (yy < 0 || xx < 0 || yy >= ch || xx >= cw) continue;
          if (mx[yy * cw + xx] > m) m = mx[yy * cw + xx];
        }
      bg[cy * cw + cx] = Math.max(floor, m);
    }
  for (let y = 0; y < h; y++) {
    const gy = Math.min(ch - 1, Math.max(0, (y + 0.5) / cell - 0.5));
    const y0 = Math.floor(gy);
    const y1 = Math.min(ch - 1, y0 + 1);
    const fy = gy - y0;
    for (let x = 0; x < w; x++) {
      const gx = Math.min(cw - 1, Math.max(0, (x + 0.5) / cell - 0.5));
      const x0 = Math.floor(gx);
      const x1 = Math.min(cw - 1, x0 + 1);
      const fx = gx - x0;
      const b0 = bg[y0 * cw + x0] + (bg[y0 * cw + x1] - bg[y0 * cw + x0]) * fx;
      const b1 = bg[y1 * cw + x0] + (bg[y1 * cw + x1] - bg[y1 * cw + x0]) * fx;
      const b = Math.max(1, b0 + (b1 - b0) * fy);
      let v = (255 * lum[y * w + x]) / b;
      if (v > 235) v = 255;
      const j = (y * w + x) * 4;
      px[j] = px[j + 1] = px[j + 2] = Math.min(255, v);
      px[j + 3] = 255;
    }
  }
}
