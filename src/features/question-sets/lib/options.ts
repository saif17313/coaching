/**
 * Finds the four circled option markers (ক খ গ ঘ) inside a question crop and the
 * area of each option's text, so options can be shuffled per set.
 * Pure functions on a grayscale buffer (no DOM), so they can be tested in node.
 */

export interface GrayBuf {
  data: Uint8Array | Uint8ClampedArray;
  w: number;
  h: number;
}

export type Rect = [number, number, number, number]; // x0, y0, x1, y1 (exclusive)

export interface OptionLayout {
  arrangement: "row" | "col" | "grid" | "mixed";
  /** marker boxes in label order ক, খ, গ, ঘ */
  markers: Rect[];
  /** tight box around each option's text (excluding the marker) */
  content: Rect[];
  /** where an option's text may start (left edge) and the space up to the next marker / crop edge */
  slots: Rect[];
  /** how the markers were found: as ring shapes of their own, or by scanning for circles (weaker) */
  via?: "rings" | "scan";
}

interface Comp {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  n: number;
}

function binarize(g: GrayBuf, soft: boolean): Uint8Array {
  const { data, w, h } = g;
  const thr = soft ? 190 : 140;
  const b = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) b[i] = data[i] < thr ? 1 : 0;
  if (!soft) return b;
  // closing (3x3): joins thin, broken rings in light scans
  const d = new Uint8Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let v = 0;
      for (let dy = -1; dy <= 1 && !v; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const yy = y + dy;
          const xx = x + dx;
          if (yy >= 0 && yy < h && xx >= 0 && xx < w && b[yy * w + xx]) {
            v = 1;
            break;
          }
        }
      d[y * w + x] = v;
    }
  const e = new Uint8Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let v = 1;
      for (let dy = -1; dy <= 1 && v; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const yy = y + dy;
          const xx = x + dx;
          if (yy >= 0 && yy < h && xx >= 0 && xx < w && !d[yy * w + xx]) {
            v = 0;
            break;
          }
        }
      e[y * w + x] = v;
    }
  return e;
}

function label(b: Uint8Array, w: number, h: number): { lab: Int32Array; comps: Comp[] } {
  const lab = new Int32Array(w * h);
  const comps: Comp[] = [{ x0: 0, y0: 0, x1: 0, y1: 0, n: 0 }];
  const stack: number[] = [];
  for (let i = 0; i < w * h; i++) {
    if (!b[i] || lab[i]) continue;
    const id = comps.length;
    const c: Comp = { x0: w, y0: h, x1: 0, y1: 0, n: 0 };
    lab[i] = id;
    stack.push(i);
    while (stack.length) {
      const p = stack.pop()!;
      const x = p % w;
      const y = (p - x) / w;
      c.n++;
      if (x < c.x0) c.x0 = x;
      if (x + 1 > c.x1) c.x1 = x + 1;
      if (y < c.y0) c.y0 = y;
      if (y + 1 > c.y1) c.y1 = y + 1;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx;
          const yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
          const q = yy * w + xx;
          if (b[q] && !lab[q]) {
            lab[q] = id;
            stack.push(q);
          }
        }
    }
    comps.push(c);
  }
  return { lab, comps };
}

/** Circled-letter candidates: a near-round ring with a letter inside it. */
export function findRings(g: GrayBuf, pageW: number, soft = false): Rect[] {
  const { w, h } = g;
  const b = binarize(g, soft);
  const { lab, comps } = label(b, w, h);
  const lo = 0.005 * pageW;
  const hi = 0.03 * pageW;
  const out: Rect[] = [];
  for (let i = 1; i < comps.length; i++) {
    const c = comps[i];
    const cw = c.x1 - c.x0;
    const ch = c.y1 - c.y0;
    if (cw < lo || ch < lo || cw > hi || ch > hi) continue;
    const ar = cw / ch;
    if (ar < 0.75 || ar > 1.33) continue;
    const fill = c.n / (cw * ch);
    if (fill > 0.6) continue;
    // ring coverage: pixels near the bbox ellipse must go all the way round
    const bins = new Uint8Array(36);
    for (let y = c.y0; y < c.y1; y++)
      for (let x = c.x0; x < c.x1; x++) {
        if (lab[y * w + x] !== i) continue;
        const nx = (x + 0.5 - c.x0 - cw / 2) / (cw / 2);
        const ny = (y + 0.5 - c.y0 - ch / 2) / (ch / 2);
        const r = Math.sqrt(nx * nx + ny * ny);
        if (r > 0.72 && r < 1.15) {
          const a = Math.floor(((Math.atan2(ny, nx) * 180) / Math.PI + 180) / 10) % 36;
          bins[a] = 1;
        }
      }
    let cov = 0;
    for (let k = 0; k < 36; k++) cov += bins[k];
    if (cov / 36 < 0.89) continue;
    // a letter inside the ring (separate component) ...
    let inner = false;
    const seen = new Set<number>();
    for (let y = c.y0 + 1; y < c.y1 - 1 && !inner; y++)
      for (let x = c.x0 + 1; x < c.x1 - 1; x++) {
        const l = lab[y * w + x];
        if (!l || l === i || seen.has(l)) continue;
        seen.add(l);
        const o = comps[l];
        if (o.x0 > c.x0 && o.y0 > c.y0 && o.x1 < c.x1 && o.y1 < c.y1 && Math.max(o.x1 - o.x0, o.y1 - o.y0) >= 0.25 * Math.max(cw, ch)) {
          inner = true;
          break;
        }
      }
    // ... or a letter joined to the ring, leaving enclosed holes. The letter crosses the middle of the
    // ring; a bare round letter of the text ("o" of "log", "0", "O") has only paper there.
    if (!inner) {
      if (fill < 0.3) continue;
      if (holes(lab, w, c, i) < 2) continue;
      let mid = 0;
      for (let y = c.y0; y < c.y1; y++)
        for (let x = c.x0; x < c.x1; x++) {
          if (lab[y * w + x] !== i) continue;
          const nx = (x + 0.5 - c.x0 - cw / 2) / (cw / 2);
          const ny = (y + 0.5 - c.y0 - ch / 2) / (ch / 2);
          if (nx * nx + ny * ny < 0.45 * 0.45) mid++;
        }
      if (mid < 0.02 * cw * ch) continue;
    }
    out.push([c.x0, c.y0, c.x1, c.y1]);
  }
  return out;
}

