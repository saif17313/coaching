"use client";
/**
 * Step 5: scanning and the result. One line says how far the scans have got ("৮ জনের ৫ জনের নম্বর এসেছে"),
 * a list says who is still waiting, a scan whose roll matched nobody gets its Student picked here, and
 * once marks are in the result is published. Typing marks by hand stays on the exam's own page.
 */
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CheckCircle2, Loader2, RefreshCw, Send } from "lucide-react";
import { academicPublish } from "@/client/teacher-academics.mjs";
import { OmrScanList, type ScanRow } from "@/components/omr/omr-scan-list";
import { Card, Notice, Pill, btnCls } from "@/components/results/result-ui";
import { ConfirmDialog, cx } from "@/features/question-sets/components/ui";
import { UnpublishButton } from "./ExamDangerButtons";

export interface ScanStepData {
  published: boolean;
  students: { id: string; name: string; code: string; state: "marks" | "absent" | "waiting" }[];
  scans: ScanRow[];
  pickList: { id: string; label: string }[];
}

const bn = (n: number) => n.toLocaleString("bn-BD");
/** The publish command's English reasons, in plain Bangla with what to do next. */
function publishError(message: string): string {
  if (/not held/i.test(message)) return "পরীক্ষার তারিখ আর শুরুর সময় এখনো পার হয়নি, তাই ফল প্রকাশ করা যাচ্ছে না। তারিখ ভুল থাকলে ধাপ ১-এ ঠিক করুন।";
  if (/no (marks|results)/i.test(message)) return "এখনো কারো নম্বর আসেনি, তাই ফল প্রকাশ করা যাচ্ছে না।";
  return message;
}

export function StepScan({ examId, examName, data }: { examId: string; examName: string; data: ScanStepData }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [ask, setAsk] = useState(false);
  const [error, setError] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const total = data.students.length;
  const marked = data.students.filter((s) => s.state !== "waiting").length;
  const waiting = data.students.filter((s) => s.state === "waiting");
  const pct = total ? Math.round((marked / total) * 100) : 0;

  async function publish() {
    setAsk(false);
    setBusy(true);
    setError("");
    try {
      await academicPublish("results", examId);
      router.refresh();
    } catch (e) {
      setError(publishError((e as Error).message));
    } finally {
      setBusy(false);
    }
  }

  const refresh = () => {
    setRefreshing(true);
    router.refresh();
    setTimeout(() => setRefreshing(false), 1200);
  };

  if (data.published)
    return (
      <Card className="space-y-4 p-5">
        <div className="flex items-start gap-3">
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-success-soft text-success">
            <CheckCircle2 className="h-7 w-7" aria-hidden />
          </span>
          <div>
            <h2 className="text-lg font-bold text-text">ফল প্রকাশ হয়েছে</h2>
            <p className="mt-1 text-[15px] text-muted">ছাত্ররা নিজের পাতায় নম্বর দেখছে।</p>
          </div>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Link href={`/portal/exam-studio/exams/${examId}`} className={cx(btnCls("primary"), "w-full sm:w-auto")}>
            সবার নম্বর দেখুন
          </Link>
          <UnpublishButton examId={examId} examName={examName} className="w-full sm:w-auto" />
        </div>
      </Card>
    );

  return (
    <div className="space-y-4">
      <Card className="space-y-3 p-5">
        <p className="text-2xl font-bold text-text">
          {bn(total)} জনের {bn(marked)} জনের নম্বর এসেছে
        </p>
        <div className="h-3 rounded-full bg-sunken" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="নম্বর এসেছে">
          <div className="h-3 rounded-full bg-primary transition-[width] duration-300" style={{ width: `${pct}%` }} />
        </div>
        <p className="text-[15px] text-muted">ফোনের OMR Scanner অ্যাপে খাতা স্ক্যান করলে নম্বর নিজে এখানে আসে।</p>
        <button type="button" onClick={refresh} className="inline-flex min-h-10 items-center gap-2 text-[15px] font-semibold text-primary">
          <RefreshCw className={cx("h-4 w-4", refreshing && "animate-spin motion-reduce:animate-none")} aria-hidden />
          আবার দেখুন
        </button>
      </Card>

      {data.scans.length > 0 && (
        <section className="space-y-2" aria-labelledby="pick-h">
          <h2 id="pick-h" className="text-lg font-bold text-text">
            {bn(data.scans.length)}টা স্ক্যানে ছাত্র বাছুন
          </h2>
          <p className="text-[15px] text-muted">খাতার রোল কোনো ছাত্রের সাথে মেলেনি। খাতা দেখে ঠিক ছাত্রকে বেছে দিন।</p>
          <OmrScanList scans={data.scans} students={data.pickList} emptyText="" />
        </section>
      )}

      {waiting.length > 0 && (
        <Card className="space-y-2 p-5">
          <h2 className="text-lg font-bold text-text">যাদের নম্বর এখনো আসেনি ({bn(waiting.length)})</h2>
          <ul className="divide-y divide-line">
            {waiting.map((s) => (
              <li key={s.id} className="flex items-center justify-between gap-2 py-2 text-[15px]">
                <span className="min-w-0 truncate text-text">{s.name}</span>
                <Pill className="text-sm">ID {s.code}</Pill>
              </li>
            ))}
          </ul>
          <p className="text-sm text-muted">
            কেউ অনুপস্থিত থাকলে বা হাতে নম্বর দিতে চাইলে{" "}
            <Link href={`/portal/exam-studio/exams/${examId}`} className="font-semibold text-primary underline">
              নম্বরের পাতা
            </Link>{" "}
            খুলুন।
          </p>
        </Card>
      )}

      {error && <Notice tone="danger">{error}</Notice>}

      <button type="button" className={cx(btnCls("primary"), "w-full sm:w-auto")} disabled={busy || marked === 0} onClick={() => setAsk(true)}>
        {busy ? <Loader2 className="h-5 w-5 animate-spin motion-reduce:animate-none" aria-hidden /> : <Send className="h-5 w-5" aria-hidden />}
        ফল প্রকাশ করুন
      </button>
      {marked === 0 && <p className="text-sm text-muted">অন্তত একজনের নম্বর এলে ফল প্রকাশ করা যাবে।</p>}

      <ConfirmDialog
        open={ask}
        title={`"${examName}"-এর ফল প্রকাশ করবেন?`}
        confirm="ফল প্রকাশ করুন"
        onCancel={() => setAsk(false)}
        onConfirm={() => void publish()}
      >
        ছাত্ররা নম্বর আর মেধাক্রম দেখবে।
        {waiting.length > 0 ? ` ${bn(waiting.length)} জনের নম্বর এখনো আসেনি, তাদের ফল এখন প্রকাশ হবে না।` : ""}
      </ConfirmDialog>
    </div>
  );
}
