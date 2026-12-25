import { notFound } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import { loadXsExam } from "@/lib/edu/exams";
import { loadBatchStudents } from "@/lib/omr/service";
import type { ScanRow } from "@/components/omr/omr-scan-list";
import { ExamWizard, type WizardExam } from "@/features/exam-wizard/ExamWizard";
import type { ScanStepData } from "@/features/exam-wizard/StepScan";
import type { WizardStep } from "@/features/exam-wizard/StepBar";

export const dynamic = "force-dynamic";

/**
 * Steps 1-5 of the new-exam wizard for an exam that exists (owner, 2026-12-26). The step comes from
 * ?step=; without it the exam opens where its work stands: no paper yet → step 2, otherwise step 5.
 */
export default async function ExamSetupPage({
  params,
  searchParams,
}: {
  params: Promise<{ examId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { examId } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(examId)) notFound();
  const sp = await searchParams;
  const admin = createAdminClient();
  const exam = await loadXsExam(admin, examId);
  if (!exam) notFound();

  const [{ data: batch }, { data: omr }, { data: paper }, { data: cq }, { data: results }, { data: scanRows }, students] = await Promise.all([
    admin.from("batches").select("academic_level").eq("id", exam.batch_id).maybeSingle(),
    admin.from("omr_exam_configs").select("question_count, marks_per_question, roll_digits").eq("exam_id", examId).maybeSingle(),
    admin.from("question_set_papers").select("exam_id").eq("exam_id", examId).maybeSingle(),
    admin.from("omr_cq_configs").select("exam_id").eq("exam_id", examId).maybeSingle(),
    admin.from("exam_results").select("student_id, marks, attendance, result_status").eq("exam_id", examId),
    admin
      .from("omr_scans")
      .select("id, exam_id, kind, roll, set_index, score, status, status_reason, student_id, scanned_at, device:omr_devices ( name )")
      .eq("exam_id", examId)
      .in("status", ["UNMATCHED", "HELD"])
      .order("received_at", { ascending: false })
      .limit(200),
    loadBatchStudents(admin, exam.batch_id),
  ]);

  const hasPaper = !!paper || !!omr;
  const done = new Map<string, "marks" | "absent">();
  for (const r of (results ?? []) as { student_id: string; marks: number | null; attendance: string | null }[]) {
    if (r.attendance === "absent") done.set(r.student_id, "absent");
    else if (r.marks !== null) done.set(r.student_id, "marks");
  }
  const label = (id: string | null) => {
    const s = students.find((x) => x.studentId === id);
    return s ? `${s.fullName} (${s.studentCode})` : null;
  };
  const scans: ScanRow[] = ((scanRows ?? []) as any[]).map((s) => ({
    id: s.id,
    examId,
    examName: exam.name,
    roll: s.roll,
    setIndex: s.set_index,
    score: s.score === null ? null : Number(s.score),
    status: s.status,
    reason: s.status_reason,
    studentLabel: label(s.student_id),
    hasStudent: !!s.student_id,
    scannedAt: s.scanned_at,
    deviceName: s.device?.name ?? null,
    kind: s.kind === "CQ" ? "CQ" : "MCQ",
  }));

  const scan: ScanStepData = {
    published: exam.status === "RESULT_PUBLISHED",
    students: students
      .map((s) => ({ id: s.studentId, name: s.fullName, code: s.studentCode, state: done.get(s.studentId) ?? ("waiting" as const) }))
      .sort((a, b) => a.code.localeCompare(b.code)),
    scans,
    pickList: students.map((s) => ({ id: s.studentId, label: `${s.fullName} (${s.studentCode})` })),
  };

  const wizardExam: WizardExam = {
    id: examId,
    name: exam.name,
    batchName: exam.batch?.name ?? "",
    level: (batch as { academic_level?: string } | null)?.academic_level ?? "",
    subjectTitle: exam.subject?.name ?? "",
    totalMarks: exam.total_marks,
    students: students.length,
    hasPaper,
    hasCq: !!cq,
  };

  const asked = Number(Array.isArray(sp.step) ? sp.step[0] : sp.step);
  const startStep = ([1, 2, 3, 4, 5].includes(asked) ? asked : hasPaper ? 5 : 2) as WizardStep;

  return <ExamWizard exam={wizardExam} startStep={startStep} scan={scan} />;
}
