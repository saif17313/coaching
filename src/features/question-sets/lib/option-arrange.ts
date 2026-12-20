/**
 * Where the ক খ গ ঘ options of a cut question go on the printed paper. Pure geometry (no DOM),
 * so the layout, its tests and later PDFs (practice sheets) share the same rules.
 *
 * A question can be printed with its options as on the source sheet, or re-laid 4, 2 or 1 per row:
 * in a wide column four short options fit on one line (one row less), in a narrow column one per
 * line lets the question print bigger. Blank paper right of and below the print is cut off, so the
 * size a question gets is set by its print, not by the width of the column it was cut from.
 */
import { ROW_TOL, type OptionLayout, type Rect } from "./options";

/** options per row; 0 = as printed on the source sheet */
export type OptionCols = 0 | 1 | 2 | 4;

/** Where print is in a cut image (image px; -1 = none there). */
export interface Ink {
  /** right edge of the print in the whole image */
  right: number;
  /** last row with print */
  bottom: number;
  /** right edge of the print above the option block / below it (images with options only) */
  topRight: number;
  botRight: number;
  /** right edge of the print in the rows of the option block */
  blockRight: number;
}

export interface Move {
  from: Rect;
  x: number;
  y: number;
}

/** A question image with its options re-laid. */
export interface Arranged {
  cols: OptionCols;
  /** as printed and not shuffled: the image is drawn as it was (only trimmed) */
  same: boolean;
  w: number;
  h: number;
  /** the print above the options is kept as it is; rows below the block move down by `delta` */
  blockTop: number;
  blockBot: number;
  /** blank (or number) area left of the markers inside the block, kept as it is */
  left: number;
  delta: number;
  /** marker j (label ক খ গ ঘ in reading order) and the option text shown at position j */
  markers: Move[];
  texts: Move[];
  /** marker j's box in the new image */
  marks: Rect[];
}

const PAD = 6;
const cyOf = (r: Rect) => (r[1] + r[3]) / 2;

/** rows and columns of the four markers as printed (reading order) */
export function printedGrid(o: OptionLayout): { rowOf: number[]; colOf: number[]; rows: number; cols: number; uniform: OptionCols } {
  const M4 = o.markers;
  const rowOf: number[] = [];
  const colOf: number[] = [];
  let row = 0;
  let col = 0;
  M4.forEach((m, j) => {
    if (j > 0) {
      const h = m[3] - m[1];
      if (Math.abs(cyOf(m) - cyOf(M4[j - 1])) < ROW_TOL * h) col++;
      else {
        row++;
        col = 0;
      }
    }
    rowOf.push(row);
    colOf.push(col);
  });
  const cols = Math.max(...colOf) + 1;
  const perRow = Array.from({ length: row + 1 }, (_, r) => colOf.filter((_, j) => rowOf[j] === r).length);
  const uniform = (perRow.every((n) => n === cols) && (cols === 1 || cols === 2 || cols === 4) ? cols : 0) as OptionCols;
  return { rowOf, colOf, rows: row + 1, cols, uniform };
}

/**
 * Lay the options of a cut question out again.
 * `perm[j]` = the option (as printed) shown at position j; markers keep their reading order.
 * `cols` = 0 keeps the printed rows and columns (only the texts move, as when shuffling).
 */
