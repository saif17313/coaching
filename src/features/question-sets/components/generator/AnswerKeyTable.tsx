"use client";
import React from "react";
import { answerGrid, bn } from "@/lib/question-sets/generator";
import type { GeneratedSet } from "../../lib/types";
import { cx } from "../ui";

/** The answer key as a grid: a row per question, a column per set, "?" where no answer is given. */
export function AnswerKeyTable({ sets, compact }: { sets: Pick<GeneratedSet, "code" | "answers">[]; compact?: boolean }) {
  const g = answerGrid(sets);
  const per = 25;
  const chunks = Array.from({ length: Math.ceil(g.questions / per) }, (_, i) => i * per);
  return (
    <div className={cx("rounded-2xl bg-card p-4", !compact && "shadow-paper")}>
      <div className="grid gap-4 [grid-template-columns:repeat(auto-fill,minmax(min(100%,200px),1fr))]">
        {chunks.map((start) => (
          <table key={start} className="w-full text-center text-[15px] tabular-nums">
            <thead>
              <tr className="border-b border-line text-sm text-muted">
                <th scope="col" className="py-1.5 font-semibold">
                  প্রশ্ন
                </th>
                {g.rows.map((r) => (
                  <th key={r.code} scope="col" className="py-1.5 font-semibold">
                    {r.code}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {Array.from({ length: Math.min(per, g.questions - start) }, (_, k) => start + k).map((i) => (
                <tr key={i} className="border-b border-line last:border-0">
                  <th scope="row" className="py-1 font-medium text-muted">
                    {bn(i + 1)}
                  </th>
                  {g.rows.map((r) => (
                    <td key={r.code} className={cx("py-1 font-semibold", r.answers[i] === "?" ? "bg-warning-soft text-warning-ink" : "text-text")}>
                      {r.answers[i]}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        ))}
      </div>
      {g.missing > 0 && (
        <p className="mt-3 text-sm text-muted">“?” মানে উত্তর দেওয়া নেই। ঐ প্রশ্নে কেউ নম্বর পাবে না, যতক্ষণ না উত্তর দেন।</p>
      )}
    </div>
  );
}
