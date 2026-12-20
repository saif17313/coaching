"use server";
// Practice PDFs, teacher side: the browser makes the PDF from bank questions, uploads it straight to
// R2 with a one-hour link made here, then asks to send it to batches. Every call re-checks the teacher.

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireTeacher, requireWritesEnabled } from "@/lib/auth-guards";
import { createAuditLog } from "@/lib/audit";
import { deleteR2File, generateR2DownloadUrl, generateR2UploadUrl, r2ObjectSize } from "@/lib/r2";
import {
  isPracticeKeyFor,
  practiceFileName,
  practiceKey,
  sendPracticeSchema,
  uuid,
  type PracticeSetRow,
  type SendPracticeInput,
} from "@/lib/practice/model";
import { PracticeNotReady, isMissingTable, listPracticeSetsForTeacher } from "@/lib/practice/service";
import { profileNames, studentCodes } from "@/lib/edu/exams";

type ActionResult<T = unknown> = { success: true; data: T } | { success: false; message: string };

const fail = (message: string): ActionResult<never> => ({ success: false, message });
function errorMessage(err: unknown) {
  if (err instanceof PracticeNotReady) return err.message;
  if (err instanceof Error && (err.name === "UnauthorizedError" || err.name === "ForbiddenError")) return "শুধু শিক্ষকরা প্র্যাকটিস PDF পাঠাতে পারেন।";
  console.error("practice:", err);
  return "কাজটা করা যায়নি। আবার চেষ্টা করুন।";
}

function refresh() {
  revalidatePath("/portal/exam-studio");
  revalidatePath("/student/practice");
  revalidatePath("/student/self-exams");
}

export interface PracticeBatch {
  id: string;
  name: string;
  status: string;
  students: number;
}

/** Batches a practice PDF can go to (not finished or cancelled), with their active student counts. */
export async function listPracticeBatchesAction(): Promise<ActionResult<{ batches: PracticeBatch[] }>> {
  try {
    await requireTeacher();
    const admin = createAdminClient();
    const { data, error } = await admin
      .from("batches")
      .select("id, name, code, is_archived")
      .eq("is_archived", false)
      .order("name", { ascending: true });
    if (error) return fail(`ব্যাচের তালিকা আনা যায়নি: ${error.message}`);
    const ids = (data ?? []).map((b: any) => b.id);
    const { data: enrolls } = ids.length
      ? await admin.from("enrollments").select("batch_id").in("batch_id", ids).eq("status", "active")
      : { data: [] };
    const count = new Map<string, number>();
    (enrolls ?? []).forEach((e: any) => count.set(e.batch_id, (count.get(e.batch_id) ?? 0) + 1));
    return {
      success: true,
      data: {
        batches: (data ?? []).map((b: any) => ({
          id: b.id,
          name: `${b.name}${b.code ? ` (${b.code})` : ""}`,
          status: b.is_archived ? "ARCHIVED" : "RUNNING",
          students: count.get(b.id) ?? 0,
        })),
      },
    };
  } catch (err) {
    return fail(errorMessage(err));
  }
}

/**
 * A new practice id and a one-hour link to upload its PDF to. Nothing is saved until it is sent.
 * A self exam's PDF already holds its id in the sheet's QR code, so the browser passes that id back.
 */
export async function preparePracticeUploadAction(wantedId?: string): Promise<ActionResult<{ id: string; key: string; url: string }>> {
  try {
    requireWritesEnabled();
    await requireTeacher();
    let id: string = randomUUID();
    if (wantedId !== undefined) {
      if (!uuid.safeParse(wantedId).success) return fail("তথ্য ঠিক নেই।");
      const { data: taken } = await createAdminClient().from("practice_sets").select("id").eq("id", wantedId.toLowerCase()).maybeSingle();
      if (taken) return fail("এই সেলফ পরীক্ষা আগেই পাঠানো হয়েছে। নতুন করে বানান।");
      id = wantedId.toLowerCase();
    }
    const key = practiceKey(id, Date.now());
    const url = await generateR2UploadUrl(key, "application/pdf");
    return { success: true, data: { id, key, url } };
  } catch (err) {
    return fail(errorMessage(err));
  }
}

/** Removes an uploaded PDF that was never sent (the teacher cancelled, or sending failed). */
export async function discardPracticeUploadAction(id: string, key: string): Promise<ActionResult<null>> {
  try {
    requireWritesEnabled();
    await requireTeacher();
    if (!uuid.safeParse(id).success || !isPracticeKeyFor(id, key)) return fail("তথ্য ঠিক নেই।");
    const admin = createAdminClient();
    const { data: existing } = await admin.from("practice_sets").select("id").eq("id", id).maybeSingle();
    if (existing) return fail("এই PDF আগেই পাঠানো হয়েছে।");
    await deleteR2File(key);
    return { success: true, data: null };
  } catch (err) {
    return fail(errorMessage(err));
  }
}

