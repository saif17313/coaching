import React from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Noto_Sans_Bengali } from "next/font/google";
import { resolveAuthenticatedDestination } from "@/lib/supabase/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { loadXsExam } from "@/lib/edu/exams";
import { normalizeCqConfigRow } from "@/lib/omr/cq-service";
import { buildStickerLayout, STICKERS_PER_PAGE } from "@/lib/omr/sticker-layout";
import { StickerPageSvg } from "@/components/omr/sticker-svg";
import { PrintButton } from "../sheet/print-button";
import { GuideButton } from "@/components/guide/page-guide";

const bengali = Noto_Sans_Bengali({ subsets: ["bengali"], weight: ["400", "700"] });

interface PageProps {
  params: Promise<{ examId: string }>;
  searchParams: Promise<{ pages?: string }>;
}

export const dynamic = "force-dynamic";

const MAX_PAGES = 50;

/**
 * Handwritten roll / marks stickers for a CQ exam: 14 per A4 page, the same
 * size as 2 x 7 label sheets. Each sticker carries the exam's CQ strip code,
 * so the phone app sends the marks to this exam like a CQ strip.
 */
export default async function CqStickerPrintPage({ params, searchParams }: PageProps) {
  const { examId } = await params;
  const query = await searchParams;
  const { destination } = await resolveAuthenticatedDestination();
  if (destination === "UNAUTHENTICATED") redirect("/portal");
  if (destination !== "TEACHER_DASHBOARD") redirect("/");

  const admin = createAdminClient();
  const exam = await loadXsExam(admin, examId);
  if (!exam) notFound();
  const { data: cqRow } = await admin.from("omr_cq_configs").select("*").eq("exam_id", examId).maybeSingle();
  if (!cqRow) redirect(`/portal/exam-studio/exams/${examId}/omr`);
  const config = normalizeCqConfigRow(cqRow);

  const layout = buildStickerLayout({ stripCode: config.strip_code, title: exam.name });
  const pageCount = Math.min(Math.max(Number.parseInt(query.pages ?? "1", 10) || 1, 1), MAX_PAGES);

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
          <div className="flex items-center gap-2">
            <GuideButton variant="toolbar" />
            <PrintButton label="Print" />
          </div>
        </div>

        <form className="flex flex-wrap items-center gap-2 text-xs text-muted">
          <span>
            Handwritten stickers: the student writes the roll in the six boxes, the examiner writes the marks in the three
            boxes, one English digit per box. Rolls shorter than six digits are written from the left.
          </span>
          <label className="flex items-center gap-1 font-semibold text-primary">
            Pages
            <input
              type="number"
              name="pages"
              min={1}
              max={MAX_PAGES}
              defaultValue={pageCount}
              className="w-16 rounded-lg border border-border px-2 py-1"
            />
          </label>
          <button type="submit" className="rounded-lg bg-bg-soft px-2 py-1 font-bold text-primary">
            Update
          </button>
          <span>({pageCount * STICKERS_PER_PAGE} stickers)</span>
        </form>

        <p className="text-xs text-muted">
          Print at 100% scale (turn off &quot;Fit to page&quot;) on A4 label paper with 14 labels (99.1 × 38.1 mm), or on
          plain A4 and cut along the dashed lines. Stick one on each script. The phone app reads the code at the top and
          sends the marks to this exam, the same as a CQ strip.
        </p>
      </div>

      {Array.from({ length: pageCount }, (_, i) => (
        <div key={i} className="sheet-page mx-auto mb-6 bg-white shadow-md" style={{ width: "210mm", height: "297mm" }}>
          <StickerPageSvg layout={layout} fontFamily={bengali.style.fontFamily} />
        </div>
      ))}
    </>
  );
}
