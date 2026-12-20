import test from "node:test";
import assert from "node:assert";
import { FakeDb } from "./helpers/fake-supabase";
import { practiceKey, sendPracticeSchema } from "../../src/lib/practice/model";
import { practiceForStudent } from "../../src/lib/practice/service";
import {
  BLANK,
  MAX_SELF_EXAM_QUESTIONS,
  MULTIPLE,
  NO_KEY,
  answerKey,
  answerLabel,
  bnNumber,
  gradeSelfExam,
  selfExamIdFromUrl,
  selfExamSheetConfig,
  selfExamUrl,
  submitAttemptSchema,
} from "../../src/lib/practice/self-exam";
import {
  SelfExamError,
  attemptsOfStudent,
  listSelfExamsForStudent,
  selfExamForStudent,
  submitSelfExamAttempt,
} from "../../src/lib/practice/self-exam-service";
import { authenticateStudentApp, generateStudentToken, hashToken, issueStudentToken, studentBearer } from "../../src/lib/practice/student-app";

const U = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const now = new Date("2026-12-14T10:00:00Z");

// ---------------------------------------------------------------- marking

test("a sheet is marked against the bank's answers, multiple bubbles count as wrong", () => {
  const g = gradeSelfExam([0, 1, BLANK, MULTIPLE, 3], [0, 2, 1, 3, 3], 1, 0.25);
  assert.deepStrictEqual(
    g.items.map((i) => i.status),
    ["RIGHT", "WRONG", "BLANK", "MULTIPLE", "RIGHT"]
  );
  assert.strictEqual(g.correct, 2);
  assert.strictEqual(g.wrong, 2);
  assert.strictEqual(g.blank, 1);
  assert.strictEqual(g.score, 1.5, "2 right minus 2 × 0.25");
  assert.strictEqual(g.total, 5);
});

test("a question with no answer in the bank is left out for everyone", () => {
  const g = gradeSelfExam([0, 1], [0, NO_KEY], 2, 0);
  assert.strictEqual(g.items[1].status, "NO_KEY");
  assert.strictEqual(g.total, 2);
  assert.strictEqual(g.score, 2);
  assert.deepStrictEqual(answerKey([U(1), U(2), U(3)], [{ id: U(1), answer: 2 }, { id: U(3), answer: null }]), [2, NO_KEY, NO_KEY]);
});

test("labels and numbers read in Bangla", () => {
  assert.strictEqual(answerLabel(0), "ক");
  assert.strictEqual(answerLabel(BLANK), "খালি");
  assert.strictEqual(answerLabel(MULTIPLE), "একাধিক");
  assert.strictEqual(bnNumber(12.5), "১২.৫");
});

// ---------------------------------------------------------------- QR link and sheet

test("the QR link holds the exam id and nothing else is read as one", () => {
  const url = selfExamUrl("https://shifatstale.com/", U(7));
  assert.strictEqual(url, `https://shifatstale.com/student/self-exams/${U(7)}`);
  assert.strictEqual(selfExamIdFromUrl(url), U(7));
  assert.strictEqual(selfExamIdFromUrl(` ${url}/ `), U(7));
  assert.strictEqual(selfExamIdFromUrl(`https://shifatstale.com/student/practice/${U(7)}`), null);
  assert.strictEqual(selfExamIdFromUrl("omr-pair:abc"), null);
});

test("the self-exam sheet has no set code and fits the questions", () => {
  const c = selfExamSheetConfig({ questionCount: 30, title: "ভেক্টর" });
  assert.strictEqual(c.questionCount, 30);
  assert.strictEqual(c.setCount, 0);
  assert.ok((c.examTitle ?? "").includes("ভেক্টর"));
});

// ---------------------------------------------------------------- sending

function sendInput(extra: Record<string, unknown> = {}) {
  return {
    id: U(1),
    key: practiceKey(U(1), 1),
    title: "ভেক্টর: সেলফ পরীক্ষা",
    questionIds: [U(10), U(11)],
    pageCount: 2,
    pdfBytes: 500_000,
    batchIds: [U(20)],
    kind: "SELF_EXAM",
    answerPlace: "NONE",
    ...extra,
  };
}

