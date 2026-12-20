"use client";
/** One exam's results from the scanner app: every active student of the batch, with roll, set and marks. */
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle, ArrowLeft, Download, FileDown, Printer, RefreshCw, ScanLine, Unlink, Users } from "lucide-react";
import toast from "react-hot-toast";
import { Btn, Card, ConfirmDialog, EmptyState, Notice, Pill, Skeleton, btnCls, cx } from "./ui";
import {
  questionSetPaperDownloadAction,
  questionSetResultsAction,
  unlinkQuestionSetPaperAction,
  type PaperResults,
} from "@/app/actions/question-sets";
import { toBn } from "../lib/layout";
import { download } from "../lib/output";
import { SET_LABELS } from "@/lib/question-sets/link";
import { resultsCsv } from "@/lib/question-sets/results";

const REASON: Record<string, string> = {
  NO_STUDENT: "এই রোলের কোনো সক্রিয় ছাত্র নেই",
  AMBIGUOUS_ROLL: "রোলটা একাধিক ছাত্রের সাথে মিলে",
  NO_ANSWER_KEY: "এই সেটের উত্তরমালা নেই (সেট কোড দাগানো হয়নি?)",
  RESULTS_PUBLISHED: "রেজাল্ট প্রকাশিত, তাই বসানো হয়নি",
  NEWER_SCAN_EXISTS: "এই ছাত্রের নতুন স্ক্যান আগেই বসেছে",
  REPLACED_BY_NEWER_SCAN: "পরে আবার স্ক্যান হয়েছে",
  APPLY_FAILED: "রেজাল্টে লেখা যায়নি",
};

