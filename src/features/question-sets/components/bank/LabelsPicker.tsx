"use client";
import React, { useState } from "react";
import { Plus, X } from "lucide-react";
import { Chip, Pill, inputCls } from "../ui";
import { DIFFICULTIES, DIFFICULTY_LABEL, SUGGESTED_TAGS, type Difficulty } from "@/lib/question-bank/model";

export function DifficultyPicker({ value, onChange, allowNone = true }: { value: Difficulty | null; onChange: (v: Difficulty | null) => void; allowNone?: boolean }) {
  return (
    <div className="flex flex-wrap gap-2" role="group" aria-label="কঠিনতা">
      {allowNone && (
        <Chip on={value === null} onClick={() => onChange(null)}>
          ঠিক করা নেই
        </Chip>
      )}
      {DIFFICULTIES.map((d) => (
        <Chip key={d} on={value === d} onClick={() => onChange(d)}>
          <span aria-hidden className={`h-2 w-2 rounded-full ${DOT[d]}`} />
          {DIFFICULTY_LABEL[d]}
        </Chip>
      ))}
    </div>
  );
}

/** Tags as chips: tap a suggested one, or type your own and press Enter. */
export function TagsPicker({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const [text, setText] = useState("");
  const add = (t: string) => {
    const v = t.trim();
    if (!v || value.includes(v) || value.length >= 20) return;
    onChange([...value, v.slice(0, 40)]);
  };
  const remove = (t: string) => onChange(value.filter((x) => x !== t));
  const suggested = SUGGESTED_TAGS.filter((t) => !value.includes(t));
  return (
    <div className="space-y-2">
      {value.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {value.map((t) => (
            <span key={t} className="inline-flex min-h-9 items-center gap-1 rounded-full bg-primary-soft pl-3 pr-1 text-sm font-semibold text-primary">
              {t}
              <button type="button" onClick={() => remove(t)} aria-label={`${t} ট্যাগ বাদ দিন`} className="grid h-8 w-8 place-items-center rounded-full hover:bg-primary-tint">
                <X className="h-4 w-4" aria-hidden />
              </button>
            </span>
          ))}
        </div>
      )}
      {suggested.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {suggested.map((t) => (
            <Chip key={t} onClick={() => add(t)} className="border-dashed text-muted">
              <Plus className="h-3.5 w-3.5" aria-hidden /> {t}
            </Chip>
          ))}
        </div>
      )}
      <input
        value={text}
        aria-label="নিজের ট্যাগ"
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === ",") {
            e.preventDefault();
            add(text);
            setText("");
          }
        }}
        onBlur={() => {
          if (text.trim()) {
            add(text);
            setText("");
          }
        }}
        placeholder="নিজের ট্যাগ লিখে Enter চাপুন"
        className={inputCls}
      />
    </div>
  );
}

const DOT: Record<Difficulty, string> = { EASY: "bg-success", MEDIUM: "bg-warning", HARD: "bg-danger" };

export function DifficultyBadge({ value }: { value: Difficulty | null }) {
  if (!value) return null;
  return <Pill tone={value === "EASY" ? "success" : value === "MEDIUM" ? "warning" : "danger"}>{DIFFICULTY_LABEL[value]}</Pill>;
}
