/**
 * EduCentre-shaped seed rows for the FakeDb, and a TypeScript twin of the SQL function
 * coaching_xs_write_scan_result (the real one is tested on Postgres in tests/db/v4-exam-stack.db.mjs).
 */
import type { FakeDb } from "./fake-supabase";

const round2 = (n: number) => Math.round(n * 100) / 100;

export function seedEduExam(
  db: FakeDb,
  e: { id: string; batchId: string; title: string; maxMarks: number; status?: string; scheduledAt?: string; subject?: string; batchName?: string }
) {
  db.seed("exams", [
    {
      id: e.id,
      batch_id: e.batchId,
      subject_id: "sub-1",
      title: e.title,
      status: e.status ?? "published",
      max_marks: e.maxMarks,
      pass_marks: null,
      scheduled_at: e.scheduledAt ?? "2026-12-10T04:00:00Z",
      exam_type: "weekly",
      batch: { id: e.batchId, name: e.batchName ?? "SSC Math", code: "SSC" },
      subject: { title: e.subject ?? "General Math" },
    },
  ]);
}

/** A student with an active enrollment: profile, enrollment (with the embedded profile) and Student ID. */
export function seedEduStudent(db: FakeDb, s: { id: string; batchId: string; code: string; name: string; enrollmentId?: string; status?: string }) {
  const profile = { id: s.id, full_name: s.name, role: "student", account_status: "active" };
  db.seed("profiles", [profile]);
  db.seed("enrollments", [{ id: s.enrollmentId ?? `enr-${s.id}`, student_id: s.id, batch_id: s.batchId, status: s.status ?? "active", profile }]);
  db.seed("student_admission_details", [{ student_id: s.id, admission_roll: s.code }]);
}

/** An exam_results row in EduCentre's columns. */
export function eduResult(examId: string, studentId: string, r: { mcq?: number | null; cq?: number | null; marks?: number | null; remarks?: string; status?: string }) {
  const mcq = r.mcq ?? null;
  const cq = r.cq ?? null;
  return {
    exam_id: examId,
    student_id: studentId,
    attendance: "attempted",
    mcq_marks: mcq,
    cq_marks: cq,
    marks: r.marks ?? (mcq === null && cq === null ? null : round2((mcq ?? 0) + (cq ?? 0))),
    remarks: r.remarks ?? "",
    result_status: r.status ?? "draft",
    rank: null,
  };
}

/** coaching_xs_write_scan_result on the FakeDb's rows. */
export function installScanRpc(db: FakeDb) {
  db.rpcs.coaching_xs_write_scan_result = (a) => {
    const scan = db.rows("omr_scans").find((s) => s.id === a.p_scan_id);
    const hold = (reason: string) => {
      if (scan) Object.assign(scan, { status: "HELD", status_reason: reason });
      return { ok: false, reason };
    };
    const exam = db.rows("exams").find((e) => e.id === a.p_exam_id);
    if (!exam) return { ok: false, reason: "APPLY_FAILED" };
    const enrollment = db.rows("enrollments").find((e) => e.batch_id === exam.batch_id && e.student_id === a.p_student_id && e.status === "active");
    if (!enrollment) return hold("APPLY_FAILED");
    const results = db.rows("exam_results");
    if (results.some((r) => r.exam_id === exam.id && r.result_status === "published")) return hold("RESULTS_PUBLISHED");
    let part: number;
    if (a.p_kind === "MCQ") part = round2(Math.min(Math.max(a.p_part, 0), Number(exam.max_marks)));
    else {
      part = round2(a.p_part);
      if (a.p_part_full !== null && a.p_part_full !== undefined && part > a.p_part_full) return hold("OVER_CQ_FULL");
    }
    const cur = results.find((r) => r.exam_id === exam.id && r.student_id === a.p_student_id);
    const other = a.p_kind === "MCQ" ? cur?.cq_marks : cur?.mcq_marks;
    const total = round2(part + Number(other ?? 0));
    if (total > Number(exam.max_marks)) return hold("OVER_TOTAL");
    if (!cur) results.push(eduResult(exam.id, a.p_student_id, a.p_kind === "MCQ" ? { mcq: part } : { cq: part }));
    else if (cur.result_status !== "draft") return hold("APPLY_FAILED");
    else {
      if (a.p_kind === "MCQ") cur.mcq_marks = part;
      else cur.cq_marks = part;
      cur.marks = round2(Number(cur.mcq_marks ?? 0) + Number(cur.cq_marks ?? 0));
      cur.attendance = "attempted";
      cur.rank = null;
    }
    for (const s of db.rows("omr_scans"))
      if (s.exam_id === exam.id && s.kind === a.p_kind && s.student_id === a.p_student_id && s.status === "APPLIED" && s.id !== a.p_scan_id)
        Object.assign(s, { status: "HELD", status_reason: "REPLACED_BY_NEWER_SCAN" });
    if (scan) Object.assign(scan, { status: "APPLIED", status_reason: null, student_id: a.p_student_id, enrollment_id: enrollment.id });
    return { ok: true, part, total };
  };
}
