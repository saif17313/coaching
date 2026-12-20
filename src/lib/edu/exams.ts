if (process.env.NODE_ENV !== "test" && !process.env.NODE_TEST_CONTEXT) {
  require("server-only");
}
/**
 * EduCentre's exams, batches and students in the shape the ported Shifat's Tales code expects.
 *
 *   Shifat's Tales                 EduCentre
 *   exams.name                     exams.title
 *   exams.exam_date                exams.scheduled_at (date in Asia/Dhaka)
 *   exams.total_marks              exams.max_marks
 *   exams.status RESULT_PUBLISHED  any exam_results row with result_status = 'published'
 *   exams.status ARCHIVED          exams.status = 'archived'
 *   batch_subjects.name            academic_subjects.title
 *   student_profiles.student_code  student_admission_details.admission_roll (the Student ID)
 *   enrollments.status ACTIVE      enrollments.status = 'active'
 */
import type { SupabaseClient } from "@supabase/supabase-js";

type Admin = SupabaseClient<any, any, any>;

export type XsExamStatus = "DRAFT" | "SCHEDULED" | "COMPLETED" | "RESULT_DRAFT" | "RESULT_PUBLISHED" | "ARCHIVED";

export interface XsExam {
  id: string;
  batch_id: string;
  subject_id: string;
  name: string;
  status: XsExamStatus;
  total_marks: number;
  pass_marks: number | null;
  exam_date: string;
  scheduled_at: string;
  exam_type: string;
  batch: { id: string; name: string; code: string } | null;
  subject: { name: string } | null;
}

/** "2026-12-20" for a timestamp, in Bangladesh time. */
export function dhakaDate(iso: string): string {
  const d = new Date(Date.parse(iso) + 6 * 3600 * 1000);
  return d.toISOString().slice(0, 10);
}

const EXAM_COLUMNS =
  "id, batch_id, subject_id, title, status, max_marks, pass_marks, scheduled_at, exam_type, batch:batches ( id, name, code ), subject:academic_subjects ( title )";

function toXsExam(row: any, published: boolean, drafted: boolean): XsExam {
  const status: XsExamStatus =
    row.status === "archived"
      ? "ARCHIVED"
      : published
        ? "RESULT_PUBLISHED"
        : row.status === "draft"
          ? "DRAFT"
          : drafted
            ? "RESULT_DRAFT"
            : Date.parse(row.scheduled_at) > Date.now()
              ? "SCHEDULED"
              : "COMPLETED";
  return {
    id: row.id,
    batch_id: row.batch_id,
    subject_id: row.subject_id,
    name: row.title,
    status,
    total_marks: Number(row.max_marks),
    pass_marks: row.pass_marks === null || row.pass_marks === undefined ? null : Number(row.pass_marks),
    exam_date: dhakaDate(row.scheduled_at),
    scheduled_at: row.scheduled_at,
    exam_type: row.exam_type,
    batch: row.batch ? { id: row.batch.id, name: row.batch.name ?? "", code: row.batch.code ?? "" } : null,
    subject: row.subject ? { name: row.subject.title ?? "" } : null,
  };
}

async function resultStates(admin: Admin, ids: string[]) {
  const published = new Set<string>();
  const drafted = new Set<string>();
  for (let i = 0; i < ids.length; i += 100) {
    const { data, error } = await admin.from("exam_results").select("exam_id, result_status").in("exam_id", ids.slice(i, i + 100));
    if (error) throw new Error(`Could not load results: ${error.message}`);
    for (const r of data ?? []) (r.result_status === "published" ? published : drafted).add(r.exam_id);
  }
  return { published, drafted };
}

export async function loadXsExam(admin: Admin, examId: string): Promise<XsExam | null> {
  const { data } = await admin.from("exams").select(EXAM_COLUMNS).eq("id", examId).maybeSingle();
  if (!data) return null;
  const { published, drafted } = await resultStates(admin, [examId]);
  return toXsExam(data, published.has(examId), drafted.has(examId));
}

