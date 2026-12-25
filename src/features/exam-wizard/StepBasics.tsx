"use client";
/**
 * Step 1 of the new-exam wizard: which batch, the exam's name and its day. One question per block,
 * nothing else on show; the hour, length, kind of exam and showing it to Students sit under
 * "আরও সেটিং" with good defaults. The name is never filled in from the batch (owner, 2026-12-26: the
 * old form ended up with the batch's name in the name box), and a name that is a batch's name is refused.
 * Unsaved answers stay in this browser as a draft until the exam is made.
 */
import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Check, Loader2 } from "lucide-react";
import { managementCommand, managementRead } from "@/client/management-api";
import { academicCommand, academicList, academicPublish } from "@/client/teacher-academics.mjs";
import { START_SLOTS, slotLabel } from "@/client/time-slots.mjs";
import { Field, cx, inputCls } from "@/features/question-sets/components/ui";
import { Card, Notice, btnCls } from "@/components/results/result-ui";
import { nameIsBatch } from "./wizard-rules";
import { DeleteExamButton } from "./ExamDangerButtons";
import { EXAM_TYPES_BN, dhakaIso, dhakaParts, type ExamType, type SheetExam } from "@/features/exam-manage/exam-types";

type Batch = { id: string; name: string; isArchived: boolean };
type Subject = { id: string; title: string };
interface Basics {
  batchId: string;
  subjectId: string;
  title: string;
  date: string;
  hour: string;
  duration: number | null;
  examType: ExamType;
  show: boolean;
}

export const NEW_DRAFT_KEY = "xs-wizard:new";
const DURATIONS = [30, 45, 60, 90, 120, 180] as const;
const bnN = (n: number) => n.toLocaleString("bn-BD");
const today = () => dhakaParts(new Date().toISOString()).date;
const EMPTY = (): Basics => ({ batchId: "", subjectId: "", title: "", date: today(), hour: "10:00", duration: 60, examType: "class_test", show: true });

