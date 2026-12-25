"use client";
/**
 * The new-exam wizard (owner, 2026-12-26): five steps with a bar on top, one question per screen,
 * back to any step done, and a draft kept in this browser so a half-made exam picks up where it was.
 *   1 ব্যাচ, নাম, তারিখ (StepBasics) · 2 প্রশ্ন বাছুন (the bank, opened at the batch's class and subject)
 *   3 নম্বর (MCQ marks worked out, only "CQ আছে? কত নম্বর?" asked) · 4 প্রিন্ট (one PDF: paper, OMR
 *   sheets, CQ stickers) · 5 স্ক্যান ও ফল (StepScan).
 * Nothing new in the database: the exam commands, the paper link and the CQ strip settings already exist.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { AlertTriangle, ArrowLeft, ArrowRight, CheckCircle2, FileDown, Loader2, Printer, Upload } from "lucide-react";
import { getQuestionsByIdsAction, recentQuestionUseAction, updateQuestionAction } from "@/app/actions/question-bank";
import {
  examRollOptionsAction,
  linkQuestionSetPaperAction,
  questionSetPaperUploadAction,
  saveQuestionSetPaperKeyAction,
} from "@/app/actions/question-sets";
import { saveCqStripConfigAction } from "@/app/actions/omr";
import { wizardPrintInfoAction } from "@/app/actions/exam-wizard";
import { managementCommand, managementRead } from "@/client/management-api";
import { ANSWER_LETTERS } from "@/lib/question-bank/model";
import { countQuestions, splitItems } from "@/lib/question-sets/cq";
import { MAX_OMR_QUESTIONS, bn, bnNum, defaultConfig, isBankId, layoutKey, withDerived } from "@/lib/question-sets/generator";
import { cardsToItems } from "@/features/question-sets/lib/cloud";
import { buildSetAt, ensureFont, setCodes } from "@/features/question-sets/lib/layout";
import { download, pagesToPdf } from "@/features/question-sets/lib/output";
import type { Answer, BankItem, ExamConfig, GeneratedSet } from "@/features/question-sets/lib/types";
import { useTaxonomy } from "@/features/question-sets/components/bank/useTaxonomy";
import { PickStep } from "@/features/question-sets/components/generator/PickStep";
import { MissingAnswersSheet } from "@/features/question-sets/components/generator/MissingAnswersSheet";
import type { QMeta, RecentMap } from "@/features/question-sets/components/generator/GeneratorFlow";
import { Card, EmptyState, Notice, btnCls } from "@/components/results/result-ui";
import { Notice as QsNotice, cx, inputCls } from "@/features/question-sets/components/ui";
import type { SheetExam } from "@/features/exam-manage/exam-types";
import { StepBar, type WizardStep } from "./StepBar";
import { StepBasics } from "./StepBasics";
import { StepScan, type ScanStepData } from "./StepScan";
import { bankPlaceFor } from "./bank-place";
import { buildPrintPdf, printPlan, spareOf } from "./print-pages";
import { draftKey, fullMarks, readWizardDraft, type WizardDraft } from "./wizard-rules";

export interface WizardExam {
  id: string;
  name: string;
  batchName: string;
  /** the batch's level, e.g. "Class 8" */
  level: string;
  subjectTitle: string;
  totalMarks: number;
  students: number;
  hasPaper: boolean;
  hasCq: boolean;
}

