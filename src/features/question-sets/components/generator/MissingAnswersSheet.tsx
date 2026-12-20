"use client";
/** Every question without an answer in one place, with ক খ গ ঘ beside each, saved to the bank at once. */
import React, { useEffect, useState } from "react";
import { bn } from "@/lib/question-sets/generator";
import { OPTIONS, type Answer, type BankItem, type GeneratedSet } from "../../lib/types";
import { PartImage } from "../PartImage";
import { Btn, Sheet, cx } from "../ui";

export function MissingAnswersSheet({
  open,
  items,
  sets,
  onClose,
  onSave,
}: {
  open: boolean;
  items: BankItem[];
  sets: GeneratedSet[] | null;
  onClose: () => void;
  onSave: (answers: Record<string, Answer>) => Promise<void>;
}) {
  const [picked, setPicked] = useState<Record<string, Answer>>({});
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) setPicked({});
  }, [open]);

  // the number each question has on the first set, so it matches what the teacher sees
  const noOf = new Map<string, number>();
  const first = sets?.[0];
  if (first) {
    let n = 0;
    for (const o of first.order) for (const id of o.questionIds) noOf.set(id, ++n);
  } else {
    let n = 0;
    for (const it of items) for (const q of it.questions) noOf.set(q.id, ++n);
  }
  const missing = items.flatMap((it) => it.questions.filter((q) => !q.answer)).sort((a, b) => (noOf.get(a.id) ?? 0) - (noOf.get(b.id) ?? 0));
  const count = Object.values(picked).filter(Boolean).length;
  const setLabel = first ? `সেট ${first.code}-এর` : "কাগজের";

  return (
    <Sheet
      open={open}
      title={`${bn(missing.length)}টা প্রশ্নের উত্তর দিন`}
      description="যে উত্তর দেবেন, সেটা প্রশ্ন ব্যাংকেও সেভ হবে, পরের বার আর দিতে হবে না।"
      onClose={onClose}
      footer={
        <>
          <Btn onClick={onClose}>পরে দেব</Btn>
          <Btn
            variant="primary"
            busy={busy}
            disabled={count === 0}
            onClick={async () => {
              setBusy(true);
              try {
                await onSave(picked);
              } finally {
                setBusy(false);
              }
            }}
          >
            ব্যাংকে সেভ করুন
          </Btn>
        </>
      }
    >
      {missing.length === 0 ? (
        <p className="py-6 text-center text-[15px] text-muted">সব প্রশ্নের উত্তর দেওয়া আছে।</p>
      ) : (
        <ul className="space-y-5">
          {missing.map((q) => (
            <li key={q.id} className="space-y-3 border-b border-line pb-5 last:border-0">
              <p className="text-sm font-semibold text-muted">
                {setLabel} {bn(noOf.get(q.id) ?? 0)} নং প্রশ্ন
              </p>
              <div className="space-y-1 overflow-hidden">
                {q.parts.map((p, i) => (
                  <PartImage key={i} part={p} />
                ))}
              </div>
              <div role="radiogroup" aria-label={`${bn(noOf.get(q.id) ?? 0)} নং প্রশ্নের উত্তর`} className="flex gap-2">
                {OPTIONS.map((o) => {
                  const on = picked[q.id] === o;
                  return (
                    <button
                      key={o}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      onClick={() => setPicked((p) => ({ ...p, [q.id]: on ? "" : o }))}
                      className={cx(
                        "grid h-12 w-12 place-items-center rounded-full border-2 text-lg font-bold transition-colors duration-150",
                        on ? "border-primary bg-primary text-on-primary" : "border-line-strong bg-card text-text hover:border-primary"
                      )}
                    >
                      {o}
                    </button>
                  );
                })}
              </div>
            </li>
          ))}
        </ul>
      )}
    </Sheet>
  );
}
