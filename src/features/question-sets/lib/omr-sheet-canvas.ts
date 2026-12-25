"use client";
/**
 * The OMR answer sheet drawn on a canvas, for the last page of a self-exam PDF. Same geometry as the
 * site's printable sheet (src/lib/omr/sheet-layout.ts, a port of the app's layout) and the same look
 * as OmrSheetSvg, so the app's scanner reads it as it reads any site sheet. Where the app's own sheets
 * carry a QR code, this one carries the self exam's link.
 */
import { BUBBLE_RADIUS, PAGE_H as SHEET_H_MM, PAGE_W as SHEET_W_MM, WRITING_LINES, buildSheetLayout, type SheetConfig, type TextLabel } from "@/lib/omr/sheet-layout";
import { encodeQr } from "@/lib/qr";
import { FONT } from "./layout";

const INK = "#111111";
const FRAME = "#D6336C";
const BUBBLE_TEXT = "#C4C4C4";

/** Size of the sheet page: A4 at 200 dpi, sharper than the question pages so every bubble reads well. */
export const SHEET_PX_W = 1654;
export const SHEET_PX_H = 2339;
export const SHEET_JPEG_QUALITY = 0.9;

function alignOf(l: TextLabel): CanvasTextAlign {
  return l.align === "center" ? "center" : l.align === "right" ? "right" : "left";
}

/**
 * Draws the answer sheet with the QR code of `qrText` in the QR box, and `footer` (for example
 * "সময়: ৩০ মিনিট") under the question block's corner. With `{ sheetCode }` the box shows the exam's
 * sheet code instead, as the site's printed exam sheet (OmrSheetSvg) does.
 */
export function drawOmrSheet(config: SheetConfig, qrText: string | { sheetCode: string }, footer: string[]): HTMLCanvasElement {
  const layout = buildSheetLayout(config);
  const c = document.createElement("canvas");
  c.width = SHEET_PX_W;
  c.height = SHEET_PX_H;
  const ctx = c.getContext("2d")!;
  const k = SHEET_PX_W / SHEET_W_MM; // px per mm
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, SHEET_PX_W, SHEET_PX_H);
  ctx.save();
  ctx.scale(k, k);

  ctx.fillStyle = INK;
  for (const r of [...layout.markers, ...layout.timingMarks]) ctx.fillRect(r.x, r.y, r.w, r.h);

  ctx.strokeStyle = FRAME;
  ctx.lineWidth = 0.35;
  for (const r of layout.frames) {
    ctx.beginPath();
    ctx.roundRect(r.x, r.y, r.w, r.h, 1.5);
    ctx.stroke();
  }
  ctx.lineWidth = 0.2;
  for (const [x1, y, x2] of WRITING_LINES) {
    ctx.beginPath();
    ctx.moveTo(x1, y + 1);
    ctx.lineTo(x2, y + 1);
    ctx.stroke();
  }

  // QR code in the app's QR box: the self exam's link, with a 1-module quiet zone inside the box
  const q = layout.qrRect;
  const sheetCode = typeof qrText === "string" ? null : qrText.sheetCode;
  if (sheetCode === null) {
    const qr = encodeQr(qrText as string);
    const cell = q.w / (qr.size + 2);
    ctx.fillStyle = INK;
    for (let y = 0; y < qr.size; y++)
      for (let x = 0; x < qr.size; x++) if (qr.modules[y][x]) ctx.fillRect(q.x + (x + 1) * cell, q.y + (y + 1) * cell, cell + 0.01, cell + 0.01);
  } else {
    ctx.strokeStyle = FRAME;
    ctx.lineWidth = 0.35;
    ctx.beginPath();
    ctx.roundRect(q.x, q.y, q.w, q.h, 1.5);
    ctx.stroke();
  }

  // bubble rings in mm; text is drawn without the scale so small Bangla labels stay crisp
  ctx.strokeStyle = INK;
  ctx.lineWidth = 0.25;
  for (const g of layout.groups)
    for (const b of g.bubbles) {
      ctx.beginPath();
      ctx.arc(b.center.x, b.center.y, BUBBLE_RADIUS, 0, Math.PI * 2);
      ctx.stroke();
    }
  ctx.restore();

  const text = (t: string, xMm: number, yMm: number, sizeMm: number, o: { bold?: boolean; align?: CanvasTextAlign; color?: string; widthMm?: number } = {}) => {
    ctx.fillStyle = o.color ?? INK;
    ctx.textAlign = o.align ?? "left";
    ctx.textBaseline = "middle";
    ctx.font = `${o.bold ? "bold " : ""}${(sizeMm * k).toFixed(1)}px ${FONT}`;
    ctx.fillText(t, xMm * k, yMm * k, o.widthMm ? o.widthMm * k : undefined);
  };
  for (const g of layout.groups)
    for (const b of g.bubbles) text(b.label, b.center.x, b.center.y + 0.15, 2.4, { align: "center", color: BUBBLE_TEXT });
  for (const l of layout.labels) if (l.text) text(l.text, l.anchor.x, l.anchor.y, l.sizeMm, { bold: l.bold, align: alignOf(l), widthMm: l.width });

  // a note under the QR box (or the sheet code in it), and the footer lines at the bottom between the corner markers
  if (sheetCode === null) text("অ্যাপে স্ক্যান করো", q.x + q.w / 2, q.y + q.h + 2.6, 2.3, { align: "center" });
  else {
    text("শিট কোড", q.x + q.w / 2, q.y + 7, 2.8, { align: "center" });
    ctx.font = `bold ${(3.6 * k).toFixed(1)}px ui-monospace, monospace`;
    ctx.textAlign = "center";
    ctx.fillStyle = INK;
    ctx.fillText(sheetCode, (q.x + q.w / 2) * k, (q.y + 14) * k);
  }
  footer.slice(0, 2).forEach((line, i) => text(line, 22, SHEET_H_MM - 13 + i * 4.4, 3, { widthMm: 160 }));
  return c;
}

/** The sheet page as JPEG bytes, in colour like the app's printed sheets. */
export async function encodeSheet(c: HTMLCanvasElement): Promise<Uint8Array> {
  const blob = await new Promise<Blob>((res, rej) =>
    c.toBlob((b) => (b ? res(b) : rej(new Error("OMR শিট ছবি করা যায়নি।"))), "image/jpeg", SHEET_JPEG_QUALITY)
  );
  return new Uint8Array(await blob.arrayBuffer());
}