/** Saves an uploaded practice PDF, sends it to the chosen batches and tells their students. */
export async function sendPracticeSetAction(input: SendPracticeInput): Promise<ActionResult<{ id: string; notified: number }>> {
  try {
    requireWritesEnabled();
    const { profile } = await requireTeacher();
    const parsed = sendPracticeSchema.safeParse(input);
    if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "তথ্য ঠিক নেই।");
    const v = parsed.data;
    const admin = createAdminClient();

    const size = await r2ObjectSize(v.key);
    if (size === null) return fail("PDF টা আপলোড হয়নি। আবার চেষ্টা করুন।");

    const { data: batches, error: batchError } = await admin.from("batches").select("id, name").in("id", v.batchIds);
    if (batchError) return fail(`ব্যাচ মেলানো যায়নি: ${batchError.message}`);
    if ((batches ?? []).length !== v.batchIds.length) return fail("একটা ব্যাচ আর পাওয়া যাচ্ছে না। তালিকা নতুন করে খুলুন।");

    const opensAt = v.opensAt ? new Date(v.opensAt).toISOString() : new Date().toISOString();
    const exam = v.kind === "SELF_EXAM";
    const { error } = await admin.from("practice_sets").insert({
      id: v.id,
      kind: v.kind,
      // the self-exam columns come with the self-exam SQL; a reading PDF works without them
      ...(exam
        ? {
            marks_per_question: v.marksPerQuestion,
            negative_marks: v.negativeMarks,
            duration_minutes: v.durationMinutes,
            max_attempts: v.maxAttempts,
          }
        : {}),
      title: v.title,
      // These columns are NOT NULL DEFAULT '' in the database: an empty field
      // must be saved as "", never null, or the insert fails.
      sender_name: v.senderName || "",
      note: v.note || "",
      subject: v.subject || "",
      class_name: v.className || "",
      chapters: v.chapters || "",
      question_ids: v.questionIds,
      question_count: v.questionIds.length,
      answer_place: v.answerPlace,
      columns: v.columns,
      page_count: v.pageCount,
      pdf_key: v.key,
      pdf_bytes: size || v.pdfBytes,
      opens_at: opensAt,
      closes_at: v.closesAt ? new Date(v.closesAt).toISOString() : null,
      created_by: profile.id,
    });
    if (isMissingTable(error)) throw new PracticeNotReady();
    // PGRST204: a column PostgREST doesn't know (the self-exam SQL isn't run); 23514: the 100-question check
    if (exam && (error?.code === "PGRST204" || error?.code === "42703"))
      return fail("সেলফ পরীক্ষার SQL এখনো চালানো হয়নি। self-exam ফোল্ডারের SQL চালিয়ে আবার পাঠান।");
    if (error?.code === "23505") return fail("এই PDF আগেই পাঠানো হয়েছে।");
    if (error) return fail(`সেভ করা যায়নি: ${error.message}`);

    const { error: linkError } = await admin
      .from("practice_set_batches")
      .insert(v.batchIds.map((batchId) => ({ practice_set_id: v.id, batch_id: batchId })));
    if (linkError) {
      await admin.from("practice_sets").delete().eq("id", v.id);
      return fail(`ব্যাচে পাঠানো যায়নি: ${linkError.message}`);
    }

    // Tell every active student of those batches once, unless it opens later (they'll see it in the list then).
    let notified = 0;
    if (v.notify && Date.parse(opensAt) <= Date.now() + 60_000) {
      const { data: enrolls } = await admin
        .from("enrollments")
        .select("batch_id, student_id")
        .in("batch_id", v.batchIds)
        .eq("status", "active");
      const who = v.senderName ? `${v.senderName} ` : "";
      const count = v.questionIds.length.toLocaleString("bn-BD");
      const title = exam ? `নতুন সেলফ পরীক্ষা: ${v.title}` : `নতুন প্র্যাকটিস PDF: ${v.title}`;
      const body = exam
        ? `${who}${count}টা প্রশ্নের একটা সেলফ পরীক্ষা দিয়েছেন${v.chapters ? `: ${v.chapters}` : ""}। শিটে উত্তর দিয়ে অ্যাপে স্ক্যান করলেই নম্বর দেখবে।`
        : `${who}${count}টা প্রশ্নের একটা প্র্যাকটিস PDF দিয়েছেন${v.chapters ? `: ${v.chapters}` : ""}।`;
      // EduCentre notifications hang off one dispatch per batch; a student in two batches is told once.
      const told = new Set<string>();
      for (const batchId of v.batchIds) {
        const recipients = Array.from(
          new Set((enrolls ?? []).filter((e: any) => e.batch_id === batchId).map((e: any) => e.student_id as string))
        ).filter((id) => !told.has(id));
        if (!recipients.length) continue;
        const eventId = randomUUID();
        const { error: dErr } = await admin
          .from("notification_dispatches")
          .insert({ event_id: eventId, batch_id: batchId, created_by: profile.id });
        if (dErr) {
          console.error("practice notification dispatch:", dErr);
          continue;
        }
        for (let i = 0; i < recipients.length; i += 500) {
          const rows = recipients.slice(i, i + 500).map((rid) => ({ event_id: eventId, recipient_id: rid, title: title.slice(0, 160), body }));
          const { error: nErr } = await admin.from("notifications").insert(rows);
          if (nErr) console.error("practice notifications:", nErr);
          else {
            notified += rows.length;
            rows.forEach((r) => told.add(r.recipient_id));
          }
        }
      }
    }

    await createAuditLog({
      actorProfileId: profile.id,
      action: exam ? "SELF_EXAM_SENT" : "PRACTICE_SET_SENT",
      entityType: "practice_sets",
      entityId: v.id,
      newValue: { title: v.title, questions: v.questionIds.length, batches: v.batchIds, pages: v.pageCount, bytes: size },
    });
    refresh();
    return { success: true, data: { id: v.id, notified } };
  } catch (err) {
    return fail(errorMessage(err));
  }
}

