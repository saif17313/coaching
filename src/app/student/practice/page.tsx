import { redirect } from "next/navigation";
import { BookOpenCheck, CheckCircle2, Download, Eye, FileStack } from "lucide-react";
import { DashboardPageHeader } from "@/components/dashboard/dashboard-page-header";
import { resolveAuthenticatedDestination } from "@/lib/supabase/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { listPracticeSetsForStudent } from "@/lib/practice/service";
import { ANSWER_PLACE_LABEL, bnSize } from "@/lib/practice/model";

export const dynamic = "force-dynamic";

const toBn = (n: number) => n.toLocaleString("bn-BD");
const bnDate = (iso: string) =>
  new Intl.DateTimeFormat("bn-BD", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Dhaka" }).format(new Date(iso));

/** Practice PDFs the student's teachers sent to their batches: read on the phone or download. */
export default async function StudentPracticePage() {
  const { destination, profile } = await resolveAuthenticatedDestination();
  const studentProfile = profile;
  if (destination === "UNAUTHENTICATED") redirect("/portal");
  if (destination === "ACCOUNT_DISABLED") redirect("/portal");
  if (destination !== "STUDENT_DASHBOARD" || !studentProfile) redirect("/portal");

  // Server-rendered request snapshot: which PDFs are open right now.
  // eslint-disable-next-line react-hooks/purity
  const now = new Date();
  const sets = await listPracticeSetsForStudent(createAdminClient(), studentProfile.id, now);

  return (
    <div className="mx-auto max-w-[1100px] space-y-6 pb-12 font-bengali">
      <DashboardPageHeader title="প্র্যাকটিস" description="স্যাররা তোমার ব্যাচে যে প্রশ্নের PDF দিয়েছেন। ফোনে পড়ো বা নামিয়ে রাখো, উত্তর মিলিয়ে নিজে যাচাই করো।" />

      {sets.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-line-strong bg-card p-10 text-center">
          <FileStack className="mx-auto h-10 w-10 text-muted" aria-hidden />
          <h2 className="mt-4 text-lg font-bold text-text">এখনো কোনো প্র্যাকটিস PDF নেই</h2>
          <p className="mx-auto mt-2 max-w-md text-[15px] text-muted">স্যার তোমার ব্যাচে প্রশ্ন পাঠালে এখানে দেখাবে, আর একটা নোটিফিকেশনও পাবে।</p>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {sets.map((s) => (
            <article key={s.id} className="flex flex-col gap-3 rounded-2xl border border-line bg-card p-5 shadow-card">
              <div className="flex items-start gap-3">
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-primary-soft text-primary">
                  <BookOpenCheck className="h-5 w-5" aria-hidden />
                </span>
                <div className="min-w-0 flex-1">
                  <h2 className="text-lg font-bold leading-snug text-text">{s.title}</h2>
                  <p className="mt-0.5 text-[15px] text-muted">
                    {[s.senderName, bnDate(s.opensAt)].filter(Boolean).join(" · ")}
                  </p>
                </div>
                {s.downloaded && (
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-success-soft px-2.5 py-1 text-sm font-semibold text-success-ink">
                    <CheckCircle2 className="h-4 w-4" aria-hidden /> খোলা হয়েছে
                  </span>
                )}
              </div>
              <p className="text-[15px] text-text">
                <b>{toBn(s.questionCount)}টা প্রশ্ন</b>
                {s.chapters ? ` · ${s.chapters}` : ""}
              </p>
              <p className="text-sm text-muted">
                {[s.subject, s.batchNames.join(", "), `${toBn(s.pageCount)} পাতা`, bnSize(s.pdfBytes), `উত্তর: ${ANSWER_PLACE_LABEL[s.answerPlace]}`].filter(Boolean).join(" · ")}
              </p>
              {s.note && <p className="rounded-xl bg-sunken px-3 py-2 text-[15px] text-text">{s.note}</p>}
              {s.closesAt && <p className="text-sm text-warning-ink">{bnDate(s.closesAt)} পর্যন্ত দেখা যাবে</p>}
              <div className="mt-auto flex flex-wrap gap-2 pt-1">
                <a
                  href={`/api/practice/${s.id}/pdf`}
                  target="_blank"
                  rel="noopener"
                  className="inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-primary px-4 text-base font-semibold text-on-primary transition-colors duration-150 ease-out hover:bg-primary-dark sm:min-h-10 sm:flex-none"
                >
                  <Eye className="h-4 w-4" aria-hidden /> পড়ো
                </a>
                <a
                  href={`/api/practice/${s.id}/pdf?mode=download`}
                  className="inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl border border-line-strong bg-card px-4 text-base font-semibold text-text transition-colors duration-150 ease-out hover:bg-sunken sm:min-h-10 sm:flex-none"
                >
                  <Download className="h-4 w-4" aria-hidden /> PDF নামাও
                </a>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
