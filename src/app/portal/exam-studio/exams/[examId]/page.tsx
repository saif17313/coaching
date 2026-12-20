import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, BarChart3, FileSignature, ScanLine, Users } from "lucide-react";
import { createAdminClient } from "@/lib/supabase/admin";
import { loadXsExam } from "@/lib/edu/exams";
import { loadBatchStudents } from "@/lib/omr/service";
import { splitFullMarks } from "@/lib/exams/mark-parts";
import { bnDate, btnCls, Card, EmptyState, MarkParts, Notice, Pill, Stat } from "@/components/results/result-ui";
import { bnMark, bnNum } from "@/lib/results/insights";

export const dynamic = "force-dynamic";

/**
 * One exam: where its OMR and CQ marks stand, student by student.
 * The marks the app scans land here as draft results; the teacher checks and publishes them in the portal.
 */
export default async function ExamStudioExamPage({ params }: { params: Promise<{ examId: string }> }) {
  const { examId } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(examId)) notFound();
  const admin = createAdminClient();
  const exam = await loadXsExam(admin, examId);
  if (!exam) notFound();

  const [students, { data: results }, { data: config }, { data: scans }] = await Promise.all([
    loadBatchStudents(admin, exam.batch_id),
    admin.from("exam_results").select("student_id, marks, mcq_marks, cq_marks, attendance, result_status").eq("exam_id", examId),
    admin.from("omr_exam_configs").select("question_count, marks_per_question").eq("exam_id", examId).maybeSingle(),
    admin.from("omr_scans").select("student_id, kind").eq("exam_id", examId).eq("status", "APPLIED"),
  ]);
  const partFull = splitFullMarks(
    exam.total_marks,
    config ? { questionCount: Number(config.question_count), marksPerQuestion: Number(config.marks_per_question) } : null
  );
  const resultBy = new Map((results ?? []).map((r: any) => [r.student_id, r]));
  const mcqScanned = new Set((scans ?? []).filter((s: any) => s.kind === "MCQ").map((s: any) => s.student_id));
  const cqScanned = new Set((scans ?? []).filter((s: any) => s.kind === "CQ").map((s: any) => s.student_id));
  const entered = students.filter((s) => resultBy.has(s.studentId)).length;
  const published = exam.status === "RESULT_PUBLISHED";

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link href="/portal/exam-studio/exams" className={btnCls("ghost")}>
          <ArrowLeft className="h-5 w-5" aria-hidden />
          সব পরীক্ষা
        </Link>
        <div className="flex flex-wrap gap-2">
          <Link href={`/portal/exam-studio/exams/${examId}/omr`} className={btnCls("primary")}>
            <ScanLine className="h-5 w-5" aria-hidden />
            OMR শিট
          </Link>
          <Link href={`/portal/exam-studio/exams/${examId}/omr/cq-strip`} className={btnCls("secondary")}>
            <FileSignature className="h-5 w-5" aria-hidden />
            CQ স্ট্রিপ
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
        <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Stat label="ছাত্র" value={bnNum(students.length)} />
          <Stat label="নম্বর উঠেছে" value={bnNum(entered)} tone={entered === students.length && entered > 0 ? "success" : undefined} />
          <Stat label="OMR থেকে MCQ" value={bnNum(mcqScanned.size)} />
          <Stat label="স্ট্রিপ থেকে CQ" value={bnNum(cqScanned.size)} />
        </div>
      </Card>

      <Notice tone={published ? "success" : "info"}>
        {published
          ? "এই পরীক্ষার ফল প্রকাশ হয়ে গেছে। নতুন স্ক্যান আর নম্বর বদলাবে না; বদলাতে হলে পোর্টালে ফল আগে অপ্রকাশ করুন।"
          : "অ্যাপে স্ক্যান করা নম্বর এখানে খসড়া হিসেবে বসে। বাকি নম্বর পোর্টালের Results অংশে লিখুন, মিলিয়ে দেখে সেখানে Publish results চাপুন।"}
      </Notice>

      {students.length === 0 ? (
        <EmptyState icon={Users} title="এই ব্যাচে কোনো সক্রিয় ছাত্র নেই" />
      ) : (
        <Card className="overflow-hidden">
          <ul className="divide-y divide-line">
            {students.map((s) => {
              const r: any = resultBy.get(s.studentId);
              const absent = r?.attendance === "absent";
              return (
                <li key={s.studentId} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold text-text">{s.fullName}</p>
                    <p className="text-sm text-muted">আইডি {s.studentCode}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {mcqScanned.has(s.studentId) && (
                      <Pill tone="primary" className="text-xs">
                        OMR
                      </Pill>
                    )}
                    {cqScanned.has(s.studentId) && (
                      <Pill tone="info" className="text-xs">
                        CQ স্ট্রিপ
                      </Pill>
                    )}
                    {!r ? (
                      <span className="text-sm text-muted">নম্বর ওঠেনি</span>
                    ) : absent ? (
                      <Pill tone="danger" className="text-xs">
                        অনুপস্থিত
                      </Pill>
                    ) : (
                      <>
                        <MarkParts
                          compact
                          mcq={r.mcq_marks === null ? null : Number(r.mcq_marks)}
                          cq={r.cq_marks === null ? null : Number(r.cq_marks)}
                          partFull={partFull}
                        />
                        <span className="min-w-16 text-right text-base font-bold text-text">
                          {bnMark(r.marks === null ? null : Number(r.marks))}
                          <span className="text-sm font-normal text-muted">/{bnMark(exam.total_marks)}</span>
                        </span>
                      </>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </Card>
      )}
    </div>
  );
}
