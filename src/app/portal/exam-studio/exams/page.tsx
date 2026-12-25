import Link from "next/link";
import { ChevronRight, ClipboardList, Plus } from "lucide-react";
import { createAdminClient } from "@/lib/supabase/admin";
import { listXsExams } from "@/lib/edu/exams";
import { bnNum } from "@/lib/results/insights";

export const dynamic = "force-dynamic";

/**
 * The exam home (owner, 2026-12-26): two big cards and nothing else, so staff never
 * wonder where to start. The full list with search is one tap away at exams/all.
 */
export default async function ExamStudioExamsHome() {
  const exams = await listXsExams(createAdminClient(), { limit: 300 });
  const open = exams.filter((e) => e.status !== "RESULT_PUBLISHED").length;
  const card =
    "flex min-h-[148px] items-center gap-4 rounded-2xl border p-5 transition-shadow hover:shadow-paper focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:min-h-[180px] sm:p-6";
  return (
    <div className="mx-auto max-w-[720px] space-y-4 pt-2">
      <h1 className="font-bengali text-2xl font-bold text-text">পরীক্ষা</h1>
      <Link href="/portal/exam-studio/exams/new" className={`${card} border-primary bg-primary text-on-primary`}>
        <span className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-white/15">
          <Plus className="h-8 w-8" aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-bengali text-xl font-bold sm:text-2xl">নতুন পরীক্ষা নিন</span>
          <span className="mt-1 block font-bengali text-[15px] opacity-90">ব্যাচ বাছা থেকে ফল প্রকাশ পর্যন্ত, ধাপে ধাপে।</span>
        </span>
        <ChevronRight className="h-6 w-6 shrink-0" aria-hidden />
      </Link>
      <Link href="/portal/exam-studio/exams/all" className={`${card} border-line-strong bg-surface text-text`}>
        <span className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-primary-soft text-primary">
          <ClipboardList className="h-8 w-8" aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-bengali text-xl font-bold sm:text-2xl">আগের পরীক্ষা ও ফল</span>
          <span className="mt-1 block font-bengali text-[15px] text-muted">
            {exams.length === 0
              ? "এখনো কোনো পরীক্ষা নেই।"
              : open > 0
                ? `${bnNum(exams.length)}টা পরীক্ষা, ${bnNum(open)}টার ফল এখনো প্রকাশ হয়নি।`
                : `${bnNum(exams.length)}টা পরীক্ষা, সবগুলোর ফল প্রকাশিত।`}
          </span>
        </span>
        <ChevronRight className="h-6 w-6 shrink-0 text-muted" aria-hidden />
      </Link>
    </div>
  );
}