test("a self exam has at most 100 questions and no printed answers", () => {
  const ok = sendPracticeSchema.safeParse(sendInput({ marksPerQuestion: 1, negativeMarks: 0.25, durationMinutes: 30, maxAttempts: 3 }));
  assert.ok(ok.success);
  const fails = (extra: Record<string, unknown>) => !sendPracticeSchema.safeParse(sendInput(extra)).success;
  assert.ok(fails({ answerPlace: "END" }), "answers would give it away");
  assert.ok(fails({ questionIds: Array.from({ length: MAX_SELF_EXAM_QUESTIONS + 1 }, (_, i) => U(1000 + i)) }));
  assert.ok(!fails({ questionIds: Array.from({ length: MAX_SELF_EXAM_QUESTIONS }, (_, i) => U(1000 + i)) }));
  assert.ok(fails({ maxAttempts: 0 }));
  assert.ok(fails({ durationMinutes: 0 }));
  const read = sendPracticeSchema.safeParse(sendInput({ kind: undefined, answerPlace: undefined }));
  assert.ok(read.success);
  assert.strictEqual(read.data!.kind, "READ", "a plain practice PDF by default");
});

test("the app sends one answer per question as -2 to 3", () => {
  assert.ok(submitAttemptSchema.safeParse({ clientId: "abcd1234", answers: [0, 3, -1, -2] }).success);
  assert.ok(!submitAttemptSchema.safeParse({ clientId: "abcd1234", answers: [4] }).success);
  assert.ok(!submitAttemptSchema.safeParse({ clientId: "a b", answers: [0] }).success);
  assert.ok(!submitAttemptSchema.safeParse({ clientId: "abcd1234", answers: [] }).success);
});

// ---------------------------------------------------------------- who sees what

function examDb() {
  const db = new FakeDb();
  const batchA = { id: U(20), name: "HSC 26 A" };
  const batchB = { id: U(21), name: "HSC 26 B" };
  db.seed("batches", [batchA, batchB]);
  db.seed("enrollments", [
    { student_id: U(30), batch_id: batchA.id, status: "active", batch: batchA },
    { student_id: U(31), batch_id: batchB.id, status: "active", batch: batchB },
  ]);
  const set = (id: string, extra: Record<string, unknown> = {}) => ({
    id,
    kind: "SELF_EXAM",
    title: `পরীক্ষা ${id.slice(-2)}`,
    sender_name: "শিফাত স্যার",
    question_ids: [U(10), U(11), U(12)],
    question_count: 3,
    page_count: 2,
    pdf_key: practiceKey(id, 1),
    pdf_bytes: 400_000,
    opens_at: "2026-12-14T00:00:00Z",
    closes_at: null,
    marks_per_question: 1,
    negative_marks: 0.5,
    duration_minutes: 10,
    max_attempts: 2,
    created_at: "2026-12-14T00:00:00Z",
    ...extra,
  });
  db.seed("practice_sets", [
    set(U(40)),
    set(U(41), { opens_at: "2026-12-20T00:00:00Z" }),
    set(U(42), { closes_at: "2026-12-13T00:00:00Z" }),
    set(U(43), { kind: "READ" }),
  ]);
  db.seed(
    "practice_set_batches",
    [U(40), U(41), U(42), U(43)].map((id) => ({ practice_set_id: id, batch_id: batchA.id }))
  );
  db.seed("qb_questions", [
    { id: U(10), answer: 0 },
    { id: U(11), answer: 1 },
    { id: U(12), answer: 2 },
  ]);
  db.seed("practice_attempts", []);
  // stands in for the SQL function: same client id comes back, the limit holds, numbers count up
  (db as any).rpc = async (_name: string, p: Record<string, any>) => {
    const rows = db.rows("practice_attempts");
    const same = rows.find((r) => r.student_id === p.p_student && r.client_id === p.p_client_id);
    if (same) return { data: [same], error: null };
    const mine = rows.filter((r) => r.practice_set_id === p.p_set && r.student_id === p.p_student);
    const set = db.rows("practice_sets").find((s) => s.id === p.p_set)!;
    if (set.max_attempts != null && mine.length >= set.max_attempts) return { data: null, error: { code: "P0001", message: "ATTEMPTS_USED" } };
    const row = {
      id: `att-${rows.length + 1}`,
      practice_set_id: p.p_set,
      student_id: p.p_student,
      attempt_no: mine.length + 1,
      source: p.p_source,
      client_id: p.p_client_id,
      answers: p.p_answers,
      answer_key: p.p_key,
      correct_count: p.p_correct,
      wrong_count: p.p_wrong,
      blank_count: p.p_blank,
      score: p.p_score,
      total_marks: p.p_total,
      submitted_at: now.toISOString(),
    };
    rows.push(row);
    return { data: [row], error: null };
  };
  return db;
}