function holes(lab: Int32Array, w: number, c: Comp, id: number): number {
  const cw = c.x1 - c.x0;
  const ch = c.y1 - c.y0;
  const seen = new Uint8Array(cw * ch);
  let count = 0;
  const stack: number[] = [];
  for (let s = 0; s < cw * ch; s++) {
    const sx = s % cw;
    const sy = (s - sx) / cw;
    if (seen[s] || lab[(c.y0 + sy) * w + c.x0 + sx] === id) continue;
    count++;
    seen[s] = 1;
    stack.push(s);
    while (stack.length) {
      const p = stack.pop()!;
      const x = p % cw;
      const y = (p - x) / cw;
      const nb = [
        [x + 1, y],
        [x - 1, y],
        [x, y + 1],
        [x, y - 1],
      ];
      for (const [xx, yy] of nb) {
        if (xx < 0 || yy < 0 || xx >= cw || yy >= ch) continue;
        const q = yy * cw + xx;
        if (seen[q] || lab[(c.y0 + yy) * w + c.x0 + xx] === id) continue;
        seen[q] = 1;
        stack.push(q);
      }
    }
  }
  return count; // includes the outside region
}

/**
 * Markers whose centres are this close (in marker heights) share a row. A marker printed beside a
 * tall option (a fraction, a root) sits a little lower than the one beside a plain number.
 */
export const ROW_TOL = 0.6;

const cyOf = (r: Rect) => (r[1] + r[3]) / 2;
const cxOf = (r: Rect) => (r[0] + r[2]) / 2;
const median = (a: number[]) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];

