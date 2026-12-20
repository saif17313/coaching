import React from "react";
import {
  BUBBLE_RADIUS,
  PAGE_H,
  PAGE_W,
  WRITING_LINES,
  type SheetLayout,
  type TextLabel,
} from "@/lib/omr/sheet-layout";

const INK = "#111111";
const FRAME = "#D6336C";
const BUBBLE_TEXT = "#C4C4C4";

function anchorOf(l: TextLabel): "start" | "middle" | "end" {
  return l.align === "center" ? "middle" : l.align === "right" ? "end" : "start";
}

/**
 * One A4 answer sheet drawn at real size (1 SVG unit = 1 mm), the same way
 * the scanner app's PDF draws it: black corner markers and timing marks, red
 * frames, black bubble rings with light grey labels.
 */
export function OmrSheetSvg({ layout, sheetCode, fontFamily }: { layout: SheetLayout; sheetCode: string; fontFamily: string }) {
  const q = layout.qrRect;
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={`0 0 ${PAGE_W} ${PAGE_H}`}
      width={`${PAGE_W}mm`}
      height={`${PAGE_H}mm`}
      style={{ display: "block", fontFamily, background: "white" }}
    >
      {layout.markers.map((r, i) => (
        <rect key={`m${i}`} x={r.x} y={r.y} width={r.w} height={r.h} fill={INK} />
      ))}
      {layout.timingMarks.map((r, i) => (
        <rect key={`t${i}`} x={r.x} y={r.y} width={r.w} height={r.h} fill={INK} />
      ))}
      {layout.frames.map((r, i) => (
        <rect key={`f${i}`} x={r.x} y={r.y} width={r.w} height={r.h} rx={1.5} ry={1.5} fill="none" stroke={FRAME} strokeWidth={0.35} />
      ))}
      {WRITING_LINES.map(([x1, y, x2], i) => (
        <line key={`w${i}`} x1={x1} y1={y + 1} x2={x2} y2={y + 1} stroke={FRAME} strokeWidth={0.2} />
      ))}

      {/* Sheet code where the app prints its QR code (the scanner does not read it). */}
      <rect x={q.x} y={q.y} width={q.w} height={q.h} rx={1.5} fill="none" stroke={FRAME} strokeWidth={0.35} />
      <text x={q.x + q.w / 2} y={q.y + 7} fontSize={2.8} textAnchor="middle" dominantBaseline="central" fill={INK}>
        শিট কোড
      </text>
      <text
        x={q.x + q.w / 2}
        y={q.y + 14}
        fontSize={3.6}
        fontWeight={700}
        textAnchor="middle"
        dominantBaseline="central"
        fill={INK}
        style={{ fontFamily: "ui-monospace, monospace", letterSpacing: "0.3px" }}
      >
        {sheetCode}
      </text>

      {layout.groups.map((g) =>
        g.bubbles.map((b, i) => (
          <g key={`${g.kind}-${g.index}-${i}`}>
            <circle cx={b.center.x} cy={b.center.y} r={BUBBLE_RADIUS} fill="none" stroke={INK} strokeWidth={0.25} />
            <text
              x={b.center.x}
              y={b.center.y}
              fontSize={2.4}
              textAnchor="middle"
              dominantBaseline="central"
              fill={BUBBLE_TEXT}
            >
              {b.label}
            </text>
          </g>
        ))
      )}

      {layout.labels
        .filter((l) => l.text)
        .map((l, i) => (
          <text
            key={`l${i}`}
            x={l.anchor.x}
            y={l.anchor.y}
            fontSize={l.sizeMm}
            fontWeight={l.bold ? 700 : 400}
            textAnchor={anchorOf(l)}
            dominantBaseline="central"
            fill={INK}
          >
            {l.text}
          </text>
        ))}
    </svg>
  );
}
