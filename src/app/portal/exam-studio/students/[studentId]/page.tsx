import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ClipboardCheck, Info } from "lucide-react";
import { DashboardPageHeader } from "@/components/dashboard/dashboard-page-header";
import { createAdminClient } from "@/lib/supabase/admin";
import { attemptDetail, attemptsOfStudent, type StudentAttemptRow } from "@/lib/practice/self-exam-service";
import { SelfExamAttemptList, SelfExamAttemptSummary } from "@/features/self-exams/SelfExamAttemptList";
import { SelfExamResult } from "@/features/self-exams/SelfExamResult";
import { btnCls, EmptyState, Notice, SectionTitle } from "@/components/results/result-ui";

export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * One Student's self-exam sheets, for the teacher: how many, the average, each sheet's score,
 * and a chosen sheet with every answer against the key. Practice only, never a real result.
 */
export default async function TeacherStudentSelfExamsPage({
  params,
  searchParams,
}: {
  params: Promise<{ studentId: string }>;
  searchParams: Promise<{ attempt?: string | string[] }>;
}) {
  const { studentId } = await params;
  if (!UUID.test(studentId)) notFound();
  const attempt = [(await searchParams).attempt].flat()[0] ?? "";
  const admin = createAdminClient();
  const { data: student } = await admin.from("profiles").select("id, full_name, role").eq("id", studentId).maybeSingle();
  if (!student || student.role !== "student") notFound();

  let rows: StudentAttemptRow[] | null | "error";
  try {
    rows = await attemptsOfStudent(admin, studentId);
  } catch {
    rows = "error";
  }
  const detail = UUID.test(attempt) ? await attemptDetail(admin, attempt, studentId, new Date()).catch(() => null) : null;
  const base = `/portal/exam-studio/students/${studentId}`;

  return (
    <div className="mx-auto max-w-[1100px] space-y-6 pb-12 font-bengali">
      <Link href="/portal" className={btnCls("ghost")}>
        <ArrowLeft className="h-5 w-5" aria-hidden />
        পোর্টালে ফিরুন
      </Link>
      <DashboardPageHeader title={`${student.full_name || "ছাত্র"}: সেলফ পরীক্ষার নম্বর`} description="ছাত্রের জমা দেওয়া প্রতিটা সেলফ পরীক্ষার শিট। এগুলো অনুশীলন, আসল ফলাফলে যোগ হয় না।" />
      {detail && (
        <section id="attempt" className="space-y-3">
          <SectionTitle title={detail.exam.title} action={<Link href={base} className={btnCls("ghost")}>বন্ধ করুন</Link>} />
          <SelfExamResult detail={detail} imageBase={`/api/self-exams/${detail.exam.id}/image/`} who="teacher" />
        </section>
      )}
      {rows === "error" ? (
        <Notice tone="danger" icon={Info}>
          সেলফ পরীক্ষার নম্বর এখন আনা গেল না। একটু পরে আবার খুলুন।
        </Notice>
      ) : rows === null || rows.length === 0 ? (
        <EmptyState icon={ClipboardCheck} title="এই ছাত্র এখনো কোনো সেলফ পরীক্ষা দেয়নি" />
      ) : (
        <>
          <SelfExamAttemptSummary rows={rows} />
          <section className="space-y-4">
            <SectionTitle title="জমা দেওয়া শিটগুলো" hint="একটায় চাপ দিলে প্রতিটা প্রশ্নে ছাত্রের উত্তর আর সঠিক উত্তর দেখা যাবে।" />
            <SelfExamAttemptList rows={rows} detailHref={(r) => `${base}?attempt=${r.id}#attempt`} />
          </section>
        </>
      )}
    </div>
  );
}