/** Choose 4 markers that sit in a row, a column, or a 2x2 grid. Returns them in reading order. */
export function pickGrid(cands: Rect[], mixed = false, g?: GrayBuf): { arrangement: OptionLayout["arrangement"]; order: Rect[] } | null {
  const c = [...cands].sort((a, b) => cyOf(b) - cyOf(a)).slice(0, 16);
  let best: { score: number; arrangement: OptionLayout["arrangement"]; order: Rect[] } | null = null;
  const n = c.length;
  for (let a = 0; a < n; a++)
    for (let b = a + 1; b < n; b++)
      for (let d = b + 1; d < n; d++)
        for (let e = d + 1; e < n; e++) {
          const combo = [c[a], c[b], c[d], c[e]];
          // widths are compared with widths and heights with heights: rings printed a bit tall (40x53 px)
          // are still four of a kind
          const ws = combo.map((r) => r[2] - r[0]);
          const hs = combo.map((r) => r[3] - r[1]);
          if (Math.max(...ws) / Math.min(...ws) > 1.35 || Math.max(...hs) / Math.min(...hs) > 1.35) continue;
          const h = median(combo.map((r) => r[3] - r[1]));
          const w = median(combo.map((r) => r[2] - r[0]));
          const cs = [...combo].sort((p, q) => cyOf(p) - cyOf(q));
          const cy = cs.map(cyOf);
          const cx = cs.map(cxOf);
          let arrangement: OptionLayout["arrangement"] | null = null;
          let order: Rect[] = [];
          if (Math.max(...cy) - Math.min(...cy) < ROW_TOL * h) {
            order = [...cs].sort((p, q) => p[0] - q[0]);
            if (order.every((r, i) => i === 0 || r[0] - order[i - 1][2] > w)) arrangement = "row";
          } else if (Math.max(...cx) - Math.min(...cx) < 0.4 * w && cy.every((v, i) => i === 0 || v - cy[i - 1] > 0.9 * h)) {
            arrangement = "col";
            order = cs;
          } else if (Math.abs(cy[0] - cy[1]) < ROW_TOL * h && Math.abs(cy[2] - cy[3]) < ROW_TOL * h && cy[2] - cy[1] > 0.9 * h) {
            const r1 = [cs[0], cs[1]].sort((p, q) => p[0] - q[0]);
            const r2 = [cs[2], cs[3]].sort((p, q) => p[0] - q[0]);
            if (Math.abs(r1[0][0] - r2[0][0]) < 0.5 * w && Math.abs(r1[1][0] - r2[1][0]) < 0.5 * w && r1[1][0] - r1[0][0] > 2 * w) {
              arrangement = "grid";
              order = [...r1, ...r2];
            }
          }
          if (!arrangement && mixed) {
            // rows of 2+1+1, 1+1+2, 1+2+1, 3+1 or 1+3, every row starting under the first
            const rows: Rect[][] = [];
            for (const r of cs) {
              const last = rows[rows.length - 1];
              if (last && Math.abs(cyOf(r) - cyOf(last[0])) < ROW_TOL * h) last.push(r);
              else rows.push([r]);
            }
            const left = Math.min(...combo.map((r) => r[0]));
            const ok =
              rows.length >= 2 &&
              rows.length <= 3 &&
              rows.every((row, i) => i === 0 || cyOf(row[0]) - cyOf(rows[i - 1][0]) > 0.9 * h) &&
              rows.every((row) => {
                row.sort((p, q) => p[0] - q[0]);
                return Math.abs(row[0][0] - left) < 0.5 * w && row.every((r, i) => i === 0 || r[0] - row[i - 1][2] > w);
              });
            if (ok) {
              arrangement = "mixed";
              order = rows.flat();
            }
          }
          if (!arrangement) continue;
          // markers that start their rows beat round letters inside the option texts (the Q of
          // "P − Q − R" sits in a grid just like the a b c d before it)
          // four rings of one size beat a mix of rings and letters that are only near that size
          const spread = Math.max(Math.max(...ws) / Math.min(...ws), Math.max(...hs) / Math.min(...hs)) - 1;
          const score = Math.max(...cy) - 3 * h * spread + (g && rowStartsClear(g, order) ? 1e6 : 0);
          if (!best || score > best.score) best = { score, arrangement, order };
        }
  return best && { arrangement: best.arrangement, order: best.order };
}

/** The first marker of every row has paper just to its left (no text runs into it). */
export function rowStartsClear(g: GrayBuf, order: Rect[]): boolean {
  const rows: Rect[][] = [];
  for (const r of [...order].sort((a, b) => cyOf(a) - cyOf(b))) {
    const last = rows[rows.length - 1];
    if (last && Math.abs(cyOf(r) - cyOf(last[0])) < ROW_TOL * (r[3] - r[1])) last.push(r);
    else rows.push([r]);
  }
  return rows.every((row) => {
    const m = row.reduce((a, b) => (b[0] < a[0] ? b : a));
    const w = m[2] - m[0];
    const h = m[3] - m[1];
    const x0 = Math.max(0, Math.round(m[0] - 2.5 * w));
    const y0 = Math.max(0, Math.round(m[1] + 0.2 * h));
    const y1 = Math.min(g.h, Math.round(m[3] - 0.2 * h));
    let n = 0;
    for (let y = y0; y < y1; y++) for (let x = x0; x < m[0] - 1; x++) if (g.data[y * g.w + x] < 140) n++;
    return n <= Math.max(3, 0.03 * w * h);
  });
}

