import React from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { AlertTriangle, ArrowLeft, Printer } from "lucide-react";
import { resolveAuthenticatedDestination } from "@/lib/supabase/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { loadBatchStudents, normalizeConfigRow } from "@/lib/omr/service";
import { loadXsExam } from "@/lib/edu/exams";
import { checkRolls, ROLL_DIGIT_OPTIONS, DEFAULT_ROLL_DIGITS } from "@/lib/omr/roll";
import { OmrSetupForm, type RollOption } from "./omr-setup-form";
import { OmrScanList, type ScanRow } from "@/components/omr/omr-scan-list";
import { cqFullMarksOf, normalizeCqConfigRow } from "@/lib/omr/cq-service";
import { CqStripForm } from "./cq-strip-form";
import { bnDate, btnCls, Notice, SectionTitle } from "@/components/results/result-ui";
import { bnMark, bnNum } from "@/lib/results/insights";

interface PageProps {
  params: Promise<{ examId: string }>;
}

export const dynamic = "force-dynamic";

export default async function ExamOmrPage({ params }: PageProps) {
  const { examId } = await params;
  const { destination } = await resolveAuthenticatedDestination();
  if (destination === "UNAUTHENTICATED") redirect("/portal");
  if (destination !== "TEACHER_DASHBOARD") redirect("/");

  const admin = createAdminClient();
  const exam = await loadXsExam(admin, examId);
  if (!exam) notFound();

  const [{ data: configRow }, students, { data: scanRows }, { data: cqRow }] = await Promise.all([
    admin.from("omr_exam_configs").select("*").eq("exam_id", examId).maybeSingle(),
    loadBatchStudents(admin, exam.batch_id),
    admin
      .from("omr_scans")
      .select("id, kind, roll, set_index, score, status, status_reason, student_id, scanned_at, received_at, reviewed_count, device:omr_devices ( name )")
      .eq("exam_id", examId)
      .neq("status", "DISCARDED")
      .order("received_at", { ascending: false })
      .limit(500),
    admin.from("omr_cq_configs").select("*").eq("exam_id", examId).maybeSingle(),
  ]);
  const cqConfig = cqRow ? normalizeCqConfigRow(cqRow) : null;
  const cqFull = cqFullMarksOf(Number(exam.total_marks), configRow ?? null);

  const config = configRow ? normalizeConfigRow(configRow) : null;
  const rollOptions: RollOption[] = ROLL_DIGIT_OPTIONS.map((digits) => {
    const check = checkRolls(students, digits);
    return {
      digits,
      collisions: check.collisions.map((c) => ({
        roll: c.roll,
        students: c.students.map((s) => ({ name: s.fullName, code: s.studentCode })),
      })),
      noRoll: check.noRoll.map((s) => ({ name: s.fullName, code: s.studentCode })),
    };
  });

  const nameById = new Map(students.map((s) => [s.studentId, `${s.fullName} (${s.studentCode})`]));
  const scans: ScanRow[] = (scanRows ?? []).map((s: any) => ({
    id: s.id,
    examId,
    examName: exam.name,
    roll: s.roll,
    setIndex: s.set_index,
    score: s.score === null ? null : Number(s.score),
    status: s.status,
    reason: s.status_reason,
    studentLabel: s.student_id ? nameById.get(s.student_id) ?? "ব্যাচে এখন আর সক্রিয় নেই" : null,
    hasStudent: !!s.student_id,
    scannedAt: s.scanned_at,
    deviceName: s.device?.name ?? null,
    kind: s.kind === "CQ" ? ("CQ" as const) : ("MCQ" as const),
  }));

  const batch = exam.batch as any;
  const currentDigits = config?.roll_digits ?? DEFAULT_ROLL_DIGITS;
  const currentClash = rollOptions.find((o) => o.digits === currentDigits)?.collisions.length ?? 0;

  return (
    <div className="font-bengali mx-auto max-w-5xl space-y-6">
      <div className="space-y-3">
        <Link href={`/portal/exam-studio/exams/${examId}`} className={btnCls("ghost")}>
          <ArrowLeft className="h-4 w-4" aria-hidden />
          পরীক্ষার পাতা
        </Link>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-muted">OMR</p>
            <h1 className="text-2xl font-bold leading-tight text-text sm:text-3xl">{exam.name}</h1>
            <p className="mt-1 text-[15px] text-muted">
              {batch?.name ?? ""}
              {batch?.code ? ` (${batch.code})` : ""} · {bnDate(exam.exam_date)} · মোট {bnMark(Number(exam.total_marks))} নম্বর · সক্রিয় ছাত্র{" "}
              {bnNum(students.length)} জন
            </p>
          </div>
          {config && (
            <Link href={`/portal/exam-studio/exams/${examId}/omr/sheet`} className={btnCls("primary")}>
              <Printer className="h-4 w-4" aria-hidden />
              OMR শিট প্রিন্ট
            </Link>
          )}
        </div>
      </div>

      {config && currentClash > 0 && (
        <Notice tone="warning" icon={AlertTriangle}>
          {bnNum(currentDigits)} অঙ্কের রোলে এই ব্যাচের {bnNum(currentClash)}টা রোল একাধিক ছাত্রের সাথে মিলে যায়, তাই সেই শিটগুলো মেলানো যাবে না। প্রিন্টের আগে নিচে রোলের অঙ্ক বাড়ান।
        </Notice>
      )}

      <OmrSetupForm
        examId={examId}
        totalMarks={Number(exam.total_marks)}
        examStatus={exam.status}
        hasScans={scans.some((s) => s.kind !== "CQ")}
        rollOptions={rollOptions}
        initial={
          config
            ? {
                questionCount: config.question_count,
                setCount: config.set_count,
                rollDigits: config.roll_digits,
                marksPerQuestion: config.marks_per_question,
                negativeMarks: config.negative_marks,
                answerKeys: config.answer_keys,
                scanningOpen: config.scanning_open,
                sheetCode: config.sheet_code,
              }
            : null
        }
      />

      <CqStripForm
        examId={examId}
        examStatus={exam.status}
        cqFullMarks={cqFull}
        hasMcqSheet={!!config}
        hasCqScans={scans.some((s) => s.kind === "CQ")}
        defaultRollDigits={config?.roll_digits ?? DEFAULT_ROLL_DIGITS}
        rollOptions={rollOptions}
        initial={
          cqConfig
            ? { rollDigits: cqConfig.roll_digits, scanningOpen: cqConfig.scanning_open, stripCode: cqConfig.strip_code }
            : null
        }
      />

      <section className="space-y-3">
        <SectionTitle
          title={scans.length ? `এই পরীক্ষার স্ক্যান (${bnNum(scans.length)})` : "এই পরীক্ষার স্ক্যান"}
          hint="ফোন থেকে আসা শিট আর স্ট্রিপ, নতুনটা উপরে।"
        />
        <OmrScanList
          scans={scans}
          students={students.map((s) => ({ id: s.studentId, label: `${s.fullName} (${s.studentCode})` }))}
          emptyText="OMR স্ক্যানার পাতায় ফোন জোড়া লাগিয়ে অ্যাপে খাতা স্ক্যান করলে এখানে আসবে।"
        />
      </section>
    </div>
  );
}
