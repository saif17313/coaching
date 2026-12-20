if (process.env.NODE_ENV !== "test" && !process.env.NODE_TEST_CONTEXT) {
  require("server-only");
}
/**
 * Shared bits of the student-mode API (/api/omr/v1/student/*): sign-in check, error answers, and the
 * JSON shape of a self exam and a marked sheet as the app reads them.
 */
import { NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { omrError } from "@/lib/omr/http";
import { authenticateStudentApp, type AppStudent } from "./student-app";
import { SELF_EXAM_ROLL_DIGITS, type Graded } from "./self-exam";
import type { AttemptSummary, SelfExam } from "./self-exam-service";

export const studentUnauthorized = () => omrError(401, "UNAUTHORIZED", "লগইন শেষ হয়ে গেছে। আবার লগইন করো।");
export const notReady = () => omrError(503, "NOT_READY", "সাইটে সেলফ পরীক্ষা এখনো চালু হয়নি। স্যারকে জানাও।");

export async function studentFromRequest(request: NextRequest): Promise<{ admin: ReturnType<typeof createAdminClient>; student: AppStudent | null }> {
  const admin = createAdminClient();
  const student = await authenticateStudentApp(admin, request.headers.get("authorization"));
  return { admin, student };
}

export function originOf(request: NextRequest): string {
  return new URL(request.url).origin;
}

export function examJson(exam: SelfExam, attempts: AttemptSummary[], origin: string) {
  return {
    id: exam.id,
    title: exam.title,
    senderName: exam.senderName,
    note: exam.note,
    subject: exam.subject,
    className: exam.className,
    chapters: exam.chapters,
    questionCount: exam.questionCount,
    marksPerQuestion: exam.marksPerQuestion,
    negativeMarks: exam.negativeMarks,
    durationMinutes: exam.durationMinutes,
    maxAttempts: exam.maxAttempts,
    opensAt: exam.opensAt,
    closesAt: exam.closesAt,
    open: exam.open,
    attemptsUsed: attempts.length,
    best: attempts.length ? Math.max(...attempts.map((a) => a.score)) : null,
    attempts: attempts.map(attemptJson),
    // the answer sheet on the PDF's last page, as the app's scanner reads it
    sheet: {
      layoutVersion: 1,
      questionCount: exam.questionCount,
      optionCount: 4,
      rollDigits: SELF_EXAM_ROLL_DIGITS,
      subjectCodeDigits: 0,
      setCount: 0,
    },
    webUrl: `${origin}/student/self-exams/${exam.id}`,
  };
}

export function attemptJson(a: AttemptSummary) {
  return {
    id: a.id,
    attemptNo: a.attemptNo,
    score: a.score,
    total: a.total,
    correct: a.correct,
    wrong: a.wrong,
    blank: a.blank,
    submittedAt: a.submittedAt,
  };
}

export function gradedJson(examId: string, a: AttemptSummary, g: Graded, origin: string) {
  return {
    attempt: attemptJson(a),
    // one per question: given/correct 0-3 = ক-ঘ, -1 blank (or no answer in the bank), -2 more than one
    items: g.items.map((it, i) => ({ no: i + 1, given: it.given, correct: it.correct, status: it.status })),
    webUrl: `${origin}/student/self-exams/${examId}/attempts/${a.id}`,
  };
}
