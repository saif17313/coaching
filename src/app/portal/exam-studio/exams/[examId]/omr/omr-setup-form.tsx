"use client";

import React, { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Lock, Save, Wand2 } from "lucide-react";
import toast from "react-hot-toast";
import { saveOmrConfigAction } from "@/app/actions/omr";
import { OMR_OPTION_LABELS } from "@/lib/omr/grading";
import { parseKeyText } from "@/lib/omr/key-text";
import { bnNum } from "@/lib/results/insights";
import { Btn, Card, Check, Chip, cx, Field, inputCls, Notice, Pill, Segmented } from "@/features/question-sets/components/ui";

export interface RollOption {
  digits: number;
  collisions: Array<{ roll: string; students: Array<{ name: string; code: string }> }>;
  noRoll: Array<{ name: string; code: string }>;
}

interface Initial {
  questionCount: number;
  setCount: number;
  rollDigits: number;
  marksPerQuestion: number;
  negativeMarks: number;
  answerKeys: Array<Array<number | null>>;
  scanningOpen: boolean;
  sheetCode: string;
}

interface Props {
  examId: string;
  totalMarks: number;
  examStatus: string;
  hasScans: boolean;
  rollOptions: RollOption[];
  initial: Initial | null;
}

const SET_LABELS = ["ক", "খ", "গ", "ঘ"];

function resizeKeys(keys: Array<Array<number | null>>, sets: number, questions: number) {
  return Array.from({ length: sets }, (_, s) =>
    Array.from({ length: questions }, (_, q) => keys[s]?.[q] ?? null)
  );
}