test("a student sees opened self exams of their own batch only", async () => {
  const db = examDb();
  const list = await listSelfExamsForStudent(db, U(30), now);
  assert.deepStrictEqual(list.map((e) => e.id), [U(40)], "not the later one, not the closed one without tries, not a reading PDF");
  assert.deepStrictEqual(list[0].batchNames, ["HSC 26 A"]);
  assert.deepStrictEqual(await listSelfExamsForStudent(db, U(31), now), []);
  assert.ok(await selfExamForStudent(db, U(40), U(30), now));
  assert.strictEqual(await selfExamForStudent(db, U(40), U(31), now), null, "another batch");
  assert.strictEqual(await selfExamForStudent(db, U(41), U(30), now), null, "not open yet");
  assert.strictEqual(await selfExamForStudent(db, U(43), U(30), now), null, "a reading PDF is not a self exam");
  assert.ok(await practiceForStudent(db, U(40), U(30), now), "its PDF downloads like a practice PDF");
});

test("a scanned sheet is marked once, a retry gives the same result, and the limit holds", async () => {
  const db = examDb();
  const exam = (await selfExamForStudent(db, U(40), U(30), now))!;
  const first = await submitSelfExamAttempt(db, { exam, studentId: U(30), clientId: "scan-0001", answers: [0, 2, BLANK], source: "SCAN" });
  assert.strictEqual(first.attemptNo, 1);
  assert.strictEqual(first.graded.correct, 1);
  assert.strictEqual(first.score, 0.5, "1 right minus 0.5 for one wrong");
  assert.strictEqual(first.total, 3);

  const again = await submitSelfExamAttempt(db, { exam, studentId: U(30), clientId: "scan-0001", answers: [0, 2, BLANK], source: "SCAN" });
  assert.strictEqual(again.id, first.id, "the same sheet sent twice is saved once");
  assert.strictEqual(db.rows("practice_attempts").length, 1);

  const second = await submitSelfExamAttempt(db, { exam, studentId: U(30), clientId: "scan-0002", answers: [0, 1, 2], source: "SCAN" });
  assert.strictEqual(second.attemptNo, 2);
  assert.strictEqual(second.score, 3);

  await assert.rejects(
    submitSelfExamAttempt(db, { exam, studentId: U(30), clientId: "scan-0003", answers: [0, 1, 2], source: "SCAN" }),
    (e: unknown) => e instanceof SelfExamError && e.code === "ATTEMPTS_USED"
  );
  await assert.rejects(
    submitSelfExamAttempt(db, { exam, studentId: U(30), clientId: "scan-0004", answers: [0, 1], source: "SCAN" }),
    (e: unknown) => e instanceof SelfExamError && e.code === "WRONG_COUNT"
  );

  const list = await listSelfExamsForStudent(db, U(30), now);
  assert.strictEqual(list[0].attempts.length, 2);
  assert.strictEqual(list[0].best, 3);
});

test("a closed self exam takes no new sheet but keeps old results on the list", async () => {
  const db = examDb();
  const exam = (await selfExamForStudent(db, U(42), U(30), now))!;
  assert.strictEqual(exam.open, false);
  await assert.rejects(
    submitSelfExamAttempt(db, { exam, studentId: U(30), clientId: "scan-0101", answers: [0, 1, 2], source: "SCAN" }),
    (e: unknown) => e instanceof SelfExamError && e.code === "CLOSED"
  );
  db.rows("practice_attempts").push({
    id: "old",
    practice_set_id: U(42),
    student_id: U(30),
    attempt_no: 1,
    client_id: "scan-0100",
    answers: [0, 1, 2],
    answer_key: [0, 1, 2],
    correct_count: 3,
    wrong_count: 0,
    blank_count: 0,
    score: 3,
    total_marks: 3,
    submitted_at: "2026-12-12T10:00:00Z",
  });
  const list = await listSelfExamsForStudent(db, U(30), now);
  assert.deepStrictEqual(list.map((e) => e.id).sort(), [U(40), U(42)]);
});

