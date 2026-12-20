"use client";
/**
 * Step 3: print or download every set and the answer key, and join the paper to an exam:
 * the answer keys become the exam's OMR keys, students fill the exam's OMR sheet, the app
 * grades it and the marks go to each student's result by roll.
 * Creative questions print after every set or as a paper of their own; they are never on the
 * OMR sheet, their marks come from the exam's CQ strip or stickers. A paper with only creative
 * questions is printed and has nothing to join.
 */
import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import toast from "react-hot-toast";
import { AlertTriangle, ArrowLeft, CheckCircle2, ClipboardList, FileDown, FileJson, Printer, ScanLine, Search } from "lucide-react";
import {
  examRollOptionsAction,
  linkQuestionSetPaperAction,
  listLinkableExamsAction,
  questionSetPaperUploadAction,
  saveQuestionSetPaperKeyAction,
  type LinkableExam,
  type RollOptionInfo,
} from "@/app/actions/question-sets";
import { bn, bnNum, fullMarksOf, isBankId, omrProblems } from "@/lib/question-sets/generator";
import { matchPaperToExam, type ExamMatch } from "@/lib/question-sets/exam-match";
import { ROLL_DIGIT_OPTIONS } from "@/lib/omr/roll";
import { download, pagesToPdf, printPages } from "../../lib/output";
import { cqFullMarks, splitItems } from "@/lib/question-sets/cq";
import type { BankItem, ExamConfig, GeneratedSet } from "../../lib/types";
import { AnswerKeyTable } from "./AnswerKeyTable";
import { fileBase } from "./ArrangeStep";
import { Btn, Card, Check, Notice, Segmented, Skeleton, cx, inputCls } from "../ui";

export interface LinkedPaper {
  examId: string;
  examName: string;
  /** the layout the link was made for; a change after it needs a new link */
  key: string;
  rollDigits: number;
  pdf: boolean;
  regraded: number;
}

interface Props {
  cfg: ExamConfig;
  items: BankItem[];
  sets: GeneratedSet[];
  /** null when the paper has no MCQ */
  keyPage: string | null;
  /** the creative section's pages, null when there are no creative questions */
  cqPages: string[] | null;
  paperKey: string;
  linked: LinkedPaper | null;
  stale: boolean;
  onLinked: (l: LinkedPaper) => void;
  onBack: () => void;
  onOpenExam: (examId: string) => void;
}

