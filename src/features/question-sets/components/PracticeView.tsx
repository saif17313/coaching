"use client";
/**
 * Practice PDFs for students: the questions chosen in the bank become one long reading PDF (or one
 * per chapter), made here in the browser, checked on a preview, then sent to batches. Below that,
 * every PDF sent so far with how many students downloaded it.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import toast from "react-hot-toast";
import { BookOpenCheck, ClipboardCheck, Eye, FileDown, Library, RefreshCw, Send, Trash2, Users } from "lucide-react";
import { Btn, Card, Check, ConfirmDialog, EmptyState, Field, Notice, Pill, Segmented, Skeleton, cx, inputCls, textareaCls } from "./ui";
import { toBn } from "../lib/layout";
import { makePracticePdf, sortForPractice, type PracticeProgress } from "../lib/practice-pdf";
import type { BankItem } from "../lib/types";
import {
  deletePracticeSetAction,
  discardPracticeUploadAction,
  listPracticeBatchesAction,
  listPracticeSetsAction,
  practicePdfUrlAction,
  preparePracticeUploadAction,
  sendPracticeSetAction,
  listSelfExamScoresAction,
  type PracticeBatch,
  type SelfExamScoreRow,
} from "@/app/actions/practice";
import {
  ANSWER_PLACES,
  ANSWER_PLACE_HINT,
  ANSWER_PLACE_LABEL,
  HEAVY_PDF_BYTES,
  MAX_PDF_BYTES,
  MAX_PRACTICE_QUESTIONS,
  bnSize,
  type AnswerPlace,
  type PracticeSetRow,
} from "@/lib/practice/model";
import { DEFAULT_INSTITUTION } from "@/lib/question-sets/generator";
import { MAX_ATTEMPTS_LIMIT, MAX_SELF_EXAM_QUESTIONS, bnNumber, selfExamSheetConfig, selfExamUrl, type PracticeKind } from "@/lib/practice/self-exam";
import type { Taxonomy } from "@/lib/question-bank/model";

const SENDER_KEY = "practice-sender-name";

interface Part {
  title: string;
  chapters: string[];
  items: BankItem[];
}
interface Built extends Part {
  blob: Blob;
  pageCount: number;
  questionCount: number;
  previews: string[];
}

const countOf = (items: BankItem[]) => items.reduce((t, it) => t + it.questions.length, 0);
const chaptersOf = (items: BankItem[]) => Array.from(new Set(items.map((it) => it.chapter || "অন্যান্য")));
const bnDate = (iso: string) => new Date(iso).toLocaleDateString("bn-BD", {timeZone:'Asia/Dhaka', day: "numeric", month: "short", year: "numeric" });

export function PracticeView({
  taxonomy,
  incoming,
  onOpenBank,
}: {
  taxonomy: Taxonomy | null;
  incoming: { items: BankItem[]; nonce: number } | null;
  onOpenBank: () => void;
}) {
  const [items, setItems] = useState<BankItem[] | null>(null);
  const [listKey, setListKey] = useState(0);
  useEffect(() => {
    if (incoming) setItems(sortForPractice(incoming.items, taxonomy?.chapters.map((c) => c.name) ?? []));
    // the order of chapters only matters when new questions come in
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [incoming]);

  return (
    <div className="space-y-6">
      {items?.length ? (
        <Composer
          key={incoming?.nonce}
          items={items}
          onCancel={() => setItems(null)}
          onSent={() => {
            setItems(null);
            setListKey((k) => k + 1);
          }}
        />
      ) : (
        <Notice
          tone="info"
          icon={BookOpenCheck}
          action={
            <Btn variant="primary" icon={Library} onClick={onOpenBank}>
              প্রশ্ন বাছাই করতে যাও
            </Btn>
          }
        >
          প্রশ্ন ব্যাংকে প্রশ্ন বাছাই করে নিচের <b>ছাত্রদের পাঠাও</b> চাপুন। পুরো অধ্যায় নিতে অধ্যায় বেছে <b>পুরো অধ্যায়ের সব MCQ বাছাই</b> চাপুন।
          একটা PDF এ সর্বোচ্চ {toBn(MAX_PRACTICE_QUESTIONS)}টা প্রশ্ন।
        </Notice>
      )}
      <SentList refreshKey={listKey} />
    </div>
  );
}

/** Settings, the PDF and the send button for the chosen questions. */
function Composer({ items, onCancel, onSent }: { items: BankItem[]; onCancel: () => void; onSent: () => void }) {
  const chapters = useMemo(() => chaptersOf(items), [items]);
  const first = items[0];
  const total = countOf(items);
  const [title, setTitle] = useState(() => (chapters.length === 1 ? `${chapters[0]}: প্র্যাকটিস` : `${first?.subject || "প্র্যাকটিস"}: প্র্যাকটিস প্রশ্ন`));
  const [sender, setSender] = useState(() => (typeof window === "undefined" ? "" : window.localStorage.getItem(SENDER_KEY) ?? ""));
  const [note, setNote] = useState("");
  const [answers, setAnswers] = useState<AnswerPlace>("END");
  const [columns, setColumns] = useState<1 | 2 | 3>(2);
  const [split, setSplit] = useState(false);
  const [opensAt, setOpensAt] = useState("");
  const [closesAt, setClosesAt] = useState("");
  const [notify, setNotify] = useState(true);
  // self exam: questions plus an OMR sheet; the id is fixed now because the sheet's QR code holds it
  const [kind, setKind] = useState<PracticeKind>("READ");
  const [examId] = useState(() => crypto.randomUUID());
  const [marks, setMarks] = useState("1");
  const [negative, setNegative] = useState("0");
  const [minutes, setMinutes] = useState("");
  const [maxAttempts, setMaxAttempts] = useState("");
  const [batches, setBatches] = useState<PracticeBatch[] | null>(null);
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [built, setBuilt] = useState<Built[] | null>(null);
  const [progress, setProgress] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const builtRef = useRef<Built[] | null>(null);

  useEffect(() => {
    void listPracticeBatchesAction().then((r) => {
      if (r.success) setBatches(r.data.batches);
      else {
        toast.error(r.message);
        setBatches([]);
      }
    });
  }, []);

  // pictures of the preview are let go when a new PDF is made or the page closes
  const dropBuilt = useCallback(() => {
    builtRef.current?.forEach((b) => b.previews.forEach((u) => URL.revokeObjectURL(u)));
    builtRef.current = null;
    setBuilt(null);
  }, []);
  useEffect(() => dropBuilt, [dropBuilt]);
  // any change to what is printed makes the PDF stale
  useEffect(() => {
    if (builtRef.current) dropBuilt();
  }, [title, note, answers, columns, split, kind, marks, negative, minutes, dropBuilt]);

  const exam = kind === "SELF_EXAM";
  const marksN = Number(marks);
  const negativeN = Number(negative || 0);
  const minutesN = minutes.trim() ? Number(minutes) : null;
  const attemptsN = maxAttempts.trim() ? Number(maxAttempts) : null;
  const examTooBig = exam && total > MAX_SELF_EXAM_QUESTIONS;
  const examBad =
    exam &&
    (!(marksN > 0 && marksN <= 100) ||
      !(negativeN >= 0 && negativeN <= 100) ||
      (minutesN !== null && !(Number.isInteger(minutesN) && minutesN >= 1 && minutesN <= 600)) ||
      (attemptsN !== null && !(Number.isInteger(attemptsN) && attemptsN >= 1 && attemptsN <= MAX_ATTEMPTS_LIMIT)));

  const parts: Part[] = useMemo(() => {
    if (kind === "SELF_EXAM" || !split || chapters.length < 2) return [{ title, chapters, items }];
    return chapters.map((ch) => ({ title: `${title} (${ch})`, chapters: [ch], items: items.filter((it) => (it.chapter || "অন্যান্য") === ch) }));
  }, [split, chapters, items, title, kind]);

  const noAnswer = useMemo(() => items.flatMap((it) => it.questions).filter((q) => !q.answer).length, [items]);
  const studentsChosen = (batches ?? []).filter((b) => chosen.has(b.id)).reduce((t, b) => t + b.students, 0);

  const build = async () => {
    if (!title.trim()) {
      toast.error("PDF এর একটা নাম দিন।");
      return;
    }
    if (examTooBig) {
      toast.error(`সেলফ পরীক্ষায় সর্বোচ্চ ${toBn(MAX_SELF_EXAM_QUESTIONS)}টা প্রশ্ন।`);
      return;
    }
    if (examBad) {
      toast.error("নম্বর, সময় আর কতবার দেওয়া যাবে, ঠিকমতো লিখুন।");
      return;
    }
    dropBuilt();
    const out: Built[] = [];
    try {
      for (let i = 0; i < parts.length; i++) {
        const p = parts[i];
        const label = parts.length > 1 ? `${toBn(i + 1)}/${toBn(parts.length)} PDF: ` : "";
        const res = await makePracticePdf(
          p.items,
          {
            title: p.title.trim(),
            institution: DEFAULT_INSTITUTION,
            subject: first?.subject ?? "",
            className: first?.className ?? "",
            note: note.trim(),
            columns,
            answers: exam ? "NONE" : answers,
            sizePct: 100,
            ...(exam
              ? {
                  fullMarks: [
                    `প্রশ্ন: ${toBn(total)}টি`,
                    `পূর্ণমান: ${bnNumber(total * marksN)}`,
                    minutesN ? `সময়: ${toBn(minutesN)} মিনিট` : "",
                  ]
                    .filter(Boolean)
                    .join(" · "),
                  sheet: {
                    config: selfExamSheetConfig({
                      questionCount: total,
                      title: p.title.trim(),
                      subject: first?.subject ?? "",
                      className: first?.className ?? "",
                      institution: DEFAULT_INSTITUTION,
                    }),
                    qrText: selfExamUrl(window.location.origin, examId),
                    footer: [
                      `প্রতিটা সঠিক উত্তরে ${bnNumber(marksN)}` +
                        (negativeN > 0 ? `, ভুলে −${bnNumber(negativeN)}` : ", ভুলে নম্বর কাটে না") +
                        (minutesN ? ` · সময় ${toBn(minutesN)} মিনিট` : "") +
                        " · রোল লেখা লাগবে না",
                      "শিট পূরণ করে OMR স্ক্যানার অ্যাপের ছাত্র মোডে QR কোড আর শিট স্ক্যান করো। নম্বর আর সঠিক উত্তর সাথে সাথে দেখবে।",
                    ],
                  },
                }
              : {}),
          },
          (pr: PracticeProgress) =>
            setProgress(
              `${label}${pr.stage === "pictures" ? "প্রশ্নের ছবি আনছি" : pr.stage === "pages" ? "পাতা বানাচ্ছি" : pr.stage === "sheet" ? "OMR শিট বানাচ্ছি" : "উত্তরমালা বানাচ্ছি"} ${toBn(pr.done)}/${toBn(pr.total)}`
            )
        );
        out.push({ ...p, ...res });
      }
      builtRef.current = out;
      setBuilt(out);
    } catch (err) {
      out.forEach((b) => b.previews.forEach((u) => URL.revokeObjectURL(u)));
      console.error("practice pdf:", err);
      toast.error("PDF বানানো যায়নি। কম প্রশ্ন নিয়ে বা অধ্যায় ধরে ভাগ করে আবার চেষ্টা করুন।");
    } finally {
      setProgress(null);
    }
  };

  const send = async () => {
    if (!built) return;
    if (!chosen.size) {
      toast.error("কোন ব্যাচে যাবে, অন্তত একটা বাছুন।");
      return;
    }
    if (opensAt && closesAt && Date.parse(closesAt) <= Date.parse(opensAt)) {
      toast.error("শেষ তারিখ শুরুর পরে হতে হবে।");
      return;
    }
    setSending(true);
    window.localStorage.setItem(SENDER_KEY, sender.trim());
    let sent = 0;
    let notified = 0;
    try {
      for (let i = 0; i < built.length; i++) {
        const b = built[i];
        setProgress(built.length > 1 ? `পাঠাচ্ছি ${toBn(i + 1)}/${toBn(built.length)}...` : "PDF আপলোড করছি...");
        const up = await preparePracticeUploadAction(exam ? examId : undefined);
        if (!up.success) throw new Error(up.message);
        const put = await fetch(up.data.url, { method: "PUT", body: b.blob, headers: { "Content-Type": "application/pdf" } });
        if (!put.ok) {
          await discardPracticeUploadAction(up.data.id, up.data.key);
          throw new Error("PDF আপলোড হয়নি। ইন্টারনেট দেখে আবার চেষ্টা করুন।");
        }
        const res = await sendPracticeSetAction({
          id: up.data.id,
          key: up.data.key,
          title: b.title.trim(),
          senderName: sender.trim(),
          note: note.trim(),
          subject: first?.subject ?? "",
          className: first?.className ?? "",
          chapters: b.chapters.join(", ").slice(0, 400),
          questionIds: b.items.flatMap((it) => it.questions.map((q) => q.id)),
          answerPlace: exam ? "NONE" : answers,
          columns,
          kind,
          ...(exam ? { marksPerQuestion: marksN, negativeMarks: negativeN, durationMinutes: minutesN, maxAttempts: attemptsN } : {}),
          pageCount: b.pageCount,
          pdfBytes: b.blob.size,
          batchIds: Array.from(chosen),
          opensAt: opensAt ? new Date(opensAt).toISOString() : null,
          closesAt: closesAt ? new Date(closesAt).toISOString() : null,
          notify,
        });
        if (!res.success) {
          await discardPracticeUploadAction(up.data.id, up.data.key);
          throw new Error(res.message);
        }
        sent++;
        notified = Math.max(notified, res.data.notified);
      }
      toast.success(
        `${exam ? "সেলফ পরীক্ষা" : built.length > 1 ? `${toBn(sent)}টা PDF` : "PDF টা"} পাঠানো হয়েছে।` + (notified ? ` ${toBn(notified)} জন ছাত্র নোটিফিকেশন পেয়েছে।` : ""),
        { duration: 6000 }
      );
      onSent();
    } catch (err) {
      toast.error(
        (err instanceof Error ? err.message : "পাঠানো যায়নি।") + (sent ? ` এর আগের ${toBn(sent)}টা PDF পাঠানো হয়ে গেছে।` : ""),
        { duration: 8000 }
      );
      if (sent) onSent();
    } finally {
      setSending(false);
      setProgress(null);
    }
  };

  const busy = !!progress || sending;
  const size = built?.reduce((t, b) => t + b.blob.size, 0) ?? 0;
  const heavy = built?.some((b) => b.blob.size > HEAVY_PDF_BYTES);
  const tooBig = built?.some((b) => b.blob.size > MAX_PDF_BYTES);
  // Why the send button is off, in words, because a disabled button alone gives no hint. A PDF
  // that is too big and a build in progress already show their own notices above.
  const sendHint = busy
    ? null
    : !chosen.size && !built
      ? 'পাঠাতে হলে আগে কোন ব্যাচে যাবে তা বাছুন, তারপর "PDF বানিয়ে দেখো" চাপুন।'
      : !chosen.size
        ? "পাঠাতে হলে কোন ব্যাচে যাবে তা বাছুন।"
        : !built
          ? 'পাঠানোর আগে "PDF বানিয়ে দেখো" চেপে PDF বানিয়ে নিন। কোনো সেটিং বদলালে আবার বানাতে হয়।'
          : null;

  return (
    <Card className="space-y-5 p-5 sm:p-6">
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="text-xl font-bold text-text">{exam ? "ছাত্রদের সেলফ পরীক্ষা" : "ছাত্রদের প্র্যাকটিস PDF"}</h2>
          <p className="mt-1 text-[15px] text-muted">
            {toBn(total)}টা প্রশ্ন · {chapters.length > 3 ? `${toBn(chapters.length)}টা অধ্যায়` : chapters.join(", ")}
          </p>
        </div>
        <Btn onClick={onCancel} disabled={busy}>
          বাদ দাও
        </Btn>
      </div>
      <div className="grid gap-1.5">
        <p className="text-sm font-semibold text-muted">কী পাঠাবেন</p>
        <Segmented<PracticeKind>
          label="কী পাঠাবেন"
          value={kind}
          onChange={setKind}
          options={[
            { value: "READ", label: "পড়ার PDF", title: "প্রশ্ন আর উত্তর, পড়ে নিজে যাচাই করার জন্য" },
            { value: "SELF_EXAM", label: "সেলফ পরীক্ষা", title: "প্রশ্ন আর শেষ পাতায় OMR শিট; অ্যাপে স্ক্যান করলে নম্বর" },
          ]}
        />
        <p className="text-sm text-muted">
          {exam
            ? "PDF এর শেষ পাতায় QR কোডসহ OMR শিট থাকবে। ছাত্র শিট পূরণ করে অ্যাপে স্ক্যান করলে নম্বর আর সঠিক উত্তর সাথে সাথে দেখবে। এই নম্বর আসল পরীক্ষার ফলাফলে যোগ হয় না।"
            : "প্রশ্ন আর উত্তর, ছাত্ররা পড়ে নিজে মিলিয়ে নেবে।"}
        </p>
      </div>
      {examTooBig && (
        <Notice tone="danger">
          সেলফ পরীক্ষায় সর্বোচ্চ {toBn(MAX_SELF_EXAM_QUESTIONS)}টা প্রশ্ন (একটা OMR শিটে যত ধরে)। এখন {toBn(total)}টা বাছাই আছে, ব্যাংকে গিয়ে কিছু বাদ দিন।
        </Notice>
      )}
      {noAnswer > 0 && (exam || answers !== "NONE") && (
        <Notice tone="warning">
          {exam
            ? `${toBn(noAnswer)}টা প্রশ্নের উত্তর ব্যাংকে দেওয়া নেই। সেগুলো নম্বরে ধরা হবে না; ব্যাংকে উত্তর দিলে পরের জমা থেকে ধরা হবে।`
            : `${toBn(noAnswer)}টা প্রশ্নের উত্তর দেওয়া নেই। PDF এ সেগুলোর উত্তরের জায়গায় "-" থাকবে।`}
        </Notice>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        <Field label="PDF এর নাম">{(id) => <input id={id} className={inputCls} value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} />}</Field>
        <Field label="কে পাঠাচ্ছেন" hint="নোটিফিকেশনে লেখা থাকবে, যেমন: শিফাত স্যার">
          {(id) => <input id={id} className={inputCls} value={sender} maxLength={80} placeholder="শিফাত স্যার" onChange={(e) => setSender(e.target.value)} />}
        </Field>
      </div>
      <Field label="ছোট নোট (ইচ্ছা হলে)" hint="PDF এর প্রথম পাতায় আর ছাত্রের তালিকায় দেখাবে।">
        {(id) => <textarea id={id} rows={2} className={textareaCls} value={note} maxLength={300} placeholder="যেমন: শুক্রবারের আগে শেষ করো" onChange={(e) => setNote(e.target.value)} />}
      </Field>

      {exam && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="প্রতি প্রশ্নে নম্বর">
            {(id) => <input id={id} type="number" inputMode="decimal" min={0.25} max={100} step={0.25} className={inputCls} value={marks} onChange={(e) => setMarks(e.target.value)} />}
          </Field>
          <Field label="ভুলে কাটা যাবে" hint="০ = কাটবে না">
            {(id) => <input id={id} type="number" inputMode="decimal" min={0} max={100} step={0.25} className={inputCls} value={negative} onChange={(e) => setNegative(e.target.value)} />}
          </Field>
          <Field label="সময় (মিনিট)" hint="খালি = লেখা থাকবে না">
            {(id) => <input id={id} type="number" inputMode="numeric" min={1} max={600} className={inputCls} value={minutes} placeholder={toBn(total)} onChange={(e) => setMinutes(e.target.value)} />}
          </Field>
          <Field label="কতবার দেওয়া যাবে" hint="খালি = যতবার ইচ্ছা">
            {(id) => <input id={id} type="number" inputMode="numeric" min={1} max={MAX_ATTEMPTS_LIMIT} className={inputCls} value={maxAttempts} onChange={(e) => setMaxAttempts(e.target.value)} />}
          </Field>
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        {!exam && <div className="grid gap-1.5">
          <p className="text-sm font-semibold text-muted">উত্তর কোথায় থাকবে</p>
          <Segmented<AnswerPlace>
            label="উত্তর কোথায় থাকবে"
            value={answers}
            onChange={setAnswers}
            options={ANSWER_PLACES.map((a) => ({ value: a, label: a === "END" ? "শেষ পাতায়" : a === "INLINE" ? "প্রশ্নের নিচে" : "নেই", title: ANSWER_PLACE_LABEL[a] }))}
          />
          <p className="text-sm text-muted">{ANSWER_PLACE_HINT[answers]}</p>
        </div>}
        <div className="grid gap-1.5">
          <p className="text-sm font-semibold text-muted">কলাম</p>
          <Segmented<1 | 2 | 3>
            label="কলাম"
            value={columns}
            onChange={setColumns}
            options={[
              { value: 1, label: "১" },
              { value: 2, label: "২" },
              { value: 3, label: "৩" },
            ]}
          />
          <p className="text-sm text-muted">২ কলামে পাতা কম লাগে আর লেখা পড়তেও সহজ।</p>
        </div>
      </div>
      {chapters.length > 1 && !exam && (
        <Check checked={split} onChange={setSplit} hint={`${toBn(chapters.length)}টা অধ্যায়ের প্রতিটা আলাদা PDF হয়ে যাবে। বড় PDF ফোনে খুলতে কষ্ট হলে কাজে লাগে।`}>
          অধ্যায় ধরে আলাদা PDF
        </Check>
      )}

      <div className="space-y-2">
        <p className="text-sm font-semibold text-muted">কোন ব্যাচে যাবে</p>
        {batches === null ? (
          <Skeleton className="h-12 w-full" />
        ) : batches.length === 0 ? (
          <Notice tone="warning">চালু কোনো ব্যাচ পাওয়া যায়নি।</Notice>
        ) : (
          <div className="flex flex-wrap gap-2">
            {batches.map((b) => {
              const on = chosen.has(b.id);
              return (
                <button
                  key={b.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() =>
                    setChosen((s) => {
                      const n = new Set(s);
                      if (on) n.delete(b.id);
                      else n.add(b.id);
                      return n;
                    })
                  }
                  className={cx(
                    "inline-flex min-h-12 items-center gap-2 rounded-full border px-4 text-[15px] font-medium transition-colors duration-150 ease-out sm:min-h-10",
                    on ? "border-primary bg-primary-soft text-primary" : "border-line-strong bg-card text-text hover:bg-sunken"
                  )}
                >
                  {b.name}
                  <span className="text-sm text-muted">{toBn(b.students)} জন</span>
                </button>
              );
            })}
          </div>
        )}
        {chosen.size > 0 && <p className="text-sm text-muted">মোট {toBn(studentsChosen)} জন ছাত্র পাবে।</p>}
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Field label="কবে থেকে দেখাবে (খালি = এখনই)">
          {(id) => <input id={id} type="datetime-local" className={inputCls} value={opensAt} onChange={(e) => setOpensAt(e.target.value)} />}
        </Field>
        <Field label={exam ? "কবে পর্যন্ত জমা নেবে (খালি = সবসময়)" : "কবে পর্যন্ত দেখাবে (খালি = সবসময়)"}>
          {(id) => <input id={id} type="datetime-local" className={inputCls} value={closesAt} onChange={(e) => setClosesAt(e.target.value)} />}
        </Field>
      </div>
      <Check checked={notify} onChange={setNotify} hint="এখনই খুললে ব্যাচের সবাই একটা নোটিফিকেশন পাবে।">
        ছাত্রদের নোটিফিকেশন দাও
      </Check>

      {progress && (
        <Notice tone="info">
          <span aria-live="polite">{progress}</span>
        </Notice>
      )}

      {built && (
        <div className="space-y-3 rounded-2xl bg-sunken p-4">
          <p className="text-base font-semibold text-text">
            {built.length > 1 ? `${toBn(built.length)}টা PDF` : "PDF তৈরি"} · {toBn(built.reduce((t, b) => t + b.pageCount, 0))} পাতা · {bnSize(size)}
          </p>
          {built.length > 1 && (
            <ul className="space-y-1 text-[15px] text-muted">
              {built.map((b) => (
                <li key={b.title}>
                  {b.title}: {toBn(b.questionCount)}টা প্রশ্ন, {toBn(b.pageCount)} পাতা, {bnSize(b.blob.size)}
                </li>
              ))}
            </ul>
          )}
          {tooBig ? (
            <Notice tone="danger">PDF টা পাঠানোর জন্য খুব বড়। অধ্যায় ধরে আলাদা করুন বা কম প্রশ্ন নিন।</Notice>
          ) : heavy ? (
            <Notice tone="warning">PDF টা বড়, পুরনো ফোনে খুলতে সময় লাগতে পারে।{chapters.length > 1 && !split ? " অধ্যায় ধরে আলাদা করলে হালকা হবে।" : ""}</Notice>
          ) : null}
          <div className="grid grid-cols-2 gap-3">
            {built[0].previews.map((u, i) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={u} src={u} alt={`${toBn(i + 1)} নং পাতা`} className="w-full rounded-xl border border-line bg-card" />
            ))}
          </div>
          <Btn icon={FileDown} onClick={() => window.open(URL.createObjectURL(built[0].blob), "_blank")}>
            পুরো PDF দেখো
          </Btn>
        </div>
      )}

      {sendHint && (
        <p className="text-right text-sm text-muted" aria-live="polite">
          {sendHint}
        </p>
      )}
      <div className="flex flex-col-reverse gap-2 border-t border-line pt-4 sm:flex-row sm:justify-end">
        <Btn icon={built ? RefreshCw : Eye} busy={!!progress && !sending} disabled={busy || examTooBig} onClick={() => void build()}>
          {built ? "আবার বানাও" : "PDF বানিয়ে দেখো"}
        </Btn>
        <Btn variant="primary" icon={Send} busy={sending} disabled={!built || busy || !!tooBig || !chosen.size} onClick={() => void send()}>
          {chosen.size ? `${toBn(chosen.size)}টা ব্যাচে পাঠাও` : "ব্যাচ বাছুন"}
        </Btn>
      </div>
    </Card>
  );
}

/** Every practice PDF sent, with who got it and how many opened it. */
function SentList({ refreshKey }: { refreshKey: number }) {
  const [sets, setSets] = useState<PracticeSetRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [removing, setRemoving] = useState<PracticeSetRow | null>(null);
  const [working, setWorking] = useState(false);

  const load = useCallback(async () => {
    const r = await listPracticeSetsAction();
    if (r.success) {
      setSets(r.data.sets);
      setError(null);
    } else {
      setSets([]);
      setError(r.message);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  const open = async (id: string) => {
    const w = window.open("", "_blank");
    const r = await practicePdfUrlAction(id);
    if (!r.success) {
      w?.close();
      toast.error(r.message);
      return;
    }
    if (w) w.location.href = r.data.url;
    else window.location.href = r.data.url;
  };

  const remove = async () => {
    if (!removing) return;
    setWorking(true);
    const r = await deletePracticeSetAction(removing.id);
    setWorking(false);
    if (!r.success) {
      toast.error(r.message);
      return;
    }
    toast.success("PDF টা সরিয়ে দেওয়া হয়েছে।");
    setRemoving(null);
    void load();
  };

  return (
    <section className="space-y-3">
      <h2 className="text-lg font-bold text-text">পাঠানো প্র্যাকটিস PDF</h2>
      {sets === null ? (
        <div className="space-y-3">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      ) : error ? (
        <Notice tone="warning">{error}</Notice>
      ) : sets.length === 0 ? (
        <EmptyState icon={Send} title="এখনো কোনো প্র্যাকটিস PDF পাঠানো হয়নি">
          প্রশ্ন ব্যাংক থেকে প্রশ্ন বাছাই করে প্রথম PDF পাঠালে এখানে দেখাবে।
        </EmptyState>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {sets.map((s) => {
            const waiting = Date.parse(s.opensAt) > Date.now();
            const closed = !!s.closesAt && Date.parse(s.closesAt) <= Date.now();
            return (
              <Card key={s.id} className="space-y-3 p-4">
                <div className="flex items-start gap-2">
                  <div className="min-w-0 flex-1">
                    <h3 className="text-base font-bold text-text">
                      {s.kind === "SELF_EXAM" && <ClipboardCheck className="mr-1 inline h-4 w-4 text-primary" aria-label="সেলফ পরীক্ষা" />}
                      {s.title}
                    </h3>
                    <p className="text-sm text-muted">
                      {toBn(s.questionCount)}টা প্রশ্ন · {toBn(s.pageCount)} পাতা · {bnSize(s.pdfBytes)} · {bnDate(s.createdAt)}
                    </p>
                  </div>
                  {waiting ? <Pill tone="info">{bnDate(s.opensAt)} থেকে</Pill> : closed ? <Pill>বন্ধ</Pill> : <Pill tone="success">চালু</Pill>}
                </div>
                <p className="flex items-center gap-1.5 text-[15px] text-text">
                  <Users className="h-4 w-4 shrink-0 text-muted" aria-hidden />
                  {s.batches.map((b) => b.name).join(", ") || "ব্যাচ নেই"}
                </p>
                {s.kind === "SELF_EXAM" ? (
                  <p className="text-[15px] text-muted">
                    সেলফ পরীক্ষা · {toBn(s.students)} জনের মধ্যে <b className="text-text">{toBn(s.attemptStudents)} জন</b> জমা দিয়েছে
                    {s.attempts > s.attemptStudents ? ` (মোট ${toBn(s.attempts)} বার)` : ""} · {toBn(s.readers)} জন নামিয়েছে
                  </p>
                ) : (
                  <p className="text-[15px] text-muted">
                    {toBn(s.students)} জনের মধ্যে <b className="text-text">{toBn(s.readers)} জন</b> নামিয়েছে · উত্তর: {ANSWER_PLACE_LABEL[s.answerPlace]}
                  </p>
                )}
                {s.kind === "SELF_EXAM" && s.attempts > 0 && <SelfExamScores setId={s.id} />}
                <div className="flex flex-wrap gap-2">
                  <Btn icon={Eye} onClick={() => void open(s.id)}>
                    PDF খোলো
                  </Btn>
                  <Btn variant="ghost" icon={Trash2} onClick={() => setRemoving(s)} className="text-danger-ink">
                    সরিয়ে দাও
                  </Btn>
                </div>
              </Card>
            );
          })}
        </div>
      )}
      <ConfirmDialog
        open={!!removing}
        title="এই প্র্যাকটিস PDF সরিয়ে দেবেন?"
        confirm={working ? "সরাচ্ছি…" : "সরিয়ে দাও"}
        danger
        onCancel={() => setRemoving(null)}
        onConfirm={() => void remove()}
      >
        “{removing?.title}” ছাত্রদের তালিকা থেকে চলে যাবে আর ফাইলটা মুছে যাবে।
        {removing?.kind === "SELF_EXAM" ? " ছাত্রদের জমা দেওয়া সেলফ পরীক্ষার নম্বরও মুছে যাবে।" : ""} প্রশ্নগুলো ব্যাংকে থাকবে।
      </ConfirmDialog>
    </section>
  );
}

/** Who submitted a self exam and their best score, opened on a tap. */
function SelfExamScores({ setId }: { setId: string }) {
  const [rows, setRows] = useState<SelfExamScoreRow[] | null>(null);
  const [open, setOpen] = useState(false);
  const toggle = async () => {
    setOpen((o) => !o);
    if (rows) return;
    const r = await listSelfExamScoresAction(setId);
    if (r.success) setRows(r.data.rows);
    else {
      toast.error(r.message);
      setRows([]);
    }
  };
  return (
    <div className="space-y-2">
      <Btn variant="ghost" onClick={() => void toggle()} aria-expanded={open}>
        {open ? "নম্বর লুকাও" : "ছাত্রদের নম্বর দেখো"}
      </Btn>
      {open &&
        (rows === null ? (
          <Skeleton className="h-16 w-full" />
        ) : rows.length === 0 ? (
          <p className="text-sm text-muted">কেউ জমা দেয়নি।</p>
        ) : (
          <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line text-[15px]">
            {rows.map((r) => (
              <li key={r.studentId} className="flex items-center gap-2 px-3 py-2">
                <span className="min-w-0 flex-1 truncate text-text">{r.name || r.code}</span>
                <span className="text-sm text-muted">{toBn(r.attempts)} বার</span>
                <b className="text-text">
                  {bnNumber(r.best)}/{bnNumber(r.total)}
                </b>
              </li>
            ))}
          </ul>
        ))}
    </div>
  );
}
