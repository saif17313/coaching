"use client";
/**
 * Answering a self exam on screen: each question with ক-ঘ to tap, a suggested-time clock that never
 * stops anyone, and a submit that marks it at once. Answers are kept in this browser while the student
 * works, so a reload or a closed tab loses nothing; the same clientId on a retry never counts twice.
 */
import { useEffect, useMemo, useState, useSyncExternalStore, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, CheckCircle2, Clock, ListChecks, Send } from "lucide-react";
import { Btn, ConfirmDialog, Notice, Skeleton, StatusChip, cx } from "@/features/question-sets/components/ui";
import type { TakeQuestion } from "@/lib/practice/self-exam-service";
import {
  BLANK,
  OPTION_BN,
  bnClock,
  readTapDraft,
  secondsLeft,
  toggleAnswer,
  unansweredNumbers,
  type TapDraft,
} from "@/lib/practice/self-exam";
import { submitTappedSelfExamAction } from "@/app/actions/self-exam";
import { QuestionBody } from "./QuestionBody";

const toBn = (n: number) => n.toLocaleString("bn-BD");
const clockNow = () => Date.now();
const noSubscribe = () => () => {};

function newClientId(): string {
  const raw = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  return `web-${raw}`.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 64);
}

function loadDraft(key: string, count: number): TapDraft {
  let saved: TapDraft | null = null;
  try {
    saved = readTapDraft(window.localStorage.getItem(key), count);
  } catch {
    saved = null;
  }
  return saved ?? { clientId: newClientId(), answers: Array(count).fill(BLANK), startedAt: clockNow() };
}

interface Props {
  examId: string;
  /** where this browser keeps the answers (per student and exam) */
  draftKey: string;
  questions: TakeQuestion[];
  durationMinutes: number | null;
  imageBase: string;
}

export function TapAnswerForm(props: Props) {
  // the answers live in this browser, so the form only draws once the page is on the phone
  const ready = useSyncExternalStore(noSubscribe, () => true, () => false);
  if (!ready) {
    return (
      <div className="space-y-4" aria-busy="true">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-44 rounded-2xl" />
        ))}
      </div>
    );
  }
  return <Form {...props} />;
}

