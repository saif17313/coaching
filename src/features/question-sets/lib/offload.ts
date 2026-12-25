/**
 * Runs the heavy pixel work of question cutting in a Web Worker (qs.worker.ts) when the browser
 * has one, so the page does not freeze on a phone or tablet while a photo is read. Where there is
 * no worker (tests, an old browser, a worker that fails to start or errors), the same function
 * runs right here instead, so the result is always the same.
 */
import { detectQuestions, estimateSkew, type DetectResult, type Gray } from "./detect";
import { scanClean, warpRGBA, type Quad } from "./flatten";

type Pending = { resolve: (v: unknown) => void; reject: (e: unknown) => void };

let worker: Worker | null = null;
let broken = false;
let seq = 0;
const pending = new Map<number, Pending>();

function getWorker(): Worker | null {
  if (broken || typeof Worker === "undefined" || typeof window === "undefined") return null;
  if (worker) return worker;
  try {
    worker = new Worker(new URL("./qs.worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = (e: MessageEvent<{ id: number; ok: boolean; value?: unknown; error?: string }>) => {
      const p = pending.get(e.data.id);
      if (!p) return;
      pending.delete(e.data.id);
      if (e.data.ok) p.resolve(e.data.value);
      else p.reject(new Error(e.data.error));
    };
    worker.onerror = (e) => {
      // the worker could not load or crashed: everything waiting, and all later work, runs here
      e.preventDefault?.();
      broken = true;
      worker?.terminate();
      worker = null;
      const all = [...pending.values()];
      pending.clear();
      for (const p of all) p.reject(new Error("worker failed"));
    };
    return worker;
  } catch {
    broken = true;
    return null;
  }
}

function call<T>(msg: Record<string, unknown>, transfer: Transferable[], local: () => T): Promise<T> {
  const w = getWorker();
  if (!w) return Promise.resolve().then(local);
  const id = ++seq;
  return new Promise<T>((resolve, reject) => {
    pending.set(id, { resolve: resolve as (v: unknown) => void, reject });
    try {
      w.postMessage({ ...msg, id }, transfer);
    } catch (err) {
      pending.delete(id);
      reject(err);
    }
  }).catch(() => local());
}

/** Copy of a gray whose buffer can be handed to the worker (the caller keeps its own). */
const cloneGray = (g: Gray): Gray => ({ data: g.data.slice(), w: g.w, h: g.h });

/** The page's skew in degrees (estimateSkew), off the main thread where possible. */
export function skewOf(g: Gray): Promise<number> {
  const c = cloneGray(g);
  return call<number>({ op: "skew", g: c }, [c.data.buffer], () => estimateSkew(g));
}

/** Question blocks of a page (detectQuestions), off the main thread where possible. */
export function detectBlocks(g: Gray, expected: number | null): Promise<DetectResult> {
  const c = cloneGray(g);
  return call<DetectResult>({ op: "detect", g: c, expected }, [c.data.buffer], () => detectQuestions(g, expected));
}

/**
 * The page warped flat from its corners (null: as it is) to w×h and, with `scan`, cleaned to white
 * paper. Returns RGBA pixels; off the main thread where possible.
 */
export function flattenPixels(src: Uint8ClampedArray, sw: number, sh: number, quad: Quad | null, w: number, h: number, scan: boolean): Promise<Uint8ClampedArray> {
  const local = () => {
    const px = quad ? warpRGBA(src, sw, sh, quad, w, h) : new Uint8ClampedArray(src);
    if (scan) scanClean(px, w, h);
    return px;
  };
  const copy = new Uint8ClampedArray(src);
  return call<Uint8ClampedArray>({ op: "flatten", px: copy, sw, sh, quad, w, h, scan }, [copy.buffer], local);
}
