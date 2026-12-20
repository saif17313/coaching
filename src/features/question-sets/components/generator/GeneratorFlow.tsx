"use client";
/**
 * The question set generator in three steps: pick questions, arrange the paper (with a live
 * preview of every set), then print and join it to an exam so the OMR app can grade it.
 * The choice of questions and the settings are kept in this browser as a draft.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { getQuestionsByIdsAction, recentQuestionUseAction, updateQuestionAction } from "@/app/actions/question-bank";
import type { RecentUse } from "@/lib/question-bank/service";
import { ANSWER_LETTERS, type Difficulty, type Taxonomy } from "@/lib/question-bank/model";
import {
  DRAFT_KEY,
  TITLE_KINDS,
  bn,
  defaultConfig,
  isBankId,
  layoutKey,
  minutesText,
  parseMinutes,
  readDraft,
  titleFor,
  titleKindOf,
  withDerived,
  type GeneratorDraft,
  type Step,
} from "@/lib/question-sets/generator";
import { countQuestions, splitItems } from "@/lib/question-sets/cq";
import { cardsToItems } from "../../lib/cloud";
import { buildAnswerKeyPage, buildCqPages, buildSetAt, ensureFont, setCodes } from "../../lib/layout";
import type { Answer, BankItem, ExamConfig, GeneratedSet } from "../../lib/types";
import { Stepper } from "./Stepper";
import { PickStep } from "./PickStep";
import { ArrangeStep } from "./ArrangeStep";
import { FinishStep, type LinkedPaper } from "./FinishStep";
import { MissingAnswersSheet } from "./MissingAnswersSheet";
import { ConfirmDialog } from "../ui";

export interface QMeta {
  chapterId: string | null;
  chapter: string;
  difficulty: Difficulty | null;
}
export type RecentMap = Record<string, RecentUse>;

export type BuildState =
  | { status: "idle" }
  /** `code` is the set being made, or "সৃজনশীল" for the creative section */
  | { status: "building"; at: number; total: number; code: string }
  | { status: "ready" }
  | { status: "error"; code: string; message: string };

interface Props {
  taxonomy: Taxonomy | null;
  /** questions handed over from the bank or an upload: the flow opens at step 2 with them */
  incoming: { items: BankItem[]; nonce: number } | null;
  onOpenBank: () => void;
  onOpenExam: (examId: string) => void;
}

const STEP_LABEL: Record<Step, string> = { pick: "প্রশ্ন বাছাই", arrange: "কাগজ সাজানো", finish: "প্রিন্ট ও যুক্ত করা" };
const STEP_NO: Record<Step, string> = { pick: "১", arrange: "২", finish: "৩" };
const questionsOf = (items: BankItem[]) => items.flatMap((it) => it.questions);
const newSeed = () => Math.floor(Math.random() * 1e9);
/** The dashboard scrolls inside its main column, not the window. */
export const scrollToTop = () => {
  const main = document.querySelector("main");
  if (main && main.scrollHeight > main.clientHeight) main.scrollTo({ top: 0, behavior: "smooth" });
  else window.scrollTo({ top: 0, behavior: "smooth" });
};

/** The class, subject and chapters to print, from the chosen questions. */
function paperNames(items: BankItem[], qmeta: Record<string, QMeta>) {
  const first = items[0];
  const chapters = questionsOf(items).map((q, i) => qmeta[q.id]?.chapter || items.find((it) => it.questions[0]?.id === q.id)?.chapter || (i === 0 ? first?.chapter : "") || "");
  return { subject: first?.subject ?? "", className: first?.className ?? "", chapters: chapters.filter(Boolean) };
}

