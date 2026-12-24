import Link from "next/link";
import { ChevronRight, ClipboardCheck } from "lucide-react";
import type { StudentAttemptRow } from "@/lib/practice/self-exam-service";
import { bnNumber } from "@/lib/practice/self-exam";
import { Card, Stat, cx } from "@/components/results/result-ui";

const toBn = (n: number) => n.toLocaleString("bn-BD");
const bnDateTime = (iso: string) =>
  new Intl.DateTimeFormat("bn-BD", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: "Asia/Dhaka" }).format(
    new Date(iso)
  );

const percent = (a: StudentAttemptRow) => (a.total > 0 ? Math.max(0, (a.score / a.total) * 100) : 0);

/** Three figures over all of a student's self-exam sheets: how many sheets, how many exams, the average. */
export function SelfExamAttemptSummary({ rows }: { rows: StudentAttemptRow[] }) {
  const exams = new Set(rows.map((r) => r.examId)).size;
  const avg = rows.reduce((s, r) => s + percent(r), 0) / rows.length;
  return (
    <div className="grid grid-cols-3 gap-3">
      <Stat label="জমা দেওয়া শিট" value={toBn(rows.length)} />
      <Stat label="সেলফ পরীক্ষা" value={toBn(exams)} />
      <Stat label="গড় নম্বর" value={`${bnNumber(Math.round(avg))}%`} />
    </div>
  );
}

/**
 * Each submitted self-exam sheet, newest first: exam name, date, which try, score and right/wrong/blank.
 * A row opens the sheet with every answer against the key.
 */
export function SelfExamAttemptList({ rows, detailHref }: { rows: StudentAttemptRow[]; detailHref: (r: StudentAttemptRow) => string }) {
  return (
    <ul className="space-y-3">
      {rows.map((r) => {
        const p = percent(r);
        return (
          <li key={r.id}>
            <Link
              href={detailHref(r)}
              className="block rounded-2xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              <Card className="flex items-center gap-3 p-4 transition-colors duration-150 ease-out hover:bg-sunken sm:p-5">
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-primary-soft text-primary">
                  <ClipboardCheck className="h-5 w-5" aria-hidden />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-base font-bold text-text">{r.title}</p>
                  <p className="mt-0.5 text-sm text-muted">
                    {[bnDateTime(r.submittedAt), `${toBn(r.attemptNo)} নম্বর বার`, r.subject].filter(Boolean).join(" · ")}
                  </p>
                  <p className="mt-1 text-sm">
                    <span className="text-success-ink">সঠিক {toBn(r.correct)}</span>
                    <span className="text-muted"> · </span>
                    <span className="text-danger-ink">ভুল {toBn(r.wrong)}</span>
                    <span className="text-muted"> · খালি {toBn(r.blank)}</span>
                  </p>
                </div>
                <div className="shrink-0 text-right">
                  <p className={cx("text-xl font-bold", p >= 80 ? "text-success-ink" : p < 40 ? "text-danger-ink" : "text-text")}>
                    {bnNumber(r.score)}
                    <span className="text-sm font-semibold text-muted"> / {bnNumber(r.total)}</span>
                  </p>
                  <p className="text-sm text-muted">{bnNumber(Math.round(p))}%</p>
                </div>
                <ChevronRight className="h-5 w-5 shrink-0 text-muted" aria-hidden />
              </Card>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