export function arrangeOptions(part: { w: number; h: number; opts: OptionLayout }, perm: number[], cols: OptionCols, ink: Ink): Arranged {
  const o = part.opts;
  const M4 = o.markers;
  const all = [0, 1, 2, 3];
  const printed = printedGrid(o);
  const keep = cols === 0 || cols === printed.uniform;
  const rowOf = keep ? printed.rowOf : all.map((j) => Math.floor(j / cols));
  const colOf = keep ? printed.colOf : all.map((j) => j % cols);
  const nRows = Math.max(...rowOf) + 1;
  const nCols = Math.max(...colOf) + 1;
  const mw = Math.max(...M4.map((m) => m[2] - m[0]));
  const gap = Math.round(mw * 0.9);
  const off = (j: number) => o.slots[j][0] - M4[j][0]; // marker left -> text start
  const cw = (src: number) => o.content[src][2] - o.content[src][0];
  const left = Math.min(...M4.map((m) => m[0]));
  const colX: number[] = [];
  if (keep) {
    // as printed: columns stay where they were unless a longer text now needs more room
    for (let k = 0; k < nCols; k++) {
      const at = all.filter((j) => colOf[j] === k);
      let x = Math.min(...at.map((j) => M4[j][0]));
      if (k > 0) {
        x = Math.max(...at.map((j) => M4[j][0]));
        for (const j of all.filter((jj) => colOf[jj] === k - 1)) x = Math.max(x, colX[k - 1] + off(j) + cw(perm[j]) + gap);
      }
      colX.push(Math.round(x));
    }
  } else {
    // re-laid: equal cells, as wide as the longest option, so the options line up
    const cell = Math.max(...all.map((j) => off(j) + cw(perm[j]))) + gap;
    for (let k = 0; k < nCols; k++) colX.push(Math.round(left + k * cell));
  }
  // rows are stacked from the top of the option block, each as tall as the options it now holds
  const blockTop = Math.min(...all.map((j) => Math.min(M4[j][1], o.content[j][1])));
  const blockBot = Math.max(...all.map((j) => Math.max(M4[j][3], o.content[j][3])));
  const mhs = M4.map((m) => m[3] - m[1]);
  const rowGap = Math.max(4, Math.round(0.25 * Math.max(...mhs)));
  const centers: number[] = [];
  let cur = blockTop;
  for (let r = 0; r < nRows; r++) {
    const js = all.filter((j) => rowOf[j] === r);
    const above = Math.max(...js.map((j) => Math.max(mhs[j] / 2, cyOf(M4[perm[j]]) - o.content[perm[j]][1])));
    const below = Math.max(...js.map((j) => Math.max(mhs[j] / 2, o.content[perm[j]][3] - cyOf(M4[perm[j]]))));
    centers.push(Math.round(cur + above));
    cur = Math.round(cur + above + below + rowGap);
  }
  const newBot = cur - rowGap;
  const delta = newBot - blockBot;
  const markers: Move[] = [];
  const texts: Move[] = [];
  const marks: Rect[] = [];
  let right = Math.max(left, ink.topRight + 1, ink.botRight + 1);
  all.forEach((j) => {
    const src = perm[j];
    const cs = o.content[src];
    const cy = centers[rowOf[j]];
    const m = M4[j];
    const mx = colX[colOf[j]];
    const my = Math.round(cy - mhs[j] / 2);
    const tx = mx + off(j) + (cs[0] - o.slots[src][0]);
    const ty = Math.round(cy - (cyOf(M4[src]) - cs[1]));
    markers.push({ from: m, x: mx, y: my });
    texts.push({ from: cs, x: tx, y: ty });
    marks.push([mx, my, mx + (m[2] - m[0]), my + (m[3] - m[1])]);
    right = Math.max(right, mx + (m[2] - m[0]), tx + (cs[2] - cs[0]));
  });
  const same = keep && cols === 0 && perm.every((p, j) => p === j);
  if (same) right = Math.max(right, ink.right + 1);
  const w = Math.max(1, Math.ceil(right + PAD));
  const lastRow = same ? Math.max(ink.bottom + 1, blockBot) : ink.bottom > blockBot ? ink.bottom + 1 + delta : newBot;
  const h = Math.max(1, Math.min(part.h + delta, Math.ceil(lastRow + PAD)));
  if (same) {
    // drawn as it was: markers stay where they were printed
    const sh = Math.max(1, Math.min(part.h, Math.ceil(lastRow + PAD)));
    return { cols: 0, same, w: Math.min(part.w, w), h: sh, blockTop, blockBot, left, delta: 0, markers: [], texts: [], marks: M4.map((m) => [...m] as Rect) };
  }
  return { cols, same, w, h, blockTop, blockBot, left, delta, markers, texts, marks };
}

/**
 * The ways worth trying for one question: as printed, then 4, 2 and 1 per row (a layout that is
 * the same as the printed one is left out).
 */
export function optionChoices(part: { w: number; h: number; opts: OptionLayout }, perm: number[], ink: Ink): Arranged[] {
  const printed = printedGrid(part.opts);
  const out = [arrangeOptions(part, perm, 0, ink)];
  // print beside the options that is not an option (a picture next to them) stays where it was
  const optRight = Math.max(...part.opts.markers.map((m) => m[2]), ...part.opts.content.map((c) => c[2]));
  if (ink.blockRight > optRight + 24) return out;
  for (const c of [4, 2, 1] as const) if (c !== printed.uniform) out.push(arrangeOptions(part, perm, c, ink));
  return out;
}

/** A cut image with no options: only the blank paper right of and below the print is dropped. */
export function trimmed(part: { w: number; h: number }, ink: Ink): { w: number; h: number } {
  return {
    w: ink.right < 0 ? part.w : Math.min(part.w, Math.ceil(ink.right + 1 + PAD)),
    h: ink.bottom < 0 ? part.h : Math.min(part.h, Math.ceil(ink.bottom + 1 + PAD)),
  };
}

/** Where print is in a gray image (0 = black, 255 = paper). */
export function inkOf(gray: Uint8Array | Uint8ClampedArray, w: number, h: number, opts: OptionLayout | null | undefined, stride = 1): Ink {
  const DARK = 215;
  let right = -1;
  let bottom = -1;
  let topRight = -1;
  let botRight = -1;
  let blockRight = -1;
  let blockTop = h;
  let blockBot = -1;
  if (opts) {
    for (let j = 0; j < 4; j++) {
      blockTop = Math.min(blockTop, opts.markers[j][1], opts.content[j][1]);
      blockBot = Math.max(blockBot, opts.markers[j][3], opts.content[j][3]);
    }
  }
  for (let y = 0; y < h; y++) {
    const row = y * w;
    let r = -1;
    for (let x = w - 1; x >= 0; x--)
      if (gray[(row + x) * stride] < DARK) {
        r = x;
        break;
      }
    if (r < 0) continue;
    bottom = y;
    right = Math.max(right, r);
    if (opts && y < blockTop) topRight = Math.max(topRight, r);
    if (opts && y >= blockBot) botRight = Math.max(botRight, r);
    if (opts && y >= blockTop && y < blockBot) blockRight = Math.max(blockRight, r);
  }
  return { right, bottom, topRight, botRight, blockRight };
}