/** Text area of each option: right of its marker, up to the next marker in the row (or the crop edge). */
export function optionAreas(g: GrayBuf, order: Rect[]): { slots: Rect[]; content: Rect[] } | null {
  const { data, w: W, h: H } = g;
  const ink = (x: number, y: number) => data[y * W + x] < 140;
  const slots: Rect[] = [];
  const content: Rect[] = [];
  const rowsCy = order.map(cyOf);
  for (const m of order) {
    const mw = m[2] - m[0];
    const mh = m[3] - m[1];
    const cy = cyOf(m);
    const right = order.filter((o) => Math.abs(cyOf(o) - cy) < ROW_TOL * mh && o[0] > m[0]);
    const x0 = Math.round(m[2] + 0.1 * mw);
    const x1 = right.length ? Math.round(Math.min(...right.map((o) => o[0])) - 0.25 * mw) : W;
    // the last option of a row may end right at the cut edge (short text like "1")
    if (x1 - x0 < (right.length ? mw : 0.3 * mw)) return null;
    const others = rowsCy.filter((v) => Math.abs(v - cy) > ROW_TOL * mh);
    const up = Math.min(1.7 * mh, ...others.filter((v) => v < cy).map((v) => (cy - v) / 2));
    const dn = Math.min(1.7 * mh, ...others.filter((v) => v > cy).map((v) => (v - cy) / 2));
    const rowInk = (y: number) => {
      for (let x = x0; x < x1; x++) if (ink(x, y)) return true;
      return false;
    };
    // grow up/down from the marker while there is ink (small blank gaps allowed, e.g. inside fractions)
    const tol = Math.max(2, Math.round(0.2 * mh));
    let top = Math.round(m[1] + 0.25 * mh);
    let bot = Math.round(m[3] - 0.25 * mh);
    const lim0 = Math.max(0, Math.ceil(cy - up));
    const lim1 = Math.min(H, Math.floor(cy + dn));
    // a line that also runs over the marker itself is the stem (or another line), not this option
    const overMarker = (y: number) => {
      if (y >= m[1] - 1 && y <= m[3]) return false;
      let n = 0;
      for (let x = m[0]; x < m[2]; x++) if (ink(x, y)) n++;
      return n >= Math.max(3, 0.15 * mw); // a stray dot does not count
    };
    // going up, the stem's low parts (subscripts, descenders) can touch the option's text;
    // on reaching the stem, go back to the last blank row before it
    let topAtGap: number | null = null;
    for (let y = top - 1, gap = 0; y >= lim0; y--) {
      if (overMarker(y)) {
        if (topAtGap != null) top = topAtGap;
        break;
      }
      if (rowInk(y)) {
        top = y;
        gap = 0;
      } else {
        if (gap === 0) topAtGap = top;
        if (++gap > tol) break;
      }
    }
    for (let y = bot, gap = 0; y < lim1; y++) {
      if (overMarker(y)) break;
      if (rowInk(y)) {
        bot = y + 1;
        gap = 0;
      } else if (++gap > tol) break;
    }
    const y0 = top;
    const y1 = bot;
    // the option's text: ink blobs in the slot, ignoring specks and anything after a wide blank gap
    const sw = x1 - x0;
    const sh = y1 - y0;
    if (sw <= 0 || sh <= 0) return null;
    const seen = new Uint8Array(sw * sh);
    const blobs: Rect[] = [];
    const dots: Rect[] = [];
    const stack: number[] = [];
    for (let yy = 0; yy < sh; yy++)
      for (let xx = 0; xx < sw; xx++) {
        const i0 = yy * sw + xx;
        if (seen[i0] || !ink(x0 + xx, y0 + yy)) continue;
        seen[i0] = 1;
        stack.push(i0);
        let bx0 = xx;
        let bx1 = xx + 1;
        let by0 = yy;
        let by1 = yy + 1;
        while (stack.length) {
          const q = stack.pop()!;
          const qx = q % sw;
          const qy = (q - qx) / sw;
          if (qx < bx0) bx0 = qx;
          if (qx + 1 > bx1) bx1 = qx + 1;
          if (qy < by0) by0 = qy;
          if (qy + 1 > by1) by1 = qy + 1;
          for (let dy = -1; dy <= 1; dy++)
            for (let dx = -1; dx <= 1; dx++) {
              const nx = qx + dx;
              const ny = qy + dy;
              if (nx < 0 || ny < 0 || nx >= sw || ny >= sh) continue;
              const k = ny * sw + nx;
              if (!seen[k] && ink(x0 + nx, y0 + ny)) {
                seen[k] = 1;
                stack.push(k);
              }
            }
        }
        if (Math.max(bx1 - bx0, by1 - by0) >= 0.22 * mh) blobs.push([x0 + bx0, y0 + by0, x0 + bx1, y0 + by1]);
        else dots.push([x0 + bx0, y0 + by0, x0 + bx1, y0 + by1]);
      }
    if (!blobs.length) return null; // an option with no text: not safe to move
    blobs.sort((a, b) => a[0] - b[0]);
    const cx0 = blobs[0][0];
    let cx1 = blobs[0][2];
    let cy0 = blobs[0][1];
    let cy1 = blobs[0][3];
    for (const bl of blobs.slice(1)) {
      if (bl[0] - cx1 > 2.5 * mh) break;
      cx1 = Math.max(cx1, bl[2]);
      cy0 = Math.min(cy0, bl[1]);
      cy1 = Math.max(cy1, bl[3]);
    }
    // dots that belong to the text (i-dots, decimal points) come along
    for (const d of dots)
      if (d[0] >= cx0 - 2 && d[2] <= cx1 + 2 && d[1] >= cy0 - 0.5 * mh && d[3] <= cy1 + 0.5 * mh) {
        cy0 = Math.min(cy0, d[1]);
        cy1 = Math.max(cy1, d[3]);
      }
    // a raised part just above the text (e.g. the 1 of an exponent 1/c) that the growth stopped short of
    {
      const wx0 = Math.max(0, Math.floor(cx0 - 2));
      // (it stays inside this option's slot: not the next marker, not the row above)
      const wx1 = Math.min(W, x1, Math.ceil(cx1 + 0.5 * mh));
      const wy0 = Math.max(0, Math.floor(cy0 - 1.2 * mh));
      const wy1 = cy0;
      const seen2 = new Set<number>();
      for (let y = Math.max(wy0, Math.floor(cy0 - 0.5 * mh)); y < wy1; y++)
        for (let x = wx0; x < wx1; x++) {
          const k0 = y * W + x;
          if (seen2.has(k0) || !ink(x, y)) continue;
          const st = [k0];
          seen2.add(k0);
          let bx0 = x;
          let bx1 = x + 1;
          let by0 = y;
          let by1 = y + 1;
          let out = false;
          while (st.length) {
            const q = st.pop()!;
            const qx = q % W;
            const qy = (q - qx) / W;
            bx0 = Math.min(bx0, qx);
            bx1 = Math.max(bx1, qx + 1);
            by0 = Math.min(by0, qy);
            by1 = Math.max(by1, qy + 1);
            for (let dy = -1; dy <= 1; dy++)
              for (let dx = -1; dx <= 1; dx++) {
                const nx = qx + dx;
                const ny = qy + dy;
                if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
                const k = ny * W + nx;
                if (seen2.has(k) || !ink(nx, ny)) continue;
                if (nx < wx0 || nx >= wx1 || ny < wy0 || ny >= cy1) {
                  out = true;
                  continue;
                }
                seen2.add(k);
                st.push(k);
              }
          }
          if (out || by1 > cy0 || by1 - by0 > 0.9 * mh || by0 < lim0) continue;
          let stem = false;
          for (let yy = Math.max(0, Math.floor(by0 - 0.25 * mh)); yy < by1 && !stem; yy++) if (overMarker(yy)) stem = true;
          if (stem) continue;
          cy0 = Math.min(cy0, by0);
          cx1 = Math.max(cx1, bx1);
        }
    }
    slots.push([x0, Math.min(y0, cy0), x1, y1]);
    content.push([cx0, cy0, cx1, cy1]);
  }
  // safety: option texts must not overlap each other or any marker
  const hit = (a: Rect, b: Rect) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
  for (let i = 0; i < 4; i++) {
    for (let j = i + 1; j < 4; j++) if (hit(content[i], content[j])) return null;
    for (const m of order) if (hit(content[i], m)) return null;
  }
  return { slots, content };
}

