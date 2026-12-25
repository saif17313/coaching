import React from "react";
import {
  STICKER_BOX_GREY,
  STICKER_BOX_LINE,
  STICKER_BOX_RADIUS,
  STICKER_H,
  STICKER_PAGE_H,
  STICKER_PAGE_W,
  STICKER_W,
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
      {[...layout.roll, ...layout.marks, layout.half].map((r, i) => (
        <rect
          key={`b${i}`}
          x={r.x}
          y={r.y}
          width={r.w}
          height={r.h}
          rx={STICKER_BOX_RADIUS}
          ry={STICKER_BOX_RADIUS}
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
          textAnchor={l.align === "right" ? "end" : l.align === "center" ? "middle" : "start"}
          dominantBaseline="central"
          fill={INK}
        >
          {l.text}
        </text>
      ))}
    </g>
  );
}

/** One A4 page of 30 stickers with a light dashed cut line round each. */
export function StickerPageSvg({ layout, fontFamily }: { layout: StickerLayout; fontFamily: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={`0 0 ${STICKER_PAGE_W} ${STICKER_PAGE_H}`}
      width={`${STICKER_PAGE_W}mm`}
      height={`${STICKER_PAGE_H}mm`}
      style={{ display: "block", fontFamily, background: "white" }}
    >
      {Array.from({ length: STICKERS_PER_PAGE }, (_, k) => {
        const o = stickerOrigin(k);
        return (
          <g key={k}>
            <rect x={o.x} y={o.y} width={STICKER_W} height={STICKER_H} fill="none" stroke={CUT} strokeWidth={0.15} strokeDasharray="1.5 1.5" />
            <Sticker layout={layout} x={o.x} y={o.y} />
          </g>
        );
      })}
    </svg>
  );
}
