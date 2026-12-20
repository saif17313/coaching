"use client";
/**
 * Practice PDFs: a long, read-only question paper for students (up to 1000 questions), made in the
 * teacher's browser. Pages use the question paper's compact column layout, are written into the PDF
 * one by one as small gray JPEGs (about 150 dpi), and the answers go in a table at the end, under
 * each question, or nowhere.
 */
import { answerGridPages, type AnswerPlace } from "@/lib/practice/model";
import { DEFAULT_STIMULUS_TEXT, FONT, PAGE_H, PAGE_W, buildSet, clearImageCache, ensureFont, preloadItems, toBn } from "./layout";
import { PdfWriter } from "./output";
import { drawOmrSheet, encodeSheet, SHEET_PX_H, SHEET_PX_W } from "./omr-sheet-canvas";
import type { SheetConfig } from "@/lib/omr/sheet-layout";
import type { Answer, BankItem, ExamConfig } from "./types";

/** Size of a practice page in the PDF: A4 at about 150 dpi. */
const OUT_W = 1240;
const OUT_H = 1754;
const JPEG_QUALITY = 0.72;
/** The answer table: answers on a row, rows on a page. */
const PER_ROW = 10;
const ROWS = 46;
const MX = 46;

export interface PracticePdfOptions {
  title: string;
  institution: string;
  subject: string;
  className: string;
  /** a short line printed under the header */
  note: string;
  columns: 1 | 2 | 3;
  answers: AnswerPlace;
  /** text size in percent (100 = as printed) */
  sizePct: number;
  /** printed in the header, e.g. "সময়: ৩০ মিনিট" / "পূর্ণমান: ৩০" (self exams) */
  duration?: string;
  fullMarks?: string;
  /** self exam: an OMR answer sheet on the last page, with this link in its QR code */
  sheet?: { config: SheetConfig; qrText: string; footer: string[] };
}

export type PracticeStage = "pictures" | "pages" | "answers" | "sheet";
export interface PracticeProgress {
  stage: PracticeStage;
  done: number;
  total: number;
}

export interface PracticePdf {
  blob: Blob;
  pageCount: number;
  questionCount: number;
  /** pictures of the first two pages, and the answer sheet when there is one (object URLs: revoke them when done) */
  previews: string[];
}

/** Questions in chapter order (as the bank lists chapters), then in the order the papers printed them. */
export function sortForPractice(items: BankItem[], chapterOrder: string[]): BankItem[] {
  const rank = new Map(chapterOrder.map((c, i) => [c, i]));
  const at = (c: string) => rank.get(c) ?? (c ? chapterOrder.length : chapterOrder.length + 1);
  return [...items].sort(
    (a, b) =>
      at(a.chapter) - at(b.chapter) ||
      a.createdAt - b.createdAt ||
      a.source.localeCompare(b.source) ||
      (a.questions[0]?.sourceNo ?? 0) - (b.questions[0]?.sourceNo ?? 0),
  );
}

/** How many answer-table pages `count` questions need. */
export const answerPageCount = (count: number) => answerGridPages(count, PER_ROW, ROWS, ROWS).length;

/** The paper settings a practice PDF is drawn with. */
export function practiceConfig(o: PracticePdfOptions, questionCount: number, chapterHeadings: boolean): ExamConfig {
  return {
    title: o.title,
    institution: o.institution,
    subject: o.subject,
    className: o.className,
    duration: o.duration ?? "",
    fullMarks: o.fullMarks ?? `প্রশ্ন: ${toBn(questionCount)}টি`,
    setCount: 1,
    setLabels: "bn",
    columns: o.columns,
    sizePct: o.sizePct,
    firstSetOriginal: true,
    seed: 0,
    shuffleOptions: false,
    shuffleQuestions: false,
    fitOnePage: false,
    stimulusText: DEFAULT_STIMULUS_TEXT,
    scannable: false,
    instruction: o.note,
    practice: {
      answers: o.answers,
      extraPages: (o.answers === "END" ? answerPageCount(questionCount) : 0) + (o.sheet ? 1 : 0),
      chapterHeadings,
    },
  };
}

/** A full page shrunk to the PDF's size, in gray, as JPEG bytes. */
async function encodePage(page: HTMLCanvasElement): Promise<Uint8Array> {
  const c = document.createElement("canvas");
  c.width = OUT_W;
  c.height = OUT_H;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, OUT_W, OUT_H);
  ctx.filter = "grayscale(1)";
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(page, 0, 0, OUT_W, OUT_H);
  const blob = await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("পাতাটা ছবি করা যায়নি।"))), "image/jpeg", JPEG_QUALITY));
  c.width = c.height = 0;
  return new Uint8Array(await blob.arrayBuffer());
}

