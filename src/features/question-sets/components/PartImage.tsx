"use client";
import React from "react";
import type { Part } from "../lib/types";

/** Shows a cropped part at a size that keeps its physical scale (page width = 900px). */
export function PartImage({ part, className = "" }: { part: Part; className?: string }) {
  return (
     
    <img src={part.src} alt="" draggable={false} className={`block h-auto max-w-full ${className}`} style={{ width: `${(part.w / part.pageWidth) * 900}px` }} />
  );
}