export function OmrSetupForm({ examId, totalMarks, examStatus, hasScans, rollOptions, initial }: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [questionCount, setQuestionCount] = useState(initial?.questionCount ?? Math.min(100, Math.max(1, Math.round(totalMarks))));
  const [setCount, setSetCount] = useState(initial?.setCount ?? 1);
  const [rollDigits, setRollDigits] = useState(initial?.rollDigits ?? 3);
  const [marksPerQuestion, setMarksPerQuestion] = useState(initial?.marksPerQuestion ?? 1);
  const [negativeMarks, setNegativeMarks] = useState(initial?.negativeMarks ?? 0);
  const [scanningOpen, setScanningOpen] = useState(initial?.scanningOpen ?? true);
  const [keys, setKeys] = useState(() => resizeKeys(initial?.answerKeys ?? [], initial?.setCount ?? 1, initial?.questionCount ?? questionCount));
  const [activeSet, setActiveSet] = useState(0);
  const [keyText, setKeyText] = useState("");
  const [error, setError] = useState<string | null>(null);

  const sheetLocked = hasScans && !!initial;
  const sized = useMemo(() => resizeKeys(keys, setCount, questionCount), [keys, setCount, questionCount]);
  const option = rollOptions.find((o) => o.digits === rollDigits);
  const suggestion = rollOptions.find((o) => o.collisions.length === 0)?.digits ?? null;
  const fullMarks = Math.round(questionCount * marksPerQuestion * 100) / 100;
  const filled = sized[Math.min(activeSet, setCount - 1)]?.filter((k) => k !== null).length ?? 0;

  const setAnswer = (s: number, q: number, o: number) => {
    setKeys((prev) => {
      const next = resizeKeys(prev, setCount, questionCount);
      next[s][q] = next[s][q] === o ? null : o;
      return next;
    });
  };

  const applyKeyText = () => {
    const parsed = parseKeyText(keyText);
    if (parsed.length === 0) {
      toast.error("উত্তর লিখুন ক খ গ ঘ, a b c d বা 1 2 3 4 দিয়ে।");
      return;
    }
    setKeys((prev) => {
      const next = resizeKeys(prev, setCount, questionCount);
      for (let q = 0; q < questionCount && q < parsed.length; q++) next[activeSet][q] = parsed[q];
      return next;
    });
    if (parsed.length !== questionCount) {
      toast(`${bnNum(questionCount)}টা প্রশ্নের জন্য ${bnNum(parsed.length)}টা উত্তর লেখা হয়েছে।`);
    }
    setKeyText("");
  };

  const save = () => {
    setError(null);
    startTransition(async () => {
      const res = await saveOmrConfigAction(examId, {
        questionCount,
        setCount,
        rollDigits,
        marksPerQuestion,
        negativeMarks,
        answerKeys: sized,
        scanningOpen,
      });
      if (!res.success) {
        setError(res.message);
        toast.error(res.message);
        return;
      }
      const regraded = res.data?.regraded ?? 0;
      toast.success(regraded > 0 ? `সেভ হয়েছে। নতুন উত্তরমালায় ${bnNum(regraded)}টা ফল আবার মিলানো হয়েছে।` : "OMR সেটিং সেভ হয়েছে।");
      router.refresh();
    });
  };

  const numberField = (
    label: string,
    value: number,
    onChange: (v: number) => void,
    opts: { min: number; max?: number; step?: number; disabled?: boolean; hint?: string }
  ) => (
    <Field label={label} hint={opts.hint}>
      {(id) => (
        <input
          id={id}
          type="number"
          inputMode="decimal"
          min={opts.min}
          max={opts.max}
          step={opts.step}
          disabled={opts.disabled}
          value={value}
          onChange={(e) => onChange(Number(e.target.value) || 0)}
          className={cx(inputCls, "disabled:bg-sunken disabled:text-muted")}
        />
      )}
    </Field>
  );

  return (
    <Card className="font-bengali">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line px-5 py-4 sm:px-6">
        <div className="min-w-0">
          <h2 className="text-lg font-bold text-text">OMR শিট আর উত্তরমালা</h2>
          <p className="mt-0.5 text-sm text-muted">প্রশ্ন, সেট, নম্বর আর প্রতিটা সেটের সঠিক উত্তর।</p>
        </div>
        {initial && <Pill tone="primary">শিট কোড {initial.sheetCode}</Pill>}
      </div>

      <div className="space-y-6 px-5 py-5 sm:px-6">
        {sheetLocked && (
          <Notice tone="neutral" icon={Lock}>
            স্ক্যান আসা শুরু হয়েছে, তাই প্রশ্ন সংখ্যা, সেট আর রোলের অঙ্ক আর বদলানো যাবে না। উত্তরমালা আর নম্বর বদলানো যাবে, সেভ করলে আগের স্ক্যানগুলো নতুন করে মেলানো হবে।
          </Notice>
        )}

        {/* Sheet shape and marks */}
        <section className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {numberField("প্রশ্ন সংখ্যা", questionCount, (v) => setQuestionCount(Math.max(1, Math.min(100, v || 1))), {
              min: 1,
              max: 100,
              disabled: sheetLocked,
              hint: "সর্বোচ্চ ১০০",
            })}
            {numberField("প্রতি প্রশ্নে নম্বর", marksPerQuestion, setMarksPerQuestion, { min: 0.25, step: 0.25 })}
            {numberField("প্রতি ভুলে কাটা যাবে", negativeMarks, setNegativeMarks, { min: 0, step: 0.25, hint: "না কাটলে ০" })}
          </div>
          <div className="grid gap-1.5">
            <span className="text-sm font-semibold text-muted">সেট</span>
            <Segmented
              label="সেট কয়টা"
              value={setCount}
              disabled={sheetLocked}
              onChange={(v) => {
                setSetCount(v);
                setActiveSet(0);
              }}
              options={[
                { value: 1, label: "১টা", title: "সেট কোড ছাড়া" },
                { value: 2, label: "ক খ" },
                { value: 3, label: "ক খ গ" },
                { value: 4, label: "ক খ গ ঘ" },
              ]}
            />
          </div>
          <p className={cx("text-[15px]", fullMarks > totalMarks ? "font-semibold text-danger" : "text-muted")}>
            শিটে মোট নম্বর {bnNum(fullMarks)}, পরীক্ষার মোট {bnNum(totalMarks)}। কারো নম্বর ০ এর নিচে গেলে ০ ধরা হয়।
          </p>
        </section>

        {/* Roll digits */}
        <section className="space-y-3 border-t border-line pt-5">
          <div>
            <h3 className="text-base font-bold text-text">শিটে রোল কয় অঙ্কের</h3>
            <p className="mt-0.5 text-sm leading-relaxed text-muted">
              রোল হলো ছাত্রের Student ID-র শেষ কয়টা অঙ্ক। ৫ অঙ্ক রাখলে ছাত্র পুরো ID লেখে (যেমন 28001), ৩ অঙ্ক রাখলে শেষ তিনটা (001)। শুধু এই ব্যাচের ছাত্রদের মধ্যে মেলানো হয়।
            </p>
          </div>
          <div className="flex flex-wrap gap-2" role="group" aria-label="রোলের অঙ্ক">
            {rollOptions.map((o) => (
              <Chip key={o.digits} on={rollDigits === o.digits} disabled={sheetLocked} onClick={() => setRollDigits(o.digits)} className="disabled:opacity-60">
                {bnNum(o.digits)} অঙ্ক
                <span className={cx("font-normal", o.collisions.length > 0 ? "text-danger" : "text-muted")}>
                  · {o.collisions.length === 0 ? "কোনো মিল নেই" : `${bnNum(o.collisions.length)}টা রোল মিলে যায়`}
                </span>
              </Chip>
            ))}
          </div>
          {option && option.collisions.length > 0 && (
            <Notice tone="warning" icon={AlertTriangle}>
              <p className="font-semibold">এই ছাত্রদের রোল এক হয়ে যাবে, তাই তাদের শিট মেলানো যাবে না:</p>
              <ul className="mt-1 list-disc space-y-0.5 pl-5">
                {option.collisions.map((c) => (
                  <li key={c.roll}>
                    {c.roll}: {c.students.map((s) => `${s.name} (${s.code})`).join(", ")}
                  </li>
                ))}
              </ul>
              <p className="mt-1">
                {suggestion ? `${bnNum(suggestion)} অঙ্ক নিলে আর মিলবে না।` : "সবচেয়ে বেশি অঙ্কেও মিলে যায়, এদের একজনের কোড বদলাতে হবে।"}
              </p>
            </Notice>
          )}
          {option && option.noRoll.length > 0 && (
            <Notice tone="warning" icon={AlertTriangle}>
              এদের কোডে কোনো অঙ্ক নেই, তাই শিট মেলানো যাবে না: {option.noRoll.map((s) => `${s.name} (${s.code})`).join(", ")}
            </Notice>
          )}
        </section>

        {/* Answer key */}
        <section className="space-y-4 border-t border-line pt-5">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-text">উত্তরমালা</h3>
              <p className="mt-0.5 text-sm text-muted">
                {bnNum(filled)}/{bnNum(questionCount)}টার উত্তর দেওয়া। একই উত্তরে আবার চাপলে প্রশ্নটা হিসাবের বাইরে থাকে।
              </p>
            </div>
            {setCount > 1 && (
              <div className="w-full sm:w-auto sm:min-w-64">
                <Segmented
                  label="কোন সেটের উত্তরমালা"
                  value={activeSet}
                  onChange={setActiveSet}
                  options={Array.from({ length: setCount }, (_, s) => ({ value: s, label: `সেট ${SET_LABELS[s]}` }))}
                />
              </div>
            )}
          </div>

          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              value={keyText}
              onChange={(e) => setKeyText(e.target.value)}
              aria-label="একবারে উত্তর লিখুন"
              placeholder="একবারে লিখুন: কখগঘ… বা abcd… বা 1234… (বাদ দিতে -)"
              className={cx(inputCls, "flex-1")}
            />
            <Btn icon={Wand2} onClick={applyKeyText}>
              সেট {SET_LABELS[activeSet]} ভরুন
            </Btn>
          </div>

          <div className="grid gap-x-6 gap-y-1.5 rounded-xl bg-sunken p-3 sm:grid-cols-2 sm:p-4 lg:grid-cols-4">
            {Array.from({ length: questionCount }, (_, q) => (
              <div key={q} className="flex items-center gap-1.5" role="group" aria-label={`প্রশ্ন ${bnNum(q + 1)}`}>
                <span className="w-8 shrink-0 text-right text-sm font-bold text-muted">{bnNum(q + 1)}</span>
                {OMR_OPTION_LABELS.map((label, o) => {
                  const on = sized[activeSet]?.[q] === o;
                  return (
                    <button
                      key={o}
                      type="button"
                      onClick={() => setAnswer(activeSet, q, o)}
                      aria-pressed={on}
                      aria-label={`প্রশ্ন ${bnNum(q + 1)}, উত্তর ${label}`}
                      className={cx(
                        "grid h-11 w-11 place-items-center rounded-full border text-[15px] font-bold transition-colors duration-150 ease-out focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary sm:h-8 sm:w-8 sm:text-sm",
                        on ? "border-primary bg-primary text-on-primary" : "border-line-strong bg-card text-muted hover:border-primary hover:text-primary"
                      )}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
        </section>

        <section className="space-y-3 border-t border-line pt-5">
          <Check checked={scanningOpen} onChange={setScanningOpen} hint="চালু থাকলে ফোন থেকে এই পরীক্ষার স্ক্যান নেওয়া হয়।">
            স্ক্যান চালু
          </Check>
          {examStatus === "RESULT_PUBLISHED" && (
            <Notice tone="warning" icon={AlertTriangle}>
              ফলাফল প্রকাশ হয়ে গেছে, তাই নতুন স্ক্যান আটকে থাকবে, প্রকাশ তুলে নিলে বসানো যাবে।
            </Notice>
          )}
          {error && (
            <Notice tone="danger" icon={AlertTriangle}>
              {error}
            </Notice>
          )}
        </section>
      </div>

      <div className="flex justify-end border-t border-line px-5 py-4 sm:px-6">
        <Btn variant="primary" icon={Save} busy={pending} onClick={save} className="w-full sm:w-auto">
          OMR সেটিং সেভ করুন
        </Btn>
      </div>
    </Card>
  );
}
