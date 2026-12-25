import React from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Noto_Sans_Bengali } from "next/font/google";
import { resolveAuthenticatedDestination } from "@/lib/supabase/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { loadXsExam } from "@/lib/edu/exams";
import { normalizeCqConfigRow } from "@/lib/omr/cq-service";
import { buildStickerLayout, stickerRollHint, STICKERS_PER_PAGE } from "@/lib/omr/sticker-layout";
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
 * Handwritten roll / marks stickers for a CQ exam: 30 small stickers (62 x 26 mm)
 * per A4 page. Each carries the exam's CQ strip code, so the phone app sends the
 * marks to this exam. The old bubble strip stays at ../cq-strip, out of the way.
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

  const layout = buildStickerLayout({ stripCode: config.strip_code, title: exam.name, rollDigits: config.roll_digits });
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
          <Link href={`/portal/exam-studio/exams/${examId}`} className="font-bold text-primary">
            ← পরীক্ষায় ফিরুন
          </Link>
          <div className="flex items-center gap-2">
            <GuideButton variant="toolbar" />
            <PrintButton label="প্রিন্ট" />
          </div>
        </div>

        <form className="flex flex-wrap items-center gap-2 text-xs text-muted">
          <span>
            হাতে লেখার স্টিকার: ছাত্র রোলের ঘরে {stickerRollHint(config.roll_digits).replace("রোল: ", "")} লেখে, পরীক্ষক
            নম্বরের দুই ঘরে নম্বর লেখেন, আধা নম্বর থাকলে ½ ঘরে দাগ দেন। এক ঘরে একটা ইংরেজি অঙ্ক।
          </span>
          <label className="flex items-center gap-1 font-semibold text-primary">
            পাতা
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
            বদলান
          </button>
          <span>({pageCount * STICKERS_PER_PAGE}টা স্টিকার)</span>
        </form>

        <p className="text-xs text-muted">
          A4 কাগজে ১০০% মাপে প্রিন্ট করুন (&quot;Fit to page&quot; বন্ধ), তারপর দাগ ধরে কাটুন। প্রতিটা খাতায় একটা লাগান।
          ফোনের অ্যাপ উপরের কোড পড়ে নম্বর এই পরীক্ষায় পাঠায়। আগের বড় স্টিকারও অ্যাপ পড়তে পারে।{" "}
          <Link href={`/portal/exam-studio/exams/${examId}/omr/cq-strip`} className="underline">
            পুরনো বৃত্ত ভরাটের স্ট্রিপ
          </Link>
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
