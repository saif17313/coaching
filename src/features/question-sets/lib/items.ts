"use client";
import { findOptions, stackParts } from "./crop";
import { cropBox, grayToDataURL, newId, orderBoxes, type Cropped } from "./image";
import { detectWithTemplates, subGray, type GrayBuf } from "./options";
import type { BankItem, PageDoc, Part, QuestionEntry } from "./types";

export interface Draft {
  items: BankItem[];
  questionCount: number;
  warnings: string[];
}

/**
 * Turn the edited boxes of all pages into question items (crops made here). With `cq` each question
 * is a creative question: one picture of stem and ক–ঘ, no options or answer to find.
 */
export async function buildDraft(
  pages: PageDoc[],
  meta: { source: string; subject: string; chapter: string; className: string },
  { cq = false }: { cq?: boolean } = {},
): Promise<Draft> {
  const items: BankItem[] = [];
  const warnings: string[] = [];
  let pendingGroup: { item: BankItem; need: number } | null = null;
  let lastQuestion: QuestionEntry | null = null;
  let lastStimulus: Part[] | null = null;
  let qNo = 0;
  // CQ: a picture printed before a number, waiting for that question
  let nextPictures: Part[] = [];
  const pendingPics = new Map<QuestionEntry, Part[]>();
  const now = Date.now();
  const grays = new Map<Part, GrayBuf>();
  const cuts = new Map<Part, Cropped>();
  const crop = (page: PageDoc, b: Parameters<typeof cropBox>[1], erase: boolean, opts: boolean): Part => {
    const cut = cropBox(page, b, erase, opts);
    const { gray, clean, raw, ...part } = cut;
    void clean;
    void raw;
    if (gray) grays.set(part, gray);
    cuts.set(part, cut);
    return part;
  };
  // a question (or stimulus) cut from two columns or pages becomes one picture: its options can
  // then be found and shuffled even when ক খ and গ ঘ were printed apart
  const joinParts = (parts: Part[], findOpts: boolean): Part[] => {
    if (parts.length < 2 || parts.some((p) => !cuts.has(p))) return parts;
    const first = parts[0];
    const st = stackParts(
      parts.map((p) => cuts.get(p)!),
      first.numberW,
      first.pageWidth,
    );
    const f = findOpts ? findOptions(st.clean, st.raw, first.pageWidth) : { opts: null as Part["opts"], gray: undefined };
    // joined, the options went unseen where one part alone showed them: keep the parts as they were
    if (findOpts && !f.opts && parts.some((p) => p.opts)) return parts;
    const part: Part = { ...first, src: grayToDataURL(st.clean), w: st.clean.w, h: st.clean.h, opts: f.opts };
    if (f.gray) grays.set(part, f.gray);
    return [part];
  };
  let n = 0;
  const mk = (kind: "single" | "group"): BankItem => ({
    id: newId("item"),
    kind,
    stimulus: [],
    questions: [],
    source: meta.source,
    subject: meta.subject,
    chapter: meta.chapter,
    className: meta.className,
    createdAt: now + items.length,
  });
  for (const page of pages) {
    for (const b of orderBoxes(page)) {
      if (++n % 4 === 0) await new Promise((r) => setTimeout(r, 0));
      if (cq && b.type === "continuation" && b.cqNext) {
        nextPictures.push(crop(page, b, false, false));
      } else if (b.type === "stimulus" && !cq) {
        if (pendingGroup && pendingGroup.item.questions.length === 0) warnings.push("একটা উদ্দীপকের পরে কোনো প্রশ্ন নেই।");
        const item = mk("group");
        item.stimulus.push(crop(page, b, false, false));
        items.push(item);
        pendingGroup = { item, need: Math.max(1, b.groupSize || 2) };
        lastStimulus = item.stimulus;
        lastQuestion = null;
      } else if (b.type === "continuation") {
        if (lastQuestion) lastQuestion.parts.push(crop(page, b, false, !cq));
        else if (lastStimulus) lastStimulus.push(crop(page, b, false, false));
        else warnings.push("একটা \"আগের অংশ\" বক্সের আগে কোনো প্রশ্ন নেই, সেটা বাদ গেছে।");
      } else {
        qNo++;
        const q: QuestionEntry = { id: newId("q"), parts: [crop(page, b, true, !cq)], answer: cq ? "" : (b.answer ?? ""), sourceNo: qNo };
        if (nextPictures.length) {
          // the picture waits for the next number; the stem ("চিত্রে...") is in this question's own part
          pendingPics.set(q, nextPictures);
          nextPictures = [];
        }
        if (pendingGroup && pendingGroup.item.questions.length < pendingGroup.need) {
          pendingGroup.item.questions.push(q);
          if (pendingGroup.item.questions.length >= pendingGroup.need) pendingGroup = null;
        } else {
          pendingGroup = null;
          const item = mk("single");
          item.questions.push(q);
          items.push(item);
        }
        lastQuestion = q;
        lastStimulus = null;
      }
    }
  }
  if (nextPictures.length) {
    if (lastQuestion) {
      lastQuestion.parts.push(...nextPictures);
      warnings.push("শেষের একটা চিত্রের পরে কোনো প্রশ্ন নেই, সেটা শেষ প্রশ্নের সাথে বসানো হয়েছে।");
    } else warnings.push("একটা চিত্রের সাথে কোনো প্রশ্ন নেই, সেটা বাদ গেছে।");
  }
  // the moved picture goes after the question's own text (it was printed before the number)
  for (const [q, pics] of pendingPics) q.parts.push(...pics);
  for (const it of items) {
    it.stimulus = joinParts(it.stimulus, false);
    for (const q of it.questions) q.parts = joinParts(q.parts, !cq);
    await new Promise((r) => setTimeout(r, 0));
  }
  // second chance for questions whose ক খ গ ঘ were not found: match the markers found elsewhere on the sheet
  const allQ = items.flatMap((it) => it.questions);
  if (cq) return { items: items.filter((it) => it.questions.length > 0), questionCount: qNo, warnings };
  const tpl: GrayBuf[][] = [[], [], [], []];
  for (const q of allQ)
    for (const p of q.parts)
      if (p.opts && grays.has(p) && tpl[0].length < 6) p.opts.markers.forEach((m, i) => tpl[i].push(subGray(grays.get(p)!, m)));
  if (tpl.every((t) => t.length)) {
    const templates = tpl;
    for (const q of allQ) {
      if (q.parts.some((p) => p.opts)) continue;
      for (let i = q.parts.length - 1; i >= 0; i--) {
        const g = grays.get(q.parts[i]);
        if (!g) continue;
        await new Promise((r) => setTimeout(r, 0));
        const o = detectWithTemplates(g, templates);
        if (o) {
          q.parts[i].opts = o;
          break;
        }
      }
    }
  }
  const noOpts = allQ.filter((q) => !q.parts.some((p) => p.opts)).map((q) => q.sourceNo);
  if (noOpts.length) warnings.push(`${noOpts.map((v) => v.toLocaleString("bn-BD")).join(", ")} নং প্রশ্নের ক-খ-গ-ঘ খুঁজে পাওয়া যায়নি, এগুলোর অপশন এলোমেলো হবে না (প্রশ্নের জায়গা ঠিকই বদলাবে)।`);
  const empty = items.filter((it) => it.questions.length === 0);
  if (empty.length) warnings.push(`${empty.length}টা উদ্দীপকের সাথে কোনো প্রশ্ন জোড়া যায়নি, সেগুলো বাদ গেছে।`);
  return { items: items.filter((it) => it.questions.length > 0), questionCount: qNo, warnings };
}