export function PaperResultsView({ examId, onBack }: { examId: string; onBack: () => void }) {
  const [data, setData] = useState<PaperResults | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [confirmUnlink, setConfirmUnlink] = useState(false);
  const [unlinking, setUnlinking] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const r = await questionSetResultsAction(examId);
    if (r.success) setData(r.data);
    else setError(r.message);
    setLoading(false);
  }, [examId]);

  useEffect(() => {
    void load();
  }, [load]);

  const openPdf = async () => {
    setPdfBusy(true);
    const r = await questionSetPaperDownloadAction(examId);
    setPdfBusy(false);
    if (r.success) window.open(r.data.url, "_blank", "noopener");
    else setError(r.message);
  };

  const unlink = async () => {
    setConfirmUnlink(false);
    setUnlinking(true);
    const r = await unlinkQuestionSetPaperAction(examId);
    setUnlinking(false);
    if (r.success) {
      toast.success("প্রশ্নপত্রটা পরীক্ষা থেকে সরানো হয়েছে।");
      onBack();
    } else {
      setError(r.message);
      toast.error("সরানো যায়নি।");
    }
  };

  const scanned = data?.students.filter((s) => s.scannedAt) ?? [];
  const setLabel = (i: number | null) => (i === null ? "" : data && data.setCount > 1 ? SET_LABELS[i] ?? String(i + 1) : "");

  return (
    <div className="space-y-4 font-bengali">
      <div className="flex flex-wrap items-center gap-2">
        <Btn variant="ghost" icon={ArrowLeft} onClick={onBack}>
          সব পরীক্ষা
        </Btn>
        <Btn icon={RefreshCw} busy={loading} onClick={() => void load()} className="ml-auto">
          রিফ্রেশ
        </Btn>
      </div>

      {error && (
        <Notice tone="danger" icon={AlertTriangle} action={<Btn onClick={() => void load()}>আবার চেষ্টা করো</Btn>}>
          {error}
        </Notice>
      )}
      {!data && !error && (
        <div className="space-y-3" aria-busy="true" aria-label="রেজাল্ট আসছে">
          <Skeleton className="h-24" />
          <Skeleton className="h-64" />
        </div>
      )}

      {data && (
        <>
          <Card className="space-y-4 p-4 sm:p-5">
            <div>
              <h2 className="text-xl font-bold text-text">{data.title}</h2>
              <p className="text-[15px] text-muted">{data.examName}</p>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <Stat label="নম্বর এসেছে" value={`${toBn(scanned.length)}/${toBn(data.students.length)} জন`} />
              <Stat label="পূর্ণমান" value={toBn(data.totalMarks)} />
              <Stat label="প্রশ্ন ও সেট" value={`${toBn(data.questionCount)}টা · ${toBn(data.setCount)} সেট`} />
              <Stat label="স্ক্যান" value={data.scanningOpen ? "চালু" : "বন্ধ"} tone={data.scanningOpen ? "success" : undefined} />
            </div>
            <p className="text-sm text-muted">
              রোল {toBn(data.rollDigits)} ডিজিট · প্রতি প্রশ্নে {toBn(data.marksPerQuestion)}
              {data.negativeMarks > 0 ? `, ভুলে −${toBn(data.negativeMarks)}` : ""}
            </p>
            <div className="flex flex-wrap gap-2 border-t border-line pt-4">
              <Link href={`/portal/exam-studio/exams/${examId}/omr/sheet`} target="_blank" className={btnCls("primary")}>
                <Printer className="h-4 w-4" aria-hidden /> OMR শিট প্রিন্ট
              </Link>
              {data.hasPdf && (
                <Btn icon={FileDown} busy={pdfBusy} onClick={openPdf}>
                  প্রশ্নপত্রের PDF
                </Btn>
              )}
              <Link href={`/portal/exam-studio/exams/${examId}/omr`} className={btnCls()}>
                <ScanLine className="h-4 w-4" aria-hidden /> স্ক্যান ও উত্তরমালা ঠিক করা
              </Link>
              <Btn
                icon={Download}
                onClick={() => download(new Blob([resultsCsv(data)], { type: "text/csv;charset=utf-8" }), `${data.examName.replace(/[\\/:*?"<>|]+/g, " ")} - results.csv`)}
              >
                Excel (CSV)
              </Btn>
              <Btn variant="danger" icon={Unlink} busy={unlinking} onClick={() => setConfirmUnlink(true)}>
                পরীক্ষা থেকে সরান
              </Btn>
            </div>
          </Card>

          {data.waiting.length > 0 && (
            <Notice tone="warning" icon={AlertTriangle}>
              <p className="font-semibold">{toBn(data.waiting.length)}টা স্ক্যান কারো রেজাল্টে বসেনি</p>
              <ul className="mt-1 space-y-0.5">
                {data.waiting.slice(0, 20).map((w, i) => (
                  <li key={i}>
                    রোল {w.roll}: {(w.reason && REASON[w.reason]) || w.reason || w.status}
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-sm">&ldquo;স্ক্যান ও উত্তরমালা ঠিক করা&rdquo; পাতায় এগুলো ঠিক ছাত্রের নামে বসানো যায়।</p>
            </Notice>
          )}

          {!data.students.length ? (
            <EmptyState icon={Users} title="এই ব্যাচে কোনো সক্রিয় ছাত্র নেই">
              ব্যাচে ছাত্র যোগ হলে তাদের রোল আর নম্বর এখানে আসবে।
            </EmptyState>
          ) : (
            <div className="overflow-x-auto rounded-2xl border border-line bg-card shadow-card">
              <table className="w-full min-w-[640px] text-[15px]">
                <thead className="bg-sunken text-left text-sm font-semibold text-muted">
                  <tr>
                    <th scope="col" className="px-4 py-3">রোল</th>
                    <th scope="col" className="px-4 py-3">ছাত্র</th>
                    <th scope="col" className="px-4 py-3">সেট</th>
                    <th scope="col" className="px-4 py-3 text-right">সঠিক</th>
                    <th scope="col" className="px-4 py-3 text-right">ভুল</th>
                    <th scope="col" className="px-4 py-3 text-right">ফাঁকা</th>
                    <th scope="col" className="px-4 py-3 text-right">নম্বর</th>
                    <th scope="col" className="px-4 py-3">গ্রেড</th>
                  </tr>
                </thead>
                <tbody>
                  {data.students.map((s) => (
                    <tr key={s.studentId} className="border-t border-line transition-colors duration-150 hover:bg-sunken/60">
                      <td className="px-4 py-3 font-mono font-semibold tabular-nums">{s.roll ?? "—"}</td>
                      <td className="px-4 py-3">
                        <span className="block font-semibold text-text">{s.name}</span>
                        <span className="block text-sm text-muted">{s.studentCode}</span>
                      </td>
                      {s.scannedAt ? (
                        <>
                          <td className="px-4 py-3">{setLabel(s.setIndex)}</td>
                          <td className="px-4 py-3 text-right tabular-nums text-success-ink">{s.correct ?? ""}</td>
                          <td className="px-4 py-3 text-right tabular-nums text-danger-ink">{s.wrong ?? ""}</td>
                          <td className="px-4 py-3 text-right tabular-nums">{s.blank ?? ""}</td>
                          <td className="px-4 py-3 text-right font-bold tabular-nums">{s.obtained ?? ""}</td>
                          <td className="px-4 py-3">{s.grade ? <Pill tone="primary">{s.grade}</Pill> : ""}</td>
                        </>
                      ) : (
                        <td colSpan={6} className="px-4 py-3 text-sm text-muted">
                          এখনো স্ক্যান হয়নি
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
      <ConfirmDialog
        open={confirmUnlink}
        title="প্রশ্নপত্রটা এই পরীক্ষা থেকে সরাবেন?"
        confirm="পরীক্ষা থেকে সরান"
        danger
        onCancel={() => setConfirmUnlink(false)}
        onConfirm={() => void unlink()}
      >
        {data ? `"${data.title}" আর "${data.examName}" পরীক্ষার সাথে যুক্ত থাকবে না। ` : ""}
        পরীক্ষার OMR স্ক্যান বন্ধ হবে আর উত্তরমালা খালি হবে, তাই এই প্রশ্নপত্রের উত্তর দিয়ে কারো নম্বর হবে না। ঠিক প্রশ্নপত্রটা জেনারেটর থেকে আবার যুক্ত করা যাবে। ব্যাংকের প্রশ্ন মুছবে না।
      </ConfirmDialog>
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: "success" }) {
  return (
    <div className="rounded-xl bg-sunken px-3 py-2.5">
      <p className="text-sm text-muted">{label}</p>
      <p className={cx("text-lg font-bold tabular-nums", tone === "success" ? "text-success-ink" : "text-text")}>{value}</p>
    </div>
  );
}
