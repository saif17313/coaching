"use client";
/** "আমার পরীক্ষা ও রেজাল্ট": papers joined to exams, and each exam's results per student. */
import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, ChevronRight, ClipboardList, FileText, RefreshCw, Shuffle } from "lucide-react";
import { Btn, EmptyState, Notice, Pill, Skeleton } from "./ui";
import { listQuestionSetPapersAction, type QuestionSetPaperRow } from "@/app/actions/question-sets";
import { toBn } from "../lib/layout";
import { PaperResultsView } from "./PaperResultsView";

interface Props {
  openId: string | null;
  setOpenId: (id: string | null) => void;
  onMake: () => void;
}

const fmtDate = (iso: string) =>
  iso ? new Date(iso).toLocaleDateString("bn-BD", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Dhaka" }) : "";

export function ExamsView({ openId, setOpenId, onMake }: Props) {
  const [papers, setPapers] = useState<QuestionSetPaperRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const r = await listQuestionSetPapersAction();
    if (r.success) setPapers(r.data.papers);
    else setError(r.message);
    setLoading(false);
  }, []);

  useEffect(() => {
    if (!openId) void load();
  }, [openId, load]);

  if (openId) return <PaperResultsView examId={openId} onBack={() => setOpenId(null)} />;

  return (
    <div className="space-y-4 font-bengali">
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="text-xl font-bold text-text">পরীক্ষার সাথে যুক্ত প্রশ্নপত্র</h2>
          <p className="text-[15px] text-muted">
            {papers ? `${toBn(papers.length)}টা পরীক্ষা · ` : ""}যেকোনোটা খুলে ছাত্রদের নম্বর দেখুন।
          </p>
        </div>
        <Btn icon={RefreshCw} busy={loading} onClick={() => void load()}>
          রিফ্রেশ
        </Btn>
      </div>

      {error && (
        <Notice tone="danger" icon={AlertTriangle} action={<Btn onClick={() => void load()}>আবার চেষ্টা করো</Btn>}>
          {error}
        </Notice>
      )}
      {!papers && !error && (
        <div className="space-y-2" aria-busy="true" aria-label="পরীক্ষা আসছে">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-20" />
          ))}
        </div>
      )}

      {papers && !papers.length && (
        <EmptyState
          icon={ClipboardList}
          title="এখনো কোনো প্রশ্নপত্র পরীক্ষার সাথে যুক্ত হয়নি"
          action={
            <Btn variant="primary" icon={Shuffle} onClick={onMake}>
              সেট বানাতে যাও
            </Btn>
          }
        >
          সেট বানিয়ে &ldquo;যুক্ত করো ও স্ক্যান চালু করো&rdquo; চাপলে পরীক্ষাটা এখানে আসবে, আর অ্যাপে স্ক্যান করলে ছাত্রদের নম্বর এখানে দেখা যাবে।
        </EmptyState>
      )}

      {papers && papers.length > 0 && (
        <ul className="space-y-2">
          {papers.map((p) => (
            <li key={p.examId}>
              <button
                type="button"
                onClick={() => setOpenId(p.examId)}
                className="qs-rise flex w-full items-center gap-3 rounded-2xl border border-line bg-card p-4 text-left shadow-card transition-colors duration-150 ease-out hover:border-line-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-primary-soft text-primary">
                  <FileText className="h-6 w-6" aria-hidden />
                </span>
                <span className="min-w-0 flex-1 space-y-1.5">
                  <span className="block truncate text-base font-bold text-text">
                    {p.title} <span className="font-normal text-muted">· {p.examName}</span>
                  </span>
                  <span className="block text-sm text-muted">
                    {[p.batchName, p.subject, p.className, `${toBn(p.questionCount)}টা প্রশ্ন`, `${toBn(p.setCount)}টা সেট`, fmtDate(p.examDate)].filter(Boolean).join(" · ")}
                  </span>
                  <span className="flex flex-wrap gap-1.5">
                    <Pill tone={p.applied ? "info" : "neutral"}>{toBn(p.applied)} জনের নম্বর এসেছে</Pill>
                    {p.waiting > 0 && <Pill tone="warning">{toBn(p.waiting)}টা স্ক্যান দেখতে হবে</Pill>}
                    <Pill tone={p.scanningOpen ? "success" : "neutral"}>{p.scanningOpen ? "স্ক্যান চালু" : "স্ক্যান বন্ধ"}</Pill>
                  </span>
                </span>
                <ChevronRight className="h-5 w-5 shrink-0 text-muted" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
