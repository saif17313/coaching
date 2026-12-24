import Link from "next/link";
import { ChevronRight, ClipboardList, Plus, ScanLine, Search } from "lucide-react";
import { createAdminClient } from "@/lib/supabase/admin";
import { listXsExams, type XsExamStatus } from "@/lib/edu/exams";
import { DashboardPageHeader } from "@/components/dashboard/dashboard-page-header";
import { bnDate, btnCls, Card, EmptyState, Pill, type Tone } from "@/components/results/result-ui";
import { bnMark, bnNum } from "@/lib/results/insights";
import { inputCls } from "@/features/question-sets/components/ui";
import { EXAM_TYPES_BN } from "@/features/exam-manage/exam-types";
import { examBatches, filterExams, isFiltered, parseExamFilter } from "@/features/exam-manage/exam-filters";

export const dynamic = "force-dynamic";

const STATUS: Record<XsExamStatus, { label: string; tone: Tone }> = {
  DRAFT: { label: "খসড়া", tone: "neutral" },
  SCHEDULED: { label: "সামনে", tone: "info" },
  COMPLETED: { label: "পরীক্ষা হয়ে গেছে", tone: "warning" },
  RESULT_DRAFT: { label: "নম্বর তোলা চলছে", tone: "primary" },
  RESULT_PUBLISHED: { label: "ফল প্রকাশিত", tone: "success" },
  ARCHIVED: { label: "আর্কাইভ", tone: "neutral" },
};

/**
 * Every exam, newest first, with how far its OMR sheet and scans have got.
 * A new exam is made here (exams/new); marks and publishing are on each exam's page.
 */
