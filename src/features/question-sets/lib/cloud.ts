"use client";
/**
 * Moving questions between the paper maker and the bank in the database:
 * crops go to R2 as small WebP files, rows go through the bank's server actions.
 */
import { prepareImageUploadsAction, saveCutQuestionsAction } from "@/app/actions/question-bank";
import {
  ANSWER_LETTERS,
  MAX_IMAGES_PER_REQUEST,
  MAX_ITEMS_PER_SAVE,
  type BankCard,
  type ImageType,
  type SaveItemsInput,
  type StoredPart,
  type Taxonomy,
} from "@/lib/question-bank/model";
import { typedCqOf } from "@/lib/question-sets/cq";
import type { Answer, BankItem, Part } from "./types";

const PARALLEL = 6;

let webpOk: boolean | null = null;
async function canWebp(): Promise<boolean> {
  if (webpOk !== null) return webpOk;
  const c = document.createElement("canvas");
  c.width = c.height = 2;
  const b = await new Promise<Blob | null>((r) => c.toBlob(r, "image/webp", 0.9));
  webpOk = b?.type === "image/webp";
  return webpOk;
}

/** A crop's picture as a file to store: WebP where the browser can make it, PNG otherwise. */
async function partBlob(src: string): Promise<{ blob: Blob; type: ImageType }> {
  const img = await new Promise<HTMLImageElement>((res, rej) => {
    const i = new Image();
    i.onload = () => res(i);
    i.onerror = () => rej(new Error("ছবিটা পড়া গেল না।"));
    i.src = src;
  });
  const c = document.createElement("canvas");
  c.width = img.naturalWidth;
  c.height = img.naturalHeight;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(img, 0, 0);
  const type: ImageType = (await canWebp()) ? "image/webp" : "image/png";
  const blob = await new Promise<Blob | null>((r) => c.toBlob(r, type, 0.92));
  if (!blob) throw new Error("ছবিটা ছোট করা গেল না।");
  return { blob, type };
}

async function inBatches<T, R>(list: T[], size: number, fn: (x: T, i: number) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(list.length);
  let next = 0;
  const worker = async () => {
    while (next < list.length) {
      const i = next++;
      out[i] = await fn(list[i], i);
    }
  };
  await Promise.all(Array.from({ length: Math.min(size, list.length) }, worker));
  return out;
}

/**
 * Stores the pictures of these crops and returns them with their storage keys,
 * in the same order. A crop that is already stored keeps its key.
 */
export async function storeParts(parts: Part[], onProgress?: (done: number, total: number) => void): Promise<StoredPart[]> {
  const files = await inBatches(parts, PARALLEL, async (p) => ((p as { key?: string }).key ? null : await partBlob(p.src)));
  const toSend = files.map((f, i) => ({ f, i })).filter((x) => x.f) as { f: { blob: Blob; type: ImageType }; i: number }[];
  const keys = new Map<number, string>();
  parts.forEach((p, i) => {
    const k = (p as { key?: string }).key;
    if (k) keys.set(i, k);
  });
  let done = keys.size;
  onProgress?.(done, parts.length);
  for (let s = 0; s < toSend.length; s += MAX_IMAGES_PER_REQUEST) {
    const chunk = toSend.slice(s, s + MAX_IMAGES_PER_REQUEST);
    const res = await prepareImageUploadsAction(chunk.map((c) => c.f.type));
    if (!res.success) throw new Error(res.message);
    await inBatches(chunk, PARALLEL, async (c, j) => {
      const up = res.data.uploads[j];
      const put = await fetch(up.url, { method: "PUT", body: c.f.blob, headers: { "Content-Type": up.contentType } });
      if (!put.ok) throw new Error("ছবি আপলোড হয়নি। ইন্টারনেট দেখে আবার চেষ্টা করুন।");
      keys.set(c.i, up.key);
      onProgress?.(++done, parts.length);
    });
  }
  return parts.map((p, i) => ({
    key: keys.get(i)!,
    w: p.w,
    h: p.h,
    pageWidth: p.pageWidth,
    numberW: p.numberW || 0,
    lineTop: p.lineTop || 0,
    lineH: p.lineH || 0,
    opts: p.opts ?? null,
  }));
}

const letterToIndex = (a: Answer): number | null => {
  const i = (ANSWER_LETTERS as readonly string[]).indexOf(a);
  return i >= 0 ? i : null;
};

export interface CloudSaveMeta {
  sourceName: string;
  origin: "UPLOAD" | "IMPORT";
  pageCount: number | null;
  qtype: "MCQ" | "MCQ_MULTI" | "CQ";
  placement: SaveItemsInput["placement"];
  labels: SaveItemsInput["labels"];
}

