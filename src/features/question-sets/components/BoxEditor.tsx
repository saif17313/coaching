"use client";
import React, { useRef } from "react";
import type { Box, PageDoc } from "../lib/types";
import { newId } from "../lib/image";

type Handle = "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w";
type Drag =
  | { kind: "move" | "resize"; id: string; handle?: Handle; sx: number; sy: number; orig: Box }
  | { kind: "draw"; id: string; sx: number; sy: number }
  | { kind: "num"; id: string; sx: number; orig: Box }
  | { kind: "head"; id: string; sy: number; orig: Box };

/** Box outline colours on the page; the legend beside the editor uses the same ones. */
export const BOX_COLORS: Record<Box["type"], string> = {
  question: "#dc2626",
  stimulus: "#ea580c",
  continuation: "#7c3aed",
};

/** The options (ক খ গ ঘ) of a question, drawn as a box of their own: green. */
export const OPTIONS_COLOR = "#16a34a";

/** An area to white out of the crops: gray, drawn as a white veil. */
export const ERASE_COLOR = "#475569";

/** What the teacher can draw or set a box as. "options" is a continuation that holds the question's
 * ক খ গ ঘ; "erase" an area whited out of the crops. */
export type BoxKind = Box["type"] | "options" | "erase";

export const kindOf = (b: Box): BoxKind => (b.role === "erase" ? "erase" : b.type === "continuation" && b.role === "options" ? "options" : b.type);
export const kindColor = (k: BoxKind) => (k === "options" ? OPTIONS_COLOR : k === "erase" ? ERASE_COLOR : BOX_COLORS[k]);
export const colorOf = (b: Box) => kindColor(kindOf(b));

/** A box's fields for a kind (type and role). */
export const asKind = (k: BoxKind): Pick<Box, "type" | "role"> =>
  k === "options" ? { type: "continuation", role: "options" } : k === "erase" ? { type: "continuation", role: "erase" } : { type: k, role: undefined };

export interface BoxLabel {
  text: string;
  bad?: boolean;
}

interface Props {
  page: PageDoc;
  labels: Record<string, BoxLabel>;
  selectedId: string | null;
  /** the kind of box a drag on the page draws, or null when the page is not in drawing mode */
  drawAs: BoxKind | null;
  onSelect: (id: string | null) => void;
  onChange: (boxes: Box[]) => void;
  onDrawn: () => void;
}

