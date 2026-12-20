"use server";
// The question set generator's server side: join a generated paper to an exam's OMR settings, keep the
// printed PDF, and show who was scanned with what marks. The question bank itself stays in the teacher's
// browser; only answer keys and the PDF leave it. Every call re-checks the teacher.

import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireTeacher, requireWritesEnabled } from "@/lib/auth-guards";
import { createAuditLog } from "@/lib/audit";
import { generateR2DownloadUrl, generateR2UploadUrl } from "@/lib/r2";
import { saveExamOmrConfig } from "@/lib/omr/config";
import { loadBatchStudents, normalizeConfigRow } from "@/lib/omr/service";
import { checkRolls, rollFromStudentCode, suggestRollDigits, ROLL_DIGIT_OPTIONS } from "@/lib/omr/roll";
import { omrConfigSchema, uuidLike } from "@/lib/omr/validation";
import { isPaperKeyFor, linkPaperSchema, omrConfigFromPaper, paperKey, type LinkPaperInput } from "@/lib/question-sets/link";
import { blankAnswerKeys, unlinkBlocker } from "@/lib/question-sets/unlink";
import { listXsExams, loadXsExam, loadXsExams } from "@/lib/edu/exams";

type ActionResult<T = unknown> = { success: true; data: T } | { success: false; message: string };

const fail = (message: string): ActionResult<never> => ({ success: false, message });
const errorMessage = (err: unknown) => (err instanceof Error ? err.message : "কাজটা করা যায়নি। আবার চেষ্টা করুন।");
/** Postgres "no such column" (42703), or PostgREST not knowing it yet (PGRST204). */
const isMissingColumn = (e: { code?: string } | null) => e?.code === "42703" || e?.code === "PGRST204";

export interface LinkableExam {
  id: string;
  name: string;
  examDate: string;
  status: string;
  totalMarks: number;
  batchName: string;
  subjectName: string | null;
  /** current OMR settings, if any */
  omr: { questionCount: number; setCount: number; rollDigits: number; scans: number } | null;
  hasPaper: boolean;
}

/** Exams a paper can be joined to (every exam that is not archived), newest first. */
export async function listLinkableExamsAction(): Promise<ActionResult<{ exams: LinkableExam[] }>> {
  try {
    await requireTeacher();
    const admin = createAdminClient();
    const exams = await listXsExams(admin, { limit: 300 });
    const ids = (exams ?? []).map((e: any) => e.id);
    const [{ data: configs }, { data: scans }, { data: papers }] = ids.length
      ? await Promise.all([
          admin.from("omr_exam_configs").select("exam_id, question_count, set_count, roll_digits").in("exam_id", ids),
          admin.from("omr_scans").select("exam_id").in("exam_id", ids).eq("kind", "MCQ").neq("status", "DISCARDED"),
          admin.from("question_set_papers").select("exam_id").in("exam_id", ids),
        ])
      : [{ data: [] }, { data: [] }, { data: [] }];
    const scanCount = new Map<string, number>();
    (scans ?? []).forEach((s: any) => scanCount.set(s.exam_id, (scanCount.get(s.exam_id) ?? 0) + 1));
    const configBy = new Map((configs ?? []).map((c: any) => [c.exam_id, c]));
    const paperSet = new Set((papers ?? []).map((p: any) => p.exam_id));
    return {
      success: true,
      data: {
        exams: (exams ?? []).map((e: any) => {
          const c: any = configBy.get(e.id);
          return {
            id: e.id,
            name: e.name,
            examDate: e.exam_date,
            status: e.status,
            totalMarks: Number(e.total_marks),
            batchName: e.batch ? `${e.batch.name}${e.batch.code ? ` (${e.batch.code})` : ""}` : "",
            subjectName: e.subject?.name ?? null,
            omr: c
              ? {
                  questionCount: Number(c.question_count),
                  setCount: Number(c.set_count),
                  rollDigits: Number(c.roll_digits),
                  scans: scanCount.get(e.id) ?? 0,
                }
              : null,
            hasPaper: paperSet.has(e.id),
          };
        }),
      },
    };
  } catch (err) {
    return fail(errorMessage(err));
  }
}