export function GeneratorFlow({ taxonomy, incoming, onOpenBank, onOpenExam }: Props) {
  const router = useRouter();
  const [step, setStep] = useState<Step>("pick");
  const [items, setItems] = useState<BankItem[]>([]);
  const [qmeta, setQmeta] = useState<Record<string, QMeta>>({});
  const [cfg, setCfg] = useState<ExamConfig | null>(null);
  const [autoInstruction, setAutoInstruction] = useState(true);
  const [sets, setSets] = useState<GeneratedSet[] | null>(null);
  const [keyPage, setKeyPage] = useState<string | null>(null);
  /** the creative section's pages (the same in every set), when the paper has creative questions */
  const [cqPages, setCqPages] = useState<string[] | null>(null);
  const [build, setBuild] = useState<BuildState>({ status: "idle" });
  const [linked, setLinked] = useState<LinkedPaper | null>(null);
  const [recent, setRecent] = useState<RecentMap>({});
  const [restored, setRestored] = useState(false);
  const [answersOpen, setAnswersOpen] = useState(false);
  const [leaveTo, setLeaveTo] = useState<string | null>(null);

  const split = useMemo(() => splitItems(items), [items]);
  /** MCQ count: the sets, answer keys, OMR and marks per question follow these */
  const qCount = useMemo(() => countQuestions(split.mcq), [split]);
  const cqCount = useMemo(() => countQuestions(split.cq), [split]);
  const derived = useMemo(() => (cfg ? withDerived(cfg, qCount, autoInstruction, cqCount) : null), [cfg, qCount, autoInstruction, cqCount]);
  /** what the built sets depend on: the settings, the questions and their answers */
  const key = useMemo(
    () => (derived ? layoutKey(derived, questionsOf(items).map((q) => `${q.id}:${q.answer}`)) : ""),
    [derived, items]
  );
  const builtKey = useRef<string>("");

  useEffect(() => {
    let live = true;
    recentQuestionUseAction().then((r) => live && r.success && setRecent(r.data.recent));
    return () => {
      live = false;
    };
  }, []);

  // the draft from the last visit, unless questions were just handed over
  useEffect(() => {
    if (incoming || restored) return;
    setRestored(true);
    const d = readDraft(typeof window === "undefined" ? null : window.localStorage.getItem(DRAFT_KEY), Date.now());
    if (!d?.questionIds.length) return;
    void getQuestionsByIdsAction(d.questionIds).then((r) => {
      if (!r.success || !r.data.cards.length) return;
      const { items: back } = cardsToItems(r.data.cards, taxonomy, { cq: true });
      const meta: Record<string, QMeta> = {};
      for (const c of r.data.cards)
        for (const q of c.questions) {
          const ch = taxonomy?.chapters.find((x) => x.id === q.chapterId);
          meta[q.id] = { chapterId: q.chapterId, chapter: ch?.name ?? "", difficulty: q.difficulty };
        }
      setItems((cur) => (cur.length ? cur : back));
      setQmeta((cur) => (Object.keys(cur).length ? cur : meta));
      if (d.cfg) {
        const restoredCfg = d.cfg;
        cfgFor.current = { sig: questionsOf(back).map((q) => q.id).join(), count: countQuestions(splitItems(back).mcq) };
        setCfg((cur) => cur ?? restoredCfg);
      }
      setAutoInstruction(d.autoInstruction);
      toast(`আগের বাছাই করা ${bn(back.reduce((s, it) => s + it.questions.length, 0))}টা প্রশ্ন ফিরিয়ে আনা হয়েছে।`);
    });
  }, [incoming, restored, taxonomy]);

  // questions handed over from the bank or an upload open straight at step 2
  const lastNonce = useRef<number | null>(null);
  useEffect(() => {
    if (!incoming || incoming.nonce === lastNonce.current) return;
    lastNonce.current = incoming.nonce;
    setRestored(true);
    setItems(incoming.items);
    setQmeta({});
    setCfg(null);
    setLinked(null);
    setCqPages(null);
    setStep(incoming.items.length ? "arrange" : "pick");
    scrollToTop();
  }, [incoming]);

  // fresh settings for a fresh choice of questions. When the choice changes, settings the teacher
  // made stay; the name, class, subject and time follow the questions while they were not typed over.
  const cfgFor = useRef<{ sig: string; count: number } | null>(null);
  useEffect(() => {
    if (step === "pick" || !items.length) return;
    const sig = questionsOf(items)
      .map((q) => q.id)
      .join();
    if (cfgFor.current?.sig === sig && cfg) return;
    const names = paperNames(items, qmeta);
    const before = cfgFor.current;
    cfgFor.current = { sig, count: qCount };
    setCfg((c) => {
      if (!c) return defaultConfig({ questionCount: qCount, ...names, seed: newSeed() });
      const kind = TITLE_KINDS.find((k) => k.id === titleKindOf(c.title));
      const timeWasCount = !before || parseMinutes(c.duration) === before.count;
      return {
        ...c,
        title: kind ? titleFor(kind.name, names.chapters) : c.title,
        subject: names.subject || c.subject,
        className: names.className || c.className,
        duration: timeWasCount ? minutesText(Math.max(5, qCount)) : c.duration,
      };
    });
  }, [step, cfg, items, qmeta, qCount]);

  // keep the draft
  useEffect(() => {
    if (!restored) return;
    const ids = questionsOf(items)
      .map((q) => q.id)
      .filter(isBankId);
    const d: GeneratorDraft = { v: 1, questionIds: ids, cfg, autoInstruction, savedAt: Date.now() };
    try {
      if (ids.length) window.localStorage.setItem(DRAFT_KEY, JSON.stringify(d));
      else window.localStorage.removeItem(DRAFT_KEY);
    } catch {
      /* private mode or full storage: the draft is a convenience only */
    }
  }, [items, cfg, autoInstruction, restored]);

  // the live preview: every change waits half a second, then all sets are made again
  const token = useRef(0);
  const runBuild = useCallback(async (c: ExamConfig, list: BankItem[], k: string) => {
    const my = ++token.current;
    // MCQ sets from the MCQ questions alone (so their keys and the OMR sheet are as before),
    // then the creative section once: it is the same in every set
    const { mcq, cq } = splitItems(list);
    const codes = mcq.length ? setCodes(c) : [];
    const steps = codes.length + (cq.length ? 1 : 0);
    const out: GeneratedSet[] = [];
    await ensureFont();
    for (let i = 0; i < codes.length; i++) {
      if (token.current !== my) return;
      setBuild({ status: "building", at: i + 1, total: steps, code: codes[i] });
      await new Promise((r) => setTimeout(r, 16));
      try {
        out.push(await buildSetAt(mcq, c, i));
      } catch (e) {
        console.error("question sets: set failed", e);
        if (token.current === my) setBuild({ status: "error", code: codes[i], message: e instanceof Error ? e.message : "" });
        return;
      }
    }
    let cqOut: string[] | null = null;
    if (cq.length) {
      if (token.current !== my) return;
      setBuild({ status: "building", at: steps, total: steps, code: "সৃজনশীল" });
      await new Promise((r) => setTimeout(r, 16));
      try {
        cqOut = await buildCqPages(cq, c);
      } catch (e) {
        console.error("question sets: creative section failed", e);
        if (token.current === my) setBuild({ status: "error", code: "সৃজনশীল", message: e instanceof Error ? e.message : "" });
        return;
      }
    }
    if (token.current !== my) return;
    let kp: string | null = null;
    if (out.length) {
      try {
        kp = await buildAnswerKeyPage(out, c);
      } catch (e) {
        console.error("question sets: answer key failed", e);
        if (token.current === my) setBuild({ status: "error", code: "উত্তরমালা", message: "" });
        return;
      }
    }
    if (token.current !== my) return;
    builtKey.current = k;
    setSets(out);
    setKeyPage(kp);
    setCqPages(cqOut);
    setBuild({ status: "ready" });
  }, []);

  useEffect(() => {
    if (step === "pick" || !derived || !items.length || key === builtKey.current) return;
    const t = setTimeout(() => void runBuild(derived, items, key), builtKey.current ? 500 : 0);
    return () => clearTimeout(t);
  }, [step, derived, items, key, runBuild]);
  const retry = () => derived && void runBuild(derived, items, key);

  // a linked paper that no longer matches what is on screen must be joined again
  const linkStale = !!linked && linked.key !== key;

  // leaving with sets that were made but not joined to an exam asks first
  // (a paper of creative questions only is printed, not joined: nothing to lose there)
  const unsaved = !!sets && build.status !== "idle" && (!linked || linkStale) && qCount > 0;
  useEffect(() => {
    if (!unsaved) return;
    const before = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    const click = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as HTMLElement | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || a.target === "_blank" || a.hasAttribute("download")) return;
      const url = new URL(a.href, window.location.href);
      if (url.origin !== window.location.origin) return;
      if (url.pathname === window.location.pathname && url.search === window.location.search) return;
      e.preventDefault();
      e.stopPropagation();
      setLeaveTo(url.pathname + url.search + url.hash);
    };
    window.addEventListener("beforeunload", before);
    document.addEventListener("click", click, true);
    return () => {
      window.removeEventListener("beforeunload", before);
      document.removeEventListener("click", click, true);
    };
  }, [unsaved]);

  const goStep = (s: Step) => {
    setStep(s);
    scrollToTop();
  };

  const setAnswers = async (answers: Record<string, Answer>) => {
    const ids = Object.keys(answers).filter((id) => answers[id]);
    if (!ids.length) return setAnswersOpen(false);
    const bankIds = ids.filter(isBankId);
    const failed: string[] = [];
    await Promise.all(
      bankIds.map(async (id) => {
        const r = await updateQuestionAction(id, { answer: (ANSWER_LETTERS as readonly string[]).indexOf(answers[id]) });
        if (!r.success) failed.push(id);
      })
    );
    setItems((list) =>
      list.map((it) =>
        it.questions.some((q) => answers[q.id] && !failed.includes(q.id))
          ? { ...it, questions: it.questions.map((q) => (answers[q.id] && !failed.includes(q.id) ? { ...q, answer: answers[q.id] } : q)) }
          : it
      )
    );
    setAnswersOpen(false);
    const saved = bankIds.length - failed.length;
    if (failed.length) toast.error(`${bn(failed.length)}টা উত্তর সেভ হয়নি। আবার চেষ্টা করুন।`);
    else if (saved) toast.success(`${bn(saved)}টা উত্তর ব্যাংকে সেভ হয়েছে`);
    else toast.success(`${bn(ids.length)}টা উত্তর এই কাগজে বসেছে`);
  };

  const unanswered = useMemo(() => questionsOf(split.mcq).filter((q) => !q.answer).length, [split]);
  const done: Partial<Record<Step, string>> = {
    pick: items.length ? `${bn(qCount + cqCount)}টা` : undefined,
    arrange: sets && build.status === "ready" ? (sets.length ? `${bn(sets.length)} সেট` : "সৃজনশীল") : undefined,
  };

  return (
    <div className="space-y-5 font-bengali">
      <header className="space-y-3">
        <nav aria-label="কোথায় আছেন" className="text-[15px] text-muted">
          <button type="button" onClick={onOpenBank} className="min-h-12 font-medium text-primary hover:underline sm:min-h-0">
            প্রশ্ন ব্যাংক
          </button>
          <span aria-hidden> › </span>
          <span>প্রশ্ন সেট জেনারেটর</span>
        </nav>
        <h1 className="text-2xl font-bold text-text sm:text-3xl">{step === "pick" ? "কোন প্রশ্নগুলো কাগজে যাবে?" : "প্রশ্ন সেট জেনারেটর"}</h1>
        <p className="text-[15px] font-semibold text-muted sm:hidden">
          {STEP_LABEL[step]} · ধাপ {STEP_NO[step]}/৩
        </p>
        <div className="hidden sm:block">
          <Stepper step={step} done={done} onGo={goStep} />
        </div>
      </header>

      {step === "pick" && (
        <PickStep
          items={items}
          qmeta={qmeta}
          taxonomy={taxonomy}
          recent={recent}
          onChange={(next, meta) => {
            setItems(next);
            setQmeta(meta);
          }}
          onNext={() => goStep("arrange")}
        />
      )}

      {step === "arrange" && (
        <ArrangeStep
          items={items}
          qCount={qCount}
          cqCount={cqCount}
          cfg={derived}
          rawCfg={cfg}
          setCfg={setCfg}
          autoInstruction={autoInstruction}
          setAutoInstruction={setAutoInstruction}
          chapters={paperNames(items, qmeta).chapters}
          sets={sets}
          keyPage={keyPage}
          cqPages={cqPages}
          build={build}
          onRetry={retry}
          unanswered={unanswered}
          linked={linked && !linkStale ? linked : null}
          onOpenAnswers={() => setAnswersOpen(true)}
          onPick={() => goStep("pick")}
          onNext={() => goStep("finish")}
        />
      )}

      {step === "finish" && derived && sets && (keyPage || !sets.length) && (
        <FinishStep
          cfg={derived}
          items={items}
          sets={sets}
          keyPage={keyPage}
          cqPages={cqPages}
          paperKey={key}
          linked={linked}
          stale={linkStale}
          onLinked={(l) => {
            setLinked(l);
            try {
              window.localStorage.removeItem(DRAFT_KEY);
            } catch {
              /* ignore */
            }
          }}
          onBack={() => goStep("arrange")}
          onOpenExam={onOpenExam}
        />
      )}

      <MissingAnswersSheet open={answersOpen} items={split.mcq} sets={sets} onClose={() => setAnswersOpen(false)} onSave={setAnswers} />

      <ConfirmDialog
        open={!!leaveTo}
        title="বানানো সেটগুলো রেখে যাবেন?"
        cancel="থাকি"
        confirm="ছেড়ে যাই"
        onCancel={() => setLeaveTo(null)}
        onConfirm={() => {
          const to = leaveTo;
          setLeaveTo(null);
          builtKey.current = "";
          setSets(null);
          setCqPages(null);
          setBuild({ status: "idle" });
          if (to) router.push(to);
        }}
      >
        সেটগুলো এখনো কোনো পরীক্ষার সাথে যুক্ত হয়নি, তাই চলে গেলে আবার বানাতে হবে। বাছাই করা প্রশ্ন আর সেটিং খসড়া হিসেবে থেকে যাবে।
      </ConfirmDialog>
    </div>
  );
}
