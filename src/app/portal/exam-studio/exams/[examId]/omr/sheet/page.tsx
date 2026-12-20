import React from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Noto_Sans_Bengali } from "next/font/google";
import { resolveAuthenticatedDestination } from "@/lib/supabase/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { loadXsExam, institutionName } from "@/lib/edu/exams";
import { loadBatchStudents, normalizeConfigRow } from "@/lib/omr/service";
import { checkRolls, suggestRollDigits } from "@/lib/omr/roll";
import { buildSheetLayout, sheetConfigForExam } from "@/lib/omr/sheet-layout";
import { OmrSheetSvg } from "@/components/omr/omr-sheet-svg";
import { PrintButton } from "./print-button";
import { GuideButton } from "@/components/guide/page-guide";

const bengali = Noto_Sans_Bengali({ subsets: ["bengali"], weight: ["400", "700"] });

interface PageProps {
  params: Promise<{ examId: string }>;
}

export const dynamic = "force-dynamic";

export default async function OmrSheetPrintPage({ params }: PageProps) {
  const { examId } = await params;
  const { destination } = await resolveAuthenticatedDestination();
  if (destination === "UNAUTHENTICATED") redirect("/portal");
  if (destination !== "TEACHER_DASHBOARD") redirect("/");

  const admin = createAdminClient();
  const exam = await loadXsExam(admin, examId);
  if (!exam) notFound();
  const { data: configRow } = await admin.from("omr_exam_configs").select("*").eq("exam_id", examId).maybeSingle();
  if (!configRow) redirect(`/portal/exam-studio/exams/${examId}/omr`);
  const config = normalizeConfigRow(configRow);

  const institution = await institutionName();

  const students = await loadBatchStudents(admin, exam.batch_id);
  const rolls = checkRolls(students, config.roll_digits);
  const suggestion = suggestRollDigits(students);

  const layout = buildSheetLayout(
    sheetConfigForExam({
      questionCount: config.question_count,
      rollDigits: config.roll_digits,
      setCount: config.set_count,
      institution,
      examTitle: exam.name,
      subject: (exam.subject as any)?.name ?? "",
      className: (exam.batch as any)?.name ?? "",
    })
  );

  return (
    <>
      <style>{`
        header, nav, aside, .sidebar, .topbar, .navbar { display: none !important; }
        main { padding: 0 !important; margin: 0 !important; background: white !important; min-height: 0 !important; }
        body { background: white !important; }
        @media print {
          @page { size: A4 portrait; margin: 0; }
          html, body { margin: 0 !important; padding: 0 !important; }
          body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
          .no-print { display: none !important; }
          .sheet-page { margin: 0 !important; box-shadow: none !important; }
        }
      `}</style>

      <div className="no-print mx-auto max-w-[210mm] space-y-3 p-4 text-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link href={`/portal/exam-studio/exams/${examId}/omr`} className="font-bold text-primary">
            ← Back to OMR settings
          </Link>
          <div className="flex items-center gap-2">
            <GuideButton variant="toolbar" />
            <PrintButton label={rolls.collisions.length > 0 ? "Print anyway" : "Print"} />
          </div>
        </div>
        {rolls.collisions.length > 0 && (
          <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-amber-900">
            <p className="font-bold">
              With {config.roll_digits}-digit rolls, {rolls.collisions.length} roll
              {rolls.collisions.length > 1 ? "s are" : " is"} shared in this batch, so those sheets can&apos;t be matched:
            </p>
            <ul className="mt-1 list-disc pl-5">
              {rolls.collisions.map((c) => (
                <li key={c.roll}>
                  {c.roll}: {c.students.map((s) => `${s.fullName} (${s.studentCode})`).join(", ")}
                </li>
              ))}
            </ul>
            <p className="mt-1">
              {suggestion
                ? `Change the roll digits to ${suggestion} on the OMR settings page before printing.`
                : "Even 5 digits clash; change one of these student codes before printing."}
            </p>
          </div>
        )}
        <p className="text-xs text-muted">
          Print at 100% scale (turn off &quot;Fit to page&quot;) on A4 paper, without margins. Students write their roll by
          filling {config.roll_digits} columns: the last {config.roll_digits} digits of their student code.
        </p>
      </div>

      <div className="sheet-page mx-auto bg-white shadow-md" style={{ width: "210mm", height: "297mm" }}>
        <OmrSheetSvg layout={layout} sheetCode={config.sheet_code} fontFamily={bengali.style.fontFamily} />
      </div>
    </>
  );
}
