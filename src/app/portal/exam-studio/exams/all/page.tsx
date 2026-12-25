import Link from "next/link";
import { ArrowLeft, ChevronRight, ClipboardList, Search } from "lucide-react";
import { createAdminClient } from "@/lib/supabase/admin";
import { listXsExams } from "@/lib/edu/exams";
import { bnDate, btnCls, Card, EmptyState, Pill } from "@/components/results/result-ui";
import { bnNum } from "@/lib/results/insights";
import { inputCls } from "@/features/question-sets/components/ui";
import { EXAM_TYPES_BN } from "@/features/exam-manage/exam-types";
import { examBatches, filterExams, isFiltered, parseExamFilter } from "@/features/exam-manage/exam-filters";
import { examStage, STAGE_TEXT, stageLine, type ExamStage } from "@/features/exam-manage/exam-stage";
import { loadExamProgress } from "@/features/exam-manage/exam-progress";

export const dynamic = "force-dynamic";

const STAGES = Object.keys(STAGE_TEXT) as ExamStage[];

/**
 * "আগের পরীক্ষা ও ফল": every exam, newest first. Each card says in one word where the exam is
 * (প্রশ্নপত্র বাকি, স্ক্যান বাকি, ফল প্রকাশের অপেক্ষায়, ফল প্রকাশিত) and how many Students' marks are in.
 * The name search is always there; batch, type and dates sit under "আরও খোঁজার উপায়".
 */
export default async function ExamStudioAllExamsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const filter = { ...parseExamFilter(sp), status: "" };
  const stageParam = typeof sp.stage === "string" && (STAGES as string[]).includes(sp.stage) ? (sp.stage as ExamStage) : "";
  const admin = createAdminClient();
  const all = await listXsExams(admin, { limit: 300, includeArchived: stageParam === "PUT_AWAY" });
  const progress = await loadExamProgress(admin, filterExams(all, filter));
  const exams = filterExams(all, filter).filter((e) => !stageParam || examStage(progress.get(e.id)!) === stageParam);
  const batches = examBatches(all);
  const filtered = isFiltered(filter) || Boolean(stageParam);
  const more = Boolean(filter.batch || filter.type || filter.from || filter.to || stageParam);

  return (
    <div className="space-y-4">
      <Link href="/portal/exam-studio/exams" className={btnCls("ghost")}>
        <ArrowLeft className="h-5 w-5" aria-hidden />
        পরীক্ষা
      </Link>
      <h1 className="font-bengali text-2xl font-bold text-text">আগের পরীক্ষা ও ফল</h1>

      {all.length > 0 && (
        <Card className="p-3 sm:p-4">
          <form method="get" className="space-y-3" aria-label="পরীক্ষা খুঁজুন">
            <div className="flex gap-2">
              <label className="sr-only" htmlFor="exam-q">
                নাম দিয়ে খুঁজুন
              </label>
              <input id="exam-q" name="q" defaultValue={filter.q} className={inputCls} placeholder="পরীক্ষার নাম দিয়ে খুঁজুন" />
              <button type="submit" className={btnCls("primary")} aria-label="খুঁজুন">
                <Search className="h-5 w-5" aria-hidden />
              </button>
            </div>
            <details open={more} className="group">
              <summary className="cursor-pointer font-bengali text-[15px] font-semibold text-primary">আরও খোঁজার উপায়</summary>
              <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
                <label className="col-span-2 grid gap-1 text-sm font-semibold text-muted sm:col-span-1">
                  ব্যাচ
                  <select name="batch" defaultValue={filter.batch} className={inputCls}>
                    <option value="">সব ব্যাচ</option>
                    {batches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name} ({bnNum(b.count)})
                      </option>
                    ))}
                  </select>
                </label>
                <label className="grid gap-1 text-sm font-semibold text-muted">
                  অবস্থা
                  <select name="stage" defaultValue={stageParam} className={inputCls}>
                    <option value="">সব</option>
                    {STAGES.map((k) => (
                      <option key={k} value={k}>
                        {STAGE_TEXT[k].label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="grid gap-1 text-sm font-semibold text-muted">
                  ধরন
                  <select name="type" defaultValue={filter.type} className={inputCls}>
                    <option value="">সব ধরন</option>
                    {Object.entries(EXAM_TYPES_BN).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="grid gap-1 text-sm font-semibold text-muted">
                  তারিখ থেকে
                  <input type="date" name="from" defaultValue={filter.from} className={inputCls} />
                </label>
                <label className="grid gap-1 text-sm font-semibold text-muted">
                  তারিখ পর্যন্ত
                  <input type="date" name="to" defaultValue={filter.to} className={inputCls} />
                </label>
              </div>
            </details>
            <div className="flex flex-wrap items-center gap-2 text-sm text-muted">
              <span>{filtered ? `${bnNum(all.length)}টার মধ্যে ${bnNum(exams.length)}টা পরীক্ষা` : `${bnNum(all.length)}টা পরীক্ষা`}</span>
              {filtered && (
                <Link href="/portal/exam-studio/exams/all" className="ml-auto font-semibold text-primary underline-offset-2 hover:underline">
                  সব দেখান
                </Link>
              )}
            </div>
          </form>
        </Card>
      )}

      {exams.length === 0 && filtered ? (
        <EmptyState icon={Search} title="এই খোঁজে কোনো পরীক্ষা নেই">
          অন্য নাম বা ব্যাচ দিয়ে খুঁজুন, অথবা “সব দেখান” চাপুন।
        </EmptyState>
      ) : exams.length === 0 ? (
        <EmptyState
          icon={ClipboardList}
          title="এখনো কোনো পরীক্ষা নেই"
          action={
            <Link href="/portal/exam-studio/exams/new" className={btnCls("primary")}>
              নতুন পরীক্ষা নিন
            </Link>
          }
        >
          প্রথম পরীক্ষা নিলে এখানে দেখাবে।
        </EmptyState>
      ) : (
        <ul className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {exams.map((e) => {
            const pr = progress.get(e.id)!;
            const stage = examStage(pr);
            const st = STAGE_TEXT[stage];
            // an exam opens at the wizard step its work stands at; a published one at its marks
            const href =
              stage === "PAPER"
                ? `/portal/exam-studio/exams/${e.id}/setup?step=2`
                : stage === "SCAN" || stage === "PUBLISH"
                  ? `/portal/exam-studio/exams/${e.id}/setup?step=5`
                  : `/portal/exam-studio/exams/${e.id}`;
            return (
              <li key={e.id} className="qs-rise min-w-0">
                <Link href={href} className="block focus-visible:outline-2 focus-visible:outline-primary">
                  <Card className="flex h-full items-center gap-3 p-4 transition-shadow hover:shadow-paper">
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-bengali text-base font-bold text-text">{e.name}</p>
                      <p className="mt-0.5 truncate text-sm text-muted">
                        {e.batch?.name ?? ""} · {bnDate(e.exam_date)}
                      </p>
                      <div className="mt-2 flex flex-wrap items-center gap-1.5">
                        <Pill tone={st.tone} className="text-sm">
                          {st.label}
                        </Pill>
                        <span className="font-bengali text-sm text-muted">{stageLine(pr)}</span>
                        {pr.waiting > 0 && (
                          <Pill tone="warning" className="text-sm">
                            {bnNum(pr.waiting)}টা স্ক্যানে ছাত্র বাছতে হবে
                          </Pill>
                        )}
                      </div>
                    </div>
                    <ChevronRight className="h-5 w-5 shrink-0 text-muted" aria-hidden />
                  </Card>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
