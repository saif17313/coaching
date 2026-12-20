import Link from "next/link";
import { CalendarDays, ChevronRight, ClipboardList, ScanLine } from "lucide-react";
import { createAdminClient } from "@/lib/supabase/admin";
import { listXsExams, type XsExamStatus } from "@/lib/edu/exams";
import { DashboardPageHeader } from "@/components/dashboard/dashboard-page-header";
import { bnDate, btnCls, Card, EmptyState, Pill, type Tone } from "@/components/results/result-ui";
import { bnMark, bnNum } from "@/lib/results/insights";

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
 * Every exam made in the portal, newest first, with how far its OMR sheet and scans have got.
 * Exams are still made (and results published) in the portal's Exams and Results screens.
 */
export default async function ExamStudioExamsPage() {
  const admin = createAdminClient();
  const exams = await listXsExams(admin, { limit: 200 });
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
        description="পোর্টালে বানানো পরীক্ষাগুলো। কোনটায় OMR শিট বসানো আছে, কত শিট স্ক্যান হয়েছে, এখানে দেখুন। নতুন পরীক্ষা বানানো আর ফল প্রকাশ আগের মতো পোর্টালেই হবে।"
        className="mb-2 pb-4"
        actions={
          <Link href="/portal" className={btnCls("secondary")}>
            <CalendarDays className="h-5 w-5" aria-hidden />
            নতুন পরীক্ষা (পোর্টাল)
          </Link>
        }
      />

      {exams.length === 0 ? (
        <EmptyState icon={ClipboardList} title="এখনো কোনো পরীক্ষা নেই">
          পোর্টালের Exams অংশে একটা পরীক্ষা বানান। তারপর এখানে এসে OMR শিট বসাতে পারবেন।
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
