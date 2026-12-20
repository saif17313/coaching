"use client";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, ArrowLeft, CheckCircle2, Keyboard, ListChecks, Save, Shuffle, Trash2 } from "lucide-react";
import { Btn, Card, ConfirmDialog, Field, IconBtn, Notice, Pill, StatusChip, cx, textareaCls } from "./ui";
import { PartImage } from "./PartImage";
import { OPTIONS, type Answer, type BankItem } from "../lib/types";
import { toBn } from "../lib/layout";
import type { Draft } from "../lib/items";

interface Props {
  draft: Draft;
  setDraft: React.Dispatch<React.SetStateAction<Draft | null>>;
  /** creative questions: nothing to answer, only to look over before saving */
  cq?: boolean;
  onBack: () => void;
  onSave: (items: BankItem[], thenGenerate: boolean) => Promise<void>;
}

const KEY_MAP: Record<string, Exclude<Answer, "">> = {
  "1": "ক", "2": "খ", "3": "গ", "4": "ঘ",
  "১": "ক", "২": "খ", "৩": "গ", "৪": "ঘ",
  a: "ক", b: "খ", c: "গ", d: "ঘ",
  ক: "ক", খ: "খ", গ: "গ", ঘ: "ঘ",
};

export function AnswerView({ draft, setDraft, cq = false, onBack, onSave }: Props) {
  const [current, setCurrent] = useState(0);
  const [bulk, setBulk] = useState("");
  const [saving, setSaving] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState<string | null>(null);
  const rowRefs = useRef<Record<number, HTMLDivElement | null>>({});

  const flat = useMemo(() => draft.items.flatMap((it) => it.questions.map((q) => ({ item: it, q }))), [draft.items]);
  const answered = flat.filter((f) => f.q.answer).length;

  const setAnswer = (qid: string, a: Answer) =>
    setDraft((d) => d && { ...d, items: d.items.map((it) => ({ ...it, questions: it.questions.map((q) => (q.id === qid ? { ...q, answer: a } : q)) })) });

  const removeQuestion = (qid: string) =>
    setDraft((d) => d && { ...d, items: d.items.map((it) => ({ ...it, questions: it.questions.filter((q) => q.id !== qid) })).filter((it) => it.questions.length > 0) });

  const go = (i: number) => {
    const n = Math.max(0, Math.min(flat.length - 1, i));
    setCurrent(n);
    rowRefs.current[n]?.scrollIntoView({ block: "center", behavior: "smooth" });
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT")) return;
      // a dialog is open over the page
      if (document.querySelector("[data-modal]")) return;
      const a = cq ? undefined : KEY_MAP[e.key.toLowerCase()];
      if (a && flat[current]) {
        e.preventDefault();
        setAnswer(flat[current].q.id, a);
        go(current + 1);
      } else if (e.key === "ArrowDown" || e.key === "Enter") {
        e.preventDefault();
        go(current + 1);
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        go(current - 1);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current, flat, cq]);

  const applyBulk = () => {
    const letters = Array.from(bulk.toLowerCase())
      .map((ch) => KEY_MAP[ch])
      .filter(Boolean) as Exclude<Answer, "">[];
    if (!letters.length) return;
    const byId = new Map<string, Answer>();
    flat.forEach((f, i) => {
      if (i < letters.length) byId.set(f.q.id, letters[i]);
    });
    setDraft((d) => d && { ...d, items: d.items.map((it) => ({ ...it, questions: it.questions.map((q) => (byId.has(q.id) ? { ...q, answer: byId.get(q.id)! } : q)) })) });
  };

  const save = async (gen: boolean) => {
    setSaving(true);
    try {
      await onSave(draft.items, gen);
    } finally {
      setSaving(false);
    }
  };

  const allDone = cq ? flat.length > 0 : answered === flat.length && flat.length > 0;
  const pct = flat.length ? Math.round((answered / flat.length) * 100) : 0;
  const removing = flat.find((f) => f.q.id === confirmRemove) ?? null;

  let idx = -1;
  return (
    <div className="space-y-4 font-bengali">
      <div className="flex flex-wrap items-center gap-3">
        <Btn variant="ghost" icon={ArrowLeft} onClick={onBack}>
          বক্স ঠিক করায় ফেরো
        </Btn>
        {cq ? (
          <StatusChip tone="success" icon={CheckCircle2}>
            সৃজনশীল প্রশ্ন {toBn(flat.length)}টা
          </StatusChip>
        ) : (
          <StatusChip tone={allDone ? "success" : "warning"} icon={allDone ? CheckCircle2 : AlertTriangle}>
            উত্তর দেওয়া হয়েছে {toBn(answered)}/{toBn(flat.length)}
          </StatusChip>
        )}
      </div>

      {draft.warnings.length > 0 && (
        <Notice tone="warning" icon={AlertTriangle}>
          <ul className="space-y-1">
            {draft.warnings.map((w, i) => (
              <li key={i}>{w}</li>
            ))}
          </ul>
        </Notice>
      )}

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="space-y-3">
          {draft.items.map((it) => (
            <Card key={it.id} className={cx("p-3 sm:p-4", it.kind === "group" && "border-warning")}>
              {it.kind === "group" && (
                <div className="mb-3 space-y-2 rounded-xl bg-warning-soft/50 p-3">
                  <Pill tone="warning">উদ্দীপক · পরের {toBn(it.questions.length)}টা প্রশ্ন এর সাথে একসাথে থাকবে</Pill>
                  <p className="text-[15px] font-semibold text-text">নিচের তথ্যের আলোকে [নতুন নম্বর] নং প্রশ্নের উত্তর দাও:</p>
                  {it.stimulus.map((p, i) => (
                    <PartImage key={i} part={p} />
                  ))}
                </div>
              )}
              <div className="space-y-2">
                {it.questions.map((q) => {
                  idx++;
                  const i = idx;
                  const shuffles = q.parts.some((p) => p.opts);
                  return (
                    <div
                      key={q.id}
                      ref={(el) => {
                        rowRefs.current[i] = el;
                      }}
                      onClick={() => setCurrent(i)}
                      className={cx(
                        "flex flex-col gap-3 rounded-xl border p-3 transition-colors duration-150 ease-out md:flex-row md:items-center",
                        i === current ? "border-primary bg-primary-tint ring-2 ring-primary-soft" : "border-transparent hover:border-line"
                      )}
                    >
                      <div className="flex min-w-0 flex-1 gap-2">
                        <span className="mt-1 w-8 shrink-0 text-right text-base font-bold text-primary">{toBn(i + 1)}.</span>
                        <div className="min-w-0 space-y-1">
                          {q.parts.map((p, k) => (
                            <PartImage key={k} part={p} />
                          ))}
                        </div>
                      </div>
                      <div className="flex shrink-0 flex-wrap items-center gap-2 md:flex-col md:items-end">
                        {cq ? (
                          <IconBtn
                            icon={Trash2}
                            label={`${toBn(i + 1)} নং প্রশ্নটা বাদ দাও`}
                            danger
                            onClick={(e) => {
                              e.stopPropagation();
                              setConfirmRemove(q.id);
                            }}
                          />
                        ) : (
                        <>
                        <div role="radiogroup" aria-label={`${toBn(i + 1)} নং প্রশ্নের উত্তর`} className="flex gap-2">
                          {OPTIONS.map((o) => {
                            const on = q.answer === o;
                            return (
                              <button
                                key={o}
                                type="button"
                                role="radio"
                                aria-checked={on}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setAnswer(q.id, on ? "" : o);
                                  if (!on) go(i + 1);
                                }}
                                className={cx(
                                  "h-12 w-12 rounded-full border-2 text-lg font-bold transition-colors duration-150 ease-out focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:h-11 sm:w-11",
                                  on ? "border-primary bg-primary text-on-primary" : "border-line-strong bg-card text-text hover:border-primary"
                                )}
                              >
                                {o}
                              </button>
                            );
                          })}
                        </div>
                        <div className="flex items-center gap-1">
                          <Pill tone={shuffles ? "success" : "warning"}>{shuffles ? "অপশন এলোমেলো হবে" : "অপশন যেমন আছে থাকবে"}</Pill>
                          <IconBtn
                            icon={Trash2}
                            label={`${toBn(i + 1)} নং প্রশ্নটা বাদ দাও`}
                            danger
                            onClick={(e) => {
                              e.stopPropagation();
                              setConfirmRemove(q.id);
                            }}
                          />
                        </div>
                        </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </Card>
          ))}
        </div>
        <aside className="space-y-3 xl:sticky xl:top-4 xl:self-start">
          {cq ? (
            <Card className="space-y-2 p-4 text-[15px] leading-relaxed text-muted">
              <p className="flex items-center gap-2 text-base font-bold text-text">
                <ListChecks className="h-5 w-5 text-primary" aria-hidden /> কী দেখে নেবে
              </p>
              <p>সৃজনশীল প্রশ্নে উত্তর বসাতে হয় না। প্রতিটা প্রশ্নে উদ্দীপক, চিত্র আর ক-খ-গ-ঘ সব এসেছে কিনা দেখে নাও।</p>
              <p>কিছু বাদ পড়লে &ldquo;বক্স ঠিক করায় ফেরো&rdquo; চেপে বক্স বড় করো, তারপর আবার কাটো।</p>
              <p>ব্যাংকে প্রশ্নগুলো সৃজনশীল হিসেবে উঠবে। অধ্যায় দেওয়া থাকলে সাথে সাথে প্রস্তুত হবে।</p>
            </Card>
          ) : (
          <>
          <Card className="space-y-2 p-4 text-[15px] leading-relaxed text-muted">
            <p className="flex items-center gap-2 text-base font-bold text-text">
              <Keyboard className="h-5 w-5 text-primary" aria-hidden /> তাড়াতাড়ি উত্তর দেওয়ার উপায়
            </p>
            <p>কিবোর্ডে ১-৪ বা ক-ঘ (অথবা 1-4 / a-d) চাপো। উত্তর বসে যাবে আর পরের প্রশ্নে চলে যাবে। ↑ ↓ দিয়ে আগে-পরে যাও।</p>
          </Card>
          <Card className="space-y-3 p-4">
            <Field label="সব উত্তর একসাথে লেখো" hint="১ নং থেকে পরপর, যেমন: কখগঘকখ... বা 1 2 3 4">
              {(id) => <textarea id={id} value={bulk} onChange={(e) => setBulk(e.target.value)} rows={3} className={textareaCls} placeholder="কখগঘ খগকঘ ..." />}
            </Field>
            <Btn icon={ListChecks} onClick={applyBulk} disabled={!bulk.trim()} className="w-full">
              বসিয়ে দাও
            </Btn>
          </Card>
          </>
          )}
        </aside>
      </div>

      {/* save */}
      <div className="sticky bottom-0 z-20 -mx-4 border-t border-line bg-card/95 px-4 py-3 shadow-sheet backdrop-blur sm:mx-0 sm:rounded-2xl sm:border">
        <div className="flex flex-wrap items-center gap-3">
          {cq ? (
            <p className="min-w-40 flex-1 text-[15px] font-semibold text-text">সব ঠিক থাকলে {toBn(flat.length)}টা প্রশ্ন ব্যাংকে তোলো</p>
          ) : (
          <div className="min-w-40 flex-1">
            <p className="text-[15px] font-semibold text-text">
              {allDone ? "সব প্রশ্নের উত্তর দেওয়া হয়ে গেছে" : `আরও ${toBn(flat.length - answered)}টার উত্তর বাকি`}
            </p>
            <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-sunken" role="progressbar" aria-valuemin={0} aria-valuemax={flat.length} aria-valuenow={answered} aria-label="উত্তর দেওয়ার অগ্রগতি">
              <div className={cx("h-full rounded-full transition-[width] duration-300 ease-out", allDone ? "bg-success" : "bg-primary")} style={{ width: `${pct}%` }} />
            </div>
          </div>
          )}
          {/* the set generator takes MCQ only for now, so a creative question is saved to the bank */}
          <Btn variant={cq ? "primary" : undefined} icon={Save} busy={saving} disabled={!flat.length} onClick={() => void save(false)}>
            ব্যাংকে সেভ করো
          </Btn>
          {!cq && (
            <Btn variant="primary" icon={Shuffle} disabled={saving} onClick={() => void save(true)}>
              সেভ করে সেট বানাও
            </Btn>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={!!removing}
        title="প্রশ্নটা বাদ দেবে?"
        confirm="প্রশ্নটা বাদ দাও"
        danger
        onCancel={() => setConfirmRemove(null)}
        onConfirm={() => {
          if (confirmRemove) removeQuestion(confirmRemove);
          setConfirmRemove(null);
        }}
      >
        কাটা প্রশ্নটা এই তালিকা থেকে চলে যাবে, ব্যাংকে উঠবে না। লাগলে বক্স ঠিক করায় ফিরে আবার কাটতে হবে।
      </ConfirmDialog>
    </div>
  );
}
