/**
 * Papers with solutions ("উত্তর: d" and "সমাধান: ..." after each question's options). The PDF's
 * own text says where each answer line is; from there to the next question is solution, which
 * never goes into the bank. The answer letter becomes the question's answer.
 * Pure: no DOM, so it runs in tests.
 */
import type { Answer, Box } from "./types";

/** A run of text from the PDF, in page pixels (top-left corner, width, height). */
export interface TextItem {
  str: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Where an "উত্তর:" line starts, and the answer it gives ("" when no letter could be read). */
export interface AnswerMark {
  x: number;
  y: number;
  h: number;
  answer: Answer;
}

const norm = (s: string) => s.normalize("NFC").replace(/[​-‍﻿]/g, "").trim();

const LETTER: Record<string, Answer> = { a: "ক", b: "খ", c: "গ", d: "ঘ", ক: "ক", খ: "খ", গ: "গ", ঘ: "ঘ" };

// "উত্তর: d", "উত্তরঃ (খ)", "Ans: c", "উত্তর খ"; never "উত্তর দাও" or "উত্তর কত?"
const ANSWER_RE = /^(?:সঠিক\s*)?(?:উত্তর|ans(?:wer)?)\s*(?:[:ঃ\-–]\s*\(?\s*([a-dA-Dকখগঘ])?(?![a-zA-Z\u0980-\u09ff])|\(?([a-dA-Dকখগঘ])\)?(?=\s|$))/i;

/**
 * Answer lines of a page. A line counts only where "উত্তর" starts it (nothing printed just left of
 * it in the same column): "সঠিক উত্তর হলো..." inside a solution is not one.
 */
export function answerMarks(items: TextItem[]): AnswerMark[] {
  const its = items.map((t) => ({ ...t, str: norm(t.str) })).filter((t) => t.str && t.h > 0);
  const out: AnswerMark[] = [];
  for (const t of its) {
    if (!/^(?:সঠিক\s*)?(?:উত্তর|ans)/i.test(t.str)) continue;
    const cy = t.y + t.h / 2;
    const sameLine = its.filter((o) => o !== t && Math.abs(o.y + o.h / 2 - cy) < 0.5 * t.h);
    // printed just before it on the line: it is inside a sentence
    if (sameLine.some((o) => o.x < t.x && o.x + o.w > t.x - 0.4 * t.h)) continue;
    // the words right after it on the line, while they follow closely
    let text = t.str;
    let end = t.x + t.w;
    for (const o of sameLine.filter((o) => o.x >= t.x + t.w - 1).sort((a, b) => a.x - b.x)) {
      if (o.x - end > 1.5 * t.h) break;
      text += " " + o.str;
      end = o.x + o.w;
    }
    const m = ANSWER_RE.exec(text);
    if (!m) continue;
    const l = m[1] ?? m[2];
    out.push({ x: t.x, y: t.y, h: t.h, answer: l ? LETTER[l.toLowerCase()] ?? "" : "" });
  }
  return out.sort((a, b) => a.y - b.y || a.x - b.x);
}

// a real stimulus in a solution paper ("নিচের উদ্দীপকটি পড়ে ৫ ও ৬ নং প্রশ্নের উত্তর দাও")
const STIMULUS_RE = /নিচের|নীচের|উপরের|উদ্দীপক|অনুচ্ছেদ|আলোকে|লক্ষ্য কর|তথ্যের/;

export interface SolutionPage {
  /** the page's boxes in reading order (the same objects as the page's own list) */
  ordered: Box[];
  marks: AnswerMark[];
  text: TextItem[];
}

/**
 * Take the solutions out of detected boxes, pages in order. A question box that runs on past its
 * answer line is cut there; boxes after an answer line, up to the next question, are solution and
 * are removed (also at the top of the next column or page). A question gets the answer its line
 * gives. Returns the ids of the boxes to remove. Pages without answer lines are left as they are.
 */
export function takeOutSolutions(pages: SolutionPage[]): Set<string> {
  const drop = new Set<string>();
  if (!pages.some((p) => p.marks.length)) return drop;
  let inSolution = false;
  let lastQ: Box | null = null;
  for (const p of pages) {
    const inside = (b: Box) =>
      p.marks.filter((m) => m.x >= b.x - 2 * m.h && m.x < b.x + b.w && m.y + m.h / 2 >= b.y && m.y + m.h / 2 <= b.y + b.h);
    const firstLine = (b: Box) =>
      p.text
        .filter((t) => t.x >= b.x - t.h && t.x < b.x + b.w && t.y + t.h / 2 >= b.y && t.y + t.h / 2 <= b.y + b.h)
        .sort((a, c) => a.y - c.y || a.x - c.x)
        .slice(0, 12)
        .map((t) => norm(t.str))
        .join(" ");
    // answer lines in no box (at the top of a page that has no box there): they answer the
    // question before them in reading order
    const loose = p.marks.filter((m) => !p.ordered.some((b) => inside(b).includes(m)));
    const sameCol = (m: AnswerMark, b: Box) => m.x >= b.x - 2 * m.h && m.x < b.x + b.w;
    const takeLoose = (m: AnswerMark) => {
      if (lastQ && !lastQ.answer && m.answer) lastQ.answer = m.answer;
      inSolution = true;
    };
    for (const b of p.ordered) {
      for (const m of loose.filter((m) => sameCol(m, b) && m.y < b.y)) {
        takeLoose(m);
        loose.splice(loose.indexOf(m), 1);
      }
      const ms = inside(b);
      const m = ms[0];
      // a "question" that starts with its answer line is that line (its letter taken for a number)
      if (b.type === "question" && m && m.y <= b.y + 0.5 * m.h) {
        if (lastQ && !lastQ.answer && m.answer) lastQ.answer = m.answer;
        drop.add(b.id);
        inSolution = true;
        continue;
      }
      if (b.type === "question") {
        lastQ = b;
        inSolution = false;
        if (m) {
          if (m.y > b.y + m.h) b.h = Math.max(1, Math.round(m.y - b.y - 0.15 * m.h));
          if (m.answer) b.answer = m.answer;
          inSolution = true;
        }
        continue;
      }
      if (m) {
        if (lastQ && !lastQ.answer && m.answer) lastQ.answer = m.answer;
        // print above the answer line (the last options, after a page break) stays with the question
        if (m.y > b.y + 0.5 * m.h && lastQ) {
          b.h = Math.max(1, Math.round(m.y - b.y - 0.15 * m.h));
          b.type = "continuation";
        } else drop.add(b.id);
        inSolution = true;
        continue;
      }
      if (!inSolution) continue;
      if (b.type === "stimulus" && STIMULUS_RE.test(firstLine(b))) {
        inSolution = false;
        continue;
      }
      drop.add(b.id);
    }
    for (const m of loose) takeLoose(m);
  }
  return drop;
}