// ---------------------------------------------------------------- the app's student sign-in

function studentDb() {
  const db = new FakeDb();
  db.seed("profiles", [
    { id: U(60), full_name: "রাফি", role: "student", account_status: "active" },
    { id: U(61), full_name: "স্যার", role: "teacher", account_status: "active" },
  ]);
  // EduCentre: the student is the profile itself; the Student ID is the admission roll.
  db.seed("student_admission_details", [{ student_id: U(60), admission_roll: "1101" }]);
  db.seed("student_app_tokens", []);
  return db;
}

test("the app's student token is only read from a stu_ bearer and is stored hashed", async () => {
  const t = generateStudentToken();
  assert.ok(t.startsWith("stu_"));
  assert.strictEqual(studentBearer(`Bearer ${t}`), t);
  assert.strictEqual(studentBearer("Bearer omr_abc"), null, "a teacher's phone token is not a student's");
  const db = studentDb();
  const token = await issueStudentToken(db, U(60), "Redmi");
  const row = db.rows("student_app_tokens")[0];
  assert.strictEqual(row.token_hash, hashToken(token));
  assert.ok(!JSON.stringify(row).includes(token), "the token itself is never saved");
});

test("a signed-in phone is the student until the token is ended", async () => {
  const db = studentDb();
  const token = await issueStudentToken(db, U(60), "Redmi");
  db.rows("student_app_tokens")[0].last_seen_at = now.toISOString();
  db.rows("student_app_tokens")[0].revoked_at = null;
  const who = await authenticateStudentApp(db, `Bearer ${token}`, now);
  assert.strictEqual(who?.studentId, U(60));
  assert.strictEqual(who?.studentCode, "1101");
  assert.strictEqual(await authenticateStudentApp(db, `Bearer ${generateStudentToken()}`, now), null, "an unknown token");
  db.rows("student_app_tokens")[0].revoked_at = now.toISOString();
  assert.strictEqual(await authenticateStudentApp(db, `Bearer ${token}`, now), null, "signed out");
});

test("the profile's self-exam tab lists only this student's sheets, newest first, with the exam's name", async () => {
  const db = examDb();
  db.seed("enrollments", [{ student_id: U(31), batch_id: U(20), status: "active", batch: { id: U(20), name: "HSC 26 A" } }]);
  const exam = (await selfExamForStudent(db, U(40), U(30), now))!;
  await submitSelfExamAttempt(db, { exam, studentId: U(30), clientId: "scan-0001", answers: [0, 2, BLANK], source: "SCAN" });
  await submitSelfExamAttempt(db, { exam, studentId: U(31), clientId: "scan-0002", answers: [0, 1, 2], source: "SCAN" });
  const rows = db.rows("practice_attempts");
  rows[0].submitted_at = "2026-12-14T08:00:00Z";
  await submitSelfExamAttempt(db, { exam, studentId: U(30), clientId: "scan-0003", answers: [0, 1, 2], source: "SCAN" });

  const mine = (await attemptsOfStudent(db, U(30)))!;
  assert.deepStrictEqual(mine.map((a) => a.attemptNo), [2, 1], "newest first");
  assert.ok(mine.every((a) => a.examId === U(40) && a.title === exam.title));
  assert.deepStrictEqual([mine[0].score, mine[0].correct, mine[0].wrong, mine[0].blank], [3, 3, 0, 0]);
  assert.deepStrictEqual([mine[1].correct, mine[1].wrong, mine[1].blank], [1, 1, 1]);
  assert.strictEqual((await attemptsOfStudent(db, U(31)))!.length, 1, "another student's sheet is not shown");
  assert.deepStrictEqual(await attemptsOfStudent(db, U(32)), [], "no sheets yet");
});
