import React, { useMemo } from "react";
import { encodeQr } from "@/lib/qr";

/** A QR code as crisp SVG squares, with the standard 4-module quiet zone. */
export function QrSvg({ text, sizePx = 220, label }: { text: string; sizePx?: number; label: string }) {
  const qr = useMemo(() => encodeQr(text), [text]);
  const n = qr.size + 8;
  const path = useMemo(() => {
    const parts: string[] = [];
    qr.modules.forEach((row, y) =>
      row.forEach((dark, x) => {
        if (dark) parts.push(`M${x + 4} ${y + 4}h1v1h-1z`);
      })
    );
    return parts.join("");
  }, [qr]);
  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`0 0 ${n} ${n}`}
      width={sizePx}
      height={sizePx}
      shapeRendering="crispEdges"
      className="rounded-xl bg-white"
    >
      <rect width={n} height={n} fill="#FFFFFF" />
      <path d={path} fill="#000000" />
    </svg>
  );
}