export function BoxEditor({ page, labels, selectedId, drawAs, onSelect, onChange, onDrawn }: Props) {
  const drawMode = drawAs != null;
  const svgRef = useRef<SVGSVGElement>(null);
  const drag = useRef<Drag | null>(null);
  const W = page.canvas.width;
  const H = page.canvas.height;
  const hs = Math.max(14, W * 0.013); // handle size
  const sw = Math.max(2, W * 0.0018); // stroke

  const toPage = (e: React.PointerEvent) => {
    const svg = svgRef.current!;
    const pt = svg.createSVGPoint();
    pt.x = e.clientX;
    pt.y = e.clientY;
    const p = pt.matrixTransform(svg.getScreenCTM()!.inverse());
    return { x: Math.max(0, Math.min(W, p.x)), y: Math.max(0, Math.min(H, p.y)) };
  };

  const update = (id: string, f: (b: Box) => Box) => onChange(page.boxes.map((b) => (b.id === id ? f(b) : b)));

  const onDown = (e: React.PointerEvent, id: string | null, kind: "move" | "resize" | "num" | "head" | "bg", handle?: Handle) => {
    e.stopPropagation();
    e.preventDefault();
    const p = toPage(e);
    svgRef.current?.setPointerCapture(e.pointerId);
    if (kind === "bg") {
      if (drawMode) {
        const nb: Box = { id: newId("box"), x: p.x, y: p.y, w: 1, h: 1, ...asKind(drawAs ?? "question"), numx: null, groupSize: 2, col: 0 };
        onChange([...page.boxes, nb]);
        onSelect(nb.id);
        drag.current = { kind: "draw", id: nb.id, sx: p.x, sy: p.y };
      } else onSelect(null);
      return;
    }
    const b = page.boxes.find((x) => x.id === id)!;
    onSelect(b.id);
    if (kind === "num") drag.current = { kind: "num", id: b.id, sx: p.x, orig: b };
    else if (kind === "head") drag.current = { kind: "head", id: b.id, sy: p.y, orig: b };
    else drag.current = { kind, id: b.id, handle, sx: p.x, sy: p.y, orig: b };
  };

  const onMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const p = toPage(e);
    if (d.kind === "draw") {
      update(d.id, (b) => ({ ...b, x: Math.min(d.sx, p.x), y: Math.min(d.sy, p.y), w: Math.abs(p.x - d.sx), h: Math.abs(p.y - d.sy) }));
      return;
    }
    if (d.kind === "num") {
      const o = d.orig;
      update(d.id, (b) => ({ ...b, numx: Math.max(o.x, Math.min(o.x + o.w * 0.4, (o.numx ?? o.x) + (p.x - d.sx))) }));
      return;
    }
    if (d.kind === "head") {
      const o = d.orig;
      update(d.id, (b) => ({ ...b, headY: Math.max(o.y, Math.min(o.y + o.h * 0.8, (o.headY ?? o.y) + (p.y - d.sy))) }));
      return;
    }
    const dx = p.x - d.sx;
    const dy = p.y - d.sy;
    const o = d.orig;
    if (d.kind === "move") {
      update(d.id, (b) => ({ ...b, x: o.x + dx, y: o.y + dy, numx: o.numx != null ? o.numx + dx : null, headY: o.headY != null ? o.headY + dy : o.headY }));
      return;
    }
    let { x, y, w, h } = o;
    const hd = d.handle!;
    if (hd.includes("w")) {
      x = Math.min(o.x + o.w - 10, o.x + dx);
      w = o.w - (x - o.x);
    }
    if (hd.includes("e")) w = Math.max(10, o.w + dx);
    if (hd.includes("n")) {
      y = Math.min(o.y + o.h - 10, o.y + dy);
      h = o.h - (y - o.y);
    }
    if (hd.includes("s")) h = Math.max(10, o.h + dy);
    update(d.id, (b) => ({ ...b, x, y, w, h, headY: o.headY != null ? Math.max(y, Math.min(y + h * 0.8, o.headY)) : o.headY }));
  };

  const onUp = () => {
    const d = drag.current;
    drag.current = null;
    if (d?.kind === "draw") {
      const b = page.boxes.find((x) => x.id === d.id);
      if (b && (b.w < 15 || b.h < 15)) {
        onChange(page.boxes.filter((x) => x.id !== d.id));
        onSelect(null);
      }
      onDrawn();
    }
  };

  const handles = (b: Box): [Handle, number, number][] => [
    ["nw", b.x, b.y],
    ["n", b.x + b.w / 2, b.y],
    ["ne", b.x + b.w, b.y],
    ["e", b.x + b.w, b.y + b.h / 2],
    ["se", b.x + b.w, b.y + b.h],
    ["s", b.x + b.w / 2, b.y + b.h],
    ["sw", b.x, b.y + b.h],
    ["w", b.x, b.y + b.h / 2],
  ];
  const cursor: Record<Handle, string> = { nw: "nwse-resize", se: "nwse-resize", ne: "nesw-resize", sw: "nesw-resize", n: "ns-resize", s: "ns-resize", e: "ew-resize", w: "ew-resize" };

  return (
    <div className="relative w-full select-none">
      { }
      <img src={page.thumb} alt={page.name} className="block w-full h-auto" draggable={false} />
      <svg
        ref={svgRef}
        viewBox={`0 0 ${W} ${H}`}
        className="absolute inset-0 w-full h-full touch-none"
        style={{ cursor: drawMode ? "crosshair" : "default" }}
        onPointerDown={(e) => onDown(e, null, "bg")}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
      >
        {page.boxes.map((b) => {
          const sel = b.id === selectedId;
          const col = colorOf(b);
          const er = kindOf(b) === "erase";
          const lab = labels[b.id];
          const fs = Math.max(22, W * 0.014);
          return (
            <g key={b.id}>
              <rect
                x={b.x}
                y={b.y}
                width={b.w}
                height={b.h}
                // an erase box shows the page under it nearly white, as the crops will have it
                fill={er ? "#fff" : col}
                fillOpacity={er ? 0.85 : sel ? 0.12 : 0.05}
                stroke={col}
                strokeWidth={sel ? sw * 2 : sw}
                strokeDasharray={kindOf(b) === "continuation" ? `${sw * 6} ${sw * 4}` : er ? `${sw * 2} ${sw * 2}` : undefined}
                style={{ cursor: drawMode ? "crosshair" : "move" }}
                onPointerDown={(e) => (drawMode ? onDown(e, null, "bg") : onDown(e, b.id, "move"))}
              />
              {lab && (
                <g pointerEvents="none">
                  <rect x={b.x + b.w - fs * (lab.text.length * 0.62 + 0.8)} y={b.y} width={fs * (lab.text.length * 0.62 + 0.8)} height={fs * 1.35} fill={lab.bad ? "#111" : col} />
                  <text x={b.x + b.w - fs * 0.4} y={b.y + fs * 1.02} textAnchor="end" fontSize={fs} fontWeight={700} fill="#fff">
                    {lab.text}
                  </text>
                </g>
              )}
              {b.type === "stimulus" && b.headY != null && (
                <g>
                  {b.headY > b.y + 2 && <rect x={b.x} y={b.y} width={b.w} height={b.headY - b.y} fill="#ea580c" fillOpacity={0.18} pointerEvents="none" />}
                  <g style={{ cursor: "ns-resize" }} onPointerDown={(e) => (drawMode ? onDown(e, null, "bg") : onDown(e, b.id, "head"))}>
                    <rect x={b.x} y={b.headY - hs * 0.5} width={b.w} height={hs} fill="transparent" />
                    <rect x={b.x} y={b.headY - sw} width={b.w} height={sw * 2} fill="#ea580c" />
                    <rect x={b.x + b.w / 2 - hs * 1.5} y={b.headY - hs * 0.45} width={hs * 3} height={hs * 0.9} rx={hs * 0.3} fill="#ea580c" />
                  </g>
                </g>
              )}
              {sel && b.type === "question" && b.numx != null && (
                <g style={{ cursor: "ew-resize" }} onPointerDown={(e) => onDown(e, b.id, "num")}>
                  <rect x={b.x} y={b.y} width={b.numx - b.x} height={Math.min(b.h, W * 0.022)} fill="#16a34a" fillOpacity={0.25} />
                  <rect x={b.numx - sw * 2} y={b.y - hs * 0.4} width={sw * 4} height={Math.min(b.h, W * 0.022) + hs * 0.8} fill="#16a34a" />
                </g>
              )}
              {sel &&
                handles(b).map(([h, x, y]) => (
                  <rect
                    key={h}
                    x={x - hs / 2}
                    y={y - hs / 2}
                    width={hs}
                    height={hs}
                    fill="#fff"
                    stroke={col}
                    strokeWidth={sw}
                    style={{ cursor: cursor[h] }}
                    onPointerDown={(e) => onDown(e, b.id, "resize", h)}
                  />
                ))}
            </g>
          );
        })}
      </svg>
    </div>
  );
}