/** A marker starts an option: no ink just to its left (word letters that look round fail this). */
export function leftClear(g: GrayBuf, r: Rect): boolean {
  const w = r[2] - r[0];
  const h = r[3] - r[1];
  const x0 = Math.max(0, Math.round(r[0] - 0.2 * w));
  const y0 = Math.round(r[1] + 0.2 * h);
  const y1 = Math.round(r[3] - 0.2 * h);
  let n = 0;
  for (let y = y0; y < y1; y++) for (let x = x0; x < r[0] - 1; x++) if (g.data[y * g.w + x] < 140) n++;
  return n <= Math.max(2, 0.02 * w * h);
}

export function detectOptions(g: GrayBuf, pageW: number): OptionLayout | null {
  for (const soft of [false, true]) {
    const pick = pickGrid(findRings(g, pageW, soft).filter((r) => leftClear(g, r)), false, g);
    if (!pick) continue;
    const areas = optionAreas(g, pick.order);
    if (!areas) continue;
    return { arrangement: pick.arrangement, markers: pick.order, ...areas, via: "rings" };
  }
  // second pass: markers from both thresholds together (a bold ring is found by one, a faint one by
  // the other), mixed layouts (ক খ on one line, গ and ঘ below), and one marker the ring test missed
  // filled in where the other three say it must be, if a ring is there
  const hard = findRings(g, pageW, false);
  const all = [...hard];
  for (const r of findRings(g, pageW, true)) if (!all.some((o) => overlap(o, r))) all.push(r);
  const cands = all.filter((r) => leftClear(g, r));
  const tries: { arrangement: OptionLayout["arrangement"]; order: Rect[] }[] = [];
  const p0 = pickGrid(cands, true, g);
  if (p0) tries.push(p0);
  tries.push(...completeGrid(g, cands));
  for (const pick of tries) {
    const areas = optionAreas(g, pick.order);
    if (areas) return { arrangement: pick.arrangement, markers: pick.order, ...areas, via: "rings" };
  }
  // third pass: look for the circle shape itself. A ring broken where its print is thin, or one that
  // touches the text before it ("i ও ii(খ)"), is no clean component of its own, but it is still a
  // circle drawn all the way round with a letter inside. The size comes from the rings already
  // found, else from the usual marker sizes.
  const sizes: [number, number][] = [];
  const known = all.filter((r) => {
    const a = (r[2] - r[0]) / (r[3] - r[1]);
    return a >= 0.75 && a <= 1.33;
  });
  if (known.length) {
    // each size of ring found (a round letter of the text can be among them), the most common
    // first, and a little smaller: a box drawn round a ring can be a pixel or two bigger than the
    // ring itself (a speck on its edge)
    const kinds: { w: number; h: number; n: number }[] = [];
    for (const r of known) {
      const w = r[2] - r[0];
      const h = r[3] - r[1];
      const k = kinds.find((o) => Math.abs(o.w - w) <= 0.08 * o.w && Math.abs(o.h - h) <= 0.08 * o.h);
      if (k) k.n++;
      else kinds.push({ w, h, n: 1 });
    }
    kinds.sort((a, b) => b.n - a.n);
    for (const k of kinds.slice(0, 3)) for (const f of [1, 0.96, 0.92]) sizes.push([Math.round(k.w * f), Math.round(k.h * f)]);
  }
  else for (let d = 0.011 * pageW; d <= 0.021 * pageW; d *= 1.12) sizes.push([Math.round(d), Math.round(d)], [Math.round(d), Math.round(1.25 * d)]);
  for (const [w, h] of sizes) {
    // a round letter of the text ("ও" in "i ও ii") is smaller than an option ring
    if (Math.min(w, h) < 0.011 * pageW) continue;
    const found = scanRings(g, w, h);
    if (found.length < 4) continue;
    const merged = [...found];
    for (const r of cands) if (!merged.some((o) => overlap(o, r))) merged.push(r);
    for (const pick of [pickGrid(found, true, g), pickGrid(merged, true, g)]) {
      if (!pick) continue;
      const areas = optionAreas(g, pick.order);
      if (areas) return { arrangement: pick.arrangement, markers: pick.order, ...areas, via: "scan" };
    }
  }
  return null;
}