/**
 * Saves paper-maker items to the bank: pictures first, then the rows, in
 * pieces of at most MAX_ITEMS_PER_SAVE items. Returns how many questions went in.
 */
export async function saveItemsToBank(
  items: BankItem[],
  meta: CloudSaveMeta,
  onProgress?: (text: string) => void
): Promise<{ questionCount: number; readyCount: number }> {
  const allParts: Part[] = [];
  for (const it of items) {
    allParts.push(...it.stimulus);
    for (const q of it.questions) allParts.push(...q.parts);
  }
  const stored = await storeParts(allParts, (d, t) => onProgress?.(`ছবি রাখছি ${d.toLocaleString("bn-BD")}/${t.toLocaleString("bn-BD")}...`));
  let n = 0;
  const take = (count: number) => stored.slice(n, (n += count));
  const payload = items.map((it) => ({
    kind: it.kind,
    stimulus: take(it.stimulus.length),
    questions: it.questions.map((q) => ({ parts: take(q.parts.length), answer: letterToIndex(q.answer), sourceNo: q.sourceNo || null })),
  }));
  onProgress?.("প্রশ্নগুলো ব্যাংকে তুলছি...");
  let questionCount = 0;
  let readyCount = 0;
  for (let s = 0; s < payload.length; s += MAX_ITEMS_PER_SAVE) {
    const res = await saveCutQuestionsAction({ ...meta, items: payload.slice(s, s + MAX_ITEMS_PER_SAVE) });
    if (!res.success) throw new Error(res.message);
    questionCount += res.data.questionCount;
    readyCount += res.data.readyCount;
  }
  return { questionCount, readyCount };
}

/** Names for a question's place in the bank, for the paper's heading. */
export function placementNames(t: Taxonomy | null, ids: { classId?: string | null; subjectId?: string | null; chapterId?: string | null }) {
  const find = (list: { id: string; name: string }[] | undefined, id?: string | null) => (id && list?.find((x) => x.id === id)?.name) || "";
  return { className: find(t?.classes, ids.classId), subject: find(t?.subjects, ids.subjectId), chapter: find(t?.chapters, ids.chapterId) };
}

/**
 * Bank cards in the shape the paper maker works with. Questions with no
 * picture can't be printed yet and are left out; their count comes back too.
 * With `cq`, creative questions come too (the set generator prints them in
 * their own section); a typed one with no picture is printed as text.
 */
export function cardsToItems(cards: BankCard[], t: Taxonomy | null, { cq = false }: { cq?: boolean } = {}): { items: BankItem[]; skipped: number } {
  let skipped = 0;
  const items: BankItem[] = [];
  for (const c of cards) {
    // a creative question stands alone: it becomes an item of its own
    const creative = cq ? c.questions.filter((q) => q.qtype === "CQ") : [];
    for (const q of creative) {
      const typed = q.parts.length ? null : typedCqOf(q);
      if (!q.parts.length && !typed) {
        skipped++;
        continue;
      }
      const names = placementNames(t, q);
      items.push({
        id: c.questions.length === 1 ? c.id : `${c.id}:${q.id}`,
        kind: "single",
        cq: true,
        stimulus: [],
        questions: [{ id: q.id, parts: q.parts, answer: "", sourceNo: q.sourceNo ?? 1, ...(typed ? { typed } : {}) }],
        source: c.sourceName,
        subject: names.subject,
        chapter: names.chapter,
        className: names.className,
        createdAt: Date.parse(q.createdAt) || 0,
      });
    }
    const rest = c.questions.filter((q) => q.qtype !== "CQ");
    if (!cq) skipped += c.questions.length - rest.length;
    if (!rest.length) continue;
    if (c.kind === "group" && !c.stimulus?.parts.length) {
      skipped += rest.length;
      continue;
    }
    const qs = rest.filter((q) => q.parts.length > 0);
    skipped += rest.length - qs.length;
    if (!qs.length) continue;
    const first = qs[0];
    const names = placementNames(t, first);
    items.push({
      id: c.id,
      kind: c.kind,
      stimulus: c.kind === "group" ? (c.stimulus?.parts ?? []) : [],
      questions: qs.map((q, i) => ({
        id: q.id,
        parts: q.parts,
        answer: (q.answer !== null ? ANSWER_LETTERS[q.answer] : "") as Answer,
        sourceNo: q.sourceNo ?? i + 1,
        explanation: q.explanation || undefined,
      })),
      source: c.sourceName,
      subject: names.subject,
      chapter: names.chapter,
      className: names.className,
      createdAt: Date.parse(first.createdAt) || 0,
    });
  }
  return { items, skipped };
}
