import React from "react";
import {
  CQ_BUBBLE_RADIUS,
  CQ_PAGE_H,
  CQ_PAGE_W,
  CQ_STRIP_H,
  CQ_STRIP_W,
  CQ_STRIP_X,
  cqCutLines,
  cqStripY,
  type CqLabel,
  type CqStripLayout,
} from "@/lib/omr/cq-strip-layout";

const INK = "#111111";
const FRAME = "#D6336C";
const BUBBLE_TEXT = "#C4C4C4";
const CUT = "#9CA3AF";

function anchorOf(l: CqLabel): "start" | "middle" | "end" {
  return l.align === "center" ? "middle" : l.align === "right" ? "end" : "start";
}

/** What one printed strip carries beyond the exam: a student's name and roll, or nothing (blank strip). */
export interface CqStripFill {
  name: string;
  roll: string;
}

/**
 * One CQ strip at real size (1 unit = 1 mm), drawn like the OMR sheet: black
 * corner squares and code cells, red frames, black bubble rings with light
 * grey digits. With `fill`, the name is printed and the roll's bubbles are
 * filled in solid, so the student has nothing to fill.
 */
export function CqStrip({ layout, fill, x = 0, y = 0 }: { layout: CqStripLayout; fill?: CqStripFill | null; x?: number; y?: number }) {
  const rollDigits = fill && fill.roll ? fill.roll.split("").map(Number) : null;
  return (
    <g transform={`translate(${x} ${y})`}>
      <rect x={0} y={0} width={CQ_STRIP_W} height={CQ_STRIP_H} fill="white" />
      {layout.markers.map((r, i) => (
        <rect key={`m${i}`} x={r.x} y={r.y} width={r.w} height={r.h} fill={INK} />
      ))}
      {layout.codeCells.map((c, i) =>
        c.filled ? (
          <rect key={`c${i}`} x={c.x} y={c.y} width={c.w} height={c.h} fill={INK} />
        ) : (
          <rect key={`c${i}`} x={c.x + 0.4} y={c.y + 0.4} width={c.w - 0.8} height={c.h - 0.8} fill="none" stroke="#DDDDDD" strokeWidth={0.15} />
        )
      )}
      {layout.frames.map((r, i) => (
        <rect key={`f${i}`} x={r.x} y={r.y} width={r.w} height={r.h} rx={1.5} ry={1.5} fill="none" stroke={FRAME} strokeWidth={0.35} />
      ))}
      {layout.lines.map(([x1, ly, x2], i) => (
        <line key={`w${i}`} x1={x1} y1={ly} x2={x2} y2={ly} stroke={FRAME} strokeWidth={0.2} />
      ))}

      {layout.groups.map((g) => {
        const filledValue = g.kind === "roll" && rollDigits ? (rollDigits[g.index] ?? null) : null;
        return (
          <g key={`${g.kind}-${g.index}`}>
            {g.box && (
              <>
                <rect x={g.box.x} y={g.box.y} width={g.box.w} height={g.box.h} rx={0.6} fill="none" stroke={FRAME} strokeWidth={0.3} />
                {filledValue !== null && (
                  <text
                    x={g.box.x + g.box.w / 2}
                    y={g.box.y + g.box.h / 2}
                    fontSize={3.2}
                    fontWeight={700}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fill={INK}
                  >
                    {filledValue}
                  </text>
                )}
              </>
            )}
            {g.bubbles.map((b) => {
              const solid = filledValue !== null && b.value === filledValue;
              return (
                <g key={b.value}>
                  <circle
                    cx={b.center.x}
                    cy={b.center.y}
                    r={CQ_BUBBLE_RADIUS}
                    fill={solid ? INK : "none"}
                    stroke={INK}
                    strokeWidth={0.25}
                  />
                  {!solid && (
                    <text
                      x={b.center.x}
                      y={b.center.y}
                      fontSize={2.3}
                      textAnchor="middle"
                      dominantBaseline="central"
                      fill={BUBBLE_TEXT}
                    >
                      {b.label}
                    </text>
                  )}
                </g>
              );
            })}
          </g>
        );
      })}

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
      {fill?.name && (
        <text x={layout.nameAnchor.x} y={layout.nameAnchor.y} fontSize={3.0} fontWeight={700} dominantBaseline="central" fill={INK}>
          {fill.name.length > 40 ? `${fill.name.slice(0, 39)}…` : fill.name}
        </text>
      )}
    </g>
  );
}

/** One A4 page of up to four strips, with dashed lines to cut along. */
export function CqStripPageSvg({
  layout,
  fills,
  fontFamily,
}: {
  layout: CqStripLayout;
  /** One entry per strip on the page: a student, or null for a blank strip. */
  fills: Array<CqStripFill | null>;
  fontFamily: string;
}) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={`0 0 ${CQ_PAGE_W} ${CQ_PAGE_H}`}
      width={`${CQ_PAGE_W}mm`}
      height={`${CQ_PAGE_H}mm`}
      style={{ display: "block", fontFamily, background: "white" }}
    >
      {cqCutLines().map((y, i) => (
        <line key={`cut${i}`} x1={2} y1={y} x2={CQ_PAGE_W - 2} y2={y} stroke={CUT} strokeWidth={0.2} strokeDasharray="2 1.5" />
      ))}
      {fills.map((f, k) => (
        <CqStrip key={k} layout={layout} fill={f} x={CQ_STRIP_X} y={cqStripY(k)} />
      ))}
    </svg>
  );
}
