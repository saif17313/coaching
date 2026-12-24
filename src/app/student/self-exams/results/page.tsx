import Link from "next/link";
import { redirect } from "next/navigation";
import { ClipboardCheck, Info } from "lucide-react";
import { DashboardPageHeader } from "@/components/dashboard/dashboard-page-header";
import { resolveAuthenticatedDestination } from "@/lib/supabase/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { attemptsOfStudent, type StudentAttemptRow } from "@/lib/practice/self-exam-service";
import { SelfExamAttemptList, SelfExamAttemptSummary } from "@/features/self-exams/SelfExamAttemptList";
import { btnCls, EmptyState, Notice, SectionTitle } from "@/components/results/result-ui";

export const dynamic = "force-dynamic";

/** Every self-exam sheet this Student submitted, newest first; each opens its answers against the key. */
export default async function StudentSelfExamResultsPage() {
  const { destination, profile } = await resolveAuthenticatedDestination();
  if (destination !== "STUDENT_DASHBOARD" || !profile) redirect("/portal");
  let rows: StudentAttemptRow[] | null | "error";
  try {
    rows = await attemptsOfStudent(createAdminClient(), profile.id);
  } catch {
    rows = "error";
  }

  return (
    <div className="mx-auto max-w-[1100px] space-y-6 pb-12 font-bengali">
      <DashboardPageHeader title="আমার নম্বর" description="সেলফ পরীক্ষায় জমা দেওয়া প্রতিটা শিটের নম্বর। একটায় চাপ দিলে প্রতিটা প্রশ্নে তোমার উত্তর আর সঠিক উত্তর দেখা যাবে।" />
      {rows === "error" ? (
        <Notice tone="danger" icon={Info}>
          সেলফ পরীক্ষার নম্বর এখন আনা গেল না। একটু পরে পাতাটা আবার খোলো।
        </Notice>
      ) : rows === null || rows.length === 0 ? (
        <EmptyState
          icon={ClipboardCheck}
          title="এখনো কোনো সেলফ পরীক্ষা দাওনি"
          action={
            <Link href="/student/self-exams" className={btnCls("secondary")}>
              সেলফ পরীক্ষার পাতা
            </Link>
          }
        >
          সেলফ পরীক্ষার PDF নামিয়ে শিটে উত্তর ভরাট করো, তারপর অ্যাপে স্ক্যান করলে নম্বর এখানে আসবে।
        </EmptyState>
      ) : (
        <>
          <Notice tone="info" icon={Info}>
            এই নম্বরগুলো শুধু তোমার অনুশীলনের জন্য। আসল পরীক্ষার গড়, মেধাক্রম বা রিপোর্টে এগুলো ধরা হয় না।
          </Notice>
          <SelfExamAttemptSummary rows={rows} />
          <section className="space-y-4">
            <SectionTitle title="জমা দেওয়া শিটগুলো" />
            <SelfExamAttemptList rows={rows} detailHref={(r) => `/student/self-exams/${r.examId}/attempts/${r.id}`} />
          </section>
        </>
      )}
    </div>
  );
}
