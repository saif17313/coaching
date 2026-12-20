"use client";

import React, { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Inbox, Smartphone, Trash2 } from "lucide-react";
import toast from "react-hot-toast";
import { applyScanAction, assignScanAction, discardScanAction } from "@/app/actions/omr";
import { bnNum } from "@/lib/results/insights";
import { Btn, ConfirmDialog, cx, EmptyState, inputCls, Pill, StatusChip } from "@/features/question-sets/components/ui";

export interface ScanRow {
  id: string;
  examId: string;
  examName: string;
  roll: string;
  setIndex: number | null;
  score: number | null;
  status: "APPLIED" | "UNMATCHED" | "HELD" | "DISCARDED";
  reason: string | null;
  studentLabel: string | null;
  hasStudent: boolean;
  scannedAt: string;
  deviceName: string | null;
  /** MCQ = an OMR answer sheet, CQ = a CQ answer-script strip (score = marks read). */
  kind?: "MCQ" | "CQ";
}

const SET_LABELS = ["ক", "খ", "গ", "ঘ"];

const REASON_TEXT: Record<string, string> = {
  NO_STUDENT: "ব্যাচের কোনো ছাত্রের এই রোল নেই",
  AMBIGUOUS_ROLL: "একাধিক ছাত্রের এই রোল",
  NO_ANSWER_KEY: "এই সেটের উত্তরমালা এখনো দেওয়া হয়নি",
  RESULTS_PUBLISHED: "ফলাফল আগেই প্রকাশ হয়ে গেছে",
  NEWER_SCAN_EXISTS: "এই রোলের নতুন একটা স্ক্যান নম্বরে বসানো আছে। আবার স্ক্যান হলে এটা বাদ দিন। অন্য ছাত্রের খাতা হলে সেই ছাত্রকে বেছে দিন।",
  REPLACED_BY_NEWER_SCAN: "এই রোলের নতুন স্ক্যান এটার জায়গা নিয়েছে। আবার স্ক্যান হলে এটা বাদ দিন। অন্য ছাত্রের খাতা হলে সেই ছাত্রকে বেছে দিন।",
  OVER_TOTAL: "MCQ আর ছাত্রের CQ মিলে পরীক্ষার মোটের বেশি হয়। CQ নম্বর দেখে নিয়ে তারপর এই স্ক্যান বসান।",
  OVER_CQ_FULL: "পড়া নম্বর এই পরীক্ষার CQ পূর্ণ নম্বরের বেশি। স্ট্রিপ দেখে নম্বরের পাতায় ঠিক করুন।",
  APPLY_FAILED: "নম্বরে বসানো যায়নি",
};

const STATUS: Record<ScanRow["status"], { text: string; tone: "success" | "danger" | "warning" | "neutral" }> = {
  APPLIED: { text: "নম্বরে বসেছে", tone: "success" },
  UNMATCHED: { text: "ছাত্র বেছে দিন", tone: "danger" },
  HELD: { text: "আটকে আছে", tone: "warning" },
  DISCARDED: { text: "বাদ দেওয়া", tone: "neutral" },
};