export interface RollOptionInfo {
  digits: number;
  /** rolls shared by two or more students */
  clashes: number;
  /** students whose code has too few digits */
  noRoll: number;
}

/** How the batch's student codes work as rolls of 3 to 6 digits. */
export async function examRollOptionsAction(
  examId: string
): Promise<ActionResult<{ students: number; options: RollOptionInfo[]; suggested: number | null }>> {
  try {
    await requireTeacher();
    if (!uuidLike.safeParse(examId).success) return fail("পরীক্ষাটা পাওয়া যায়নি।");
    const admin = createAdminClient();
    const { data: exam } = await admin.from("exams").select("batch_id").eq("id", examId).maybeSingle();
    if (!exam) return fail("পরীক্ষাটা পাওয়া যায়নি।");
    const students = await loadBatchStudents(admin, exam.batch_id);
    return {
      success: true,
      data: {
        students: students.length,
        options: ROLL_DIGIT_OPTIONS.map((digits) => {
          const c = checkRolls(students, digits);
          return { digits, clashes: c.collisions.length, noRoll: c.noRoll.length };
        }),
        suggested: suggestRollDigits(students),
      },
    };
  } catch (err) {
    return fail(errorMessage(err));
  }
}

/**
 * Joins a generated paper to an exam: the answer keys of every set become the exam's OMR answer keys
 * (scanning opens), and the paper is remembered. Scans already sent for the exam are graded again.
 */
export async function linkQuestionSetPaperAction(input: LinkPaperInput): Promise<ActionResult<{ regraded: number }>> {
  try {
    requireWritesEnabled();
    const { profile } = await requireTeacher();
    const parsed = linkPaperSchema.safeParse(input);
    if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "পেপারের তথ্য ঠিক নেই।");
    const v = parsed.data;
    const config = omrConfigSchema.safeParse(omrConfigFromPaper(v));
    if (!config.success) return fail(config.error.issues[0]?.message ?? "OMR সেটিং ঠিক নেই।");

    const admin = createAdminClient();
    const saved = await saveExamOmrConfig(admin, v.examId, config.data, profile.id);
    if (!saved.ok) return fail(saved.message);

    const paper = {
      exam_id: v.examId,
      title: v.title,
      institution: v.institution,
      subject: v.subject,
      class_name: v.className,
      question_count: config.data.questionCount,
      set_count: config.data.setCount,
      answer_keys: v.answerKeys,
      // a new paper replaces the old one, and with it the old PDF
      paper_key: null,
      created_by: profile.id,
    };
    const setQuestionIds = v.setQuestionIds.length ? v.setQuestionIds : null;
    let { error } = await admin
      .from("question_set_papers")
      .upsert({ ...paper, question_ids: v.questionIds, set_question_ids: setQuestionIds }, { onConflict: "exam_id" });
    // Before the newer columns are added the paper is still kept, only with
    // less: first without each set's question order, then without its questions.
    if (error && isMissingColumn(error)) ({ error } = await admin.from("question_set_papers").upsert({ ...paper, question_ids: v.questionIds }, { onConflict: "exam_id" }));
    if (error && isMissingColumn(error)) ({ error } = await admin.from("question_set_papers").upsert(paper, { onConflict: "exam_id" }));
    if (error) {
      return fail(
        `OMR-এর উত্তর সংরক্ষিত হয়েছে, কিন্তু পেপারের রেকর্ড রাখা যায়নি (${error.message}). ডাটাবেসে question_set_papers টেবিলের SQL চালানো হয়েছে কি না দেখুন।`
      );
    }

    await createAuditLog({
      actorProfileId: profile.id,
      action: saved.old ? "OMR_CONFIG_UPDATED" : "OMR_CONFIG_CREATED",
      entityType: "omr_exam_configs",
      entityId: v.examId,
      oldValue: saved.old,
      newValue: { ...saved.row, source: "question_set_generator", title: v.title },
    });
    revalidatePath(`/portal/exam-studio/exams/${v.examId}`);
    revalidatePath(`/portal/exam-studio/exams/${v.examId}/omr`);
    revalidatePath("/portal/exam-studio/scanner");
    revalidatePath("/portal/exam-studio");
    return { success: true, data: { regraded: saved.regraded } };
  } catch (err) {
    return fail(errorMessage(err));
  }
}

