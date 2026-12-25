import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, BarChart3, FileSignature, ScanLine } from "lucide-react";
import { createAdminClient } from "@/lib/supabase/admin";
import { loadXsExam } from "@/lib/edu/exams";
import { splitFullMarks } from "@/lib/exams/mark-parts";
import { bnDate, btnCls, Card } from "@/components/results/result-ui";
import { bnMark } from "@/lib/results/insights";
import { ResultEntry } from "@/features/exam-manage/ResultEntry";
import { DeleteExamButton } from "@/features/exam-wizard/ExamDangerButtons";

export const dynamic = "force-dynamic";

/**
 * One exam, all in one place: its OMR sheet and CQ strip, then the marks Student by Student
 * (scanned marks arrive as drafts), then publishing the result and printing the result sheet.
 */
export default async function ExamStudioExamPage({ params }: { params: Promise<{ examId: string }> }) {
  const { examId } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(examId)) notFound();
  const admin = createAdminClient();
  const exam = await loadXsExam(admin, examId);
  if (!exam) notFound();

  const { data: config } = await admin.from("omr_exam_configs").select("question_count, marks_per_question").eq("exam_id", examId).maybeSingle();
  const partFull = splitFullMarks(
    exam.total_marks,
    config ? { questionCount: Number(config.question_count), marksPerQuestion: Number(config.marks_per_question) } : null
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link href="/portal/exam-studio/exams/all" className={btnCls("ghost")}>
          <ArrowLeft className="h-5 w-5" aria-hidden />
          আগের পরীক্ষা ও ফল
        </Link>
        <div className="flex flex-wrap gap-2">
          <Link href={`/portal/exam-studio/exams/${examId}/omr`} className={btnCls("primary")}>
            <ScanLine className="h-5 w-5" aria-hidden />
            OMR শিট
          </Link>
          <Link href={`/portal/exam-studio/exams/${examId}/omr/cq-sticker`} className={btnCls("secondary")}>
            <FileSignature className="h-5 w-5" aria-hidden />
            CQ স্টিকার
          </Link>
          <Link href={`/portal/exam-studio/exams/${examId}/analysis`} className={btnCls("secondary")}>
            <BarChart3 className="h-5 w-5" aria-hidden />
            প্রশ্ন বিশ্লেষণ
          </Link>
        </div>
      </div>

      <Card className="p-5">
        <h1 className="text-xl font-bold text-text sm:text-2xl">{exam.name}</h1>
        <p className="mt-1 text-[15px] text-muted">
          {exam.batch?.name ?? ""}
          {exam.subject?.name ? ` · ${exam.subject.name}` : ""} · {bnDate(exam.exam_date)} · মোট {bnMark(exam.total_marks)} নম্বর
          {partFull ? ` (MCQ ${bnMark(partFull.mcq)} + CQ ${bnMark(partFull.cq)})` : ""}
        </p>
      </Card>

      <ResultEntry examId={examId} />
      <DeleteExamButton examId={examId} examName={exam.name} />
    </div>
  );
}
