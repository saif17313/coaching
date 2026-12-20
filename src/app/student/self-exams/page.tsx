import Link from "next/link";
import { redirect } from "next/navigation";
import { ClipboardCheck, Download, MousePointerClick, ScanLine, Trophy } from "lucide-react";
import { DashboardPageHeader } from "@/components/dashboard/dashboard-page-header";
import { resolveAuthenticatedDestination } from "@/lib/supabase/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { listSelfExamsForStudent } from "@/lib/practice/self-exam-service";
import { bnNumber } from "@/lib/practice/self-exam";

export const dynamic = "force-dynamic";

const toBn = (n: number) => n.toLocaleString("bn-BD");
const bnDate = (iso: string) =>
  new Intl.DateTimeFormat("bn-BD", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Dhaka" }).format(new Date(iso));

/** Self exams the teacher sent to the student's batches: download, answer on the sheet, scan with the app. */
export default async function StudentSelfExamsPage() {
  const { destination, profile } = await resolveAuthenticatedDestination();
  const studentProfile = profile;
  if (destination === "UNAUTHENTICATED") redirect("/portal");
  if (destination === "ACCOUNT_DISABLED") redirect("/portal");
  if (destination !== "STUDENT_DASHBOARD" || !studentProfile) redirect("/portal");

  // eslint-disable-next-line react-hooks/purity
  const now = new Date();
  const exams = await listSelfExamsForStudent(createAdminClient(), studentProfile.id, now);

  return (
    <div className="mx-auto max-w-[1100px] space-y-6 pb-12 font-bengali">
      <DashboardPageHeader
        title="সেলফ পরীক্ষা"
        description="নিজে নিজে পরীক্ষা দাও: এখানেই ক/খ/গ/ঘ চেপে উত্তর দাও, অথবা PDF-এর শেষ পাতার OMR শিটে ভরাট করে অ্যাপে স্ক্যান করো। নম্বর আর সঠিক উত্তর সাথে সাথে দেখবে। এই নম্বর আসল পরীক্ষার ফলাফলে যোগ হয় না।"
      />

      {exams.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-line-strong bg-card p-10 text-center">
          <ClipboardCheck className="mx-auto h-10 w-10 text-muted" aria-hidden />
          <h2 className="mt-4 text-lg font-bold text-text">এখনো কোনো সেলফ পরীক্ষা নেই</h2>
          <p className="mx-auto mt-2 max-w-md text-[15px] text-muted">স্যার তোমার ব্যাচে সেলফ পরীক্ষা দিলে এখানে দেখাবে, আর একটা নোটিফিকেশনও পাবে।</p>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {exams.map((e) => (
            <article key={e.id} className="flex flex-col gap-3 rounded-2xl border border-line bg-card p-5 shadow-card">
              <div className="flex items-start gap-3">
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-primary-soft text-primary">
                  <ClipboardCheck className="h-5 w-5" aria-hidden />
                </span>
                <div className="min-w-0 flex-1">
                  <h2 className="text-lg font-bold leading-snug text-text">
                    <Link href={`/student/self-exams/${e.id}`} className="hover:underline">
                      {e.title}
                    </Link>
                  </h2>
                  <p className="mt-0.5 text-[15px] text-muted">{[e.senderName, bnDate(e.opensAt)].filter(Boolean).join(" · ")}</p>
                </div>
                {e.best !== null && (
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-success-soft px-2.5 py-1 text-sm font-semibold text-success-ink">
                    <Trophy className="h-4 w-4" aria-hidden /> সেরা {bnNumber(e.best)}
                  </span>
                )}
              </div>
              <p className="text-[15px] text-text">
                <b>{toBn(e.questionCount)}টা প্রশ্ন</b>
                {e.durationMinutes ? ` · ${toBn(e.durationMinutes)} মিনিট` : ""}
                {e.chapters ? ` · ${e.chapters}` : ""}
              </p>
              <p className="text-sm text-muted">
                {[
                  e.subject,
                  `প্রতিটা ${bnNumber(e.marksPerQuestion)} নম্বর`,
                  e.negativeMarks > 0 ? `ভুলে −${bnNumber(e.negativeMarks)}` : "ভুলে নম্বর কাটে না",
                  e.attempts.length ? `দিয়েছ ${toBn(e.attempts.length)} বার` : "এখনো দাওনি",
                  e.maxAttempts ? `সর্বোচ্চ ${toBn(e.maxAttempts)} বার` : "",
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
              {!e.open && <p className="text-sm text-warning-ink">সময় শেষ, এখন আর জমা নেয় না। আগের ফলাফল দেখতে পারো।</p>}
              {e.open && e.closesAt && <p className="text-sm text-warning-ink">{bnDate(e.closesAt)} পর্যন্ত জমা নেবে</p>}
              <div className="mt-auto flex flex-wrap gap-2 pt-1">
                {e.open && (e.maxAttempts === null || e.attempts.length < e.maxAttempts) && (
                  <Link
                    href={`/student/self-exams/${e.id}/answer`}
                    className="inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-primary px-4 text-base font-semibold text-on-primary transition-colors duration-150 ease-out hover:bg-primary-dark sm:min-h-10 sm:flex-none"
                  >
                    <MousePointerClick className="h-4 w-4" aria-hidden /> এখানেই উত্তর দাও
                  </Link>
                )}
                {e.open && (
                  <a
                    href={`/api/practice/${e.id}/pdf?mode=download`}
                    className="inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl border border-line-strong bg-card px-4 text-base font-semibold text-text transition-colors duration-150 ease-out hover:bg-sunken sm:min-h-10 sm:flex-none"
                  >
                    <Download className="h-4 w-4" aria-hidden /> PDF নামাও
                  </a>
                )}
                <Link
                  href={`/student/self-exams/${e.id}`}
                  className="inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl border border-line-strong bg-card px-4 text-base font-semibold text-text transition-colors duration-150 ease-out hover:bg-sunken sm:min-h-10 sm:flex-none"
                >
                  <ScanLine className="h-4 w-4" aria-hidden /> {e.attempts.length ? "ফলাফল" : "বিস্তারিত"}
                </Link>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