/**
 * Takes a generator paper off its exam, for a paper joined to the wrong exam.
 * The paper record goes; the exam keeps its OMR settings, but scanning closes
 * and its answer keys are cleared, so no sheet is graded with this paper's
 * answers. Refused once MCQ scans were graded with them.
 */
export async function unlinkQuestionSetPaperAction(examId: string): Promise<ActionResult<null>> {
  try {
    requireWritesEnabled();
    const { profile } = await requireTeacher();
    if (!uuidLike.safeParse(examId).success) return fail("পরীক্ষাটা পাওয়া যায়নি।");
    const admin = createAdminClient();
    const [{ data: paper }, { data: configRow }, { count: scanCount }] = await Promise.all([
      admin.from("question_set_papers").select("exam_id, title").eq("exam_id", examId).maybeSingle(),
      admin.from("omr_exam_configs").select("*").eq("exam_id", examId).maybeSingle(),
      admin
        .from("omr_scans")
        .select("id", { count: "exact", head: true })
        .eq("exam_id", examId)
        .eq("kind", "MCQ")
        .neq("status", "DISCARDED"),
    ]);
    if (!paper) return fail("এই পরীক্ষায় কোনো প্রশ্নপত্র যুক্ত নেই।");
    const blocked = unlinkBlocker(scanCount ?? 0);
    if (blocked) return fail(blocked);

    let configAfter: Record<string, unknown> | null = null;
    if (configRow) {
      const change = {
        scanning_open: false,
        answer_keys: blankAnswerKeys(Number(configRow.set_count), Number(configRow.question_count)),
      };
      const { error } = await admin.from("omr_exam_configs").update(change).eq("exam_id", examId);
      if (error) return fail(`OMR সেটিং বদলানো যায়নি: ${error.message}`);
      configAfter = { ...configRow, ...change };
    }

    const { error } = await admin.from("question_set_papers").delete().eq("exam_id", examId);
    if (error) return fail(`প্রশ্নপত্রটা সরানো যায়নি: ${error.message}`);

    await createAuditLog({
      actorProfileId: profile.id,
      action: "QUESTION_SET_PAPER_UNLINKED",
      entityType: "question_set_papers",
      entityId: examId,
      oldValue: { title: paper.title, omr: configRow ?? null },
      newValue: { omr: configAfter },
    });
    revalidatePath(`/portal/exam-studio/exams/${examId}`);
    revalidatePath(`/portal/exam-studio/exams/${examId}/omr`);
    revalidatePath("/portal/exam-studio/scanner");
    revalidatePath("/portal/exam-studio");
    return { success: true, data: null };
  } catch (err) {
    return fail(errorMessage(err));
  }
}

/** A one-hour upload link for the paper's PDF (the file goes straight from the browser to storage). */
export async function questionSetPaperUploadAction(examId: string): Promise<ActionResult<{ url: string; key: string }>> {
  try {
    requireWritesEnabled();
    await requireTeacher();
    if (!uuidLike.safeParse(examId).success) return fail("পরীক্ষাটা পাওয়া যায়নি।");
    const admin = createAdminClient();
    const { data: paper } = await admin.from("question_set_papers").select("exam_id").eq("exam_id", examId).maybeSingle();
    if (!paper) return fail("আগে পেপারটা পরীক্ষার সাথে যুক্ত করুন।");
    const key = paperKey(examId, Date.now());
    const url = await generateR2UploadUrl(key, "application/pdf");
    return { success: true, data: { url, key } };
  } catch (err) {
    return fail(errorMessage(err));
  }
}

/** Remembers where the uploaded PDF is. */
export async function saveQuestionSetPaperKeyAction(examId: string, key: string): Promise<ActionResult<null>> {
  try {
    requireWritesEnabled();
    await requireTeacher();
    if (!uuidLike.safeParse(examId).success || !isPaperKeyFor(examId, key)) return fail("PDF-এর তথ্য ঠিক নেই।");
    const admin = createAdminClient();
    const { data, error } = await admin
      .from("question_set_papers")
      .update({ paper_key: key })
      .eq("exam_id", examId)
      .select("exam_id")
      .maybeSingle();
    if (error || !data) return fail("PDF-এর তথ্য রাখা যায়নি।");
    revalidatePath("/portal/exam-studio");
    return { success: true, data: null };
  } catch (err) {
    return fail(errorMessage(err));
  }
}

