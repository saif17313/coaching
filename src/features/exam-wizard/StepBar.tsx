"use client";
import React from "react";
import { Check } from "lucide-react";
import { cx } from "@/features/question-sets/components/ui";

export const WIZARD_STEPS = ["ব্যাচ ও নাম", "প্রশ্ন", "নম্বর", "প্রিন্ট", "স্ক্যান ও ফল"] as const;
export type WizardStep = 1 | 2 | 3 | 4 | 5;
const BN = "০১২৩৪৫";

/**
 * The five steps as a line of numbered dots under one bar (owner, 2026-12-26: "উপরে ধাপের দাগ").
 * Done steps are green and open again with a tap; later steps open once the step before is done.
 */
export function StepBar({ step, reached, onGo }: { step: WizardStep; reached: WizardStep; onGo?: (s: WizardStep) => void }) {
  return (
    <nav aria-label="ধাপ" className="space-y-2">
      <p className="text-[15px] font-semibold text-muted">
        ধাপ {BN[step]}/৫ · <span className="text-text">{WIZARD_STEPS[step - 1]}</span>
      </p>
      <ol className="grid grid-cols-5 gap-1">
        {WIZARD_STEPS.map((label, i) => {
          const s = (i + 1) as WizardStep;
          const state = s < step ? "done" : s === step ? "current" : "next";
          const can = !!onGo && s !== step && s <= reached;
          return (
            <li key={label} className="min-w-0">
              <button
                type="button"
                disabled={!can}
                aria-current={state === "current" ? "step" : undefined}
                aria-label={`ধাপ ${BN[s]}: ${label}`}
                onClick={() => can && onGo?.(s)}
                className="group flex w-full flex-col items-center gap-1 disabled:cursor-default"
              >
                <span
                  className={cx(
                    "h-1.5 w-full rounded-full transition-colors duration-150",
                    state === "done" && "bg-success",
                    state === "current" && "bg-primary",
                    state === "next" && (s <= reached ? "bg-primary-soft" : "bg-line-strong")
                  )}
                />
                <span
                  className={cx(
                    "grid h-7 w-7 place-items-center rounded-full text-sm font-bold",
                    state === "done" && "bg-success-soft text-success-ink",
                    state === "current" && "bg-primary text-on-primary",
                    state === "next" && "bg-sunken text-muted"
                  )}
                >
                  {state === "done" ? <Check className="h-4 w-4" aria-hidden /> : BN[s]}
                </span>
                <span className={cx("truncate text-xs leading-tight", state === "current" ? "font-semibold text-text" : "text-muted")}>{label}</span>
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
