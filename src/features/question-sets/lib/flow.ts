/**
 * Column flow for printed papers: pieces go top to bottom, column by column, page by page.
 * Pure (no DOM): the question paper, its tests and later the practice PDF use the same rules.
 *
 * A unit (a question, or a stimulus with its questions) moves to the next column whole when it
 * fits there, otherwise it is split between its pieces. The last page is balanced, so its columns
 * end at about the same height, and the room left at the foot of a column is shared out between
 * the questions in it (a little each, never more than `maxExtra`), so a page does not end in a
 * block of empty paper.
 */
export interface FlowOptions {
  cols: number;
  /** y where questions start on page `p` (0-based) */
  top: (p: number) => number;
  /** lowest y a piece may reach */
  bottom: number;
  pieceGap: number;
  unitGap: number;
  /** most extra space added between two units when a column is stretched (0 = never stretch) */
  maxExtra?: number;
  /** balance the columns of the last page (default true) */
  balance?: boolean;
  /** a one-page paper is stretched to the foot of the page, not only to its longest column */
  stretchOnePage?: boolean;
}

export interface Spot {
  page: number;
  col: number;
  y: number;
}

export interface FlowResult {
  /** spot of every piece: spots[unit][piece] */
  spots: Spot[][];
  pages: number;
}

function greedy(units: number[][], o: FlowOptions, last?: { page: number; bottom: number }): FlowResult {
  const bottomOf = (p: number) => (last && p === last.page ? last.bottom : o.bottom);
  let page = 0;
  let col = 0;
  let pageTop = o.top(0);
  let y = pageTop;
  const advance = () => {
    col++;
    if (col >= o.cols) {
      col = 0;
      page++;
      pageTop = o.top(page);
    }
    y = pageTop;
  };
  const spots: Spot[][] = [];
  for (const unit of units) {
    const unitH = unit.reduce((t, h) => t + h + o.pieceGap, 0);
    if (y > pageTop && y + unitH > bottomOf(page) && unitH <= bottomOf(page) - pageTop) advance();
    const row: Spot[] = [];
    for (const h of unit) {
      if (y + h > bottomOf(page) && y > pageTop) advance();
      row.push({ page, col, y });
      y += h + o.pieceGap;
    }
    spots.push(row);
    y += o.unitGap;
  }
  return { spots, pages: page + 1 };
}

/** Number of pages the units take (no balancing): used while searching for the text size. */
export function countPages(units: number[][], o: FlowOptions): number {
  return greedy(units, o).pages;
}

export function flowColumns(units: number[][], o: FlowOptions): FlowResult {
  let res = greedy(units, o);
  const lastPage = res.pages - 1;
  if (o.balance !== false && o.cols > 1 && units.length) {
    // the lowest foot for the last page that still keeps the same number of pages
    let lo = o.top(lastPage);
    let hi = o.bottom;
    for (let i = 0; i < 14 && hi - lo > 2; i++) {
      const mid = (lo + hi) / 2;
      if (greedy(units, o, { page: lastPage, bottom: mid }).pages === res.pages) hi = mid;
      else lo = mid;
    }
    if (hi < o.bottom) res = greedy(units, o, { page: lastPage, bottom: hi });
  }
  const maxExtra = o.maxExtra ?? 0;
  if (maxExtra > 0) stretch(units, res, o, maxExtra);
  return res;
}

/** Share the room left at the foot of each column out between the units in it. */
function stretch(units: number[][], res: FlowResult, o: FlowOptions, maxExtra: number) {
  type Item = { u: number; i: number };
  const cols = new Map<string, Item[]>();
  res.spots.forEach((row, u) =>
    row.forEach((s, i) => {
      const k = `${s.page}:${s.col}`;
      if (!cols.has(k)) cols.set(k, []);
      cols.get(k)!.push({ u, i });
    }),
  );
  const endOf = (items: Item[]) => {
    const l = items[items.length - 1];
    return res.spots[l.u][l.i].y + units[l.u][l.i];
  };
  const lastPage = res.pages - 1;
  // on the last page every column is stretched to its longest column (one page: to the foot)
  let lastFoot = 0;
  for (const [k, items] of cols) if (Number(k.split(":")[0]) === lastPage) lastFoot = Math.max(lastFoot, endOf(items));
  if (res.pages === 1 && o.stretchOnePage) lastFoot = o.bottom;
  for (const [k, items] of cols) {
    const page = Number(k.split(":")[0]);
    const target = page === lastPage ? lastFoot : o.bottom;
    const room = target - endOf(items);
    // gaps between units inside this column
    const breaks: number[] = [];
    for (let n = 1; n < items.length; n++) if (items[n].u !== items[n - 1].u) breaks.push(n);
    if (room <= 0 || !breaks.length) continue;
    const extra = Math.min(maxExtra, room / breaks.length);
    let add = 0;
    let b = 0;
    for (let n = 0; n < items.length; n++) {
      if (b < breaks.length && breaks[b] === n) {
        add += extra;
        b++;
      }
      res.spots[items[n].u][items[n].i].y += add;
    }
  }
}

/**
 * One text size for the whole paper: the largest that nearly every question reaches. A question
 * too wide for its column at that size shrinks a little (at most a tenth) to fit; only a few
 * (at most 15 in 100) may need to shrink more. So the questions look alike, and one question
 * with a short line does not print bigger than the rest.
 */
export function commonScale(caps: number[], size: number): number {
  if (!caps.length) return size;
  const ks = [...caps].sort((a, b) => a - b);
  const allowed = Math.floor(ks.length * 0.15);
  for (let i = ks.length - 1; i >= 0; i--) {
    const t = ks[i];
    // pieces that would shrink by more than a tenth at size t
    let lo = 0;
    let hi = ks.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (ks[mid] < 0.9 * t) lo = mid + 1;
      else hi = mid;
    }
    if (lo <= allowed) return t;
  }
  return ks[0];
}