/** Every practice PDF sent, newest first, with how many students downloaded it. */
export async function listPracticeSetsAction(): Promise<ActionResult<{ sets: PracticeSetRow[] }>> {
  try {
    await requireTeacher();
    return { success: true, data: { sets: await listPracticeSetsForTeacher(createAdminClient()) } };
  } catch (err) {
    return fail(errorMessage(err));
  }
}

/** A short-lived link to open a sent practice PDF (for the teacher to check it). */
export async function practicePdfUrlAction(id: string): Promise<ActionResult<{ url: string }>> {
  try {
    await requireTeacher();
    if (!uuid.safeParse(id).success) return fail("তথ্য ঠিক নেই।");
    const { data } = await createAdminClient().from("practice_sets").select("pdf_key, title").eq("id", id).maybeSingle();
    if (!data) return fail("PDF টা আর নেই।");
    const url = await generateR2DownloadUrl(data.pdf_key, { downloadName: practiceFileName(data.title, id), inline: true, expiresIn: 600 });
    return { success: true, data: { url } };
  } catch (err) {
    return fail(errorMessage(err));
  }
}

/** Stops sending a practice PDF: it leaves the students' list and its file is deleted. */
export async function deletePracticeSetAction(id: string): Promise<ActionResult<null>> {
  try {
    requireWritesEnabled();
    const { profile } = await requireTeacher();
    if (!uuid.safeParse(id).success) return fail("তথ্য ঠিক নেই।");
    const admin = createAdminClient();
    const { data } = await admin.from("practice_sets").select("id, title, pdf_key, question_count").eq("id", id).maybeSingle();
    if (!data) return { success: true, data: null };
    const { error } = await admin.from("practice_sets").delete().eq("id", id);
    if (error) return fail(`মোছা যায়নি: ${error.message}`);
    await deleteR2File(data.pdf_key);
    await createAuditLog({
      actorProfileId: profile.id,
      action: "PRACTICE_SET_DELETED",
      entityType: "practice_sets",
      entityId: id,
      oldValue: { title: data.title, questions: data.question_count },
    });
    refresh();
    return { success: true, data: null };
  } catch (err) {
    return fail(errorMessage(err));
  }
}

export interface SelfExamScoreRow {
  studentId: string;
  name: string;
  code: string;
  attempts: number;
  best: number;
  total: number;
  lastAt: string;
}

/** A self exam's submitted sheets by student: how many times and the best score, best first. */
export async function listSelfExamScoresAction(setId: string): Promise<ActionResult<{ rows: SelfExamScoreRow[] }>> {
  try {
    await requireTeacher();
    if (!uuid.safeParse(setId).success) return fail("তথ্য ঠিক নেই।");
    const admin = createAdminClient();
    const { data, error } = await admin
      .from("practice_attempts")
      .select("student_id, score, total_marks, submitted_at")
      .eq("practice_set_id", setId)
      .order("submitted_at", { ascending: false })
      .limit(5000);
    if (isMissingTable(error)) return { success: true, data: { rows: [] } };
    if (error) return fail(`নম্বর আনা যায়নি: ${error.message}`);
    const by = new Map<string, SelfExamScoreRow>();
    const ids = Array.from(new Set(((data ?? []) as any[]).map((a) => a.student_id as string)));
    const [names, codes] = await Promise.all([profileNames(admin, ids), studentCodes(admin, ids)]);
    for (const a of (data ?? []) as any[]) {
      const row = by.get(a.student_id);
      const score = Number(a.score);
      if (!row) {
        by.set(a.student_id, {
          studentId: a.student_id,
          name: names.get(a.student_id) ?? "",
          code: codes.get(a.student_id) ?? "",
          attempts: 1,
          best: score,
          total: Number(a.total_marks),
          lastAt: a.submitted_at,
        });
      } else {
        row.attempts++;
        if (score > row.best) {
          row.best = score;
          row.total = Number(a.total_marks);
        }
      }
    }
    return { success: true, data: { rows: Array.from(by.values()).sort((x, y) => y.best - x.best) } };
  } catch (err) {
    return fail(errorMessage(err));
  }
}
