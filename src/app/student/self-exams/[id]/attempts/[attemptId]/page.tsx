import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { DashboardPageHeader } from "@/components/dashboard/dashboard-page-header";
import { resolveAuthenticatedDestination } from "@/lib/supabase/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { uuid } from "@/lib/practice/model";
import { attemptDetail, SelfExamNotReady } from "@/lib/practice/self-exam-service";
import { SelfExamResult } from "@/features/self-exams/SelfExamResult";

export const dynamic = "force-dynamic";

/** One submitted self-exam sheet: the score, then every question with the student's and the right answer. */
export default async function SelfExamAttemptPage({ params }: { params: Promise<{ id: string; attemptId: string }> }) {
  const { id, attemptId } = await params;
  const { destination, profile } = await resolveAuthenticatedDestination();
  const studentProfile = profile;
  if (destination === "UNAUTHENTICATED") redirect("/portal");
  if (destination === "ACCOUNT_DISABLED") redirect("/portal");
  if (destination !== "STUDENT_DASHBOARD" || !studentProfile) redirect("/portal");
  if (!uuid.safeParse(id).success || !uuid.safeParse(attemptId).success) notFound();

  let detail;
  try {
    // eslint-disable-next-line react-hooks/purity
    detail = await attemptDetail(createAdminClient(), attemptId, studentProfile.id, new Date());
  } catch (err) {
    if (err instanceof SelfExamNotReady) notFound();
    throw err;
  }
  if (!detail || detail.exam.id !== id.toLowerCase()) notFound();

  return (
    <div className="mx-auto max-w-[900px] space-y-6 pb-12 font-bengali">
      <Link href={`/student/self-exams/${detail.exam.id}`} className="inline-flex items-center gap-1 text-[15px] font-semibold text-primary hover:underline">
        <ArrowLeft className="h-4 w-4" aria-hidden /> {detail.exam.title}
      </Link>
      <DashboardPageHeader title="সেলফ পরীক্ষার ফলাফল" description="এই নম্বর শুধু তোমার অনুশীলনের জন্য, আসল পরীক্ষার ফলাফলে যোগ হয় না।" />
      <SelfExamResult detail={detail} imageBase={`/api/self-exams/${detail.exam.id}/image/`} />
    </div>
  );
}