export function StepBasics({ examId }: { examId?: string }) {
  const router = useRouter();
  const editing = !!examId;
  const [v, setV] = useState<Basics>(EMPTY);
  const [batches, setBatches] = useState<Batch[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [loaded, setLoaded] = useState<SheetExam | null>(null);
  const [restored, setRestored] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (p: Partial<Basics>) => setV((x) => ({ ...x, ...p }));

  // a new exam: the batches, and the draft from the last visit
  useEffect(() => {
    if (editing) return;
    let live = true;
    let d: Partial<Basics> | null = null;
    try {
      d = JSON.parse(window.localStorage.getItem(NEW_DRAFT_KEY) ?? "null");
    } catch {
      /* no draft */
    }
    void Promise.resolve().then(() => {
      if (!live) return;
      if (d && typeof d === "object") setV((x) => ({ ...x, ...d, date: d?.date || x.date }));
      setRestored(true);
    });
    managementRead<{ batches: Batch[] }>("batches", { limit: 50, offset: 0 })
      .then((d) => live && setBatches(d.batches.filter((b) => !b.isArchived).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))))
      .catch((e) => live && setError((e as Error).message));
    return () => {
      live = false;
    };
  }, [editing]);

  // keep the draft while the exam is not made yet
  useEffect(() => {
    if (editing || !restored) return;
    try {
      window.localStorage.setItem(NEW_DRAFT_KEY, JSON.stringify(v));
    } catch {
      /* private mode: the draft is a convenience only */
    }
  }, [v, editing, restored]);

  // the chosen batch's subjects; one subject is chosen by itself
  useEffect(() => {
    if (editing || !v.batchId) return;
    let live = true;
    academicList("subjects", v.batchId, { limit: 50 })
      .then((d) => {
        if (!live) return;
        const list = d.items.map((x) => ({ id: x.id, title: String(x.title || x.code || "বিষয়") }));
        setSubjects(list);
        setV((x) => ({ ...x, subjectId: list.some((s) => s.id === x.subjectId) ? x.subjectId : list.length === 1 ? list[0].id : "" }));
      })
      .catch((e) => live && setError((e as Error).message));
    return () => {
      live = false;
    };
  }, [editing, v.batchId]);

  // an exam already made: what it has now (the batch can no longer change)
  useEffect(() => {
    if (!examId) return;
    let live = true;
    managementRead<{ exam: SheetExam }>("exam-sheet", { examId })
      .then(({ exam }) => {
        if (!live) return;
        setLoaded(exam);
        const p = dhakaParts(exam.scheduledAt);
        setV({ batchId: exam.batchId, subjectId: "", title: exam.title, date: p.date, hour: p.time, duration: exam.durationMinutes, examType: exam.examType, show: true });
      })
      .catch((e) => live && setError((e as Error).message));
    return () => {
      live = false;
    };
  }, [examId]);

  async function next(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setError("");
    const title = v.title.trim();
    if (!editing && !v.batchId) return setError("কোন ব্যাচের পরীক্ষা, সেটা বাছুন।");
    if (!editing && !v.subjectId) return setError("বিষয় বাছুন।");
    if (title.length < 2) return setError("পরীক্ষার নাম লিখুন, যেমন: অধ্যায় ৫ ক্লাস টেস্ট।");
    if (nameIsBatch(title, batches.length ? batches : loaded ? [{ name: loaded.batchName }] : []))
      return setError("নামের ঘরে ব্যাচের নাম বসেছে। পরীক্ষার নিজের নাম লিখুন, যেমন: অধ্যায় ৫ ক্লাস টেস্ট।");
    if (!v.date) return setError("পরীক্ষার তারিখ দিন।");
    const scheduledAt = dhakaIso(v.date, v.hour);
    setBusy(true);
    try {
      let id = examId ?? "";
      // a new exam starts at 100 marks; step 3 sets the real full marks from the questions
      const maxMarks = loaded?.maxMarks ?? 100;
      if (!editing) {
        const made = (await academicCommand("exam", v.batchId, { subjectId: v.subjectId, title, scheduledAt, maxMarks })) as { id?: string };
        if (!made?.id) throw new Error("পরীক্ষা তৈরি হয়েছে কিনা নিশ্চিত হওয়া যায়নি। “আগের পরীক্ষা ও ফল” খুলে দেখুন।");
        id = made.id;
      }
      await managementCommand("exam-details", {
        examId: id,
        title,
        scheduledAt,
        maxMarks,
        passMarks: loaded?.passMarks ?? null,
        instructions: loaded?.instructions ?? "",
        coverageUnitIds: loaded?.coverageUnitIds ?? [],
        examType: v.examType,
        durationMinutes: v.duration,
      });
      if (!editing && v.show) await academicPublish("exam", id);
      if (!editing)
        try {
          window.localStorage.removeItem(NEW_DRAFT_KEY);
        } catch {
          /* ignore */
        }
      router.push(`/portal/exam-studio/exams/${id}/setup?step=2`);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  const batchName = loaded?.batchName ?? batches.find((b) => b.id === v.batchId)?.name ?? "";

  return (
    <form onSubmit={next} className="space-y-4" noValidate>
      <Card className="space-y-3 p-4 sm:p-5">
        <h2 className="text-lg font-bold text-text">কোন ব্যাচের পরীক্ষা?</h2>
        {editing ? (
          <p className="rounded-xl bg-sunken px-4 py-3 text-base font-semibold text-text">{batchName || "…"}</p>
        ) : batches.length === 0 && !error ? (
          <p className="flex items-center gap-2 text-muted">
            <Loader2 className="h-5 w-5 animate-spin motion-reduce:animate-none" aria-hidden /> ব্যাচগুলো আসছে…
          </p>
        ) : (
          <div role="radiogroup" aria-label="ব্যাচ" className="grid gap-2 sm:grid-cols-2">
            {batches.map((b) => {
              const on = v.batchId === b.id;
              return (
                <button
                  key={b.id}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => set({ batchId: b.id })}
                  className={cx(
                    "flex min-h-14 items-center gap-3 rounded-xl border px-4 text-left text-base font-semibold transition-colors duration-150",
                    on ? "border-primary bg-primary-tint text-primary" : "border-line-strong bg-card text-text hover:bg-sunken"
                  )}
                >
                  <span className={cx("grid h-6 w-6 shrink-0 place-items-center rounded-full border-2", on ? "border-primary bg-primary text-on-primary" : "border-line-strong")}>
                    {on && <Check className="h-4 w-4" aria-hidden />}
                  </span>
                  <span className="min-w-0 truncate">{b.name}</span>
                </button>
              );
            })}
          </div>
        )}
        {!editing && subjects.length > 1 && (
          <Field label="বিষয়">
            {(id) => (
              <select id={id} className={inputCls} value={v.subjectId} onChange={(e) => set({ subjectId: e.target.value })}>
                <option value="">বিষয় বাছুন</option>
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.title}
                  </option>
                ))}
              </select>
            )}
          </Field>
        )}
      </Card>

      <Card className="space-y-3 p-4 sm:p-5">
        <Field label="পরীক্ষার নাম" hint="ব্যাচের নাম নয়, পরীক্ষার নিজের নাম।">
          {(id) => (
            <input
              id={id}
              name="exam-title"
              autoComplete="off"
              className={inputCls}
              placeholder="যেমন: অধ্যায় ৫ ক্লাস টেস্ট"
              value={v.title}
              onChange={(e) => set({ title: e.target.value })}
            />
          )}
        </Field>
        <Field label="তারিখ">
          {(id) => <input id={id} type="date" className={inputCls} value={v.date} onChange={(e) => set({ date: e.target.value })} />}
        </Field>
        <details className="rounded-xl border border-line px-4 py-2">
          <summary className="min-h-10 cursor-pointer py-2 text-[15px] font-semibold text-primary">আরও সেটিং</summary>
          <div className="grid gap-3 pb-2 pt-1 sm:grid-cols-2">
            <Field label="শুরুর সময়">
              {(id) => (
                <select id={id} className={inputCls} value={v.hour} onChange={(e) => set({ hour: e.target.value })}>
                  {START_SLOTS.map((s: string) => (
                    <option key={s} value={s}>
                      {slotLabel(s)}
                    </option>
                  ))}
                </select>
              )}
            </Field>
            <Field label="সময়">
              {(id) => (
                <select id={id} className={inputCls} value={v.duration ?? ""} onChange={(e) => set({ duration: e.target.value ? Number(e.target.value) : null })}>
                  {DURATIONS.map((m) => (
                    <option key={m} value={m}>
                      {bnN(m)} মিনিট
                    </option>
                  ))}
                </select>
              )}
            </Field>
            <Field label="ধরন">
              {(id) => (
                <select id={id} className={inputCls} value={v.examType} onChange={(e) => set({ examType: e.target.value as ExamType })}>
                  {Object.entries(EXAM_TYPES_BN).map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </select>
              )}
            </Field>
            {!editing && (
              <label className="flex min-h-12 cursor-pointer items-center gap-3 self-end text-[15px] text-text">
                <input type="checkbox" className="h-5 w-5 accent-[var(--color-primary)]" checked={v.show} onChange={(e) => set({ show: e.target.checked })} />
                ছাত্ররা এখনই পরীক্ষাটা দেখবে
              </label>
            )}
          </div>
        </details>
      </Card>

      {error && <Notice tone="danger">{error}</Notice>}

      <div className="flex justify-end">
        <button type="submit" className={cx(btnCls("primary"), "w-full sm:w-auto")} disabled={busy}>
          {busy ? <Loader2 className="h-5 w-5 animate-spin motion-reduce:animate-none" aria-hidden /> : <ArrowRight className="h-5 w-5" aria-hidden />}
          পরের ধাপ: প্রশ্ন বাছুন
        </button>
      </div>
      {editing && examId && <DeleteExamButton examId={examId} examName={v.title || "পরীক্ষা"} />}
    </form>
  );
}
