import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ChevronRight, Download, MousePointerClick, Smartphone } from "lucide-react";
import { DashboardPageHeader } from "@/components/dashboard/dashboard-page-header";
import { resolveAuthenticatedDestination } from "@/lib/supabase/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { uuid } from "@/lib/practice/model";
import { attemptsFor, selfExamForStudent, SelfExamNotReady, type AttemptSummary } from "@/lib/practice/self-exam-service";
import { bnNumber } from "@/lib/practice/self-exam";

export const dynamic = "force-dynamic";

const toBn = (n: number) => n.toLocaleString("bn-BD");
const bnDateTime = (iso: string) =>
  new Intl.DateTimeFormat("bn-BD", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Dhaka" }).format(new Date(iso));

/** One self exam: how to take it, and the student's own submitted sheets. The sheet's QR code opens this page. */
export default async function StudentSelfExamPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { destination, profile } = await resolveAuthenticatedDestination();
  const studentProfile = profile;
  if (destination === "UNAUTHENTICATED") redirect(`/login?redirect=/student/self-exams/${encodeURIComponent(id)}`);
  if (destination === "ACCOUNT_DISABLED") redirect("/portal");
  if (destination !== "STUDENT_DASHBOARD" || !studentProfile) redirect("/portal");
  if (!uuid.safeParse(id).success) notFound();

  const admin = createAdminClient();
  // eslint-disable-next-line react-hooks/purity
  const now = new Date();
  const exam = await selfExamForStudent(admin, id.toLowerCase(), studentProfile.id, now);
  if (!exam) notFound();
  let attempts: AttemptSummary[] = [];
  try {
    attempts = await attemptsFor(admin, exam.id, studentProfile.id);
  } catch (err) {
    if (!(err instanceof SelfExamNotReady)) throw err;
  }
  const left = exam.maxAttempts ? Math.max(exam.maxAttempts - attempts.length, 0) : null;

  return (
    <div className="mx-auto max-w-[900px] space-y-6 pb-12 font-bengali">
      <DashboardPageHeader title={exam.title} description={[exam.senderName, exam.subject, exam.chapters].filter(Boolean).join(" · ")} />

      <section className="grid gap-3 sm:grid-cols-4">
        {[
          ["প্রশ্ন", toBn(exam.questionCount)],
          ["প্রতি প্রশ্নে", `${bnNumber(exam.marksPerQuestion)} নম্বর`],
          ["ভুল উত্তরে", exam.negativeMarks > 0 ? `−${bnNumber(exam.negativeMarks)}` : "কাটে না"],
          ["সময়", exam.durationMinutes ? `${toBn(exam.durationMinutes)} মিনিট` : "যত লাগে"],
        ].map(([k, v]) => (
          <div key={k} className="rounded-2xl border border-line bg-card p-4">
            <p className="text-sm text-muted">{k}</p>
            <p className="mt-1 text-xl font-bold text-text">{v}</p>
          </div>
        ))}
      </section>

      {exam.note && <p className="rounded-2xl bg-sunken px-4 py-3 text-[15px] text-text">{exam.note}</p>}

      {exam.open ? (
        <section className="rounded-2xl border border-line bg-card p-5">
          <h2 className="text-lg font-bold text-text">কীভাবে দেবে</h2>
          <p className="mt-1 text-sm text-muted">
            {left === null ? "যতবার ইচ্ছা দিতে পারো।" : left > 0 ? `আর ${toBn(left)} বার দিতে পারবে।` : "সব বার দেওয়া হয়ে গেছে।"} দুইভাবে দেওয়া যায়, যেটা সুবিধা।
          </p>

          <div className="mt-4 rounded-xl bg-primary-tint p-4">
            <h3 className="flex items-center gap-2 text-base font-bold text-text">
              <MousePointerClick className="h-5 w-5 text-primary" aria-hidden /> এখানেই উত্তর দাও
            </h3>
            <p className="mt-1 text-[15px] text-text">প্রিন্ট বা অ্যাপ লাগবে না। প্রশ্ন পড়ে ক/খ/গ/ঘ চাপো, শেষে জমা দাও। সাথে সাথে নম্বর আর সঠিক উত্তর দেখবে।</p>
            {left !== 0 && (
              <Link
                href={`/student/self-exams/${exam.id}/answer`}
                className="mt-3 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 text-base font-semibold text-on-primary transition-colors duration-150 ease-out hover:bg-primary-dark sm:min-h-10 sm:w-auto"
              >
                <MousePointerClick className="h-4 w-4" aria-hidden /> উত্তর দেওয়া শুরু করো
              </Link>
            )}
          </div>

          <div className="mt-4 rounded-xl border border-line p-4">
            <h3 className="flex items-center gap-2 text-base font-bold text-text">
              <Smartphone className="h-5 w-5 text-primary" aria-hidden /> শিটে দিয়ে অ্যাপে স্ক্যান
            </h3>
            <ol className="mt-2 list-decimal space-y-2 pl-5 text-[15px] text-text">
              <li>PDF নামাও আর প্রিন্ট করো। শুধু শেষ পাতার OMR শিট প্রিন্ট করলেও চলে, প্রশ্ন ফোনে পড়তে পারো।</li>
              <li>ঘড়ি ধরে প্রশ্ন পড়ে শিটে বৃত্ত ভরাট করো। রোল লেখা লাগবে না।</li>
              <li>
                OMR স্ক্যানার অ্যাপ খোলো, <b>আমি ছাত্র</b> বাছো, সাইটের ইমেইল-পাসওয়ার্ড দিয়ে লগইন করো।
              </li>
              <li>অ্যাপে শিটের QR কোড স্ক্যান করো, তারপর পুরো শিটের ছবি তোলো। জমা দিলেই নম্বর আর সঠিক উত্তর দেখাবে।</li>
            </ol>
            <a
              href={`/api/practice/${exam.id}/pdf?mode=download`}
              className="mt-3 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-line-strong bg-card px-4 text-base font-semibold text-text transition-colors duration-150 ease-out hover:bg-sunken sm:min-h-10 sm:w-auto"
            >
              <Download className="h-4 w-4" aria-hidden /> PDF নামাও
            </a>
          </div>
        </section>
      ) : (
        <p className="rounded-2xl bg-warning-soft px-4 py-3 text-[15px] text-warning-ink">এই সেলফ পরীক্ষার সময় শেষ, এখন আর জমা নেয় না।</p>
      )}

      <section className="space-y-3">
        <h2 className="text-lg font-bold text-text">তোমার জমা</h2>
        {attempts.length === 0 ? (
          <p className="text-[15px] text-muted">এখনো জমা দাওনি। এখানে উত্তর দিলে বা অ্যাপে শিট স্ক্যান করলে এখানে দেখাবে।</p>
        ) : (
          <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-card">
            {attempts.map((a) => (
              <li key={a.id}>
                <Link href={`/student/self-exams/${exam.id}/attempts/${a.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-sunken">
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold text-text">
                      {toBn(a.attemptNo)} নম্বর বার: {bnNumber(a.score)} / {bnNumber(a.total)}
                    </span>
                    <span className="block text-sm text-muted">
                      সঠিক {toBn(a.correct)} · ভুল {toBn(a.wrong)} · খালি {toBn(a.blank)} · {bnDateTime(a.submittedAt)}
                    </span>
                  </span>
                  <ChevronRight className="h-5 w-5 text-muted" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
