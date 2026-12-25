"use client";
import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Loader2 } from "lucide-react";
import { managementCommand, managementRead } from "@/client/management-api";
import { academicCommand, academicList, academicPublish } from "@/client/teacher-academics.mjs";
import { START_SLOTS, slotLabel } from "@/client/time-slots.mjs";
import { Field, inputCls } from "@/features/question-sets/components/ui";
import { Card, Notice, btnCls } from "@/components/results/result-ui";
import { EXAM_TYPES_BN, dhakaParts, dhakaIso, type ExamType, type SheetExam } from "./exam-types";
import { nameIsBatch } from "@/features/exam-wizard/wizard-rules";

type Batch = { id: string; name: string; isArchived: boolean; academicLevel?: string };
type Subject = { id: string; title: string };

const DURATIONS = [null, 30, 45, 60, 90, 120, 150, 180] as const;
const bnN = (n: number) => n.toLocaleString("bn-BD");

/**
 * Make a new exam, or change one: batch, subject, name, type, day and time, marks.
 * New exams are drafts until shown to Students (the box below, on by default).
 * The same server commands as the portal's Examinations screen; nothing new in the database.
 */
export function ExamForm({ examId }: { examId?: string }) {
  const router = useRouter();
  const editing = Boolean(examId);
  const [batches, setBatches] = useState<Batch[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [batchId, setBatchId] = useState("");
  const [subjectId, setSubjectId] = useState("");
  const [title, setTitle] = useState("");
  const [examType, setExamType] = useState<ExamType>("class_test");
  const [date, setDate] = useState("");
  const [hour, setHour] = useState("10:00");
  const [duration, setDuration] = useState<number | null>(60);
  const [maxMarks, setMaxMarks] = useState("100");
  const [passMarks, setPassMarks] = useState("");
  const [instructions, setInstructions] = useState("");
  const [show, setShow] = useState(true);
  const [loaded, setLoaded] = useState<SheetExam | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  // a new exam: the batches to choose from
  useEffect(() => {
    if (editing) return;
    let live = true;
    managementRead<{ batches: Batch[] }>("batches", { limit: 50, offset: 0 })
      .then((d) => live && setBatches(d.batches.filter((b) => !b.isArchived)))
      .catch((e) => live && setError((e as Error).message));
    return () => {
      live = false;
    };
  }, [editing]);

  // the chosen batch's subjects
  useEffect(() => {
    if (editing || !batchId) return;
    let live = true;
    academicList("subjects", batchId, { limit: 50 })
      .then((d) => {
        if (!live) return;
        const list = d.items.map((x) => ({ id: x.id, title: String(x.title || x.code || "বিষয়") }));
        setSubjects(list);
        setSubjectId(list.length === 1 ? list[0].id : "");
      })
      .catch((e) => live && setError((e as Error).message));
    return () => {
      live = false;
    };
  }, [editing, batchId]);

  // an exam to change: what it has now
  useEffect(() => {
    if (!examId) return;
    let live = true;
    managementRead<{ exam: SheetExam }>("exam-sheet", { examId })
      .then(({ exam }) => {
        if (!live) return;
        setLoaded(exam);
        setTitle(exam.title);
        setExamType(exam.examType);
        const p = dhakaParts(exam.scheduledAt);
        setDate(p.date);
        setHour(p.time);
        setDuration(exam.durationMinutes);
        setMaxMarks(String(exam.maxMarks));
        setPassMarks(exam.passMarks === null ? "" : String(exam.passMarks));
        setInstructions(exam.instructions ?? "");
      })
      .catch((e) => live && setError((e as Error).message));
    return () => {
      live = false;
    };
  }, [examId]);

  const resultsOut = loaded?.lifecycle === "result_published";

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setError("");
    const max = Number(maxMarks);
    const pass = passMarks.trim() === "" ? null : Number(passMarks);
    if (title.trim().length < 2) return setError("পরীক্ষার নাম লিখুন (অন্তত ২ অক্ষর)।");
    if (nameIsBatch(title, [...batches, ...(loaded ? [{ name: loaded.batchName }] : [])]))
      return setError("নামের ঘরে ব্যাচের নাম বসেছে। পরীক্ষার নিজের নাম লিখুন, যেমন: অধ্যায় ৫ ক্লাস টেস্ট।");
    if (!date) return setError("পরীক্ষার তারিখ দিন।");
    if (!Number.isInteger(max) || max < 1 || max > 10000) return setError("পূর্ণ নম্বর ১ থেকে ১০০০০-এর মধ্যে পূর্ণসংখ্যা দিন।");
    if (pass !== null && (!Number.isInteger(pass) || pass < 0 || pass > max)) return setError("পাস নম্বর ০ থেকে পূর্ণ নম্বরের মধ্যে দিন।");
    const scheduledAt = dhakaIso(date, hour);
    setBusy(true);
    try {
      let id = examId ?? "";
      if (!editing) {
        if (!batchId) throw new Error("ব্যাচ বাছুন।");
        if (!subjectId) throw new Error("বিষয় বাছুন।");
        const made = (await academicCommand("exam", batchId, { subjectId, title: title.trim(), scheduledAt, maxMarks: max })) as { id?: string };
        if (!made?.id) throw new Error("পরীক্ষা তৈরি হয়েছে কিনা নিশ্চিত হওয়া যায়নি। পরীক্ষার তালিকা খুলে দেখুন।");
        id = made.id;
      }
      await managementCommand("exam-details", {
        examId: id,
        title: title.trim(),
        scheduledAt,
        maxMarks: max,
        passMarks: pass,
        instructions: instructions.trim(),
        coverageUnitIds: loaded?.coverageUnitIds ?? [],
        examType,
        durationMinutes: duration,
      });
      if (!editing && show) await academicPublish("exam", id);
      router.push(`/portal/exam-studio/exams/${id}`);
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <Link href={examId ? `/portal/exam-studio/exams/${examId}` : "/portal/exam-studio/exams"} className={btnCls("ghost")}>
        <ArrowLeft className="h-5 w-5" aria-hidden />
        {examId ? "পরীক্ষায় ফিরুন" : "পরীক্ষা"}
      </Link>
      <div className="space-y-1">
        <h1 className="text-2xl font-bold text-text sm:text-3xl">{editing ? "পরীক্ষা বদলান" : "নতুন পরীক্ষা"}</h1>
        <p className="text-[15px] text-muted">
          {editing ? `${loaded?.batchName ?? ""}${loaded?.subject ? ` · ${loaded.subject}` : ""}` : "ব্যাচ আর বিষয় বেছে নাম, দিন, সময় আর নম্বর দিন। পরে OMR শিট, নম্বর তোলা আর ফল প্রকাশ এই পরীক্ষার পাতা থেকেই।"}
        </p>
      </div>
      {resultsOut && <Notice tone="warning">এই পরীক্ষার ফল প্রকাশ হয়ে গেছে, তাই আর বদলানো যাবে না।</Notice>}
      <Card className="p-4 sm:p-5">
        <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
          {!editing && (
            <>
              <Field label="ব্যাচ">
                {(id) => (
                  <select id={id} className={inputCls} value={batchId} onChange={(e) => setBatchId(e.target.value)} required>
                    <option value="">ব্যাচ বাছুন</option>
                    {batches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                        {b.academicLevel ? ` · ${b.academicLevel}` : ""}
                      </option>
                    ))}
                  </select>
                )}
              </Field>
              <Field label="বিষয়" hint={batchId && subjects.length === 0 ? "এই ব্যাচে বিষয় নেই। পোর্টালের Batches & classes › Subjects-এ আগে বিষয় যোগ করুন।" : undefined}>
                {(id) => (
                  <select id={id} className={inputCls} value={subjectId} onChange={(e) => setSubjectId(e.target.value)} disabled={!batchId || subjects.length === 0} required>
                    <option value="">বিষয় বাছুন</option>
                    {subjects.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.title}
                      </option>
                    ))}
                  </select>
                )}
              </Field>
            </>
          )}
          <div className="sm:col-span-2">
            <Field label="পরীক্ষার নাম">
              {(id) => <input id={id} name="exam-title" autoComplete="off" className={inputCls} value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} placeholder="যেমন: অধ্যায় ৫ ক্লাস টেস্ট" required />}
            </Field>
          </div>
          <Field label="ধরন">
            {(id) => (
              <select id={id} className={inputCls} value={examType} onChange={(e) => setExamType(e.target.value as ExamType)}>
                {(Object.keys(EXAM_TYPES_BN) as ExamType[]).map((t) => (
                  <option key={t} value={t}>
                    {EXAM_TYPES_BN[t]}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field label="তারিখ">{(id) => <input id={id} type="date" className={inputCls} value={date} onChange={(e) => setDate(e.target.value)} required />}</Field>
          <Field label="শুরুর সময়">
            {(id) => (
              <select id={id} className={inputCls} value={hour} onChange={(e) => setHour(e.target.value)}>
                {(START_SLOTS.includes(hour) ? START_SLOTS : [...START_SLOTS, hour].sort()).map((h) => (
                  <option key={h} value={h}>
                    {slotLabel(h)}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field label="সময়কাল">
            {(id) => (
              <select id={id} className={inputCls} value={duration ?? ""} onChange={(e) => setDuration(e.target.value ? Number(e.target.value) : null)}>
                {DURATIONS.map((d) => (
                  <option key={d ?? "none"} value={d ?? ""}>
                    {d === null ? "ঠিক করা নেই" : `${bnN(d)} মিনিট`}
                  </option>
                ))}
                {duration !== null && !DURATIONS.includes(duration as (typeof DURATIONS)[number]) && <option value={duration}>{`${bnN(duration)} মিনিট`}</option>}
              </select>
            )}
          </Field>
          <Field label="পূর্ণ নম্বর">{(id) => <input id={id} type="number" inputMode="numeric" min={1} max={10000} step={1} className={inputCls} value={maxMarks} onChange={(e) => setMaxMarks(e.target.value)} required />}</Field>
          <Field label="পাস নম্বর" hint="না দিলে পাস-ফেল দেখাবে না।">
            {(id) => <input id={id} type="number" inputMode="numeric" min={0} step={1} className={inputCls} value={passMarks} onChange={(e) => setPassMarks(e.target.value)} />}
          </Field>
          <div className="sm:col-span-2">
            <Field label="নির্দেশনা (ঐচ্ছিক)">
              {(id) => <textarea id={id} className={`${inputCls} min-h-24 py-2`} value={instructions} maxLength={4000} onChange={(e) => setInstructions(e.target.value)} />}
            </Field>
          </div>
          {!editing && (
            <label className="flex items-start gap-3 sm:col-span-2">
              <input type="checkbox" className="mt-1 h-5 w-5 accent-primary" checked={show} onChange={(e) => setShow(e.target.checked)} />
              <span className="text-[15px] text-text">
                ছাত্রদের এখনই দেখান
                <span className="block text-sm text-muted">বন্ধ রাখলে পরীক্ষা খসড়া থাকবে, পরে পরীক্ষার পাতা থেকে প্রকাশ করা যাবে।</span>
              </span>
            </label>
          )}
          {error && (
            <div className="sm:col-span-2" role="alert">
              <Notice tone="danger">{error}</Notice>
            </div>
          )}
          <div className="flex flex-wrap gap-2 sm:col-span-2">
            <button type="submit" className={btnCls("primary")} disabled={busy || resultsOut}>
              {busy && <Loader2 className="h-5 w-5 animate-spin motion-reduce:animate-none" aria-hidden />}
              {editing ? "সেভ করুন" : "পরীক্ষা তৈরি করুন"}
            </button>
          </div>
        </form>
      </Card>
    </div>
  );
}
