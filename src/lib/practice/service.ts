/**
 * Practice PDFs on the server: reading the lists for teachers and students, and the access check
 * for a download. Every caller passes the service-role client after its own teacher/student check.
 */
import { isOpen, type AnswerPlace, type PracticeSetRow, type StudentPracticeRow } from "./model";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Db = any;

const SET_COLUMNS =
  "id, kind, title, sender_name, note, subject, class_name, chapters, question_count, answer_place, columns, page_count, pdf_bytes, opens_at, closes_at, created_at";

/** Postgres "no such table" (42P01) or PostgREST not knowing it yet (PGRST205): the SQL hasn't been run. */
export const isMissingTable = (e: { code?: string } | null | undefined) => e?.code === "42P01" || e?.code === "PGRST205";

export class PracticeNotReady extends Error {
  constructor() {
    super("প্র্যাকটিসের টেবিল এখনো ডেটাবেসে নেই। practice-pdf ফোল্ডারের SQL চালালে চালু হবে।");
    this.name = "PracticeNotReady";
  }
}

function baseRow(r: any) {
  return {
    id: r.id as string,
    kind: (r.kind ?? "READ") as "READ" | "SELF_EXAM",
    title: r.title as string,
    senderName: (r.sender_name ?? "") as string,
    note: (r.note ?? "") as string,
    subject: (r.subject ?? "") as string,
    className: (r.class_name ?? "") as string,
    chapters: (r.chapters ?? "") as string,
    questionCount: Number(r.question_count),
    answerPlace: r.answer_place as AnswerPlace,
    pageCount: Number(r.page_count),
    pdfBytes: Number(r.pdf_bytes),
    opensAt: r.opens_at as string,
    closesAt: (r.closes_at ?? null) as string | null,
  };
}

/** Every practice PDF sent, newest first, with its batches and how many of their students downloaded it. */
export async function listPracticeSetsForTeacher(db: Db, limit = 200): Promise<PracticeSetRow[]> {
  const { data: sets, error } = await db.from("practice_sets").select(SET_COLUMNS).order("created_at", { ascending: false }).limit(limit);
  if (isMissingTable(error)) throw new PracticeNotReady();
  if (error) throw new Error(`প্র্যাকটিসের তালিকা আনা যায়নি: ${error.message}`);
  const ids = (sets ?? []).map((s: any) => s.id);
  if (!ids.length) return [];
  const examIds = (sets ?? []).filter((s: any) => s.kind === "SELF_EXAM").map((s: any) => s.id);
  const [{ data: links }, { data: reads }, { data: attempts }] = await Promise.all([
    db.from("practice_set_batches").select("practice_set_id, batch:batches ( id, name, code )").in("practice_set_id", ids),
    db.from("practice_set_reads").select("practice_set_id, student_id").in("practice_set_id", ids),
    // the self-exam SQL may not be run yet: then there are simply no attempts
    examIds.length
      ? db.from("practice_attempts").select("practice_set_id, student_id").in("practice_set_id", examIds)
      : Promise.resolve({ data: [] }),
  ]);
  const batchIds = Array.from(new Set((links ?? []).map((l: any) => (Array.isArray(l.batch) ? l.batch[0] : l.batch)?.id).filter(Boolean))) as string[];
  const { data: enrolls } = batchIds.length
    ? await db.from("enrollments").select("batch_id, student_id").in("batch_id", batchIds).eq("status", "active")
    : { data: [] };
  const studentsOf = new Map<string, Set<string>>();
  (enrolls ?? []).forEach((e: any) => {
    if (!studentsOf.has(e.batch_id)) studentsOf.set(e.batch_id, new Set());
    studentsOf.get(e.batch_id)!.add(e.student_id);
  });
  return (sets ?? []).map((s: any) => {
    const batches = (links ?? [])
      .filter((l: any) => l.practice_set_id === s.id)
      .map((l: any) => (Array.isArray(l.batch) ? l.batch[0] : l.batch))
      .filter(Boolean)
      .map((b: any) => ({ id: b.id as string, name: `${b.name}${b.code ? ` (${b.code})` : ""}` }));
    const students = new Set<string>();
    batches.forEach((b: { id: string }) => studentsOf.get(b.id)?.forEach((x) => students.add(x)));
    const readers = (reads ?? []).filter((r: any) => r.practice_set_id === s.id && students.has(r.student_id)).length;
    const tries = (attempts ?? []).filter((a: any) => a.practice_set_id === s.id);
    return {
      ...baseRow(s),
      columns: Number(s.columns),
      createdAt: s.created_at,
      batches,
      students: students.size,
      readers,
      attempts: tries.length,
      attemptStudents: new Set(tries.map((a: any) => a.student_id)).size,
    };
  });
}

/** The practice PDFs a student can see now: sent to a batch they are actively in, and open. */
export async function listPracticeSetsForStudent(db: Db, studentId: string, now: Date): Promise<StudentPracticeRow[]> {
  const { data: enrolls } = await db.from("enrollments").select("batch_id, batch:batches ( id, name )").eq("student_id", studentId).eq("status", "active");
  const batchName = new Map<string, string>();
  (enrolls ?? []).forEach((e: any) => {
    const b = Array.isArray(e.batch) ? e.batch[0] : e.batch;
    if (b) batchName.set(b.id, b.name);
  });
  if (!batchName.size) return [];
  const { data: links, error } = await db.from("practice_set_batches").select("practice_set_id, batch_id").in("batch_id", Array.from(batchName.keys()));
  if (isMissingTable(error)) return [];
  if (error) throw new Error(error.message);
  const setIds = Array.from(new Set((links ?? []).map((l: any) => l.practice_set_id))) as string[];
  if (!setIds.length) return [];
  const [{ data: sets }, { data: reads }] = await Promise.all([
    db.from("practice_sets").select(SET_COLUMNS).in("id", setIds).eq("kind", "READ").order("opens_at", { ascending: false }),
    db.from("practice_set_reads").select("practice_set_id").eq("student_id", studentId).in("practice_set_id", setIds),
  ]);
  const seen = new Set((reads ?? []).map((r: any) => r.practice_set_id));
  return (sets ?? [])
    .map((s: any) => ({
      ...baseRow(s),
      batchNames: (links ?? []).filter((l: any) => l.practice_set_id === s.id).map((l: any) => batchName.get(l.batch_id) ?? "").filter(Boolean),
      downloaded: seen.has(s.id),
    }))
    .filter((s: StudentPracticeRow) => isOpen(s, now));
}

/**
 * Whether this student may download this practice PDF now; returns its key and title when they may.
 * They may when it is open and went to a batch they are actively in.
 */
export async function practiceForStudent(db: Db, setId: string, studentId: string, now: Date): Promise<{ key: string; title: string } | null> {
  const { data: set } = await db.from("practice_sets").select("id, title, pdf_key, opens_at, closes_at, kind").eq("id", setId).maybeSingle();
  // a self exam's PDF downloads the same way; its marks come from the app
  if (!set || !["READ", "SELF_EXAM"].includes(set.kind) || !isOpen({ opensAt: set.opens_at, closesAt: set.closes_at }, now)) return null;
  const { data: links } = await db.from("practice_set_batches").select("batch_id").eq("practice_set_id", setId);
  const batchIds = (links ?? []).map((l: any) => l.batch_id);
  if (!batchIds.length) return null;
  const { data: enrolled } = await db
    .from("enrollments")
    .select("id")
    .eq("student_id", studentId)
    .eq("status", "active")
    .in("batch_id", batchIds)
    .limit(1);
  if (!enrolled?.length) return null;
  return { key: set.pdf_key, title: set.title };
}
