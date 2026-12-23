"use client";
import React, { useEffect, useState } from "react";
import toast from "react-hot-toast";
import { Check, ClipboardList, FileUp, Library, Loader2, Send, Shuffle } from "lucide-react";
import { Notice, Tabs, cx } from "./ui";
import { EMPTY_META, ExtractView, type ExtractMeta } from "./ExtractView";
import { AnswerView } from "./AnswerView";
import { BankView } from "./BankView";
import { GeneratorFlow, scrollToTop } from "./generator/GeneratorFlow";
import { ExamsView } from "./ExamsView";
import { PracticeView } from "./PracticeView";
import { buildDraft, type Draft } from "../lib/items";
import { placementNames, saveItemsToBank } from "../lib/cloud";
import { useTaxonomy } from "./bank/useTaxonomy";
import { toBn } from "../lib/layout";
import type { BankItem, PageDoc } from "../lib/types";

export type Tab = "extract" | "answer" | "bank" | "generate" | "exams" | "practice";

const TABS: Tab[] = ["extract", "answer", "bank", "generate", "exams", "practice"];
/** what the tab row shows: the upload tab covers both its steps (cutting, then answers) */
type View = "bank" | "upload" | "generate" | "exams" | "practice";
const viewOf = (t: Tab): View => (t === "extract" || t === "answer" ? "upload" : t);

const isTab = (t: string): t is Tab => (TABS as string[]).includes(t);