/** A short-lived link to download the saved PDF. */
export async function questionSetPaperDownloadAction(examId: string): Promise<ActionResult<{ url: string }>> {
  try {
    await requireTeacher();
    if (!uuidLike.safeParse(examId).success) return fail("পরীক্ষাটা পাওয়া যায়নি।");
    const admin = createAdminClient();
    const { data: paper } = await admin.from("question_set_papers").select("paper_key").eq("exam_id", examId).maybeSingle();
    if (!paper?.paper_key) return fail("এই পেপারের PDF অনলাইনে রাখা নেই।");
    return { success: true, data: { url: await generateR2DownloadUrl(paper.paper_key) } };
  } catch (err) {
    return fail(errorMessage(err));
  }
}

export interface QuestionSetPaperRow {
  examId: string;
  title: string;
  subject: string;
  className: string;
  questionCount: number;
  setCount: number;
  hasPdf: boolean;
  createdAt: string;
  examName: string;
  examDate: string;
  examStatus: string;
  batchName: string;
  /** scans written into results */
  applied: number;
  /** scans waiting for the teacher (roll not found, held) */
  waiting: number;
  scanningOpen: boolean;
}

/** Papers made with the generator, newest first, with how far scanning has got. */
export async function listQuestionSetPapersAction(): Promise<ActionResult<{ papers: QuestionSetPaperRow[] }>> {
  try {
    await requireTeacher();
    const admin = createAdminClient();
    const { data, error } = await admin
      .from("question_set_papers")
      .select(
        "exam_id, title, subject, class_name, question_count, set_count, paper_key, created_at"
      )
      .order("created_at", { ascending: false })
      .limit(200);
    if (error) return fail(`পরীক্ষার তালিকা আনা যায়নি: ${error.message}`);
    const ids = (data ?? []).map((p: any) => p.exam_id);
    const examBy = new Map((await loadXsExams(admin, ids)).map((e) => [e.id, e]));
    const [{ data: scans }, { data: configs }] = ids.length
      ? await Promise.all([
          admin.from("omr_scans").select("exam_id, status").in("exam_id", ids).eq("kind", "MCQ").neq("status", "DISCARDED"),
          admin.from("omr_exam_configs").select("exam_id, scanning_open").in("exam_id", ids),
        ])
      : [{ data: [] }, { data: [] }];
    const open = new Map((configs ?? []).map((c: any) => [c.exam_id, !!c.scanning_open]));
    const counts = new Map<string, { applied: number; waiting: number }>();
    (scans ?? []).forEach((s: any) => {
      const c = counts.get(s.exam_id) ?? { applied: 0, waiting: 0 };
      if (s.status === "APPLIED") c.applied++;
      else if (s.status === "UNMATCHED" || s.status === "HELD") c.waiting++;
      counts.set(s.exam_id, c);
    });
    return {
      success: true,
      data: {
        papers: (data ?? []).map((row: any) => ({ ...row, exam: examBy.get(row.exam_id) ?? null })).map((p: any) => ({
          examId: p.exam_id,
          title: p.title,
          subject: p.subject,
          className: p.class_name,
          questionCount: p.question_count,
          setCount: p.set_count,
          hasPdf: !!p.paper_key,
          createdAt: p.created_at,
          examName: p.exam?.name ?? "",
          examDate: p.exam?.exam_date ?? "",
          examStatus: p.exam?.status ?? "",
          batchName: p.exam?.batch ? `${p.exam.batch.name}${p.exam.batch.code ? ` (${p.exam.batch.code})` : ""}` : "",
          applied: counts.get(p.exam_id)?.applied ?? 0,
          waiting: counts.get(p.exam_id)?.waiting ?? 0,
          scanningOpen: open.get(p.exam_id) ?? false,
        })),
      },
    };
  } catch (err) {
    return fail(errorMessage(err));
  }
}

