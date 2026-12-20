"use client";
import React from "react";
import { Check } from "lucide-react";
import { cx } from "../ui";
import type { Step } from "@/lib/question-sets/generator";

const STEPS: { id: Step; label: string }[] = [
  { id: "pick", label: "প্রশ্ন বাছাই" },
  { id: "arrange", label: "কাগজ সাজানো" },
  { id: "finish", label: "প্রিন্ট ও যুক্ত করা" },
];

const BN = "০১২৩";

/** The three steps as pills: done ones are green and can be opened again, the current one is navy. */
export function Stepper({ step, done, onGo }: { step: Step; done: Partial<Record<Step, string>>; onGo: (s: Step) => void }) {
  const at = STEPS.findIndex((s) => s.id === step);
  return (
    <ol className="flex flex-wrap items-center gap-2" aria-label="ধাপ">
      {STEPS.map((s, i) => {
        const state = i < at ? "done" : i === at ? "current" : "next";
        const canGo = i < at || (i > at && !!done[STEPS[i - 1].id]);
        return (
          <li key={s.id} className="flex items-center gap-2">
            <button
              type="button"
              disabled={!canGo && state !== "current"}
              aria-current={state === "current" ? "step" : undefined}
              onClick={() => canGo && onGo(s.id)}
              className={cx(
                "inline-flex min-h-12 items-center gap-2 rounded-full px-4 text-[15px] font-semibold transition-colors duration-150 ease-out sm:min-h-10",
                state === "done" && "bg-success-soft text-success-ink hover:opacity-85",
                state === "current" && "bg-primary text-on-primary",
                state === "next" && "border border-line-strong bg-card text-muted disabled:cursor-default"
              )}
            >
              {state === "done" ? <Check className="h-4 w-4" aria-hidden /> : <span aria-hidden>{BN[i + 1]}.</span>}
              <span>
                {state === "done" && <span className="sr-only">{BN[i + 1]}. </span>}
                {s.label}
                {state === "done" && done[s.id] ? ` · ${done[s.id]}` : ""}
              </span>
            </button>
            {i < STEPS.length - 1 && <span aria-hidden className="hidden h-px w-6 bg-line-strong sm:block" />}
          </li>
        );
      })}
    </ol>
  );
}