export function FinishStep({ cfg, items, sets, keyPage, cqPages, paperKey, linked, stale, onLinked, onBack, onOpenExam }: Props) {
  const [busy, setBusy] = useState<string | null>(null);
  const qCount = sets.length ? (sets[0]?.answers.length ?? 0) : 0;
  const cqP = useMemo(() => cqPages ?? [], [cqPages]);
  const hasCq = cqP.length > 0 && !!cfg.cq;
  // creative pages follow every set, or stand as a paper of their own (always so with no MCQ)
  const cqInSets = hasCq && qCount > 0 && cfg.cq?.withSets !== false;
  const pagesOf = (s: GeneratedSet) => (cqInSets ? [...s.pages, ...cqP] : s.pages);
  const allPages = useMemo(
    () => [...sets.flatMap((s) => (cqInSets ? [...s.pages, ...cqP] : s.pages)), ...(hasCq && !cqInSets ? cqP : [])],
    [sets, cqInSets, hasCq, cqP]
  );
  const keyPages = keyPage && qCount ? [keyPage] : [];
  const cqFull = hasCq && cfg.cq ? cqFullMarks(cfg.cq) : 0;
  const base = fileBase(cfg);

  const run = async (what: string, fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(what);
    try {
      await fn();
    } catch (e) {
      console.error(e);
      toast.error("কাজটা করা যায়নি। আবার চেষ্টা করুন।");
    } finally {
      setBusy(null);
    }
  };
  const pdf = (urls: string[], name: string, done: string) =>
    run(name, async () => {
      download(await pagesToPdf(urls), name);
      toast.success(done);
    });
  const print = (urls: string[], what: string) =>
    run(what, async () => {
      const stop = setTimeout(() => setBusy(null), 4000);
      await printPages(urls);
      clearTimeout(stop);
    });
  const json = () => {
    const data = {
      title: cfg.title,
      subject: cfg.subject,
      className: cfg.className,
      questionCount: qCount,
      marksPerQuestion: cfg.marksPerQuestion ?? 1,
      negativeMarks: cfg.negativeMarks ?? 0,
      sets: Object.fromEntries(sets.map((s) => [s.code, s.answers])),
    };
    download(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }), `${base} - answer-key.json`);
    toast.success("উত্তরমালা JSON নামানো হয়েছে");
  };

  return (
    <div className="space-y-5">
      <div className="space-y-2">
        <Btn variant="ghost" icon={ArrowLeft} onClick={onBack} className="-ml-3">
          কাগজ সাজানোতে ফিরুন
        </Btn>
        <h2 className="text-xl font-bold text-text sm:text-2xl">
          {cfg.title} · {qCount ? `${bn(sets.length)} সেট তৈরি` : "সৃজনশীল প্রশ্নপত্র তৈরি"}
        </h2>
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_400px]">
        <div className="min-w-0 space-y-5">
          <Card className="space-y-4 p-5">
            <div className="flex flex-wrap items-center gap-3">
              <h3 className="flex-1 text-lg font-bold text-text">প্রশ্নপত্র</h3>
              <Btn icon={Printer} busy={busy === "all-print"} onClick={() => print(allPages, "all-print")}>
                {qCount ? "সব সেট প্রিন্ট" : "প্রিন্ট"}
              </Btn>
              <Btn
                icon={FileDown}
                busy={busy === `${base} - সব সেট.pdf`}
                onClick={() =>
                  pdf([...allPages, ...keyPages], `${base} - সব সেট.pdf`, keyPages.length ? "সব সেট আর উত্তরমালার PDF নামানো হয়েছে" : "প্রশ্নপত্রের PDF নামানো হয়েছে")
                }
              >
                {keyPages.length ? "সব সেট + উত্তরমালা PDF" : "পুরো PDF"}
              </Btn>
            </div>
            {cqInSets && <p className="text-sm text-muted">সৃজনশীলের {bn(cqP.length)} পৃষ্ঠা প্রতিটা সেটের শেষে আছে।</p>}
            <ul className="grid gap-3 sm:grid-cols-2">
              {sets.map((s) => (
                <li key={s.code} className="flex items-center gap-4 rounded-2xl border border-line p-3">
                  <div className="relative w-16 shrink-0 overflow-hidden rounded bg-card shadow-paper">
                    { }
                    <img src={s.pages[0]} alt="" className="block w-full" />
                    <span className="absolute inset-0 grid place-items-center bg-text/40 text-2xl font-bold text-on-primary">{s.code}</span>
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-base font-bold text-text">সেট {s.code}</p>
                    <p className="text-sm text-muted">{bn(pagesOf(s).length)} পৃষ্ঠা</p>
                  </div>
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <Btn icon={Printer} aria-label={`সেট ${s.code} প্রিন্ট`} busy={busy === `p-${s.code}`} onClick={() => print(pagesOf(s), `p-${s.code}`)}>
                      প্রিন্ট
                    </Btn>
                    <Btn
                      icon={FileDown}
                      aria-label={`সেট ${s.code} PDF`}
                      busy={busy === `${base} - সেট ${s.code}.pdf`}
                      onClick={() => pdf(pagesOf(s), `${base} - সেট ${s.code}.pdf`, `সেট ${s.code} PDF নামানো হয়েছে`)}
                    >
                      PDF
                    </Btn>
                  </div>
                </li>
              ))}
              {hasCq && !cqInSets && (
                <li className="flex items-center gap-4 rounded-2xl border border-line p-3">
                  <div className="relative w-16 shrink-0 overflow-hidden rounded bg-card shadow-paper">
                    { }
                    <img src={cqP[0]} alt="" className="block w-full" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-base font-bold text-text">সৃজনশীল প্রশ্নপত্র</p>
                    <p className="text-sm text-muted">{bn(cqP.length)} পৃষ্ঠা · সব সেটে একই</p>
                  </div>
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <Btn icon={Printer} aria-label="সৃজনশীল প্রিন্ট" busy={busy === "p-cq"} onClick={() => print(cqP, "p-cq")}>
                      প্রিন্ট
                    </Btn>
                    <Btn
                      icon={FileDown}
                      aria-label="সৃজনশীল PDF"
                      busy={busy === `${base} - সৃজনশীল.pdf`}
                      onClick={() => pdf(cqP, `${base} - সৃজনশীল.pdf`, "সৃজনশীল PDF নামানো হয়েছে")}
                    >
                      PDF
                    </Btn>
                  </div>
                </li>
              )}
            </ul>
          </Card>

          {keyPage && qCount > 0 && (
          <Card className="space-y-4 p-5">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="flex-1 text-lg font-bold text-text">উত্তরমালা</h3>
              <Btn icon={Printer} busy={busy === "key-print"} onClick={() => print([keyPage], "key-print")}>
                প্রিন্ট
              </Btn>
              <Btn icon={FileDown} busy={busy === `${base} - উত্তরমালা.pdf`} onClick={() => pdf([keyPage], `${base} - উত্তরমালা.pdf`, "উত্তরমালা PDF নামানো হয়েছে")}>
                PDF
              </Btn>
              <Btn variant="ghost" icon={FileJson} onClick={json}>
                JSON নামাও
              </Btn>
            </div>
            <AnswerKeyTable sets={sets} compact />
          </Card>
          )}
        </div>

        <aside className="lg:sticky lg:top-4 lg:self-start">
          {qCount > 0 ? (
            <LinkExamCard
              cfg={cfg}
              items={items}
              sets={sets}
              qCount={qCount}
              cqFull={cqFull}
              paperKey={paperKey}
              linked={stale ? null : linked}
              stale={stale}
              makePdf={() => pagesToPdf([...allPages, ...keyPages])}
              onLinked={onLinked}
              onBack={onBack}
              onOpenExam={onOpenExam}
            />
          ) : (
            <Card className="space-y-3 p-5">
              <h3 className="text-lg font-bold text-text">শুধু প্রিন্ট</h3>
              <p className="text-[15px] text-muted">
                এই কাগজে MCQ নেই, তাই OMR-এ যুক্ত করার কিছু নেই। খাতা দেখে নম্বর দিন, তারপর পরীক্ষার OMR পাতায় “CQ খাতার স্ট্রিপ” বা হাতে লেখা স্টিকার স্ক্যান করলে নম্বর রোল ধরে রেজাল্টে যাবে।
              </p>
              <Link
                href="/portal/exam-studio/exams"
                className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-line-strong bg-card px-4 text-base font-semibold text-text hover:bg-sunken sm:min-h-10"
              >
                <ClipboardList className="h-4 w-4" aria-hidden /> পরীক্ষার পাতা
              </Link>
            </Card>
          )}
        </aside>
      </div>
    </div>
  );
}