/** Every place where a ring of this size is drawn (see ringAt), strongest first, not overlapping. */
function scanRings(g: GrayBuf, w: number, h: number): Rect[] {
  const line = 160;
  if (w < 4 || h < 4 || w >= g.w || h >= g.h) return [];
  // dark-pixel integral image, for the ring's inside band
  const W1 = g.w + 1;
  const ii = new Int32Array(W1 * (g.h + 1));
  for (let y = 0; y < g.h; y++) {
    let row = 0;
    for (let x = 0; x < g.w; x++) {
      row += g.data[y * g.w + x] < 140 ? 1 : 0;
      ii[(y + 1) * W1 + x + 1] = ii[y * W1 + x + 1] + row;
    }
  }
  const darkIn = (x0: number, y0: number, x1: number, y1: number) => ii[y1 * W1 + x1] - ii[y0 * W1 + x1] - ii[y1 * W1 + x0] + ii[y0 * W1 + x0];
  const dirs: [number, number][] = [];
  for (let k = 0; k < 36; k++) dirs.push([Math.cos((k * Math.PI) / 18), Math.sin((k * Math.PI) / 18)]);
  const maxMiss = 2;
  const hits: [number, number, number][] = [];
  const step = Math.max(1, Math.round(Math.min(w, h) / 16));
  for (let y0 = 0; y0 + h <= g.h; y0 += step)
    for (let x0 = 0; x0 + w <= g.w; x0 += step) {
      const ix0 = Math.round(x0 + 0.15 * w);
      const iy0 = Math.round(y0 + 0.15 * h);
      const ix1 = Math.round(x0 + 0.85 * w);
      const iy1 = Math.round(y0 + 0.85 * h);
      const n = (ix1 - ix0) * (iy1 - iy0);
      const dark = darkIn(ix0, iy0, ix1, iy1);
      if (!n || dark / n > 0.6 || dark / n < 0.05) continue;
      const cx = x0 + w / 2;
      const cy = y0 + h / 2;
      let miss = 0;
      for (const [c, s] of dirs) {
        let on = false;
        for (let f = 0.8; f <= 1.05 && !on; f += 0.05) {
          const x = Math.round(cx + c * (w / 2) * f - 0.5);
          const y = Math.round(cy + s * (h / 2) * f - 0.5);
          if (g.data[y * g.w + x] < line) on = true;
        }
        if (!on && ++miss > maxMiss) break;
      }
      if (miss > maxMiss) continue;
      // a drawn ring has paper around it (on three sides at least, when text touches one side):
      // a dark banner or a word's tangle round a letter does not
      let clear = 0;
      for (const [c, s] of dirs) {
        const x = Math.round(cx + c * (w / 2) * 1.3 - 0.5);
        const y = Math.round(cy + s * (h / 2) * 1.3 - 0.5);
        if (x < 0 || y < 0 || x >= g.w || y >= g.h || g.data[y * g.w + x] >= line) clear++;
      }
      if (clear < 24) continue;
      // the letter inside a ring is no ring itself: nothing drawn all the way round it further out
      let inside = false;
      for (let f = 1.4; f <= 2.05 && !inside; f += 0.1) {
        let n = 0;
        for (const [c, s] of dirs) {
          const x = Math.round(cx + c * (w / 2) * f - 0.5);
          const y = Math.round(cy + s * (h / 2) * f - 0.5);
          if (x >= 0 && y >= 0 && x < g.w && y < g.h && g.data[y * g.w + x] < line) n++;
        }
        if (n >= 30) inside = true;
      }
      if (!inside) hits.push([x0, y0, 36 - miss]);
    }
  hits.sort((a, b) => b[2] - a[2]);
  const out: Rect[] = [];
  for (const [x, y] of hits) {
    const r: Rect = [x, y, x + w, y + h];
    if (!out.some((o) => overlap(o, r))) out.push(r);
  }
  return out;
}