export interface StudentResultRow {
  studentId: string;
  name: string;
  studentCode: string;
  roll: string | null;
  /** null = not scanned yet */
  setIndex: number | null;
  correct: number | null;
  wrong: number | null;
  blank: number | null;
  invalid: number | null;
  obtained: number | null;
  grade: string | null;
  scannedAt: string | null;
}

export interface PaperResults {
  examId: string;
  title: string;
  examName: string;
  totalMarks: number;
  questionCount: number;
  setCount: number;
  rollDigits: number;
  marksPerQuestion: number;
  negativeMarks: number;
  scanningOpen: boolean;
  hasPdf: boolean;
  students: StudentResultRow[];
  /** scans whose roll matched no student, or that wait for the teacher */
  waiting: { roll: string; reason: string | null; status: string }[];
}

/** One row per active student of the exam's batch, with the marks from their applied scan. */
export async function questionSetResultsAction(examId: string): Promise<ActionResult<PaperResults>> {
  try {
    await requireTeacher();
    if (!uuidLike.safeParse(examId).success) return fail("পরীক্ষাটা পাওয়া যায়নি।");
    const admin = createAdminClient();
    const [{ data: paper }, { data: exam }, { data: configRow }] = await Promise.all([
      admin.from("question_set_papers").select("title, paper_key").eq("exam_id", examId).maybeSingle(),
      loadXsExam(admin, examId).then((data) => ({ data })),
      admin.from("omr_exam_configs").select("*").eq("exam_id", examId).maybeSingle(),
    ]);
    if (!paper || !exam) return fail("পরীক্ষাটা পাওয়া যায়নি।");
    if (!configRow) return fail("এই পরীক্ষার OMR সেটিং নেই।");
    const config = normalizeConfigRow(configRow);

    const [students, { data: scans }, { data: results }] = await Promise.all([
      loadBatchStudents(admin, exam.batch_id),
      admin
        .from("omr_scans")
        .select("roll, set_index, status, status_reason, student_id, correct_count, wrong_count, blank_count, invalid_count, scanned_at")
        .eq("exam_id", examId)
        .eq("kind", "MCQ")
        .neq("status", "DISCARDED")
        .order("received_at", { ascending: false })
        .limit(2000),
      admin.from("exam_results").select("student_id, marks, attendance").eq("exam_id", examId),
    ]);
    const applied = new Map<string, any>();
    (scans ?? []).forEach((s: any) => {
      if (s.status === "APPLIED" && s.student_id && !applied.has(s.student_id)) applied.set(s.student_id, s);
    });
    const resultBy = new Map((results ?? []).map((r: any) => [r.student_id, r]));

    const rows: StudentResultRow[] = students.map((st) => {
      const s = applied.get(st.studentId);
      const r: any = resultBy.get(st.studentId);
      return {
        studentId: st.studentId,
        name: st.fullName,
        studentCode: st.studentCode,
        roll: rollFromStudentCode(st.studentCode, config.roll_digits),
        setIndex: s ? s.set_index : null,
        correct: s ? s.correct_count : null,
        wrong: s ? s.wrong_count : null,
        blank: s ? s.blank_count : null,
        invalid: s ? s.invalid_count : null,
        obtained: r && r.attendance !== "absent" && r.marks !== null ? Number(r.marks) : null,
        grade: null,
        scannedAt: s ? s.scanned_at : null,
      };
    });
    rows.sort((a, b) => (a.roll ?? "~").localeCompare(b.roll ?? "~") || a.name.localeCompare(b.name));

    return {
      success: true,
      data: {
        examId,
        title: paper.title,
        examName: exam.name,
        totalMarks: Number(exam.total_marks),
        questionCount: config.question_count,
        setCount: config.set_count,
        rollDigits: config.roll_digits,
        marksPerQuestion: config.marks_per_question,
        negativeMarks: config.negative_marks,
        scanningOpen: config.scanning_open,
        hasPdf: !!paper.paper_key,
        students: rows,
        waiting: (scans ?? [])
          .filter((s: any) => s.status === "UNMATCHED" || s.status === "HELD")
          .map((s: any) => ({ roll: s.roll, reason: s.status_reason ?? null, status: s.status })),
      },
    };
  } catch (err) {
    return fail(errorMessage(err));
  }
}
