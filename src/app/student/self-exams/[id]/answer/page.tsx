import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft, Lock } from "lucide-react";
import { DashboardPageHeader } from "@/components/dashboard/dashboard-page-header";
import { resolveAuthenticatedDestination } from "@/lib/supabase/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { uuid } from "@/lib/practice/model";
import { attemptsFor, questionsToTake, selfExamForStudent, SelfExamNotReady } from "@/lib/practice/self-exam-service";
import { bnNumber, tapBlockedReason } from "@/lib/practice/self-exam";
import { TapAnswerForm } from "@/features/self-exams/TapAnswerForm";

export const dynamic = "force-dynamic";

const toBn = (n: number) => n.toLocaleString("bn-BD");

/** A self exam answered on screen: every question with ক-ঘ to tap, then submit and see the marks at once. */
export default async function SelfExamAnswerPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { destination, profile } = await resolveAuthenticatedDestination();
  const studentProfile = profile;
  if (destination === "UNAUTHENTICATED") redirect(`/login?redirect=/student/self-exams/${encodeURIComponent(id)}/answer`);
  if (destination === "ACCOUNT_DISABLED") redirect("/portal");
  if (destination !== "STUDENT_DASHBOARD" || !studentProfile) redirect("/portal");
  if (!uuid.safeParse(id).success) notFound();

  const admin = createAdminClient();
  // eslint-disable-next-line react-hooks/purity
  const now = new Date();
  const exam = await selfExamForStudent(admin, id.toLowerCase(), studentProfile.id, now);
  if (!exam) notFound();

  let used = 0;
  let notReady = false;
  try {
    used = (await attemptsFor(admin, exam.id, studentProfile.id)).length;
  } catch (err) {
    if (!(err instanceof SelfExamNotReady)) throw err;
    notReady = true;
  }
  const blocked = notReady ? "সেলফ পরীক্ষা এখনো চালু হয়নি। স্যারকে জানাও।" : tapBlockedReason(exam, used);

  const back = (
    <Link href={`/student/self-exams/${exam.id}`} className="inline-flex items-center gap-1 text-[15px] font-semibold text-primary hover:underline">
      <ArrowLeft className="h-4 w-4" aria-hidden /> {exam.title}
    </Link>
  );

  if (blocked) {
    return (
      <div className="mx-auto max-w-[760px] space-y-6 pb-12 font-bengali">
        {back}
        <div className="rounded-3xl border border-dashed border-line-strong bg-card p-10 text-center">
          <Lock className="mx-auto h-10 w-10 text-muted" aria-hidden />
          <h1 className="mt-4 text-lg font-bold text-text">এখন উত্তর দেওয়া যাবে না</h1>
          <p className="mx-auto mt-2 max-w-md text-[15px] text-muted">{blocked}</p>
          <Link
            href={`/student/self-exams/${exam.id}`}
            className="mt-5 inline-flex min-h-12 items-center justify-center rounded-xl bg-primary px-4 text-base font-semibold text-on-primary hover:bg-primary-dark sm:min-h-10"
          >
            আগের ফলাফল দেখো
          </Link>
        </div>
      </div>
    );
  }

  const questions = await questionsToTake(admin, exam.questionIds);
  const left = exam.maxAttempts ? exam.maxAttempts - used : null;
  const rules = [
    `${toBn(exam.questionCount)}টা প্রশ্ন`,
    `প্রতিটা ${bnNumber(exam.marksPerQuestion)} নম্বর`,
    exam.negativeMarks > 0 ? `ভুলে −${bnNumber(exam.negativeMarks)}` : "ভুলে নম্বর কাটে না",
    exam.durationMinutes ? `সময় ${toBn(exam.durationMinutes)} মিনিট` : "",
    left === null ? "" : `এটা নিয়ে আর ${toBn(left)} বার দিতে পারবে`,
  ].filter(Boolean);

  return (
    <div className="mx-auto max-w-[760px] space-y-5 pb-6 font-bengali">
      {back}
      <DashboardPageHeader title="এখানেই উত্তর দাও" description={rules.join(" · ")} className="mb-2 pb-4" />
      <TapAnswerForm
        examId={exam.id}
        draftKey={`self-exam-tap:v1:${studentProfile.id}:${exam.id}`}
        questions={questions}
        durationMinutes={exam.durationMinutes}
        imageBase={`/api/self-exams/${exam.id}/image/`}
      />
    </div>
  );
}
