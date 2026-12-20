import { splitFullMarks } from "./mark-parts";

/**
 * What the results sheet needs to know about an exam's OMR scans: how the
 * total splits into MCQ and CQ, whose MCQ came from a scan, and scans that
 * wait on the teacher. Reads with the teacher's own client (RLS lets active
 * teachers read omr_exam_configs and omr_scans).
 */
export interface OmrResultContext {
  partFullMarks: { mcq: number; cq: number } | null;
  /** Students whose MCQ part came from an OMR sheet scan. */
  omrStudentIds: string[];
  /** Students whose CQ part came from a CQ strip scan. */
  cqStripStudentIds: string[];
  /** Unknown roll, or on hold for a reason other than a newer scan. */
  scanIssueCount: number;
  /** Students with more than one scan: a rescan, or two sheets with the same roll. */
  duplicateStudentCount: number;
}

const DUPLICATE_REASONS = ["NEWER_SCAN_EXISTS", "REPLACED_BY_NEWER_SCAN"];

export async function loadOmrResultContext(supabase: any, examId: string, totalMarks: number): Promise<OmrResultContext> {
  const [{ data: config }, { data: scans }] = await Promise.all([
    supabase.from("omr_exam_configs").select("question_count, marks_per_question").eq("exam_id", examId).maybeSingle(),
    supabase
      .from("omr_scans")
      .select("student_id, status, status_reason, kind")
      .eq("exam_id", examId)
      .in("status", ["APPLIED", "UNMATCHED", "HELD"]),
  ]);
  return summarizeOmrScans(totalMarks, config ?? null, (scans ?? []) as ScanSummaryRow[]);
}

export interface ScanSummaryRow {
  student_id: string | null;
  status: string;
  status_reason: string | null;
  /** MCQ (OMR sheet) or CQ (strip); rows without it are MCQ. */
  kind?: string | null;
}

export function summarizeOmrScans(
  totalMarks: number,
  config: { question_count: unknown; marks_per_question: unknown } | null,
  scans: ScanSummaryRow[]
): OmrResultContext {
  const partFullMarks = splitFullMarks(
    totalMarks,
    config ? { questionCount: Number(config.question_count), marksPerQuestion: Number(config.marks_per_question) } : null
  );
  const kindOf = (s: ScanSummaryRow) => (s.kind === "CQ" ? "CQ" : "MCQ");
  const appliedOf = (kind: string) =>
    scans.filter((s) => s.status === "APPLIED" && s.student_id && kindOf(s) === kind).map((s) => s.student_id as string);
  const omrStudentIds = appliedOf("MCQ");
  const cqStripStudentIds = appliedOf("CQ");
  const scanIssueCount = scans.filter(
    (s) => s.status === "UNMATCHED" || (s.status === "HELD" && !DUPLICATE_REASONS.includes(s.status_reason ?? ""))
  ).length;
  const perStudent = new Map<string, number>();
  for (const s of scans) {
    if (!s.student_id || s.status === "UNMATCHED") continue;
    if (s.status === "HELD" && !DUPLICATE_REASONS.includes(s.status_reason ?? "")) continue;
    // A sheet and a strip of one student are not a duplicate; two of one kind are.
    const key = `${kindOf(s)}:${s.student_id}`;
    perStudent.set(key, (perStudent.get(key) ?? 0) + 1);
  }
  const duplicates = new Set(
    [...perStudent.entries()].filter(([, n]) => n > 1).map(([key]) => key.slice(key.indexOf(":") + 1))
  );
  const duplicateStudentCount = duplicates.size;
  return { partFullMarks, omrStudentIds, cqStripStudentIds, scanIssueCount, duplicateStudentCount };
}

/** An exam_results row as the results sheet holds it. */
export function toResultRecord(r: any) {
  const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));
  return {
    studentId: r.student_id as string,
    enrollmentId: r.enrollment_id as string,
    attendanceStatus: r.attendance_status as "PRESENT" | "ABSENT",
    obtainedMarks: num(r.obtained_marks),
    mcqMarks: num(r.mcq_marks),
    cqMarks: num(r.cq_marks),
    remarks: (r.remarks as string | null) || "",
  };
}