export async function loadXsExams(admin: Admin, ids: string[]): Promise<XsExam[]> {
  const uniq = [...new Set(ids)];
  if (!uniq.length) return [];
  const rows: any[] = [];
  for (let i = 0; i < uniq.length; i += 100) {
    const { data, error } = await admin.from("exams").select(EXAM_COLUMNS).in("id", uniq.slice(i, i + 100));
    if (error) throw new Error(`Could not load exams: ${error.message}`);
    rows.push(...(data ?? []));
  }
  const { published, drafted } = await resultStates(admin, uniq);
  return rows.map((r) => toXsExam(r, published.has(r.id), drafted.has(r.id)));
}

/** Recent exams (newest first), optionally without archived ones. */
export async function listXsExams(admin: Admin, opts: { includeArchived?: boolean; limit?: number } = {}): Promise<XsExam[]> {
  let q = admin.from("exams").select(EXAM_COLUMNS).order("scheduled_at", { ascending: false }).limit(opts.limit ?? 300);
  if (!opts.includeArchived) q = q.neq("status", "archived");
  const { data, error } = await q;
  if (error) throw new Error(`Could not load exams: ${error.message}`);
  const ids = (data ?? []).map((r: any) => r.id);
  const { published, drafted } = await resultStates(admin, ids);
  return (data ?? []).map((r: any) => toXsExam(r, published.has(r.id), drafted.has(r.id)));
}

export interface EduStudent {
  studentId: string;
  enrollmentId: string;
  studentCode: string;
  fullName: string;
}

/** Students with an ACTIVE enrollment in the batch (only they can get results). */
export async function loadActiveBatchStudents(admin: Admin, batchId: string): Promise<EduStudent[]> {
  const { data, error } = await admin
    .from("enrollments")
    .select("id, student_id, profile:profiles!enrollments_student_id_fkey ( id, full_name, role, account_status )")
    .eq("batch_id", batchId)
    .eq("status", "active");
  if (error) throw new Error(`Could not load batch students: ${error.message}`);
  const rows = (data ?? []).filter((e: any) => e.profile && e.profile.role === "student");
  const codes = await studentCodes(admin, rows.map((e: any) => e.student_id));
  return rows.map((e: any) => ({
    studentId: e.student_id,
    enrollmentId: e.id,
    studentCode: codes.get(e.student_id) ?? "",
    fullName: e.profile?.full_name ?? "",
  }));
}

/** Student ID (admission roll) of each student. */
export async function studentCodes(admin: Admin, studentIds: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const ids = [...new Set(studentIds)];
  for (let i = 0; i < ids.length; i += 100) {
    const { data, error } = await admin.from("student_admission_details").select("student_id, admission_roll").in("student_id", ids.slice(i, i + 100));
    if (error) throw new Error(`Could not load Student IDs: ${error.message}`);
    for (const r of data ?? []) out.set(r.student_id, r.admission_roll ?? "");
  }
  return out;
}

/** Names of profiles by id. */
export async function profileNames(admin: Admin, ids: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const uniq = [...new Set(ids.filter(Boolean))];
  for (let i = 0; i < uniq.length; i += 100) {
    const { data } = await admin.from("profiles").select("id, full_name").in("id", uniq.slice(i, i + 100));
    for (const r of data ?? []) out.set(r.id, r.full_name ?? "");
  }
  return out;
}

/** Batches a student is actively enrolled in. */
export async function activeBatchIdsOf(admin: Admin, studentId: string): Promise<string[]> {
  const { data } = await admin.from("enrollments").select("batch_id").eq("student_id", studentId).eq("status", "active");
  return [...new Set((data ?? []).map((r: any) => r.batch_id as string))];
}

/** The coaching's name for printed sheets and papers (the website's published title). */
export async function institutionName(): Promise<string> {
  try {
    const { publicSettings } = await import("@/server/website/public-site");
    const s = await publicSettings();
    return s?.settings.siteTitle?.trim() || "Basic Math";
  } catch {
    return "Basic Math";
  }
}
