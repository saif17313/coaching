/** The exam list's search: batch, type, status, a date range and words in the name. Pure, so it is tested alone. */
import type { XsExam, XsExamStatus } from "@/lib/edu/exams";

export interface ExamFilter {
  batch: string;
  type: string;
  status: string;
  from: string;
  to: string;
  q: string;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const STATUSES: readonly XsExamStatus[] = ["DRAFT", "SCHEDULED", "COMPLETED", "RESULT_DRAFT", "RESULT_PUBLISHED", "ARCHIVED"];
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

/** Reads ?batch=&type=&status=&from=&to=&q= and drops anything malformed. */
export function parseExamFilter(sp: Record<string, string | string[] | undefined>): ExamFilter {
  const batch = one(sp.batch);
  const status = one(sp.status);
  const from = one(sp.from);
  const to = one(sp.to);
  return {
    batch: /^[0-9a-f-]{36}$/i.test(batch) ? batch : "",
    type: /^[a-z_]{2,30}$/.test(one(sp.type)) ? one(sp.type) : "",
    status: (STATUSES as readonly string[]).includes(status) ? status : "",
    from: DATE.test(from) ? from : "",
    to: DATE.test(to) ? to : "",
    q: one(sp.q).trim().slice(0, 80),
  };
}

export const isFiltered = (f: ExamFilter) => Boolean(f.batch || f.type || f.status || f.from || f.to || f.q);

/** Exams that match every filter given; exam_date is the Dhaka date (YYYY-MM-DD). */
export function filterExams<T extends Pick<XsExam, "batch_id" | "exam_type" | "status" | "exam_date" | "name">>(exams: readonly T[], f: ExamFilter): T[] {
  const words = f.q.toLowerCase().split(/\s+/).filter(Boolean);
  return exams.filter(
    (e) =>
      (!f.batch || e.batch_id === f.batch) &&
      (!f.type || e.exam_type === f.type) &&
      (!f.status || e.status === f.status) &&
      (!f.from || e.exam_date >= f.from) &&
      (!f.to || e.exam_date <= f.to) &&
      words.every((w) => e.name.toLowerCase().includes(w))
  );
}

/** The batches that have exams, by name, with how many each has. */
export function examBatches(exams: readonly Pick<XsExam, "batch_id" | "batch">[]): { id: string; name: string; count: number }[] {
  const by = new Map<string, { id: string; name: string; count: number }>();
  for (const e of exams) {
    const b = by.get(e.batch_id) ?? { id: e.batch_id, name: e.batch?.name ?? "ব্যাচ", count: 0 };
    b.count++;
    by.set(e.batch_id, b);
  }
  return [...by.values()].sort((a, b) => a.name.localeCompare(b.name));
}