function Form({ examId, draftKey, questions, durationMinutes, imageBase }: Props) {
  const router = useRouter();
  const [draft, setDraft] = useState<TapDraft>(() => loadDraft(draftKey, questions.length));
  const [now, setNow] = useState(clockNow);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [sending, startSending] = useTransition();

  useEffect(() => {
    if (done) return;
    try {
      window.localStorage.setItem(draftKey, JSON.stringify(draft));
    } catch {
      // private mode or a full disk: answering still works, only a reload would lose it
    }
  }, [draft, draftKey, done]);

  useEffect(() => {
    if (!durationMinutes) return;
    const t = window.setInterval(() => setNow(clockNow()), 1000);
    return () => window.clearInterval(t);
  }, [durationMinutes]);

  const gone = useMemo(() => new Set(questions.filter((q) => !q.question).map((q) => q.no)), [questions]);
  const missing = unansweredNumbers(draft.answers).filter((n) => !gone.has(n));
  const answerable = questions.length - gone.size;
  const answered = answerable - missing.length;
  const left = secondsLeft(draft.startedAt, durationMinutes, now);

  const choose = (index: number, option: number) => {
    if (sending || done) return;
    setError(null);
    setDraft((d) => ({ ...d, answers: toggleAnswer(d.answers, index, option) }));
  };

  const submit = () => {
    setConfirming(false);
    setError(null);
    startSending(async () => {
      const res = await submitTappedSelfExamAction(examId, { clientId: draft.clientId, answers: draft.answers });
      if (!res.success) {
        setError(res.message);
        return;
      }
      setDone(true);
      try {
        window.localStorage.removeItem(draftKey);
      } catch {
        // nothing kept, nothing to clear
      }
      router.push(`/student/self-exams/${examId}/attempts/${res.data.attemptId}`);
    });
  };

  return (
    <div className="space-y-4">
      <p className="text-[15px] leading-relaxed text-muted">
        উত্তরে চাপলে বাছাই হবে, আবার চাপলে মুছে যাবে। উত্তরগুলো এই ফোনে থেকে যায়, পাতা বন্ধ হলেও হারাবে না। শেষে <b className="text-text">জমা দাও</b> চাপলে
        সাথে সাথে নম্বর আর সঠিক উত্তর দেখবে।
      </p>

      <details className="group rounded-2xl border border-line bg-card">
        <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 px-4 text-[15px] font-semibold text-text">
          <ListChecks className="h-5 w-5 text-primary" aria-hidden /> প্রশ্নে যাও
          <span className="ml-auto text-sm font-normal text-muted">
            উত্তর দিয়েছ {toBn(answered)} / {toBn(answerable)}
          </span>
        </summary>
        <div className="grid grid-cols-6 gap-2 px-4 pb-4 sm:grid-cols-10">
          {questions.map((q, i) => {
            const has = draft.answers[i] >= 0;
            return (
              <a
                key={q.id}
                href={`#q-${q.no}`}
                aria-label={`প্রশ্ন ${toBn(q.no)}${has ? ", উত্তর দিয়েছ" : ""}`}
                className={cx(
                  "grid min-h-11 place-items-center rounded-lg border text-[15px] font-semibold transition-colors duration-150",
                  has ? "border-primary bg-primary text-on-primary" : gone.has(q.no) ? "border-line bg-sunken text-muted" : "border-line-strong bg-card text-text hover:bg-sunken"
                )}
              >
                {toBn(q.no)}
              </a>
            );
          })}
        </div>
      </details>

      <ol className="space-y-4">
        {questions.map((q, i) => {
          const given = draft.answers[i];
          const textOptions = q.question && q.question.imageKeys.length === 0 && q.question.options.some(Boolean) ? q.question.options : null;
          return (
            <li
              key={q.id}
              id={`q-${q.no}`}
              className={cx("scroll-mt-24 rounded-2xl border bg-card p-4 transition-colors duration-150", given >= 0 ? "border-primary/50" : "border-line")}
            >
              <div className="mb-3 flex items-center gap-2">
                <span className="text-lg font-bold text-text">{toBn(q.no)}.</span>
                {given >= 0 && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-primary-soft px-2.5 py-0.5 text-sm font-semibold text-primary">
                    <CheckCircle2 className="h-4 w-4" aria-hidden /> {OPTION_BN[given]}
                  </span>
                )}
              </div>
              {q.question ? (
                <>
                  <QuestionBody q={q.question} base={imageBase} no={q.no} showOptions={false} />
                  <div
                    role="group"
                    aria-label={`প্রশ্ন ${toBn(q.no)} এর উত্তর`}
                    className={cx("mt-4 grid gap-2", textOptions ? "sm:grid-cols-2" : "grid-cols-4")}
                  >
                    {OPTION_BN.map((label, opt) => {
                      const on = given === opt;
                      return (
                        <button
                          key={label}
                          type="button"
                          aria-pressed={on}
                          disabled={sending || done}
                          onClick={() => choose(i, opt)}
                          className={cx(
                            "flex min-h-12 items-center gap-3 rounded-xl border px-3 text-left text-[15px] transition-colors duration-150 ease-out focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed",
                            textOptions ? "justify-start py-2" : "justify-center",
                            on ? "border-primary bg-primary-tint text-text" : "border-line-strong bg-card text-text hover:bg-sunken"
                          )}
                        >
                          <span
                            className={cx(
                              "grid h-8 w-8 shrink-0 place-items-center rounded-full border text-base font-bold",
                              on ? "border-primary bg-primary text-on-primary" : "border-line-strong text-text"
                            )}
                          >
                            {label}
                          </span>
                          {textOptions && <span className="min-w-0 flex-1">{textOptions[opt]}</span>}
                        </button>
                      );
                    })}
                  </div>
                </>
              ) : (
                <p className="text-sm text-muted">প্রশ্নটা ব্যাংক থেকে মুছে ফেলা হয়েছে, এটা নম্বরে ধরা হবে না।</p>
              )}
            </li>
          );
        })}
      </ol>

      <div className="sticky bottom-0 z-20 -mx-4 space-y-3 border-t border-line bg-card/95 px-4 py-3 shadow-sheet backdrop-blur sm:mx-0 sm:rounded-2xl sm:border">
        {error && (
          <Notice tone="danger" icon={AlertTriangle}>
            {error}
          </Notice>
        )}
        <div className="flex flex-wrap items-center gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-[15px] font-semibold text-text">
              উত্তর দিয়েছ {toBn(answered)} / {toBn(answerable)}
            </p>
            {left !== null && (
              <div className="mt-1">
                {left > 0 ? (
                  <StatusChip tone={left <= 60 ? "warning" : "neutral"} icon={Clock}>
                    সময় বাকি {bnClock(left)}
                  </StatusChip>
                ) : (
                  <StatusChip tone="warning" icon={Clock}>
                    সময় শেষ, {bnClock(-left)} বেশি · তবু জমা দিতে পারবে
                  </StatusChip>
                )}
              </div>
            )}
          </div>
          <Btn variant="primary" icon={Send} busy={sending || done} onClick={() => setConfirming(true)} className="w-full sm:w-auto">
            {sending || done ? "নম্বর আনছি..." : "জমা দাও"}
          </Btn>
        </div>
      </div>

      <ConfirmDialog open={confirming} title="উত্তরগুলো জমা দেবে?" confirm="জমা দাও" cancel="আরেকটু দেখি" onCancel={() => setConfirming(false)} onConfirm={submit}>
        {missing.length > 0 ? (
          <p>
            {toBn(missing.length)}টা প্রশ্নের উত্তর দাওনি ({missing.slice(0, 12).map(toBn).join(", ")}
            {missing.length > 12 ? " ..." : ""})। এগুলো খালি ধরা হবে।
          </p>
        ) : (
          <p>সব প্রশ্নের উত্তর দিয়েছ।</p>
        )}
        <p className="mt-2">জমা দিলে আর বদলানো যাবে না। সাথে সাথে নম্বর আর সঠিক উত্তর দেখবে।</p>
      </ConfirmDialog>
    </div>
  );
}
