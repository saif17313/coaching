"use client";
/**
 * The wizard's one print PDF (owner, 2026-12-26): every set of the question paper, one OMR sheet for
 * each Student, and the CQ stickers when the exam has CQ, as A4 pages in a single file. The sheet and
 * the stickers are drawn on a canvas with the same geometry as the site's print pages
 * (OmrSheetSvg, StickerPageSvg), so the app reads them as it reads those.
 */
import { buildSheetLayout, sheetConfigForExam } from "@/lib/omr/sheet-layout";
import {
  buildStickerLayout,
  STICKER_BOX_GREY,
  STICKER_BOX_LINE,
  STICKER_BOX_RADIUS,
  STICKER_H,
  STICKER_PAGE_W,
  STICKER_W,
  STICKERS_PER_PAGE,
  stickerOrigin,
  type StickerLayout,
} from "@/lib/omr/sticker-layout";
import { drawOmrSheet, SHEET_PX_H, SHEET_PX_W } from "@/features/question-sets/lib/omr-sheet-canvas";
import { FONT, ensureFont } from "@/features/question-sets/lib/layout";
import { pagesToPdf } from "@/features/question-sets/lib/output";
import type { WizardPrintInfo } from "@/app/actions/exam-wizard";

const INK = "#111111";
const SIGN = "#9A9A9A";
const CUT = "#BBBBBB";

/** One A4 page of stickers, like StickerPageSvg. */
export function drawStickerPage(layout: StickerLayout): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = SHEET_PX_W;
  c.height = SHEET_PX_H;
  const ctx = c.getContext("2d")!;
  const k = SHEET_PX_W / STICKER_PAGE_W;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, c.width, c.height);
  for (let n = 0; n < STICKERS_PER_PAGE; n++) {
    const o = stickerOrigin(n);
    // light dashed cut line around each label
    ctx.save();
    ctx.setLineDash([1.5 * k, 1.5 * k]);
    ctx.strokeStyle = CUT;
    ctx.lineWidth = 0.15 * k;
    ctx.strokeRect(o.x * k, o.y * k, STICKER_W * k, STICKER_H * k);
    ctx.restore();
    ctx.save();
    ctx.translate(o.x * k, o.y * k);
    ctx.scale(k, k);
    ctx.fillStyle = INK;
    for (const r of [...layout.markers, ...layout.codeCells]) ctx.fillRect(r.x, r.y, r.w, r.h);
    ctx.strokeStyle = STICKER_BOX_GREY;
    ctx.lineWidth = STICKER_BOX_LINE;
    for (const r of [...layout.roll, ...layout.marks, layout.half]) {
      ctx.beginPath();
      ctx.roundRect(r.x, r.y, r.w, r.h, STICKER_BOX_RADIUS);
      ctx.stroke();
    }
    const [x1, ly, x2] = layout.signLine;
    ctx.strokeStyle = SIGN;
    ctx.lineWidth = 0.2;
    ctx.beginPath();
    ctx.moveTo(x1, ly);
    ctx.lineTo(x2, ly);
    ctx.stroke();
    ctx.restore();
    for (const l of layout.labels) {
      ctx.fillStyle = INK;
      ctx.textAlign = l.align ?? "left";
      ctx.textBaseline = "middle";
      ctx.font = `${l.bold ? "bold " : ""}${(l.sizeMm * k).toFixed(1)}px ${FONT}`;
      ctx.fillText(l.text, (o.x + l.x) * k, (o.y + l.y) * k);
    }
  }
  return c;
}

const jpeg = (c: HTMLCanvasElement) => c.toDataURL("image/jpeg", 0.9);

export interface PrintPlan {
  setPages: string[];
  info: WizardPrintInfo;
  /** OMR sheets to print: the class size and a few spare */
  sheets: number;
  /** sticker pages to print (0 without CQ) */
  stickerPages: number;
}

/** Spare sheets for a spoilt one or a new Student: two, or a tenth of the class. */
export const spareOf = (students: number) => Math.max(2, Math.ceil(students / 10));

export function printPlan(setPages: string[], info: WizardPrintInfo, cq: boolean): PrintPlan {
  const n = Math.max(1, info.students) + spareOf(info.students);
  return {
    setPages,
    info,
    sheets: info.sheet ? n : 0,
    stickerPages: cq && info.stickerCode !== null ? Math.ceil(n / STICKERS_PER_PAGE) : 0,
  };
}

/** The single PDF: question paper (all sets), OMR sheets, CQ stickers. */
export async function buildPrintPdf(plan: PrintPlan, onStep?: (text: string) => void): Promise<Blob> {
  await ensureFont();
  const pages = [...plan.setPages];
  const { info } = plan;
  if (info.sheet && plan.sheets > 0) {
    onStep?.("OMR শিট আঁকা হচ্ছে…");
    const config = sheetConfigForExam({
      questionCount: info.sheet.questionCount,
      rollDigits: info.sheet.rollDigits,
      setCount: info.sheet.setCount,
      institution: info.institution,
      examTitle: info.examTitle,
      subject: info.subject,
      className: info.className,
    });
    buildSheetLayout(config); // throws early if the settings do not fit a sheet
    const sheet = jpeg(drawOmrSheet(config, { sheetCode: info.sheet.sheetCode }, []));
    for (let i = 0; i < plan.sheets; i++) pages.push(sheet);
  }
  if (info.stickerCode !== null && plan.stickerPages > 0) {
    onStep?.("CQ স্টিকার আঁকা হচ্ছে…");
    const page = jpeg(
      drawStickerPage(buildStickerLayout({ stripCode: info.stickerCode, title: info.examTitle, rollDigits: info.stickerRollDigits })),
    );
    for (let i = 0; i < plan.stickerPages; i++) pages.push(page);
  }
  onStep?.("PDF বানানো হচ্ছে…");
  return pagesToPdf(pages);
}