export default async function ExamStudioExamsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const filter = parseExamFilter(await searchParams);
  const admin = createAdminClient();
  const all = await listXsExams(admin, { limit: 300, includeArchived: filter.status === "ARCHIVED" });
  const exams = filterExams(all, filter);
  const batches = examBatches(all);
  const ids = exams.map((e) => e.id);
  const [{ data: configs }, { data: scans }, { data: papers }] = ids.length
    ? await Promise.all([
        admin.from("omr_exam_configs").select("exam_id, question_count, scanning_open").in("exam_id", ids),
        admin.from("omr_scans").select("exam_id, status").in("exam_id", ids).neq("status", "DISCARDED"),
        admin.from("question_set_papers").select("exam_id").in("exam_id", ids),
      ])
    : [{ data: [] }, { data: [] }, { data: [] }];
  const configBy = new Map((configs ?? []).map((c: any) => [c.exam_id, c]));
  const paperOf = new Set((papers ?? []).map((p: any) => p.exam_id));
  const scansOf = new Map<string, { applied: number; waiting: number }>();
  for (const s of (scans ?? []) as any[]) {
    const c = scansOf.get(s.exam_id) ?? { applied: 0, waiting: 0 };
    if (s.status === "APPLIED") c.applied++;
    else if (s.status === "UNMATCHED" || s.status === "HELD") c.waiting++;
    scansOf.set(s.exam_id, c);
  }

  return (
    <div className="space-y-5">
      <DashboardPageHeader
        title="পরীক্ষা"
        description="সব পরীক্ষা এক জায়গায়। একটা খুলে OMR শিট বসান, নম্বর তুলুন আর ফল প্রকাশ করুন।"
        className="mb-2 pb-4"
        actions={
          <Link href="/portal/exam-studio/exams/new" className={btnCls("primary")}>
            <Plus className="h-5 w-5" aria-hidden />
            নতুন পরীক্ষা
          </Link>
        }
      />

      {all.length > 0 && (
        <Card className="p-3 sm:p-4">
          <form method="get" className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6" aria-label="পরীক্ষা খুঁজুন">
            <label className="col-span-2 grid gap-1 text-sm font-semibold text-muted sm:col-span-3 lg:col-span-2">
              নাম দিয়ে খুঁজুন
              <input name="q" defaultValue={filter.q} className={inputCls} placeholder="যেমন: অধ্যায় ৫" />
            </label>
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
              অবস্থা
              <select name="status" defaultValue={filter.status} className={inputCls}>
                <option value="">সব অবস্থা</option>
                {(Object.keys(STATUS) as XsExamStatus[]).map((k) => (
                  <option key={k} value={k}>
                    {STATUS[k].label}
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
            <div className="col-span-2 flex flex-wrap items-end gap-2 sm:col-span-3 lg:col-span-6">
              <button type="submit" className={btnCls("primary")}>
                <Search className="h-5 w-5" aria-hidden />
                খুঁজুন
              </button>
              {isFiltered(filter) && (
                <Link href="/portal/exam-studio/exams" className={btnCls("ghost")}>
                  সব দেখান
                </Link>
              )}
              <span className="ml-auto self-center text-sm text-muted">
                {isFiltered(filter) ? `${bnNum(all.length)}টার মধ্যে ${bnNum(exams.length)}টা পরীক্ষা` : `${bnNum(all.length)}টা পরীক্ষা`}
              </span>
            </div>
          </form>
        </Card>
      )}

      {exams.length === 0 && isFiltered(filter) ? (
        <EmptyState icon={Search} title="এই খোঁজে কোনো পরীক্ষা নেই">
          অন্য ব্যাচ, ধরন বা তারিখ দিয়ে খুঁজুন, অথবা “সব দেখান” চাপুন।
        </EmptyState>
      ) : exams.length === 0 ? (
        <EmptyState icon={ClipboardList} title="এখনো কোনো পরীক্ষা নেই">
          উপরের “নতুন পরীক্ষা” চেপে প্রথম পরীক্ষা বানান।
        </EmptyState>
      ) : (
        <ul className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {exams.map((e) => {
            const c: any = configBy.get(e.id);
            const sc = scansOf.get(e.id);
            const st = STATUS[e.status];
            return (
              <li key={e.id} className="qs-rise min-w-0">
                <Link href={`/portal/exam-studio/exams/${e.id}`} className="block focus-visible:outline-2 focus-visible:outline-primary">
                  <Card className="flex h-full items-start gap-3 p-4 transition-shadow hover:shadow-paper">
                    <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-primary-soft text-primary">
                      <ScanLine className="h-5 w-5" aria-hidden />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="truncate text-base font-bold text-text">{e.name}</p>
                        <Pill tone={st.tone} className="text-xs">
                          {st.label}
                        </Pill>
                      </div>
                      <p className="mt-0.5 truncate text-sm text-muted">
                        {e.batch?.name ?? ""}
                        {e.subject?.name ? ` · ${e.subject.name}` : ""} · {bnDate(e.exam_date)} · মোট {bnMark(e.total_marks)}
                      </p>
                      <div className="mt-2 flex flex-wrap gap-1.5 text-xs">
                        {c ? (
                          <Pill tone="primary" className="text-xs">
                            OMR {bnNum(Number(c.question_count))}টা প্রশ্ন
                          </Pill>
                        ) : (
                          <Pill className="text-xs">OMR বসানো হয়নি</Pill>
                        )}
                        {paperOf.has(e.id) && (
                          <Pill tone="info" className="text-xs">
                            প্রশ্নপত্র যুক্ত
                          </Pill>
                        )}
                        {sc?.applied ? (
                          <Pill tone="success" className="text-xs">
                            {bnNum(sc.applied)}টা শিট বসেছে
                          </Pill>
                        ) : null}
                        {sc?.waiting ? (
                          <Pill tone="warning" className="text-xs">
                            {bnNum(sc.waiting)}টা দেখতে হবে
                          </Pill>
                        ) : null}
                      </div>
                    </div>
                    <ChevronRight className="mt-3 h-5 w-5 shrink-0 text-muted" aria-hidden />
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
