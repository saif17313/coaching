"use client";

import React, { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, FileText, Pencil, Printer, Save, Users } from "lucide-react";
import toast from "react-hot-toast";
import { saveCqStripConfigAction } from "@/app/actions/omr";
import type { RollOption } from "./omr-setup-form";
import { Btn, btnCls, Card, Check, Chip, cx, Notice, Pill } from "@/features/question-sets/components/ui";

interface Props {
  examId: string;
  examStatus: string;
  /** The exam's total less the OMR sheet's MCQ full marks (the whole total with no OMR sheet). */
  cqFullMarks: number;
  hasMcqSheet: boolean;
  hasCqScans: boolean;
  defaultRollDigits: number;
  rollOptions: RollOption[];
  initial: { rollDigits: number; scanningOpen: boolean; stripCode: number } | null;
}

const BN = ["০", "১", "২", "৩", "৪", "৫", "৬", "৭", "৮", "৯"];
const bn = (n: number) => String(n).replace(/\d/g, (d) => BN[Number(d)]);

/**
 * CQ answer-script strips for an exam: a small slip with the student's roll
 * bubbles and the marks bubbles that the teacher fills after checking. The
 * phone reads roll and marks and writes the marks into the CQ part.
 */
export function CqStripForm({
  examId,
  examStatus,
  cqFullMarks,
  hasMcqSheet,
  hasCqScans,
  defaultRollDigits,
  rollOptions,
  initial,
}: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [rollDigits, setRollDigits] = useState(initial?.rollDigits ?? defaultRollDigits);
  const [scanningOpen, setScanningOpen] = useState(initial?.scanningOpen ?? true);
  const [error, setError] = useState<string | null>(null);

  const digitsLocked = hasCqScans && !!initial;
  const current = rollOptions.find((o) => o.digits === rollDigits);

  const save = () => {
    setError(null);
    startTransition(async () => {
      const res = await saveCqStripConfigAction(examId, { rollDigits, scanningOpen });
      if (!res.success) {
        setError(res.message);
        toast.error(res.message);
        return;
      }
      toast.success(initial ? "CQ স্ট্রিপের সেটিং সেভ হয়েছে।" : "এই পরীক্ষায় CQ স্ট্রিপ চালু হয়েছে।");
      router.refresh();
    });
  };

  const fact = (label: string, value: React.ReactNode, sub: string) => (
    <div className="rounded-xl bg-sunken px-4 py-3">
      <p className="text-sm text-muted">{label}</p>
      <p className="mt-0.5 text-base font-bold text-text">{value}</p>
      <p className="mt-0.5 text-sm text-muted">{sub}</p>
    </div>
  );

  return (
    <Card className="font-bengali">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line px-5 py-4 sm:px-6">
        <div className="min-w-0 max-w-2xl">
          <h2 className="text-lg font-bold text-text">CQ খাতার স্ট্রিপ</h2>
          <p className="mt-0.5 text-sm leading-relaxed text-muted">
            প্রতিটা CQ খাতায় একটা স্ট্রিপ: ছাত্র রোল ভরাট করে, খাতা দেখে আপনি নম্বর ভরাট করেন, ফোন সেটা CQ নম্বরে বসায়।
          </p>
        </div>
        {initial && <Pill tone="primary">স্ট্রিপ কোড {bn(initial.stripCode)} ({initial.stripCode})</Pill>}
      </div>

      <div className="space-y-6 px-5 py-5 sm:px-6">
        <div className="grid gap-3 sm:grid-cols-3">
          {fact("CQ এর পূর্ণ নম্বর", bn(cqFullMarks), hasMcqSheet ? "পরীক্ষার মোট থেকে OMR শিটের MCQ বাদে" : "পরীক্ষার পুরো নম্বর (OMR শিট নেই)")}
          {fact("নম্বরের বৃত্ত", "শতক, দশক, একক আর ½", `${bn(cqFullMarks)} এর বেশি এলে আটকে রাখা হয়`)}
          {fact("এক A4 পাতায়", "৪টা স্ট্রিপ", "দাগ ধরে কেটে প্রতিটা খাতায় লাগান")}
        </div>

        {cqFullMarks <= 0 && (
          <Notice tone="warning" icon={AlertTriangle}>
            OMR শিট পরীক্ষার পুরো নম্বর নিয়ে নিয়েছে, তাই স্ক্যান করার মতো CQ নম্বর বাকি নেই।
          </Notice>
        )}

        <section className="space-y-3 border-t border-line pt-5">
          <div>
            <h3 className="text-base font-bold text-text">স্ট্রিপে রোল কয় অঙ্কের</h3>
            {digitsLocked && <p className="mt-0.5 text-sm text-muted">এই পরীক্ষার স্ট্রিপ স্ক্যান হয়ে গেছে, তাই রোলের অঙ্ক আর বদলানো যাবে না।</p>}
          </div>
          <div className="flex flex-wrap gap-2" role="group" aria-label="স্ট্রিপে রোলের অঙ্ক">
            {rollOptions.map((o) => (
              <Chip key={o.digits} on={rollDigits === o.digits} disabled={digitsLocked} onClick={() => setRollDigits(o.digits)} className="disabled:opacity-60">
                {bn(o.digits)} অঙ্ক
                {o.collisions.length > 0 && <span className="font-normal text-danger">· {bn(o.collisions.length)}টা রোল মিলে যায়</span>}
              </Chip>
            ))}
          </div>
          {current && current.collisions.length > 0 && (
            <Notice tone="warning" icon={AlertTriangle}>
              <p className="font-semibold">এই ছাত্রদের রোল এক হয়ে যাবে, তাই তাদের স্ট্রিপ মেলানো যাবে না:</p>
              <ul className="mt-1 list-disc space-y-0.5 pl-5">
                {current.collisions.slice(0, 6).map((c) => (
                  <li key={c.roll}>
                    {c.roll}: {c.students.map((s) => `${s.name} (${s.code})`).join(", ")}
                  </li>
                ))}
              </ul>
            </Notice>
          )}
        </section>

        <section className="space-y-3 border-t border-line pt-5">
          <Check checked={scanningOpen} onChange={setScanningOpen} hint="চালু থাকলে ফোন থেকে এই পরীক্ষার CQ স্ট্রিপ নেওয়া হয়।">
            স্ক্যান চালু
          </Check>
          {examStatus === "RESULT_PUBLISHED" && (
            <Notice tone="warning" icon={AlertTriangle}>
              ফলাফল প্রকাশ হয়ে গেছে, তাই নতুন স্ট্রিপ আটকে থাকবে, প্রকাশ তুলে নিলে বসানো যাবে।
            </Notice>
          )}
          {error && (
            <Notice tone="danger" icon={AlertTriangle}>
              {error}
            </Notice>
          )}
        </section>

        {initial ? (
          <section className="space-y-3 border-t border-line pt-5">
            <h3 className="text-base font-bold text-text">প্রিন্ট</h3>
            <div className="grid gap-2 sm:grid-cols-3">
              <Link href={`/portal/exam-studio/exams/${examId}/omr/cq-strip?mode=names`} className={btnCls("secondary")}>
                <Users className="h-4 w-4" aria-hidden /> নামসহ স্ট্রিপ
              </Link>
              <Link href={`/portal/exam-studio/exams/${examId}/omr/cq-strip?mode=blank`} className={btnCls("secondary")}>
                <FileText className="h-4 w-4" aria-hidden /> খালি স্ট্রিপ
              </Link>
              <Link href={`/portal/exam-studio/exams/${examId}/omr/cq-sticker`} className={btnCls("secondary")}>
                <Pencil className="h-4 w-4" aria-hidden /> হাতে লেখার স্টিকার
              </Link>
            </div>
          </section>
        ) : (
          <p className={cx("flex items-center gap-2 text-sm text-muted")}>
            <Printer className="h-4 w-4" aria-hidden /> স্ট্রিপ চালু করলে প্রিন্টের বোতাম আসবে।
          </p>
        )}
      </div>

      <div className="flex justify-end border-t border-line px-5 py-4 sm:px-6">
        <Btn variant="primary" icon={Save} busy={pending} onClick={save} className="w-full sm:w-auto">
          {initial ? "CQ স্ট্রিপের সেটিং সেভ করুন" : "CQ স্ট্রিপ চালু করুন"}
        </Btn>
      </div>
    </Card>
  );
}
