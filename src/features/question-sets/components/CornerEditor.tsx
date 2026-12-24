"use client";
import React, { useMemo, useRef, useState } from "react";
import { Maximize, ScanLine, Wand2, X } from "lucide-react";
import { Btn, Card, Check } from "./ui";
import { fullQuad, pageCorners } from "../lib/image";
import type { Pt, Quad } from "../lib/flatten";

interface Props {
  /** the page as it was loaded (before flattening) */
  source: HTMLCanvasElement;
  quad: Quad | null;
  scan: boolean;
  busy: boolean;
  onApply: (quad: Quad | null, scan: boolean) => void;
  onCancel: () => void;
}

const NAMES = ["উপরের বাঁ", "উপরের ডান", "নিচের ডান", "নিচের বাঁ"];

/** Is the quad the whole picture (nothing to pull out)? */
function isFull(q: Quad, w: number, h: number) {
  const t = Math.max(2, 0.003 * Math.max(w, h));
  const f = [
    [0, 0],
    [w, 0],
    [w, h],
    [0, h],
  ];
  return q.every((p, i) => Math.abs(p.x - f[i][0]) <= t && Math.abs(p.y - f[i][1]) <= t);
}

/**
 * The sheet's four corners on the photo, to drag into place (as in a phone scanner app). The page
 * is then pulled out flat between them and its questions are found again.
 */
export function CornerEditor({ source, quad, scan, busy, onApply, onCancel }: Props) {
  const W = source.width;
  const H = source.height;
  const [q, setQ] = useState<Quad>(() => quad ?? fullQuad(source));
  const [clean, setClean] = useState(scan);
  const [note, setNote] = useState<string | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const drag = useRef<number | null>(null);
  const thumb = useMemo(() => {
    const k = Math.min(1, 1600 / W);
    const c = document.createElement("canvas");
    c.width = Math.round(W * k);
    c.height = Math.round(H * k);
    c.getContext("2d")!.drawImage(source, 0, 0, c.width, c.height);
    return c.toDataURL("image/jpeg", 0.85);
  }, [source, W, H]);
  const r = Math.max(18, Math.max(W, H) * 0.018); // handle size, large enough for a finger
  const sw = Math.max(2, W * 0.0025);

  const toPage = (e: React.PointerEvent): Pt => {
    const svg = svgRef.current!;
    const pt = svg.createSVGPoint();
    pt.x = e.clientX;
    pt.y = e.clientY;
    const p = pt.matrixTransform(svg.getScreenCTM()!.inverse());
    return { x: Math.max(0, Math.min(W, p.x)), y: Math.max(0, Math.min(H, p.y)) };
  };
  const onDown = (e: React.PointerEvent, i: number) => {
    e.stopPropagation();
    e.preventDefault();
    svgRef.current?.setPointerCapture(e.pointerId);
    drag.current = i;
  };
  const onMove = (e: React.PointerEvent) => {
    const i = drag.current;
    if (i == null) return;
    const p = toPage(e);
    setQ((old) => old.map((o, k) => (k === i ? p : o)) as Quad);
  };
  const onUp = () => {
    drag.current = null;
  };

  const auto = () => {
    const found = pageCorners(source);
    if (found) {
      setQ(found);
      setNote(null);
    } else setNote("ছবিতে পাতার কিনারা আলাদা করে বোঝা যায়নি (পাতা পুরো ছবি জুড়ে আছে)। কোনাগুলো নিজে টেনে বসাও।");
  };

  const pts = q.map((p) => `${p.x},${p.y}`).join(" ");
  return (
    <Card className="space-y-3 p-3 sm:p-4">
      <div className="space-y-1">
        <p className="text-base font-bold text-text">পাতার কোনা ঠিক করো</p>
        <p className="text-[15px] leading-relaxed text-muted">চারটা গোল দাগ টেনে পাতার চার কোনায় বসাও। যা কোনার বাইরে, তা বাদ যাবে, আর পাতাটা টেনে সোজা করা হবে (ছোট-বড় হবে না)। তারপর প্রশ্নগুলো আবার খোঁজা হবে।</p>
      </div>
      <div className="relative w-full select-none overflow-hidden rounded-xl border border-line bg-sunken">
        { }
        <img src={thumb} alt="পাতার আসল ছবি" className="block w-full h-auto" draggable={false} />
        <svg ref={svgRef} viewBox={`0 0 ${W} ${H}`} className="absolute inset-0 h-full w-full touch-none" onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
          <defs>
            <mask id="corner-outside">
              <rect x={0} y={0} width={W} height={H} fill="#fff" />
              <polygon points={pts} fill="#000" />
            </mask>
          </defs>
          <rect x={0} y={0} width={W} height={H} fill="#0f172a" fillOpacity={0.45} mask="url(#corner-outside)" pointerEvents="none" />
          <polygon points={pts} fill="none" stroke="#0d9488" strokeWidth={sw * 2} pointerEvents="none" />
          {q.map((p, i) => (
            <g key={i} style={{ cursor: "grab" }} onPointerDown={(e) => onDown(e, i)} role="slider" aria-label={`${NAMES[i]} কোনা`} aria-valuetext={`${Math.round(p.x)}, ${Math.round(p.y)}`}>
              <circle cx={p.x} cy={p.y} r={r * 1.8} fill="transparent" />
              <circle cx={p.x} cy={p.y} r={r} fill="#fff" fillOpacity={0.85} stroke="#0d9488" strokeWidth={sw * 2} />
              <circle cx={p.x} cy={p.y} r={sw * 2} fill="#0d9488" />
            </g>
          ))}
        </svg>
      </div>
      {note && <p className="text-[15px] text-muted">{note}</p>}
      <Check checked={clean} onChange={setClean} hint="ছায়া আর হলদে ভাব সরিয়ে সাদা কাগজে কালো লেখা করবে, তাতে প্রশ্ন কাটাও ভালো হয়।">
        ছায়া সরাও, কাগজ সাদা করো
      </Check>
      <div className="flex flex-wrap gap-2">
        <Btn variant="primary" icon={ScanLine} disabled={busy} onClick={() => onApply(isFull(q, W, H) ? null : q, clean)}>
          সোজা করো ও প্রশ্ন খোঁজো
        </Btn>
        <Btn icon={Wand2} disabled={busy} onClick={auto}>
          কোনা নিজে খুঁজে দাও
        </Btn>
        <Btn icon={Maximize} disabled={busy} onClick={() => setQ(fullQuad(source))}>
          পুরো ছবি নাও
        </Btn>
        <Btn variant="ghost" icon={X} disabled={busy} onClick={onCancel}>
          বাতিল
        </Btn>
      </div>
    </Card>
  );
}
