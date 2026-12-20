import React from "react";
import {
  STICKER_BOX_GREY,
  STICKER_BOX_LINE,
  STICKER_COL_PITCH,
  STICKER_COLS,
  STICKER_PAGE_H,
  STICKER_PAGE_W,
  STICKER_ROW_PITCH,
  STICKER_ROWS,
  STICKER_SHEET_LEFT,
  STICKER_SHEET_TOP,
  STICKERS_PER_PAGE,
  stickerOrigin,
  type StickerLayout,
} from "@/lib/omr/sticker-layout";

const INK = "#111111";
const SIGN = "#9A9A9A";
const CUT = "#BBBBBB";

/** One handwritten roll / marks sticker at real size (1 unit = 1 mm). */
export function Sticker({ layout, x = 0, y = 0 }: { layout: StickerLayout; x?: number; y?: number }) {
  const [x1, ly, x2] = layout.signLine;
  return (
    <g transform={`translate(${x} ${y})`}>
      {[...layout.markers, ...layout.codeCells].map((r, i) => (
        <rect key={`k${i}`} x={r.x} y={r.y} width={r.w} height={r.h} fill={INK} />
      ))}
      {[...layout.roll, ...layout.marks].map((r, i) => (
        <rect
          key={`b${i}`}
          x={r.x}
          y={r.y}
          width={r.w}
          height={r.h}
          rx={0.8}
          ry={0.8}
          fill="none"
          stroke={STICKER_BOX_GREY}
          strokeWidth={STICKER_BOX_LINE}
        />
      ))}
      <line x1={x1} y1={ly} x2={x2} y2={ly} stroke={SIGN} strokeWidth={0.2} />
      {layout.labels.map((l, i) => (
        <text
          key={`l${i}`}
          x={l.x}
          y={l.y}
          fontSize={l.sizeMm}
          fontWeight={l.bold ? 700 : 400}
          textAnchor={l.align === "right" ? "end" : "start"}
          dominantBaseline="central"
          fill={INK}
        >
          {l.text}
        </text>
      ))}
    </g>
  );
}

/** One A4 page of 14 stickers with light dashed cut lines along the label edges. */
export function StickerPageSvg({ layout, fontFamily }: { layout: StickerLayout; fontFamily: string }) {
  const bottom = STICKER_SHEET_TOP + STICKER_ROWS * STICKER_ROW_PITCH;
  const xs = Array.from({ length: STICKER_COLS }, (_, c) => [
    STICKER_SHEET_LEFT + c * STICKER_COL_PITCH,
    STICKER_SHEET_LEFT + c * STICKER_COL_PITCH + 99.1,
  ]).flat();
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={`0 0 ${STICKER_PAGE_W} ${STICKER_PAGE_H}`}
      width={`${STICKER_PAGE_W}mm`}
      height={`${STICKER_PAGE_H}mm`}
      style={{ display: "block", fontFamily, background: "white" }}
    >
      {Array.from({ length: STICKER_ROWS + 1 }, (_, r) => STICKER_SHEET_TOP + r * STICKER_ROW_PITCH).map((y, i) => (
        <line key={`h${i}`} x1={0} y1={y} x2={STICKER_PAGE_W} y2={y} stroke={CUT} strokeWidth={0.15} strokeDasharray="2 2" />
      ))}
      {xs.map((x, i) => (
        <line key={`v${i}`} x1={x} y1={STICKER_SHEET_TOP} x2={x} y2={bottom} stroke={CUT} strokeWidth={0.15} strokeDasharray="2 2" />
      ))}
      {Array.from({ length: STICKERS_PER_PAGE }, (_, k) => {
        const o = stickerOrigin(k);
        return <Sticker key={k} layout={layout} x={o.x} y={o.y} />;
      })}
    </svg>
  );
}