/** One page of the answer table: "১২. খ" in a grid, PER_ROW to a row. */
function drawAnswerPage(nums: number[], answers: Answer[], title: string, pageNo: number, total: number, first: boolean): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = PAGE_W;
  c.height = PAGE_H;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, PAGE_W, PAGE_H);
  ctx.fillStyle = "#111";
  ctx.textAlign = "center";
  ctx.font = `bold 38px ${FONT}`;
  ctx.fillText(first ? "উত্তরমালা" : "উত্তরমালা (আগের পাতার পর)", PAGE_W / 2, 84);
  ctx.font = `22px ${FONT}`;
  ctx.fillStyle = "#444";
  if (title) ctx.fillText(title, PAGE_W / 2, 118);
  ctx.fillStyle = "#111";
  ctx.fillRect(MX, 134, PAGE_W - 2 * MX, 2);
  const top = 150;
  const rowH = 44;
  const cellW = (PAGE_W - 2 * MX) / PER_ROW;
  for (let i = 0; i < nums.length; i++) {
    const r = Math.floor(i / PER_ROW);
    const col = i % PER_ROW;
    if (col === 0 && r % 2 === 1) {
      ctx.fillStyle = "#f0f0f0";
      ctx.fillRect(MX, top + r * rowH, PAGE_W - 2 * MX, rowH);
    }
    const n = nums[i];
    const x = MX + col * cellW;
    const base = top + r * rowH + 31;
    ctx.textAlign = "right";
    ctx.fillStyle = "#555";
    ctx.font = `24px ${FONT}`;
    ctx.fillText(`${toBn(n)}.`, x + cellW * 0.58, base);
    ctx.textAlign = "left";
    ctx.fillStyle = "#111";
    ctx.font = `bold 27px ${FONT}`;
    ctx.fillText(answers[n - 1] || "-", x + cellW * 0.62, base);
  }
  ctx.fillStyle = "#555";
  ctx.textAlign = "center";
  ctx.font = `18px ${FONT}`;
  ctx.fillText(`পৃষ্ঠা ${toBn(pageNo)}/${toBn(total)}`, PAGE_W / 2, PAGE_H - 18);
  return c;
}

/**
 * Makes the practice PDF of these questions (already in the order they should print).
 * Reports progress as pictures load and pages are drawn.
 */
export async function makePracticePdf(
  items: BankItem[],
  o: PracticePdfOptions,
  onProgress?: (p: PracticeProgress) => void,
): Promise<PracticePdf> {
  await ensureFont();
  const questionCount = items.reduce((t, it) => t + it.questions.length, 0);
  const chapters = new Set(items.map((it) => it.chapter));
  const cfg = practiceConfig(o, questionCount, chapters.size > 1);
  const pdf = new PdfWriter();
  const previews: string[] = [];
  try {
    await preloadItems(items, (done, total) => onProgress?.({ stage: "pictures", done, total }));
    const set = await buildSet(items, cfg, "ক", null, {
      onPage: async (page, index) => {
        const bytes = await encodePage(page);
        pdf.addJpeg(bytes, OUT_W, OUT_H);
        if (index < 2) previews.push(URL.createObjectURL(new Blob([bytes as BlobPart], { type: "image/jpeg" })));
        page.width = page.height = 0;
      },
      onProgress: (done, total) => onProgress?.({ stage: "pages", done, total }),
    });
    const questionPages = pdf.pageCount;
    if (o.answers === "END") {
      const grid = answerGridPages(set.answers.length, PER_ROW, ROWS, ROWS);
      const total = questionPages + grid.length;
      for (let i = 0; i < grid.length; i++) {
        const page = drawAnswerPage(grid[i], set.answers, [o.title, o.subject].filter(Boolean).join(" · "), questionPages + i + 1, total, i === 0);
        const bytes = await encodePage(page);
        pdf.addJpeg(bytes, OUT_W, OUT_H);
        if (previews.length < 2) previews.push(URL.createObjectURL(new Blob([bytes as BlobPart], { type: "image/jpeg" })));
        onProgress?.({ stage: "answers", done: i + 1, total: grid.length });
      }
    }
    if (o.sheet) {
      onProgress?.({ stage: "sheet", done: 0, total: 1 });
      const page = drawOmrSheet(o.sheet.config, o.sheet.qrText, o.sheet.footer);
      const bytes = await encodeSheet(page);
      page.width = page.height = 0;
      pdf.addJpeg(bytes, SHEET_PX_W, SHEET_PX_H);
      previews.push(URL.createObjectURL(new Blob([bytes as BlobPart], { type: "image/jpeg" })));
      onProgress?.({ stage: "sheet", done: 1, total: 1 });
    }
    const pageCount = pdf.pageCount;
    return { blob: pdf.finish(), pageCount, questionCount, previews };
  } catch (err) {
    previews.forEach((u) => URL.revokeObjectURL(u));
    throw err;
  } finally {
    clearImageCache();
  }
}
