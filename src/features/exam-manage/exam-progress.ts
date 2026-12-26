if (process.env.NODE_ENV !== "test" && !process.env.NODE_TEST_CONTEXT) {
  require("server-only");
}
import type { createAdminClient } from "@/lib/supabase/admin";
import type { XsExam } from "@/lib/edu/exams";
import type { ExamProgress } from "./exam-stage";

type Admin = ReturnType<typeof createAdminClient>;
const chunks = <T,>(a: T[], n = 100) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));

/**
 * For each exam: how many Students the batch has, how many have marks in (or are marked absent),
 * whether a paper or OMR setup is linked, and how many scans wait for a person.
 */
export async function loadExamProgress(admin: Admin, exams: readonly XsExam[]): Promise<Map<string, ExamProgress & { waiting: number }>> {
  const ids = exams.map((e) => e.id);
  const batchIds = [...new Set(exams.map((e) => e.batch_id))];
  const students = new Map<string, number>();
  const marked = new Map<string, number>();
  const paper = new Set<string>();
  const waiting = new Map<string, number>();
  for (const part of chunks(batchIds)) {
    const { data } = await admin.from("enrollments").select("batch_id").in("batch_id", part).eq("status", "active");
    for (const r of (data ?? []) as { batch_id: string }[]) students.set(r.batch_id, (students.get(r.batch_id) ?? 0) + 1);
  }
  for (const part of chunks(ids)) {
    const [{ data: results }, { data: configs }, { data: papers }, { data: scans }] = await Promise.all([
      admin.from("exam_results").select("exam_id, marks, attendance").in("exam_id", part),
      admin.from("omr_exam_configs").select("exam_id").in("exam_id", part),
      admin.from("question_set_papers").select("exam_id").in("exam_id", part),
      admin.from("omr_scans").select("exam_id, status").in("exam_id", part).in("status", ["UNMATCHED", "HELD"]),
    ]);
    for (const r of (results ?? []) as { exam_id: string; marks: number | null; attendance: string | null }[])
      if (r.marks !== null || r.attendance === "absent") marked.set(r.exam_id, (marked.get(r.exam_id) ?? 0) + 1);
    for (const r of [...(configs ?? []), ...(papers ?? [])] as { exam_id: string }[]) paper.add(r.exam_id);
    for (const r of (scans ?? []) as { exam_id: string }[]) waiting.set(r.exam_id, (waiting.get(r.exam_id) ?? 0) + 1);
  }
  return new Map(
    exams.map((e) => [
      e.id,
      { status: e.status, students: students.get(e.batch_id) ?? 0, marked: marked.get(e.id) ?? 0, hasPaper: paper.has(e.id), waiting: waiting.get(e.id) ?? 0 },
    ])
  );
}