export function QuestionSetStudio({ initialTab = "bank" }: { initialTab?: Tab }) {
  const [tab, setTabState] = useState<Tab>(isTab(initialTab) && initialTab !== "answer" ? initialTab : "bank");
  // keep ?tab= in the address, so the sidebar shows the right page and a reload opens the same tab
  const setTab = (t: Tab) => {
    setTabState(t);
    const url = new URL(window.location.href);
    if (url.searchParams.get("tab") !== t) {
      url.searchParams.set("tab", t);
      window.history.replaceState(window.history.state, "", url.pathname + url.search);
    }
  };
  const [pages, setPages] = useState<PageDoc[]>([]);
  const [meta, setMeta] = useState<ExtractMeta>(EMPTY_META);
  const { taxonomy, reload: reloadTaxonomy } = useTaxonomy();
  // the sidebar's "Question Bank" link opens the same page with ?tab=bank
  useEffect(() => {
    if (isTab(initialTab) && initialTab !== "answer") setTabState(initialTab);
  }, [initialTab]);
  const [draft, setDraft] = useState<Draft | null>(null);
  // questions sent to the generator from the bank or a fresh upload; nonce makes a repeat send count
  const [incoming, setIncoming] = useState<{ items: BankItem[]; nonce: number } | null>(null);
  // questions sent from the bank to become a practice PDF for students
  const [practiceIn, setPracticeIn] = useState<{ items: BankItem[]; nonce: number } | null>(null);
  const [bankKey, setBankKey] = useState(0);
  const [examId, setExamId] = useState<string | null>(null);

  const [cropping, setCropping] = useState(false);
  const crop = async () => {
    setCropping(true);
    await new Promise((r) => setTimeout(r, 30));
    const d = await buildDraft(pages, { ...placementNames(taxonomy, meta.placement), source: meta.source || "প্রশ্নপত্র" }, { cq: meta.qtype === "CQ" }).finally(() => setCropping(false));
    // keep answers already given for the same question numbers when re-cropping
    if (draft) {
      const prev = draft.items.flatMap((it) => it.questions);
      d.items.forEach((it) => it.questions.forEach((q) => (q.answer = prev.find((p) => p.sourceNo === q.sourceNo)?.answer || "")));
    }
    setDraft(d);
    setTab("answer");
    scrollToTop();
  };

  const save = async (items: BankItem[], thenGenerate: boolean) => {
    const { classId, subjectId, chapterId, topicId, subtopicId } = meta.placement;
    if (!classId || !subjectId) {
      toast.error("কোন শ্রেণি আর বিষয়ে রাখবেন, সেটা প্রথম ধাপে বাছাই করুন।");
      return;
    }
    const toastId = toast.loading("সেভ শুরু করছি...");
    try {
      const res = await saveItemsToBank(
        items,
        {
          sourceName: meta.source || "প্রশ্নপত্র",
          origin: "UPLOAD",
          pageCount: pages.length || null,
          qtype: meta.qtype,
          placement: { classId, subjectId, chapterId, topicId, subtopicId: subtopicId ?? null },
          labels: { difficulty: meta.difficulty, tags: meta.tags },
        },
        (text) => toast.loading(text, { id: toastId })
      );
      const drafts = res.questionCount - res.readyCount;
      toast.success(
        `${toBn(res.questionCount)}টা ${meta.qtype === "CQ" ? "সৃজনশীল " : ""}প্রশ্ন ব্যাংকে উঠেছে।` +
          (drafts > 0 ? ` ${toBn(drafts)}টা খসড়া আছে, ${meta.qtype === "CQ" ? "অধ্যায়" : "উত্তর বা অধ্যায়"} দিলে প্রস্তুত হবে।` : ""),
        { id: toastId, duration: 6000 }
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "সেভ করা যায়নি। আবার চেষ্টা করুন।", { id: toastId });
      return;
    }
    setBankKey((k) => k + 1);
    void reloadTaxonomy();
    // a fresh upload can start now; the place in the bank and the labels stay for the next paper
    setPages([]);
    setDraft(null);
    setMeta((m) => ({ ...m, source: "" }));
    if (thenGenerate) {
      setIncoming({ items, nonce: Date.now() });
      setTab("generate");
    } else setTab("bank");
    scrollToTop();
  };

  const total = taxonomy ? taxonomy.classes.reduce((n, c) => n + c.questionCount, 0) : null;
  const view = viewOf(tab);

  return (
    <div className="space-y-6 font-bengali">
      {/* the generator has its own header and steps, so it opens on its own from the sidebar */}
      {view !== "generate" && (
        <header className="space-y-4">
          <div className="space-y-1">
            <h1 className="text-2xl font-bold text-text sm:text-3xl">প্রশ্ন ব্যাংক</h1>
            <p className="max-w-2xl text-[15px] leading-relaxed text-muted">
              {total !== null ? `মোট ${toBn(total)}টা প্রশ্ন। ` : ""}প্রশ্নপত্র আপলোড করে কাটুন আর উত্তর দিন, শ্রেণি-বিষয়-অধ্যায় ধরে সাজান, তারপর সেট বানিয়ে প্রিন্ট করুন।
            </p>
          </div>
          <Tabs<View>
            label="প্রশ্ন ব্যাংকের পাতা"
            value={view}
            tabs={[
              { id: "bank", label: "প্রশ্ন ব্যাংক", icon: Library, badge: total !== null ? toBn(total) : undefined },
              { id: "upload", label: "প্রশ্নপত্র আপলোড", icon: FileUp, badge: draft ? "উত্তর বাকি" : pages.length ? `${toBn(pages.length)} পেজ` : undefined },
              { id: "generate", label: "সেট জেনারেটর", icon: Shuffle },
              { id: "exams", label: "পরীক্ষা ও রেজাল্ট", icon: ClipboardList },
              { id: "practice", label: "ছাত্রদের প্র্যাকটিস", icon: Send },
            ]}
            onChange={(v) => {
              if (v === "upload") setTab(draft ? "answer" : "extract");
              else {
                setTab(v);
                if (v === "exams") setExamId(null);
              }
              if (v === "generate") scrollToTop();
            }}
          />
          {view === "upload" && <UploadSteps at={tab === "answer" ? 1 : 0} canAnswer={!!draft} cq={meta.qtype === "CQ"} onGo={(i) => setTab(i ? "answer" : "extract")} />}
        </header>
      )}
      {cropping && (
        <Notice tone="info">
          <span aria-live="polite" className="flex items-center gap-2">
            <Loader2 className="h-5 w-5 shrink-0 animate-spin motion-reduce:animate-none" aria-hidden /> {meta.qtype === "CQ" ? "সৃজনশীল প্রশ্নগুলো কাটছি..." : "প্রশ্নগুলো কাটছি আর প্রতিটার ক-খ-গ-ঘ খুঁজছি..."}
          </span>
        </Notice>
      )}
      {tab === "extract" && <ExtractView pages={pages} setPages={setPages} meta={meta} setMeta={setMeta} taxonomy={taxonomy} reloadTaxonomy={reloadTaxonomy} onCrop={crop} />}
      {tab === "answer" && draft && <AnswerView draft={draft} setDraft={setDraft} cq={meta.qtype === "CQ"} onBack={() => setTab("extract")} onSave={save} />}
      {tab === "bank" && (
        <BankView
          refreshKey={bankKey}
          taxonomy={taxonomy}
          reloadTaxonomy={reloadTaxonomy}
          onUpload={() => setTab("extract")}
          onUse={(items) => {
            setIncoming({ items, nonce: Date.now() });
            setTab("generate");
            scrollToTop();
          }}
          onPractice={(items) => {
            setPracticeIn({ items, nonce: Date.now() });
            setTab("practice");
            scrollToTop();
          }}
        />
      )}
      {/* hidden, not unmounted, so a PDF being made keeps going while the teacher looks at the bank */}
      <div hidden={tab !== "practice"}>
        <PracticeView taxonomy={taxonomy} incoming={practiceIn} onOpenBank={() => setTab("bank")} />
      </div>
      {/* hidden, not unmounted, on other tabs, so going to the bank or an exam keeps the sets */}
      <div hidden={tab !== "generate"}>
        <GeneratorFlow
          taxonomy={taxonomy}
          incoming={incoming}
          onOpenBank={() => setTab("bank")}
          onOpenExam={(id) => {
            setExamId(id);
            setTab("exams");
            scrollToTop();
          }}
        />
      </div>
      {tab === "exams" && <ExamsView openId={examId} setOpenId={setExamId} onMake={() => setTab("generate")} />}
    </div>
  );
}