/** Same text on the server and in the browser: Bangladesh time, Bengali digits. */
function when(iso: string): string {
  try {
    return new Date(iso).toLocaleString("bn-BD", { timeZone: "Asia/Dhaka", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
  } catch {
    return iso;
  }
}

function Row({
  scan,
  students,
  showExam,
}: {
  scan: ScanRow;
  students: Array<{ id: string; label: string }>;
  showExam: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [studentId, setStudentId] = useState("");
  const [askDiscard, setAskDiscard] = useState(false);

  const run = (fn: () => Promise<{ success: boolean; message?: string }>, done: string) =>
    start(async () => {
      const res = await fn();
      if (!res.success) toast.error(res.message ?? "কিছু একটা ঠিকমতো হয়নি।");
      else {
        toast.success(done);
        setAskDiscard(false);
        router.refresh();
      }
    });

  const status = STATUS[scan.status];
  const reason = scan.reason
    ? scan.kind === "CQ" && scan.reason === "OVER_TOTAL"
      ? "CQ আর ছাত্রের MCQ মিলে পরীক্ষার মোটের বেশি হয়। MCQ নম্বর দেখে নিয়ে তারপর এই স্ট্রিপ বসান।"
      : REASON_TEXT[scan.reason] ?? scan.reason
    : null;
  const canAssign = scan.status !== "APPLIED" && students.length > 0;
  const canApply = scan.status === "HELD" && scan.hasStudent && scan.reason !== "RESULTS_PUBLISHED";
  const canDiscard = scan.status !== "APPLIED";

  return (
    <li className="px-4 py-4 sm:px-5">
      <div className="flex flex-wrap items-start gap-x-4 gap-y-3">
        {/* Roll first: it is what the teacher matches against the paper in hand */}
        <div className="w-20 shrink-0">
          <p className="font-mono text-xl font-bold leading-tight text-text">{scan.roll}</p>
          <p className="mt-0.5 text-sm text-muted">রোল</p>
        </div>

        <div className="min-w-0 flex-1 basis-56 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <StatusChip tone={status.tone}>{status.text}</StatusChip>
            {scan.kind === "CQ" ? (
              <Pill tone="primary">CQ স্ট্রিপ</Pill>
            ) : (
              scan.setIndex !== null && <Pill>সেট {SET_LABELS[scan.setIndex]}</Pill>
            )}
            <span className="text-[15px] text-text">
              নম্বর <span className="font-semibold">{scan.score === null ? "–" : bnNum(scan.score)}</span>
            </span>
          </div>
          {showExam && (
            <Link href={`/portal/exam-studio/exams/${scan.examId}/omr`} className="block text-[15px] font-semibold text-primary hover:underline">
              {scan.examName}
            </Link>
          )}
          {scan.studentLabel && <p className="text-[15px] text-text">{scan.studentLabel}</p>}
          {reason && <p className="text-sm leading-relaxed text-muted">{reason}</p>}
          <p className="flex flex-wrap items-center gap-x-2 text-sm text-muted">
            <span>{when(scan.scannedAt)}</span>
            {scan.deviceName && (
              <span className="inline-flex items-center gap-1">
                <Smartphone className="h-3.5 w-3.5" aria-hidden /> {scan.deviceName}
              </span>
            )}
          </p>
        </div>

        {(canAssign || canApply || canDiscard) && (
          <div className="flex w-full flex-col gap-2 sm:w-72">
            {canAssign && (
              <div className="flex gap-2">
                <select
                  value={studentId}
                  onChange={(e) => setStudentId(e.target.value)}
                  aria-label={`রোল ${scan.roll} কোন ছাত্রের`}
                  className={cx(inputCls, "min-w-0 flex-1 sm:min-h-10 sm:text-[15px]")}
                >
                  <option value="">ছাত্র বাছুন…</option>
                  {students.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label}
                    </option>
                  ))}
                </select>
                <Btn
                  variant="primary"
                  disabled={!studentId}
                  busy={pending && !askDiscard}
                  onClick={() => run(() => assignScanAction(scan.id, studentId), "ছাত্রের নম্বরে বসানো হয়েছে।")}
                >
                  বসান
                </Btn>
              </div>
            )}
            <div className="flex flex-wrap gap-2">
              {canApply && (
                <Btn disabled={pending} onClick={() => run(() => applyScanAction(scan.id), "ছাত্রের নম্বরে বসানো হয়েছে।")} className="flex-1">
                  এই স্ক্যানটা বসান
                </Btn>
              )}
              {canDiscard && (
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => setAskDiscard(true)}
                  className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-4 text-base font-semibold text-danger transition-colors duration-150 ease-out hover:bg-danger-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:opacity-50 sm:min-h-10 sm:text-[15px]"
                >
                  <Trash2 className="h-4 w-4" aria-hidden /> বাদ দিন
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      <ConfirmDialog
        open={askDiscard}
        title={`রোল ${scan.roll} এর স্ক্যানটা বাদ দেবেন?`}
        confirm="বাদ দিন"
        danger
        busy={pending}
        onCancel={() => setAskDiscard(false)}
        onConfirm={() => run(() => discardScanAction(scan.id), "স্ক্যানটা বাদ দেওয়া হয়েছে।")}
      >
        এটা কারো নম্বরে বসবে না, তালিকা থেকেও সরে যাবে।
      </ConfirmDialog>
    </li>
  );
}

/**
 * Scans sent by the phones. On an exam's page `students` is that batch; on
 * the OMR overview (several exams) pass studentsByExam instead.
 */
export function OmrScanList({
  scans,
  students = [],
  studentsByExam,
  emptyText,
  showExam = false,
}: {
  scans: ScanRow[];
  students?: Array<{ id: string; label: string }>;
  studentsByExam?: Record<string, Array<{ id: string; label: string }>>;
  emptyText: string;
  showExam?: boolean;
}) {
  if (scans.length === 0) {
    return (
      <EmptyState icon={Inbox} title="কোনো স্ক্যান নেই">
        {emptyText}
      </EmptyState>
    );
  }
  return (
    <ul className="font-bengali divide-y divide-line overflow-hidden rounded-2xl border border-line bg-card shadow-card">
      {scans.map((s) => (
        <Row key={s.id} scan={s} students={studentsByExam?.[s.examId] ?? students} showExam={showExam} />
      ))}
    </ul>
  );
}