function LinkExamCard({
  cfg,
  items,
  sets,
  qCount,
  cqFull,
  paperKey,
  linked,
  stale,
  makePdf,
  onLinked,
  onBack,
  onOpenExam,
}: {
  cfg: ExamConfig;
  items: BankItem[];
  sets: GeneratedSet[];
  qCount: number;
  /** full marks of the creative section; 0 when there is none */
  cqFull: number;
  paperKey: string;
  linked: LinkedPaper | null;
  stale: boolean;
  makePdf: () => Promise<Blob>;
  onLinked: (l: LinkedPaper) => void;
  onBack: () => void;
  onOpenExam: (examId: string) => void;
}) {
  const [exams, setExams] = useState<LinkableExam[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [examId, setExamId] = useState("");
  const [query, setQuery] = useState("");
  const [showAll, setShowAll] = useState(false);
  const [rolls, setRolls] = useState<{ students: number; options: RollOptionInfo[]; suggested: number | null } | null>(null);
  const [rollDigits, setRollDigits] = useState(3);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** the teacher said yes to joining a paper to an exam whose subject or class looks different */
  const [mismatchOk, setMismatchOk] = useState(false);

  const load = () => {
    setLoadError(null);
    setExams(null);
    listLinkableExamsAction().then((r) => (r.success ? setExams(r.data.exams) : setLoadError(r.message)));
  };
  useEffect(load, []);

  const exam = exams?.find((e) => e.id === examId) ?? null;
  const paperSubject = cfg.subject || items.find((it) => it.subject)?.subject || "";
  const paperClass = cfg.className || items.find((it) => it.className)?.className || "";
  const matches = useMemo(() => {
    const m = new Map<string, ExamMatch>();
    for (const e of exams ?? []) m.set(e.id, matchPaperToExam({ subject: paperSubject, className: paperClass, title: cfg.title }, e));
    return m;
  }, [exams, paperSubject, paperClass, cfg.title]);
  const clashOf = (id: string) => {
    const m = matches.get(id);
    return m && (m.subject || m.className) ? m : null;
  };
  const clash = exam ? clashOf(exam.id) : null;
  useEffect(() => setMismatchOk(false), [examId]);
  useEffect(() => {
    setRolls(null);
    if (!examId) return;
    let live = true;
    examRollOptionsAction(examId).then((r) => {
      if (!live || !r.success) return;
      setRolls(r.data);
      const current = exams?.find((e) => e.id === examId)?.omr?.rollDigits;
      setRollDigits(current ?? r.data.suggested ?? 3);
    });
    return () => {
      live = false;
    };
  }, [examId, exams]);

  const problems = omrProblems({ setCount: sets.length, setLabels: cfg.setLabels, questionCount: qCount, anyAnswer: sets.some((s) => s.answers.some(Boolean)) });
  const marks = cfg.marksPerQuestion ?? 1;
  const negative = cfg.negativeMarks ?? 0;
  const full = fullMarksOf(qCount, marks);
  const overTotal = !!exam && full > exam.totalMarks;
  // MCQ and creative together above the exam's full marks: worth a word, but not a stop
  const bothOver = !!exam && cqFull > 0 && !overTotal && full + cqFull > exam.totalMarks;
  const sheetLocked = !!exam?.omr && exam.omr.scans > 0;
  const lockedMismatch =
    sheetLocked && !!exam?.omr && (exam.omr.questionCount !== qCount || exam.omr.setCount !== sets.length || exam.omr.rollDigits !== rollDigits);
  const chosenRoll = rolls?.options.find((o) => o.digits === rollDigits);

  const q = query.trim().toLowerCase();
  // exams that look like this paper's subject and class first, ones that look different last
  const rank = (id: string) => (matches.get(id)?.agrees ? 0 : clashOf(id) ? 2 : 1);
  const filtered = (exams ?? [])
    .filter((e) => !q || `${e.name} ${e.batchName} ${e.subjectName ?? ""}`.toLowerCase().includes(q))
    .map((e, i) => ({ e, i }))
    .sort((a, b) => rank(a.e.id) - rank(b.e.id) || a.i - b.i)
    .map((x) => x.e);
  const visible = showAll || q ? filtered : filtered.slice(0, 5);

  const link = async () => {
    if (!exam || busy || problems.length || (clash && !mismatchOk)) return;
    setError(null);
    setBusy(true);
    try {
      const r = await linkQuestionSetPaperAction({
        examId: exam.id,
        title: cfg.title || "প্রশ্নপত্র",
        institution: cfg.institution,
        subject: cfg.subject,
        className: cfg.className,
        answerKeys: sets.map((s) => s.answers),
        rollDigits,
        marksPerQuestion: marks,
        negativeMarks: negative,
        // MCQ first, so the creative ones are the ones cut off past the limit
        questionIds: [...splitItems(items).mcq, ...splitItems(items).cq]
          .flatMap((it) => it.questions.map((x) => x.id))
          .filter(isBankId)
          .slice(0, 100),
        // which bank question each printed number is, set by set, for the result pages
        setQuestionIds: sets.map((s) => s.order.flatMap((o) => o.questionIds).map((id) => (isBankId(id) ? id : null))),
      });
      if (!r.success) throw new Error(r.message);
      // keep the printed paper online too, so it can be downloaded again later
      let pdf = false;
      try {
        const blob = await makePdf();
        const up = await questionSetPaperUploadAction(exam.id);
        if (up.success) {
          const res = await fetch(up.data.url, { method: "PUT", body: blob, headers: { "Content-Type": "application/pdf" } });
          if (res.ok) pdf = (await saveQuestionSetPaperKeyAction(exam.id, up.data.key)).success;
        }
      } catch (e) {
        console.error("question sets: PDF upload failed", e);
      }
      onLinked({ examId: exam.id, examName: exam.name, key: paperKey, rollDigits, pdf, regraded: r.data.regraded });
    } catch (e) {
      setError(e instanceof Error ? e.message : "যুক্ত করা যায়নি।");
    } finally {
      setBusy(false);
    }
  };

  if (linked) {
    return (
      <Card className="qs-rise space-y-5 p-5">
        <div className="flex items-start gap-3">
          <span className="qs-pop grid h-12 w-12 shrink-0 place-items-center rounded-full bg-success-soft text-success">
            <CheckCircle2 className="h-7 w-7" aria-hidden />
          </span>
          <div>
            <h3 className="text-lg font-bold text-text">{linked.examName}-এর সাথে যুক্ত হয়েছে</h3>
            <p className="mt-1 text-[15px] text-muted">
              স্ক্যান চালু।
              {linked.pdf ? " প্রশ্নপত্রের PDF অনলাইনে রাখা হয়েছে, পরে আবার নামানো যাবে।" : " PDF অনলাইনে রাখা যায়নি, বাঁ দিক থেকে নামিয়ে রাখুন।"}
              {linked.regraded > 0 && ` আগে আসা ${bn(linked.regraded)}টা স্ক্যান নতুন উত্তরে আবার মেলানো হয়েছে।`}
            </p>
          </div>
        </div>
        <ol className="space-y-3">
          {[
            ["OMR শিট প্রিন্ট করুন", `প্রশ্নপত্রের সাথে প্রতিটা ছাত্রকে এই পরীক্ষার OMR শিট দিন।`],
            ["পরীক্ষা নিন", `ছাত্র শিটে রোল (${bn(linked.rollDigits)} ডিজিট), সেট কোড আর উত্তর ভরাট করবে।`],
            ["অ্যাপে স্ক্যান করুন", "নম্বর রোল মিলিয়ে ছাত্রের রেজাল্টে চলে যাবে।"],
            ...(cqFull > 0 ? [["সৃজনশীলের নম্বর", "খাতা দেখে নম্বর দিন, পরীক্ষার OMR পাতায় “CQ খাতার স্ট্রিপ” বা স্টিকার স্ক্যান করুন।"]] : []),
          ].map(([t, d], i) => (
            <li key={t} className="flex gap-3">
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-primary-soft text-[15px] font-bold text-primary">{bn(i + 1)}</span>
              <span>
                <span className="block text-base font-semibold text-text">{t}</span>
                <span className="block text-sm text-muted">{d}</span>
              </span>
            </li>
          ))}
        </ol>
        <div className="grid gap-2">
          <Link
            href={`/portal/exam-studio/exams/${linked.examId}/omr/sheet`}
            target="_blank"
            className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-primary px-4 text-base font-semibold text-on-primary hover:bg-primary-dark sm:min-h-10"
          >
            <Printer className="h-4 w-4" aria-hidden /> OMR শিট প্রিন্ট
          </Link>
          <Link
            href={`/portal/exam-studio/exams/${linked.examId}/omr`}
            className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-line-strong bg-card px-4 text-base font-semibold text-text hover:bg-sunken sm:min-h-10"
          >
            <ScanLine className="h-4 w-4" aria-hidden /> স্ক্যান ও উত্তর ঠিক করা
          </Link>
          <Btn icon={ClipboardList} onClick={() => onOpenExam(linked.examId)}>
            ছাত্রদের রেজাল্ট
          </Btn>
        </div>
      </Card>
    );
  }

  return (
    <Card className="space-y-4 p-5">
      <div>
        <h3 className="text-lg font-bold text-text">পরীক্ষায় যুক্ত করুন</h3>
        <p className="mt-1 text-[15px] text-muted">সেটগুলোর উত্তরমালা পরীক্ষার OMR উত্তর হিসেবে বসবে। ছাত্ররা OMR শিটে ভরাট করবে, অ্যাপ স্ক্যান করলে নম্বর রোল ধরে ছাত্রের রেজাল্টে যাবে।</p>
      </div>
      {stale && (
        <Notice tone="warning" icon={AlertTriangle}>
          যুক্ত করার পরে কাগজ বদলেছে। নতুন সেটগুলো আবার যুক্ত করুন, নইলে স্ক্যানের উত্তর মিলবে না।
        </Notice>
      )}

      {problems.length > 0 ? (
        <div className="space-y-2">
          {problems.map((x) => (
            <Notice key={x.code} tone="warning" icon={AlertTriangle}>
              {x.message}
            </Notice>
          ))}
          <Btn variant="ghost" icon={ArrowLeft} onClick={onBack}>
            কাগজ সাজানোতে ঠিক করুন
          </Btn>
        </div>
      ) : loadError ? (
        <Notice tone="danger" icon={AlertTriangle} action={<Btn onClick={load}>আবার চেষ্টা করুন</Btn>}>
          {loadError}
        </Notice>
      ) : !exams ? (
        <div className="space-y-2">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-16 w-full" />
          ))}
        </div>
      ) : exams.length === 0 ? (
        <p className="text-[15px] text-muted">
          কোনো পরীক্ষা নেই। আগে{" "}
          <Link href="/portal/exam-studio/exams" className="font-semibold text-primary underline">
            পরীক্ষার পাতায়
          </Link>{" "}
          ব্যাচের জন্য একটা পরীক্ষা বানান।
        </p>
      ) : (
        <>
          {exams.length > 5 && (
            <label className="relative block">
              <span className="sr-only">পরীক্ষা খুঁজুন</span>
              <Search className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-muted" aria-hidden />
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="পরীক্ষা বা ব্যাচের নামে খুঁজুন" className={cx(inputCls, "pl-10")} />
            </label>
          )}
          <div role="radiogroup" aria-label="কোন পরীক্ষা" className="space-y-2">
            {visible.map((e) => {
              const on = e.id === examId;
              return (
                <button
                  key={e.id}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => setExamId(e.id)}
                  className={cx(
                    "flex w-full items-start gap-3 rounded-2xl border-2 p-3 text-left transition-colors duration-150",
                    on ? "border-primary bg-primary-tint" : "border-line hover:border-line-strong"
                  )}
                >
                  <span aria-hidden className={cx("mt-1 grid h-5 w-5 shrink-0 place-items-center rounded-full border-2", on ? "border-primary" : "border-line-strong")}>
                    {on && <span className="h-2.5 w-2.5 rounded-full bg-primary" />}
                  </span>
                  <span className="min-w-0">
                    <span className="block text-base font-semibold text-text">{e.name}</span>
                    <span className="block text-sm text-muted">
                      {[e.batchName, e.subjectName, e.examDate, `পূর্ণমান ${bn(e.totalMarks)}`, on && rolls ? `${bn(rolls.students)} জন ছাত্র` : null].filter(Boolean).join(" · ")}
                    </span>
                    {clashOf(e.id) && (
                      <span className="mt-1 flex items-center gap-1 text-sm font-medium text-danger-ink">
                        <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden /> {clashText(clashOf(e.id)!)}
                      </span>
                    )}
                    {e.hasPaper && <span className="mt-1 block text-sm font-medium text-warning-ink">আগের প্রশ্নপত্র আছে, বদলে যাবে</span>}
                  </span>
                </button>
              );
            })}
            {visible.length === 0 && <p className="py-4 text-center text-[15px] text-muted">এই নামে কোনো পরীক্ষা নেই।</p>}
            {!showAll && !q && filtered.length > 5 && (
              <Btn variant="ghost" className="w-full" onClick={() => setShowAll(true)}>
                আরও {bn(filtered.length - 5)}টা পরীক্ষা দেখাও
              </Btn>
            )}
          </div>

          {exam && (
            <div className="space-y-4 border-t border-line pt-4">
              {clash && (
                <Notice tone="danger" icon={AlertTriangle}>
                  <span className="block font-semibold">ঠিক পরীক্ষা তো? {clashText(clash)}</span>
                  <span className="mt-1 block">ভুল পরীক্ষায় যুক্ত করলে ছাত্রদের নম্বর অন্য পরীক্ষার উত্তরে মিলবে। অন্য পরীক্ষা বাছুন, অথবা নিশ্চিত হলে নিচে টিক দিন।</span>
                  <Check checked={mismatchOk} onChange={setMismatchOk}>
                    জেনেশুনে এই পরীক্ষাতেই যুক্ত করব
                  </Check>
                </Notice>
              )}
              <div className="space-y-2">
                <p className="text-sm font-semibold text-muted">রোল কয় ডিজিট</p>
                <Segmented
                  label="রোল কয় ডিজিট"
                  value={rollDigits}
                  disabled={sheetLocked}
                  onChange={setRollDigits}
                  options={ROLL_DIGIT_OPTIONS.map((d) => ({ value: d, label: bn(d) }))}
                />
                {chosenRoll && chosenRoll.clashes > 0 ? (
                  <p className="text-sm font-medium text-warning-ink">
                    {bn(rollDigits)} ডিজিটে {bn(chosenRoll.clashes)}টা রোল একাধিক ছাত্রের সাথে মিলে যায়; ওদের স্ক্যান কারো রেজাল্টে যাবে না।
                    {rolls?.suggested && rolls.suggested !== rollDigits ? ` ${bn(rolls.suggested)} ডিজিট বেছে নিন।` : ""}
                  </p>
                ) : chosenRoll ? (
                  <p className="text-sm text-muted">ছাত্র আইডির শেষ {bn(rollDigits)} ডিজিট · সব রোল আলাদা ✓</p>
                ) : null}
                {chosenRoll && chosenRoll.noRoll > 0 && (
                  <p className="text-sm font-medium text-warning-ink">{bn(chosenRoll.noRoll)} জন ছাত্রের আইডিতে যথেষ্ট সংখ্যা নেই, ওদের রোল হবে না।</p>
                )}
              </div>
              <div className="rounded-xl bg-sunken px-4 py-3">
                <p className="text-[15px] text-text">
                  প্রতি প্রশ্নে {bnNum(marks)} নম্বর · {negative ? `ভুলে ${bnNum(negative)} কাটা` : "ভুলে কাটা নেই"}
                </p>
                {overTotal ? (
                  <p className="mt-1 text-sm font-semibold text-danger-ink">
                    মোট {bnNum(full)}, পরীক্ষার পূর্ণমান {bn(exam.totalMarks)}-এর বেশি। প্রতি প্রশ্নের নম্বর কমান বা পরীক্ষার পূর্ণমান বাড়ান।
                  </p>
                ) : full === exam.totalMarks ? (
                  <p className="mt-1 text-sm font-semibold text-success-ink">মোট {bnNum(full)} · পরীক্ষার পূর্ণমানের সাথে মিলেছে ✓</p>
                ) : (
                  <p className="mt-1 text-sm text-muted">
                    মোট {bnNum(full)} · পরীক্ষার পূর্ণমান {bn(exam.totalMarks)}
                  </p>
                )}
                {cqFull > 0 && (
                  <p className={cx("mt-1 text-sm", bothOver ? "font-semibold text-warning-ink" : "text-muted")}>
                    সৃজনশীল আলাদা {bnNum(cqFull)} · একসাথে {bnNum(full + cqFull)}
                    {bothOver ? `, পরীক্ষার পূর্ণমান ${bn(exam.totalMarks)}-এর বেশি। সৃজনশীলের নম্বরও এই পরীক্ষায় যোগ হলে পূর্ণমান বাড়িয়ে নিন।` : ""}
                  </p>
                )}
                <button type="button" onClick={onBack} className="mt-1 min-h-12 text-sm font-semibold text-primary hover:underline sm:min-h-0">
                  নম্বর বদলাতে আগের ধাপে যান
                </button>
              </div>
              {lockedMismatch && (
                <Notice tone="danger" icon={AlertTriangle}>
                  এই পরীক্ষার স্ক্যান আগেই এসে গেছে, তাই প্রশ্নসংখ্যা, সেট আর রোলের ডিজিট বদলানো যাবে না (এখন {bn(exam.omr!.questionCount)} প্রশ্ন, {bn(exam.omr!.setCount)} সেট, {bn(exam.omr!.rollDigits)} ডিজিট রোল)।
                </Notice>
              )}
            </div>
          )}

          {error && (
            <Notice tone="danger" icon={AlertTriangle}>
              {error}
            </Notice>
          )}
          <Btn variant="primary" className="w-full" busy={busy} disabled={!exam || overTotal || lockedMismatch || (!!clash && !mismatchOk)} onClick={link}>
            {busy ? "যুক্ত করছি…" : "যুক্ত করুন ও স্ক্যান চালু করুন"}
          </Btn>
        </>
      )}
    </Card>
  );
}

function clashText(m: ExamMatch): string {
  const parts: string[] = [];
  if (m.subject) parts.push(`প্রশ্নপত্র ${m.subject.paper}-এর, পরীক্ষাটা ${m.subject.exam}-এর মনে হচ্ছে`);
  if (m.className) parts.push(`প্রশ্নপত্র ${m.className.paper}-এর, পরীক্ষার ব্যাচ ${m.className.exam}-এর মনে হচ্ছে`);
  return `${parts.join("; ")}।`;
}