const questionsOf = (items: BankItem[]) => items.flatMap((it) => it.questions);
/** A seed that stays the same for one exam, so its sets come out the same each time. */
const seedOf = (id: string) => [...id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % 1_000_000_000;

export function ExamWizard({ exam, startStep, scan }: { exam: WizardExam; startStep: WizardStep; scan: ScanStepData }) {
  const router = useRouter();
  const [step, setStepState] = useState<WizardStep>(startStep);
  const [draft, setDraft] = useState<WizardDraft>(() => readWizardDraft(null));
  const [restored, setRestored] = useState(false);
  const [items, setItems] = useState<BankItem[]>([]);
  const [qmeta, setQmeta] = useState<Record<string, QMeta>>({});
  const [recent, setRecent] = useState<RecentMap>({});
  const { taxonomy } = useTaxonomy();
  const patch = (p: Partial<WizardDraft>) => setDraft((d) => ({ ...d, ...p }));

  // the draft of this exam from the last visit, with its questions from the bank
  useEffect(() => {
    let live = true;
    const d = readWizardDraft(window.localStorage.getItem(draftKey(exam.id)));
    if (d.hasCq === null && exam.hasCq) d.hasCq = true;
    void Promise.resolve().then(async () => {
      if (!live) return;
      setDraft(d);
      if (d.questionIds.length) {
        const r = await getQuestionsByIdsAction(d.questionIds);
        if (!live) return;
        if (r.success && r.data.cards.length) {
          const { items: back } = cardsToItems(r.data.cards, null, { cq: false });
          const meta: Record<string, QMeta> = {};
          for (const c of r.data.cards) for (const q of c.questions) meta[q.id] = { chapterId: q.chapterId, chapter: "", difficulty: q.difficulty };
          // keep the order the questions were picked in
          const at = new Map(d.questionIds.map((id, i) => [id, i]));
          back.sort((a, b) => (at.get(a.questions[0]?.id) ?? 0) - (at.get(b.questions[0]?.id) ?? 0));
          setItems(back);
          setQmeta(meta);
        }
      }
      setRestored(true);
    });
    return () => {
      live = false;
    };
  }, [exam.id, exam.hasCq]);

  useEffect(() => {
    let live = true;
    recentQuestionUseAction().then((r) => live && r.success && setRecent(r.data.recent));
    return () => {
      live = false;
    };
  }, []);

  // keep the draft
  useEffect(() => {
    if (!restored) return;
    try {
      window.localStorage.setItem(draftKey(exam.id), JSON.stringify({ ...draft, questionIds: questionsOf(items).map((q) => q.id).filter(isBankId), savedAt: Date.now() }));
    } catch {
      /* private mode or full storage: the draft is a convenience only */
    }
  }, [draft, items, restored, exam.id]);

  const mcq = useMemo(() => splitItems(items).mcq, [items]);
  const qCount = useMemo(() => countQuestions(mcq), [mcq]);
  const unanswered = useMemo(() => questionsOf(mcq).filter((q) => !q.answer).length, [mcq]);
  const marks = fullMarks(qCount, draft.marksPerQuestion, draft.hasCq ? draft.cqMarks : 0);
  const reached: WizardStep = exam.hasPaper ? 5 : qCount && draft.hasCq !== null ? 4 : qCount ? 3 : 2;

  const setStep = useCallback(
    (s: WizardStep) => {
      setStepState(s);
      window.history.replaceState(window.history.state, "", `/portal/exam-studio/exams/${exam.id}/setup?step=${s}`);
      const main = document.querySelector("main");
      if (main && main.scrollHeight > main.clientHeight) main.scrollTo({ top: 0 });
      else window.scrollTo({ top: 0 });
      if (s === 5) router.refresh();
    },
    [exam.id, router]
  );

  const place = useMemo(
    () =>
      taxonomy
        ? bankPlaceFor({ level: exam.level, batchName: exam.batchName, subjectTitle: exam.subjectTitle }, taxonomy.classes, taxonomy.subjects)
        : null,
    [taxonomy, exam.level, exam.batchName, exam.subjectTitle]
  );

  return (
    <div className="mx-auto max-w-[900px] space-y-5 font-bengali">
      <header className="space-y-3">
        <Link href="/portal/exam-studio/exams" className={btnCls("ghost")}>
          <ArrowLeft className="h-5 w-5" aria-hidden />
          পরীক্ষা
        </Link>
        <div>
          <h1 className="text-2xl font-bold text-text">{exam.name}</h1>
          <p className="text-[15px] text-muted">{exam.batchName}</p>
        </div>
        <StepBar step={step} reached={reached} onGo={(s) => (s === 1 ? setStep(1) : setStep(s))} />
      </header>

      {step === 1 && <StepBasics examId={exam.id} />}

      {step === 2 && (
        <PickQuestions
          exam={exam}
          place={place}
          taxonomyReady={!!taxonomy}
          taxonomy={taxonomy}
          items={items}
          qmeta={qmeta}
          recent={recent}
          restored={restored}
          onChange={(next, meta) => {
            setItems(next.filter((it) => !it.cq));
            setQmeta(meta);
          }}
          onNext={() => setStep(3)}
        />
      )}

      {step === 3 && (
        <MarksStep
          examId={exam.id}
          qCount={qCount}
          unanswered={unanswered}
          mcq={mcq}
          draft={draft}
          patch={patch}
          marks={marks}
          setItems={setItems}
          onBack={() => setStep(2)}
          onNext={() => setStep(4)}
        />
      )}

      {step === 4 && (
        <PrintStep
          exam={exam}
          mcq={mcq}
          qCount={qCount}
          draft={draft}
          patch={patch}
          marks={marks}
          onBack={() => setStep(3)}
          onNext={() => setStep(5)}
        />
      )}

      {step === 5 && <StepScan examId={exam.id} examName={exam.name} data={scan} />}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Step 2: pick questions
// ---------------------------------------------------------------------------

function PickQuestions(props: {
  exam: WizardExam;
  place: { classId: string | null; subjectId: string | null } | null;
  taxonomyReady: boolean;
  taxonomy: ReturnType<typeof useTaxonomy>["taxonomy"];
  items: BankItem[];
  qmeta: Record<string, QMeta>;
  recent: RecentMap;
  restored: boolean;
  onChange: (items: BankItem[], qmeta: Record<string, QMeta>) => void;
  onNext: () => void;
}) {
  const { exam, place, taxonomy } = props;
  const [anyway, setAnyway] = useState(false);
  if (!props.taxonomyReady || !props.restored)
    return (
      <Card className="flex items-center gap-2 p-5 text-muted">
        <Loader2 className="h-5 w-5 animate-spin motion-reduce:animate-none" aria-hidden /> প্রশ্ন ব্যাংক খুলছে…
      </Card>
    );
  const subject = taxonomy?.subjects.find((s) => s.id === place?.subjectId) ?? null;
  const cls = taxonomy?.classes.find((c) => c.id === place?.classId) ?? null;
  const count = subject?.questionCount ?? cls?.questionCount ?? 0;
  const back = `/portal/exam-studio/exams/${exam.id}/setup?step=2`;
  const upload = `/portal/exam-studio?tab=extract&back=${encodeURIComponent(back)}${place?.classId ? `&class=${place.classId}` : ""}${place?.subjectId ? `&subject=${place.subjectId}` : ""}`;

  if (count === 0 && props.items.length === 0 && !anyway)
    return (
      <EmptyState
        icon={Upload}
        title={`${cls?.name ?? exam.batchName}${subject ? ` · ${subject.name}` : ""}-এ এখনো কোনো প্রশ্ন নেই`}
        action={
          <div className="flex flex-col items-center gap-2">
            <Link href={upload} className={btnCls("primary")}>
              <Upload className="h-5 w-5" aria-hidden />
              আগে প্রশ্ন তুলুন
            </Link>
            <button type="button" className="min-h-10 text-[15px] font-semibold text-primary" onClick={() => setAnyway(true)}>
              অন্য শ্রেণি থেকে বাছুন
            </button>
          </div>
        }
      >
        প্রশ্নপত্রের ছবি বা PDF দিলে প্রশ্ন কেটে ব্যাংকে উঠবে। শেষ হলে এই পরীক্ষায় ফিরে আসবেন।
      </EmptyState>
    );

  return (
    <PickStep
      items={props.items}
      qmeta={props.qmeta}
      taxonomy={taxonomy}
      recent={props.recent}
      onChange={props.onChange}
      onNext={props.onNext}
      startAt={place}
      mcqOnly
      nextLabel="পরের ধাপ: নম্বর"
    />
  );
}

// ---------------------------------------------------------------------------
// Step 3: marks
// ---------------------------------------------------------------------------

function MarksStep(props: {
  examId: string;
  qCount: number;
  unanswered: number;
  mcq: BankItem[];
  draft: WizardDraft;
  patch: (p: Partial<WizardDraft>) => void;
  marks: { mcq: number; cq: number; total: number };
  setItems: React.Dispatch<React.SetStateAction<BankItem[]>>;
  onBack: () => void;
  onNext: () => void;
}) {
  const { draft, patch, marks, qCount } = props;
  const [rolls, setRolls] = useState<{ options: { digits: number; clashes: number }[]; suggested: number | null } | null>(null);
  const [answersOpen, setAnswersOpen] = useState(false);
  useEffect(() => {
    let live = true;
    examRollOptionsAction(props.examId).then((r) => live && r.success && setRolls(r.data));
    return () => {
      live = false;
    };
  }, [props.examId]);
  const rollDigits = draft.rollDigits ?? rolls?.suggested ?? 3;

  const saveAnswers = async (answers: Record<string, Answer>) => {
    const ids = Object.keys(answers).filter((id) => answers[id]);
    const failed: string[] = [];
    await Promise.all(
      ids.filter(isBankId).map(async (id) => {
        const r = await updateQuestionAction(id, { answer: (ANSWER_LETTERS as readonly string[]).indexOf(answers[id]) });
        if (!r.success) failed.push(id);
      })
    );
    props.setItems((list) =>
      list.map((it) => ({ ...it, questions: it.questions.map((q) => (answers[q.id] && !failed.includes(q.id) ? { ...q, answer: answers[q.id] } : q)) }))
    );
    setAnswersOpen(false);
    if (failed.length) toast.error(`${bn(failed.length)}টা উত্তর সেভ হয়নি। আবার চেষ্টা করুন।`);
    else toast.success("উত্তরগুলো ব্যাংকে সেভ হয়েছে");
  };

  const cqBad = draft.hasCq === true && !(draft.cqMarks > 0);
  return (
    <div className="space-y-4">
      <Card className="space-y-1 p-5">
        <p className="text-sm font-semibold text-muted">MCQ</p>
        <p className="text-xl font-bold text-text">
          {bn(qCount)}টা প্রশ্ন × {bnNum(draft.marksPerQuestion)} = {bnNum(marks.mcq)} নম্বর
        </p>
      </Card>

      <Card className="space-y-3 p-5">
        <h2 className="text-lg font-bold text-text">CQ আছে?</h2>
        <div role="radiogroup" aria-label="CQ আছে?" className="grid grid-cols-2 gap-2">
          {[
            { v: true, label: "হ্যাঁ, আছে" },
            { v: false, label: "না, শুধু MCQ" },
          ].map((o) => (
            <button
              key={String(o.v)}
              type="button"
              role="radio"
              aria-checked={draft.hasCq === o.v}
              onClick={() => patch({ hasCq: o.v })}
              className={cx(
                "min-h-14 rounded-xl border text-base font-semibold transition-colors duration-150",
                draft.hasCq === o.v ? "border-primary bg-primary-tint text-primary" : "border-line-strong bg-card text-text hover:bg-sunken"
              )}
            >
              {o.label}
            </button>
          ))}
        </div>
        {draft.hasCq && (
          <label className="grid gap-1.5">
            <span className="text-sm font-semibold text-muted">CQ কত নম্বরের?</span>
            <input
              type="number"
              inputMode="decimal"
              min={1}
              max={1000}
              className={inputCls}
              placeholder="যেমন: ৫০"
              value={draft.cqMarks || ""}
              onChange={(e) => patch({ cqMarks: Math.max(0, Number(e.target.value) || 0) })}
            />
            <span className="text-sm text-muted">খাতায় লাগানোর CQ স্টিকার প্রিন্টের PDF-এ নিজে চলে আসবে।</span>
          </label>
        )}
      </Card>

      <Card className="flex items-center justify-between gap-3 p-5">
        <span className="text-base font-semibold text-muted">পূর্ণ নম্বর</span>
        <span className="text-3xl font-bold text-primary">{bnNum(marks.total)}</span>
      </Card>

      {props.unanswered > 0 && (
        <QsNotice
          tone="warning"
          icon={AlertTriangle}
          action={
            <button type="button" className={btnCls("secondary")} onClick={() => setAnswersOpen(true)}>
              উত্তর দিন
            </button>
          }
        >
          {bn(props.unanswered)}টা প্রশ্নের উত্তর দেওয়া নেই। উত্তর না দিলে সেগুলোর নম্বর কেউ পাবে না।
        </QsNotice>
      )}
      {qCount > MAX_OMR_QUESTIONS && <Notice tone="danger">OMR শিটে সর্বোচ্চ {bn(MAX_OMR_QUESTIONS)}টা প্রশ্ন থাকে। আগের ধাপে কিছু প্রশ্ন বাদ দিন।</Notice>}

      <details className="rounded-xl border border-line bg-card px-4 py-2">
        <summary className="min-h-10 cursor-pointer py-2 text-[15px] font-semibold text-primary">আরও সেটিং</summary>
        <div className="grid gap-4 pb-3 pt-1 sm:grid-cols-2">
          <Choice label="কয়টা সেট" value={draft.setCount} options={[1, 2, 3, 4].map((n) => ({ v: n, label: bn(n) }))} onChange={(v) => patch({ setCount: v })} />
          <Choice
            label="রোল কয় অঙ্কের (ID-র শেষ অঙ্কগুলো)"
            value={rollDigits}
            options={(rolls?.options ?? [3, 4, 5, 6].map((d) => ({ digits: d, clashes: 0 }))).map((o) => ({
              v: o.digits,
              label: `${bn(o.digits)}${o.clashes ? " ⚠" : ""}`,
            }))}
            onChange={(v) => patch({ rollDigits: v })}
            hint={rolls?.options.find((o) => o.digits === rollDigits)?.clashes ? "এই অঙ্কে কয়েকজনের রোল এক হয়ে যায়, আরেকটা বাছুন।" : undefined}
          />
          <Choice
            label="ভুল উত্তরে নম্বর কাটা"
            value={draft.negativeMarks}
            options={[0, 0.25, 0.5].map((n) => ({ v: n, label: n ? bnNum(n) : "কাটা নেই" }))}
            onChange={(v) => patch({ negativeMarks: v })}
          />
          <Choice label="প্রতি MCQ-তে নম্বর" value={draft.marksPerQuestion} options={[1, 2].map((n) => ({ v: n, label: bn(n) }))} onChange={(v) => patch({ marksPerQuestion: v })} />
          <Choice
            label="সেটে প্রশ্ন আর অপশন এলোমেলো"
            value={draft.shuffle ? 1 : 0}
            options={[
              { v: 1, label: "হ্যাঁ" },
              { v: 0, label: "না" },
            ]}
            onChange={(v) => patch({ shuffle: v === 1 })}
          />
        </div>
      </details>

      <Nav onBack={props.onBack} next="পরের ধাপ: প্রিন্ট" disabled={draft.hasCq === null || cqBad || qCount === 0 || qCount > MAX_OMR_QUESTIONS} onNext={() => {
        if (draft.rollDigits === null) patch({ rollDigits });
        props.onNext();
      }} />
      {draft.hasCq === null && <p className="text-sm text-muted">CQ আছে কিনা বাছুন।</p>}
      <MissingAnswersSheet open={answersOpen} items={props.mcq} sets={null} onClose={() => setAnswersOpen(false)} onSave={saveAnswers} />
    </div>
  );
}

function Choice<T extends number>({ label, value, options, onChange, hint }: { label: string; value: T; options: { v: T; label: string }[]; onChange: (v: T) => void; hint?: string }) {
  return (
    <div className="grid gap-1.5">
      <span className="text-sm font-semibold text-muted">{label}</span>
      <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-2">
        {options.map((o) => (
          <button
            key={o.v}
            type="button"
            role="radio"
            aria-checked={value === o.v}
            onClick={() => onChange(o.v)}
            className={cx(
              "min-h-11 min-w-12 rounded-xl border px-3 text-base font-semibold",
              value === o.v ? "border-primary bg-primary-tint text-primary" : "border-line-strong bg-card text-text"
            )}
          >
            {o.label}
          </button>
        ))}
      </div>
      {hint && <span className="text-sm text-warning-ink">{hint}</span>}
    </div>
  );
}

function Nav({ onBack, onNext, next, disabled, busy }: { onBack: () => void; onNext: () => void; next: string; disabled?: boolean; busy?: boolean }) {
  return (
    <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-between">
      <button type="button" className={btnCls("secondary")} onClick={onBack}>
        <ArrowLeft className="h-5 w-5" aria-hidden />
        আগের ধাপ
      </button>
      <button type="button" className={cx(btnCls("primary"), "disabled:opacity-50")} disabled={disabled || busy} onClick={onNext}>
        {busy ? <Loader2 className="h-5 w-5 animate-spin motion-reduce:animate-none" aria-hidden /> : <ArrowRight className="h-5 w-5" aria-hidden />}
        {next}
      </button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Step 4: print
// ---------------------------------------------------------------------------

function PrintStep(props: {
  exam: WizardExam;
  mcq: BankItem[];
  qCount: number;
  draft: WizardDraft;
  patch: (p: Partial<WizardDraft>) => void;
  marks: { mcq: number; cq: number; total: number };
  onBack: () => void;
  onNext: () => void;
}) {
  const { exam, mcq, draft, marks } = props;
  const [sets, setSets] = useState<GeneratedSet[] | null>(null);
  const [building, setBuilding] = useState<string>("");
  const [buildError, setBuildError] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  const cfg: ExamConfig | null = useMemo(() => {
    if (!props.qCount) return null;
    const base = defaultConfig({ questionCount: props.qCount, subject: exam.subjectTitle, className: exam.batchName, chapters: [], seed: seedOf(exam.id) });
    return withDerived(
      {
        ...base,
        title: exam.name,
        setCount: draft.setCount,
        marksPerQuestion: draft.marksPerQuestion,
        negativeMarks: draft.negativeMarks,
        shuffleOptions: draft.shuffle,
        shuffleQuestions: draft.shuffle,
      },
      props.qCount,
      true
    );
  }, [props.qCount, exam, draft.setCount, draft.marksPerQuestion, draft.negativeMarks, draft.shuffle]);
  const key = useMemo(() => (cfg ? layoutKey(cfg, questionsOf(mcq).map((q) => `${q.id}:${q.answer}`)) + `|${draft.rollDigits}|${marks.total}` : ""), [cfg, mcq, draft.rollDigits, marks.total]);

  // the sets are made as soon as this step opens
  const token = useRef(0);
  useEffect(() => {
    if (!cfg) return;
    const my = ++token.current;
    void (async () => {
      setSets(null);
      setBuildError("");
      await ensureFont();
      const out: GeneratedSet[] = [];
      const codes = setCodes(cfg);
      for (let i = 0; i < codes.length; i++) {
        if (token.current !== my) return;
        setBuilding(`সেট ${codes[i]} বানানো হচ্ছে (${bn(i + 1)}/${bn(codes.length)})…`);
        await new Promise((r) => setTimeout(r, 16));
        try {
          out.push(await buildSetAt(mcq, cfg, i));
        } catch (e) {
          if (token.current === my) setBuildError(e instanceof Error && e.message ? e.message : `সেট ${codes[i]} বানানো যায়নি।`);
          return;
        }
      }
      if (token.current !== my) return;
      setSets(out);
      setBuilding("");
    })();
  }, [cfg, mcq]);

  const students = exam.students;
  const papers = Math.max(1, students) + spareOf(students);
  const setCount = sets?.length ?? draft.setCount;
  const copies = Math.ceil(papers / Math.max(1, setCount));
  const pagesPerSet = sets?.[0]?.pages.length ?? 1;
  const stickerPages = draft.hasCq ? Math.ceil(papers / 14) : 0;

  async function make() {
    if (!sets || !cfg || busy) return;
    setBusy("প্রস্তুত হচ্ছে…");
    setError("");
    try {
      const rollDigits = draft.rollDigits ?? 3;
      // 1. the exam's full marks follow the paper (MCQ + CQ)
      if (marks.total !== exam.totalMarks) {
        setBusy("পূর্ণ নম্বর বসানো হচ্ছে…");
        const { exam: e } = await managementRead<{ exam: SheetExam }>("exam-sheet", { examId: exam.id });
        const pass = e.passMarks !== null && e.passMarks <= marks.total ? e.passMarks : Math.ceil(marks.total * 0.33);
        await managementCommand("exam-details", {
          examId: exam.id,
          title: e.title,
          scheduledAt: e.scheduledAt,
          maxMarks: Math.round(marks.total),
          passMarks: pass,
          instructions: e.instructions ?? "",
          coverageUnitIds: e.coverageUnitIds ?? [],
          examType: e.examType,
          durationMinutes: e.durationMinutes,
        });
      }
      // 2. the paper joins the exam, so the app can grade the OMR sheets (once for an unchanged paper)
      if (draft.linkedKey !== key) {
        setBusy("পরীক্ষার সাথে যুক্ত হচ্ছে…");
        const r = await linkQuestionSetPaperAction({
          examId: exam.id,
          title: exam.name,
          institution: cfg.institution,
          subject: exam.subjectTitle,
          className: exam.batchName,
          answerKeys: sets.map((s) => s.answers),
          rollDigits,
          marksPerQuestion: draft.marksPerQuestion,
          negativeMarks: draft.negativeMarks,
          questionIds: questionsOf(mcq).map((q) => q.id).filter(isBankId).slice(0, 100),
          setQuestionIds: sets.map((s) => s.order.flatMap((o) => o.questionIds).map((id) => (isBankId(id) ? id : null))),
        });
        if (!r.success) throw new Error(r.message);
        // 3. CQ: the stickers' code comes with the CQ strip settings
        if (draft.hasCq) {
          const c = await saveCqStripConfigAction(exam.id, { rollDigits, scanningOpen: true });
          if (!c.success) throw new Error(c.message);
        }
        props.patch({ linkedKey: key });
        // the paper alone is kept online too, so it can be downloaded again later
        void (async () => {
          try {
            const blob = await pagesToPdf(sets.flatMap((s) => s.pages));
            const up = await questionSetPaperUploadAction(exam.id);
            if (up.success) {
              const res = await fetch(up.data.url, { method: "PUT", body: blob, headers: { "Content-Type": "application/pdf" } });
              if (res.ok) await saveQuestionSetPaperKeyAction(exam.id, up.data.key);
            }
          } catch (e) {
            console.error("exam wizard: paper upload failed", e);
          }
        })();
      }
      // 4. one PDF: every student's paper (sets taken in turn), OMR sheets, CQ stickers
      const info = await wizardPrintInfoAction(exam.id);
      if (!info.success) throw new Error(info.message);
      const turn: string[] = [];
      for (let k = 0; k < copies; k++) for (const s of sets) turn.push(...s.pages);
      const blob = await buildPrintPdf(printPlan(turn, info.data, !!draft.hasCq), (t) => setBusy(t));
      download(blob, `${exam.name} - প্রিন্ট.pdf`);
      setDone(true);
      toast.success("প্রিন্টের PDF নামানো হয়েছে");
    } catch (e) {
      setError(e instanceof Error ? e.message : "PDF বানানো যায়নি। আবার চেষ্টা করুন।");
    } finally {
      setBusy("");
    }
  }

  return (
    <div className="space-y-4">
      <Card className="space-y-3 p-5">
        <h2 className="text-lg font-bold text-text">এক PDF-এ যা থাকবে</h2>
        <ul className="space-y-2 text-[15px] text-text">
          <li>
            <b>প্রশ্নপত্র:</b> {bn(setCount)} সেট, মোট {bn(copies * setCount)} কপি ({bn(copies * setCount * pagesPerSet)} পাতা)। সেটগুলো পালা করে আসে, পাশাপাশি দুজন আলাদা সেট পাবে।
          </li>
          <li>
            <b>OMR শিট:</b> {bn(papers)}টা ({bn(students)} জন ছাত্র + {bn(spareOf(students))}টা বাড়তি)।
          </li>
          {draft.hasCq && (
            <li>
              <b>CQ স্টিকার:</b> {bn(stickerPages)} পাতা, পাতায় ১৪টা।
            </li>
          )}
        </ul>
      </Card>

      <Notice tone="info" icon={Printer}>
        প্রিন্টের নিয়ম: A4 কাগজ, স্কেল ১০০% (“Fit to page” বন্ধ), মার্জিন None। রঙিন বা সাদা-কালো দুটোই চলে।
      </Notice>

      {buildError ? (
        <Notice tone="danger">{buildError}</Notice>
      ) : !sets ? (
        <Card className="flex items-center gap-2 p-5 text-muted">
          <Loader2 className="h-5 w-5 animate-spin motion-reduce:animate-none" aria-hidden /> {building || "প্রশ্নপত্র বানানো হচ্ছে…"}
        </Card>
      ) : null}

      {error && <Notice tone="danger">{error}</Notice>}
      {done && (
        <Notice tone="success" icon={CheckCircle2}>
          PDF নামানো হয়েছে, পরীক্ষার সাথে যুক্তও হয়েছে। প্রিন্ট করে পরীক্ষা নিন, তারপর ফোনে খাতা স্ক্যান করুন।
        </Notice>
      )}

      <button type="button" className={cx(btnCls(done ? "secondary" : "primary"), "w-full")} disabled={!sets || !!busy} onClick={() => void make()}>
        {busy ? <Loader2 className="h-5 w-5 animate-spin motion-reduce:animate-none" aria-hidden /> : <FileDown className="h-5 w-5" aria-hidden />}
        {busy || (done ? "আবার নামান" : "প্রিন্টের PDF নামান")}
      </button>

      <Nav onBack={props.onBack} next="পরের ধাপ: স্ক্যান ও ফল" disabled={!done && !exam.hasPaper && draft.linkedKey !== key} onNext={props.onNext} />
    </div>
  );
}