const overlap = (a: Rect, b: Rect) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];

/** How well a ring of this box's size sits at (x0, y0): share of directions with ink on the circle. */
function ringAt(g: GrayBuf, x0: number, y0: number, w: number, h: number): number {
  const cx = x0 + w / 2;
  const cy = y0 + h / 2;
  const rx = w / 2;
  const ry = h / 2;
  let hit = 0;
  for (let k = 0; k < 36; k++) {
    const a = (k * Math.PI) / 18;
    let on = false;
    for (let s = 0.8; s <= 1.05 && !on; s += 0.05) {
      const x = Math.round(cx + Math.cos(a) * rx * s - 0.5);
      const y = Math.round(cy + Math.sin(a) * ry * s - 0.5);
      if (x >= 0 && y >= 0 && x < g.w && y < g.h && g.data[y * g.w + x] < 160) on = true;
    }
    if (on) hit++;
  }
  // a ring, not a blot: the band between ring and letter is mostly paper
  let dark = 0;
  let n = 0;
  for (let y = Math.round(y0 + 0.15 * h); y < y0 + 0.85 * h; y++)
    for (let x = Math.round(x0 + 0.15 * w); x < x0 + 0.85 * w; x++) {
      if (x < 0 || y < 0 || x >= g.w || y >= g.h) continue;
      n++;
      if (g.data[y * g.w + x] < 140) dark++;
    }
  if (!n || dark / n > 0.6 || dark / n < 0.05) return 0;
  return hit / 36;
}

/** Three markers that fit a row, a column or a 2x2 grid: find the fourth where the pattern puts it. */
function completeGrid(g: GrayBuf, cands: Rect[]): { arrangement: OptionLayout["arrangement"]; order: Rect[] }[] {
  const c = [...cands].sort((a, b) => cyOf(b) - cyOf(a)).slice(0, 10);
  const out: { arrangement: OptionLayout["arrangement"]; order: Rect[] }[] = [];
  const seen = new Set<string>();
  for (let a = 0; a < c.length; a++)
    for (let b = a + 1; b < c.length; b++)
      for (let d = b + 1; d < c.length; d++) {
        const tri = [c[a], c[b], c[d]];
        const ws = tri.map((r) => r[2] - r[0]);
        const hs = tri.map((r) => r[3] - r[1]);
        if (Math.max(...ws) / Math.min(...ws) > 1.35 || Math.max(...hs) / Math.min(...hs) > 1.35) continue;
        const w = median(tri.map((r) => r[2] - r[0]));
        const h = median(tri.map((r) => r[3] - r[1]));
        const guesses: [number, number][] = []; // top-left of the missing marker
        const byY = [...tri].sort((p, q) => cyOf(p) - cyOf(q));
        const byX = [...tri].sort((p, q) => p[0] - q[0]);
        const cys = byY.map(cyOf);
        const cxs = byY.map(cxOf);
        const y0 = median(tri.map((r) => r[1]));
        const x0 = median(tri.map((r) => r[0]));
        if (Math.max(...cys) - Math.min(...cys) < ROW_TOL * h) {
          // three in a row: the fourth at either end, or in a double gap
          const gx = [byX[1][0] - byX[0][0], byX[2][0] - byX[1][0]];
          const s = Math.min(...gx);
          if (s > 2 * w) {
            if (Math.max(...gx) < 1.4 * s) guesses.push([byX[0][0] - s, y0], [byX[2][0] + s, y0]);
            else if (Math.abs(Math.max(...gx) - 2 * s) < 0.4 * s) guesses.push([gx[0] > gx[1] ? byX[0][0] + s : byX[1][0] + s, y0]);
          }
        } else if (Math.max(...cxs) - Math.min(...cxs) < 0.4 * w) {
          const gy = [cys[1] - cys[0], cys[2] - cys[1]];
          const s = Math.min(...gy);
          if (s > 0.9 * h) {
            if (Math.max(...gy) < 1.4 * s) guesses.push([x0, byY[0][1] - s], [x0, byY[2][1] + s]);
            else if (Math.abs(Math.max(...gy) - 2 * s) < 0.4 * s) guesses.push([x0, gy[0] > gy[1] ? byY[0][1] + s : byY[1][1] + s]);
          }
        } else {
          // two in a row and one under (or over) one of them: the grid's fourth corner
          for (const [p, q, r] of [
            [0, 1, 2],
            [1, 2, 0],
          ]) {
            if (Math.abs(cys[p] - cys[q]) >= ROW_TOL * h || Math.abs(cys[r] - cys[p]) < 0.9 * h) continue;
            const pair = [byY[p], byY[q]].sort((m, n) => m[0] - n[0]);
            const lone = byY[r];
            if (pair[1][0] - pair[0][0] < 2 * w) continue;
            if (Math.abs(lone[0] - pair[0][0]) < 0.5 * w) guesses.push([pair[1][0], lone[1]]);
            else if (Math.abs(lone[0] - pair[1][0]) < 0.5 * w) guesses.push([pair[0][0], lone[1]]);
          }
        }
        for (const [gx, gy] of guesses) {
          let best = 0;
          let at: Rect | null = null;
          const rx = Math.round(0.35 * w);
          const ry = Math.round(0.35 * h);
          for (let dy = -ry; dy <= ry; dy++)
            for (let dx = -rx; dx <= rx; dx++) {
              const x = Math.round(gx + dx);
              const y = Math.round(gy + dy);
              if (x < 0 || y < 0 || x + w > g.w || y + h > g.h) continue;
              const s = ringAt(g, x, y, w, h);
              if (s > best) {
                best = s;
                at = [x, y, x + w, y + h];
              }
            }
          if (!at || best < 0.85 || !leftClear(g, at) || tri.some((r) => overlap(r, at!))) continue;
          const pick = pickGrid([...tri, at], true);
          if (!pick) continue;
          const key = pick.order.map((r) => r.join(",")).join("|");
          if (seen.has(key)) continue;
          seen.add(key);
          out.push(pick);
        }
      }
  return out;
}