/** The two steps of an upload: mark the boxes, then give the answers (a creative question has none: look it over). */
function UploadSteps({ at, canAnswer, cq, onGo }: { at: number; canAnswer: boolean; cq: boolean; onGo: (i: number) => void }) {
  const steps = ["প্রশ্ন কাটা", cq ? "দেখে নেওয়া" : "উত্তর দেওয়া"];
  return (
    <ol className="flex flex-wrap items-center gap-2" aria-label="আপলোডের ধাপ">
      {steps.map((label, i) => {
        const state = i < at ? "done" : i === at ? "current" : "next";
        const can = state === "done" || (state === "next" && canAnswer);
        return (
          <li key={label} className="flex items-center gap-2">
            <button
              type="button"
              disabled={!can && state !== "current"}
              aria-current={state === "current" ? "step" : undefined}
              onClick={() => can && onGo(i)}
              className={cx(
                "inline-flex min-h-12 items-center gap-2 rounded-full px-4 text-[15px] font-semibold transition-colors duration-150 ease-out sm:min-h-10",
                state === "done" && "bg-success-soft text-success-ink hover:opacity-85",
                state === "current" && "bg-primary text-on-primary",
                state === "next" && "border border-line-strong bg-card text-muted enabled:hover:bg-sunken disabled:cursor-default"
              )}
            >
              {state === "done" ? <Check className="h-4 w-4" aria-hidden /> : <span aria-hidden>{toBn(i + 1)}.</span>}
              {label}
            </button>
            {i < steps.length - 1 && <span aria-hidden className="hidden h-px w-6 bg-line-strong sm:block" />}
          </li>
        );
      })}
    </ol>
  );
}
