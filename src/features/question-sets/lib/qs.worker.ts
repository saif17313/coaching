/**
 * The heavy, pure pixel work of question cutting, run off the page's main thread so a phone or
 * tablet stays responsive while a page is read. Each message names an op; the answer carries the
 * same id. The functions are the very ones the main thread would run, so results are identical.
 */
import { detectQuestions, estimateSkew, type Gray } from "./detect";
import { scanClean, warpRGBA, type Quad } from "./flatten";

type Req =
  | { id: number; op: "skew"; g: Gray }
  | { id: number; op: "detect"; g: Gray; expected: number | null }
  | { id: number; op: "flatten"; px: Uint8ClampedArray; sw: number; sh: number; quad: Quad | null; w: number; h: number; scan: boolean };

// typed by hand: the project's types are the page's (dom), not a worker's
const ctx = self as unknown as {
  onmessage: ((e: MessageEvent<Req>) => void) | null;
  postMessage: (msg: unknown, transfer?: Transferable[]) => void;
};

ctx.onmessage = (e: MessageEvent<Req>) => {
  const m = e.data;
  try {
    if (m.op === "skew") ctx.postMessage({ id: m.id, ok: true, value: estimateSkew(m.g) });
    else if (m.op === "detect") ctx.postMessage({ id: m.id, ok: true, value: detectQuestions(m.g, m.expected) });
    else if (m.op === "flatten") {
      const px = m.quad ? warpRGBA(m.px, m.sw, m.sh, m.quad, m.w, m.h) : m.px;
      if (m.scan) scanClean(px, m.w, m.h);
      ctx.postMessage({ id: m.id, ok: true, value: px }, [px.buffer]);
    }
  } catch (err) {
    ctx.postMessage({ id: m.id, ok: false, error: String(err) });
  }
};
