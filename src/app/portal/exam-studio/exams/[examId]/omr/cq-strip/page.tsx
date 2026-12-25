import React from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Noto_Sans_Bengali } from "next/font/google";
import { resolveAuthenticatedDestination } from "@/lib/supabase/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { institutionName, loadXsExam } from "@/lib/edu/exams";
import { loadBatchStudents } from "@/lib/omr/service";
import { cqFullMarksOf, normalizeCqConfigRow } from "@/lib/omr/cq-service";
import { checkRolls, rollFromStudentCode, suggestRollDigits } from "@/lib/omr/roll";
import { buildCqStripLayout, CQ_STRIPS_PER_PAGE } from "@/lib/omr/cq-strip-layout";
import { CqStripPageSvg, type CqStripFill } from "@/components/omr/cq-strip-svg";
import { PrintButton } from "../sheet/print-button";
import { GuideButton } from "@/components/guide/page-guide";

const bengali = Noto_Sans_Bengali({ subsets: ["bengali"], weight: ["400", "700"] });

interface PageProps {
  params: Promise<{ examId: string }>;
  searchParams: Promise<{ mode?: string; pages?: string }>;
}

export const dynamic = "force-dynamic";

const MAX_BLANK_PAGES = 50;

export default async function CqStripPrintPage({ params, searchParams }: PageProps) {
  const { examId } = await params;
  const query = await searchParams;
  const { destination } = await resolveAuthenticatedDestination();
  if (destination === "UNAUTHENTICATED") redirect("/portal");
  if (destination !== "TEACHER_DASHBOARD") redirect("/");

  const admin = createAdminClient();
  const exam = await loadXsExam(admin, examId);
  if (!exam) notFound();
  const [{ data: cqRow }, { data: mcqRow }, institution] = await Promise.all([
    admin.from("omr_cq_configs").select("*").eq("exam_id", examId).maybeSingle(),
    admin.from("omr_exam_configs").select("question_count, marks_per_question").eq("exam_id", examId).maybeSingle(),
    institutionName(),
  ]);
  if (!cqRow) redirect(`/portal/exam-studio/exams/${examId}/omr`);
  const config = normalizeCqConfigRow(cqRow);

  const layout = buildCqStripLayout({
    rollDigits: config.roll_digits,
    stripCode: config.strip_code,
    institution,
    examTitle: exam.name,
    subject: (exam.subject as any)?.name ?? "",
    batchName: (exam.batch as any)?.name ?? "",
    cqFullMarks: cqFullMarksOf(Number(exam.total_marks), mcqRow ?? null),
  });

  const withNames = query.mode === "names";
  const students = await loadBatchStudents(admin, exam.batch_id);
  const rolls = checkRolls(students, config.roll_digits);
  const suggestion = suggestRollDigits(students);
  const clashing = new Set(rolls.collisions.flatMap((c) => c.students.map((s) => s.studentId)));
  const noRoll = new Set(rolls.noRoll.map((s) => s.studentId));

  let fills: Array<CqStripFill | null>;
  if (withNames) {
    // One strip per student, by roll. A student whose roll clashes or who has
    // no roll gets the name only, to bubble the roll by hand after the code is fixed.
    fills = students
      .map((s) => {
        const roll = clashing.has(s.studentId) || noRoll.has(s.studentId) ? "" : (rollFromStudentCode(s.studentCode, config.roll_digits) ?? "");
        return { name: s.fullName, roll };
      })
      .sort((a, b) => (a.roll || "~").localeCompare(b.roll || "~") || a.name.localeCompare(b.name));
  } else {
    const pages = Math.min(Math.max(Number.parseInt(query.pages ?? "1", 10) || 1, 1), MAX_BLANK_PAGES);
    fills = Array.from({ length: pages * CQ_STRIPS_PER_PAGE }, () => null);
  }
  const pages: Array<Array<CqStripFill | null>> = [];
  for (let i = 0; i < fills.length; i += CQ_STRIPS_PER_PAGE) pages.push(fills.slice(i, i + CQ_STRIPS_PER_PAGE));
  if (pages.length === 0) pages.push([null]);

  const blankPages = withNames ? 0 : pages.length;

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
          .sheet-page { margin: 0 !important; box-shadow: none !important; overflow: hidden; }
          /* a break before every page but the first: a break after the last page printed a blank one */
          .sheet-page + .sheet-page { break-before: page; }
        }
      `}</style>

      <div className="no-print mx-auto max-w-[210mm] space-y-3 p-4 text-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link href={`/portal/exam-studio/exams/${examId}/omr`} className="font-bold text-primary">
            ← Back to OMR settings
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href={`/portal/exam-studio/exams/${examId}/omr/cq-strip?mode=${withNames ? "blank" : "names"}`}
              className="rounded-xl border border-border px-3 py-2 text-xs font-bold text-primary"
            >
              {withNames ? "Blank strips instead" : "Strips with names instead"}
            </Link>
            <GuideButton variant="toolbar" />
            <PrintButton label={withNames && rolls.collisions.length > 0 ? "Print anyway" : "Print"} />
          </div>
        </div>

        {withNames ? (
          <p className="text-xs text-muted">
            {students.length} students, {pages.length} page{pages.length === 1 ? "" : "s"}. Each strip has the name printed and
            the roll ({config.roll_digits} digits, the end of the student code) already filled in.
          </p>
        ) : (
          <form className="flex flex-wrap items-center gap-2 text-xs text-muted">
            <input type="hidden" name="mode" value="blank" />
            <span>
              Blank strips: students write their name and fill the {config.roll_digits}-digit roll themselves.
            </span>
            <label className="flex items-center gap-1 font-semibold text-primary">
              Pages
              <input
                type="number"
                name="pages"
                min={1}
                max={MAX_BLANK_PAGES}
                defaultValue={blankPages}
                className="w-16 rounded-lg border border-border px-2 py-1"
              />
            </label>
            <button type="submit" className="rounded-lg bg-bg-soft px-2 py-1 font-bold text-primary">
              Update
            </button>
            <span>({blankPages * CQ_STRIPS_PER_PAGE} strips)</span>
          </form>
        )}

        {rolls.collisions.length > 0 && (
          <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-amber-900">
            <p className="font-bold">
              With {config.roll_digits}-digit rolls, {rolls.collisions.length} roll
              {rolls.collisions.length > 1 ? "s are" : " is"} shared in this batch, so those strips can&apos;t be matched:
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
                ? `Change the roll digits to ${suggestion} in the CQ strip settings before printing.`
                : "Even 6 digits clash; change one of these student codes before printing."}
              {withNames && " Their strips are printed with the name only."}
            </p>
          </div>
        )}
        {withNames && rolls.noRoll.length > 0 && (
          <p className="rounded-xl bg-amber-50 p-3 text-xs text-amber-900">
            {rolls.noRoll.length} student{rolls.noRoll.length > 1 ? "s have" : " has"} no digits in the student code, so
            {rolls.noRoll.length > 1 ? " their strips are" : " the strip is"} printed with the name only:{" "}
            {rolls.noRoll.map((s) => s.fullName).join(", ")}.
          </p>
        )}
        <p className="text-xs text-muted">
          Print at 100% scale (turn off &quot;Fit to page&quot;) on A4 paper, without margins, then cut along the dashed
          lines. After checking a script, fill the marks bubbles on its strip and scan it with the phone.
        </p>
      </div>

      {pages.map((page, i) => (
        <div key={i} className="sheet-page mx-auto mb-6 bg-white shadow-md" style={{ width: "210mm", height: "297mm" }}>
          <CqStripPageSvg layout={layout} fills={page} fontFamily={bengali.style.fontFamily} />
        </div>
      ))}
    </>
  );
}