/** Normalised cross-correlation search for a template inside a region. */
export function matchTemplate(g: GrayBuf, t: GrayBuf, region: Rect): { x: number; y: number; score: number } {
  const { data, w: W } = g;
  let tm = 0;
  for (let i = 0; i < t.w * t.h; i++) tm += t.data[i];
  tm /= t.w * t.h;
  let tv = 0;
  for (let i = 0; i < t.w * t.h; i++) tv += (t.data[i] - tm) ** 2;
  let best = { x: 0, y: 0, score: -1 };
  const at = (x: number, y: number) => {
      let s = 0;
      let s2 = 0;
      let st = 0;
      for (let j = 0; j < t.h; j++) {
        const row = (y + j) * W + x;
        for (let i = 0; i < t.w; i++) {
          const v = data[row + i];
          s += v;
          s2 += v * v;
          st += v * (t.data[j * t.w + i] - tm);
        }
      }
      const n = t.w * t.h;
      const varI = s2 - (s * s) / n;
      if (varI <= 1e-6 || tv <= 1e-6) return;
      const score = st / Math.sqrt(varI * tv);
      if (score > best.score) best = { x, y, score };
  };
  // coarse pass on every 2nd pixel, then refine around the best spot
  for (let y = region[1]; y + t.h <= region[3]; y += 2) for (let x = region[0]; x + t.w <= region[2]; x += 2) at(x, y);
  const b0 = { ...best };
  for (let y = Math.max(region[1], b0.y - 1); y <= b0.y + 1 && y + t.h <= region[3]; y++)
    for (let x = Math.max(region[0], b0.x - 1); x <= b0.x + 1 && x + t.w <= region[2]; x++) at(x, y);
  return best;
}

export function subGray(g: GrayBuf, r: Rect): GrayBuf {
  const w = r[2] - r[0];
  const h = r[3] - r[1];
  const d = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) d[y * w + x] = g.data[(r[1] + y) * g.w + r[0] + x];
  return { data: d, w, h };
}

/** Second chance for a question whose markers were not found: look for the page's own ক খ গ ঘ glyphs. */
export function detectWithTemplates(g: GrayBuf, templates: GrayBuf[] | GrayBuf[][]): OptionLayout | null {
  if (templates.length !== 4) return null;
  // options live in the lower part of a question: search the bottom 70%
  const region: Rect = [0, Math.floor(g.h * 0.3), g.w, g.h];
  const found: Rect[] = [];
  const masked: GrayBuf = { data: new Uint8Array(g.data), w: g.w, h: g.h };
  for (const tt of templates) {
    // several samples of each letter: the best match wins (faint prints match some better than others)
    const list = (Array.isArray(tt) ? tt : [tt]).filter((t) => t.w <= g.w && t.h <= g.h);
    if (!list.length) return null;
    let m = { x: 0, y: 0, score: -1 };
    let t = list[0];
    for (const c of list) {
      const r = matchTemplate(masked, c, region);
      if (r.score > m.score) {
        m = r;
        t = c;
      }
    }
    // the four must still fall into a clean row/grid in ক-খ-গ-ঘ order, which keeps a lower bar safe
    if (m.score < 0.6) return null;
    const r: Rect = [m.x, m.y, m.x + t.w, m.y + t.h];
    if (!leftClear(g, r)) return null;
    found.push(r);
    for (let y = r[1]; y < r[3]; y++) for (let x = r[0]; x < r[2]; x++) masked.data[y * g.w + x] = 255;
  }
  const pick = pickGrid(found);
  if (!pick) return null;
  // reading order must match the labels we searched for
  const same = pick.order.every((r, i) => r === found[i]);
  if (!same) return null;
  const areas = optionAreas(g, pick.order);
  if (!areas) return null;
  return { arrangement: pick.arrangement, markers: pick.order, ...areas };
}
