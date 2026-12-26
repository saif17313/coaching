"use client";
/**
 * Step 1: which questions go on the paper. Picked by hand from the bank, or by rule
 * (so many from each chapter in a mix of difficulty, at random from the "ready" questions).
 * MCQ and creative (সৃজনশীল) questions are picked one type at a time; both can go on one paper.
 */
import React, { useCallback, useEffect, useMemo, useState } from "react";
import toast from "react-hot-toast";
import { AlertTriangle, ArrowRight, Check, Minus, Plus, Search, Shuffle, Trash2 } from "lucide-react";
import { generatorPoolAction, getQuestionsByIdsAction, listQuestionsAction } from "@/app/actions/question-bank";
import { mergeCards } from "../BankView";
import { PartImage } from "../PartImage";
import { cardsToItems } from "../../lib/cloud";
import type { BankItem } from "../../lib/types";
import {
  ANSWER_LETTERS,
  DIFFICULTY_LABEL,
  chapterLabel,
  sortNodes,
  type BankCard,
  type BankFilter,
  type BankQuestion,
  type Difficulty,
  type Taxonomy,
} from "@/lib/question-bank/model";
import { MAX_CQ_QUESTIONS, cqMarksOf, splitItems } from "@/lib/question-sets/cq";
import {
  LEVELS,
  MAX_OMR_QUESTIONS,
  MIX_LABEL,
  bn,
  countByChapter,
  pickByRules,
  type Candidate,
  type Level,
  type Mix,
} from "@/lib/question-sets/generator";
import { Btn, Card, Check as CheckBox, Chip, ConfirmDialog, Field, Notice, Segmented, Skeleton, cx, inputCls } from "../ui";
import type { RecentMap, QMeta } from "./GeneratorFlow";

interface Props {
  items: BankItem[];
  qmeta: Record<string, QMeta>;
  taxonomy: Taxonomy | null;
  recent: RecentMap;
  onChange: (items: BankItem[], qmeta: Record<string, QMeta>) => void;
  onNext: () => void;
  /** open at this class and subject (the new-exam wizard: the exam's batch) */
  startAt?: { classId: string | null; subjectId: string | null } | null;
  /** MCQ only: no choice of question type (the wizard asks for CQ marks separately) */
  mcqOnly?: boolean;
  /** the words on the button that goes on */
  nextLabel?: string;
}

const MONTHS = ["জানু.", "ফেব্রু.", "মার্চ", "এপ্রি.", "মে", "জুন", "জুলা.", "আগ.", "সেপ্টে.", "অক্টো.", "নভে.", "ডিসে."];
export function shortDate(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return "";
  return `${bn(d.getUTCDate())} ${MONTHS[d.getUTCMonth()]}`;
}

const qCount = (items: BankItem[]) => items.reduce((s, it) => s + it.questions.length, 0);
type PickType = "MCQ" | "CQ";
/** The bank card an item came from (a creative question of a card with several gets "<card>:<question>"). */
const cardIdOf = (itemId: string) => itemId.split(":")[0];

/** The difficulty and chapter of each question on these cards, for the summary at the side. */
function metaOf(cards: BankCard[], taxonomy: Taxonomy | null): Record<string, QMeta> {
  const out: Record<string, QMeta> = {};
  for (const c of cards)
    for (const q of c.questions) {
      const ch = taxonomy?.chapters.find((x) => x.id === q.chapterId);
      out[q.id] = { chapterId: q.chapterId, chapter: ch ? chapterLabel(ch) : "", difficulty: q.difficulty };
    }
  return out;
}

export function PickStep({ items, qmeta, taxonomy, recent, onChange, onNext, startAt, mcqOnly, nextLabel }: Props) {
  const [mode, setMode] = useState<"manual" | "auto">("manual");
  const [qtype, setQtype] = useState<PickType>("MCQ");
  const classes = useMemo(() => sortNodes(taxonomy?.classes ?? []), [taxonomy]);
  const [classId, setClassId] = useState<string | null>(null);
  const [subjectId, setSubjectId] = useState<string | null>(null);
  const [chapterId, setChapterId] = useState<string | null>(null);
  const subjects = useMemo(() => sortNodes((taxonomy?.subjects ?? []).filter((s) => !classId || s.parentId === classId)), [taxonomy, classId]);
  const chapters = useMemo(() => sortNodes((taxonomy?.chapters ?? []).filter((c) => c.parentId === subjectId)), [taxonomy, subjectId]);

  // start where the chosen questions are, or at the first class and subject
  useEffect(() => {
    if (!taxonomy || classId) return;
    if (startAt?.classId && taxonomy.classes.some((c) => c.id === startAt.classId)) {
      setClassId(startAt.classId);
      setSubjectId(startAt.subjectId && taxonomy.subjects.some((x) => x.id === startAt.subjectId) ? startAt.subjectId : null);
      return;
    }
    const firstQ = Object.values(qmeta).find((m) => m.chapterId);
    const ch = firstQ ? taxonomy.chapters.find((c) => c.id === firstQ.chapterId) : null;
    const sub = ch ? taxonomy.subjects.find((s) => s.id === ch.parentId) : sortNodes(taxonomy.subjects)[0];
    if (sub) {
      setClassId(sub.parentId);
      setSubjectId(sub.id);
    } else if (taxonomy.classes[0]) setClassId(sortNodes(taxonomy.classes)[0].id);
  }, [taxonomy, classId, qmeta, startAt]);

  const selectedIds = useMemo(() => new Set(items.map((i) => cardIdOf(i.id))), [items]);
  const add = useCallback(
    (cards: BankCard[]) => {
      const fresh = cards.filter((c) => !selectedIds.has(c.id));
      const { items: next, skipped } = cardsToItems(fresh, taxonomy, { cq: true });
      if (skipped) toast(`${bn(skipped)}টা প্রশ্নের ছবি বা লেখা নেই, তাই কাগজে নেওয়া গেল না।`);
      onChange([...items, ...next], { ...qmeta, ...metaOf(fresh, taxonomy) });
    },
    [items, qmeta, onChange, selectedIds, taxonomy]
  );
  const remove = (ids: string[]) => {
    const drop = new Set(ids);
    onChange(
      items.filter((i) => !drop.has(cardIdOf(i.id))),
      qmeta
    );
  };

  const parts = splitItems(items);
  const total = qCount(parts.mcq);
  const cqTotal = qCount(parts.cq);
  const unanswered = parts.mcq.reduce((s, it) => s + it.questions.filter((q) => !q.answer).length, 0);

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
      <div className="min-w-0 space-y-4">
        <div className={cx("grid max-w-2xl gap-3", !mcqOnly && "sm:grid-cols-2")}>
          {!mcqOnly && <Segmented
            label="প্রশ্নের ধরন"
            value={qtype}
            onChange={setQtype}
            options={[
              { value: "MCQ", label: "MCQ" },
              { value: "CQ", label: "সৃজনশীল" },
            ]}
          />}
          <Segmented
            label="কীভাবে বাছাই করবেন"
            value={mode}
            onChange={setMode}
            options={[
              { value: "manual", label: "নিজে বাছাই" },
              { value: "auto", label: "নিয়ম দিয়ে অটো বাছাই" },
            ]}
          />
        </div>
        <Card className="grid gap-3 p-4 sm:grid-cols-3">
          <Field label="শ্রেণি">
            {(id) => (
              <select
                id={id}
                className={inputCls}
                value={classId ?? ""}
                onChange={(e) => {
                  setClassId(e.target.value || null);
                  setSubjectId(null);
                  setChapterId(null);
                }}
              >
                <option value="">সব শ্রেণি</option>
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field label="বিষয়">
            {(id) => (
              <select
                id={id}
                className={inputCls}
                value={subjectId ?? ""}
                onChange={(e) => {
                  setSubjectId(e.target.value || null);
                  setChapterId(null);
                }}
              >
                <option value="">বিষয় বাছুন</option>
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            )}
          </Field>
          {mode === "manual" && <ChapterSelect chapters={chapters} value={chapterId} onChange={setChapterId} disabled={!subjectId} />}
        </Card>
        {mode === "manual" ? (
          <ManualPick
            key={`${classId}-${subjectId}-${qtype}`}
            qtype={qtype}
            classId={classId}
            subjectId={subjectId}
            chapterId={chapterId}
            chapters={chapters}
            recent={recent}
            selectedIds={selectedIds}
            onAdd={add}
            onRemove={remove}
          />
        ) : (
          <AutoPick
            key={`${classId}-${subjectId}-${qtype}`}
            qtype={qtype}
            classId={classId}
            subjectId={subjectId}
            chapters={chapters}
            recent={recent}
            onPicked={(cards, short) => {
              const { items: next, skipped } = cardsToItems(cards, taxonomy, { cq: true });
              // the rules pick one type: questions of the other type already chosen stay
              const keep = qtype === "CQ" ? parts.mcq : parts.cq;
              const picked = next.filter((it) => (qtype === "CQ") === !!it.cq);
              onChange([...keep, ...picked], { ...qmeta, ...metaOf(cards, taxonomy) });
              const n = qCount(picked);
              const what = qtype === "CQ" ? "সৃজনশীল প্রশ্ন" : "প্রশ্ন";
              toast.success(`${bn(n)}টা ${what} বাছাই হয়েছে।${short ? ` ব্যাংকে কম থাকায় ${bn(short)}টা কম এসেছে।` : ""}${skipped ? ` ${bn(skipped)}টা ছবি না থাকায় বাদ গেছে।` : ""}`);
              setMode("manual");
            }}
          />
        )}
      </div>

      <aside className="lg:sticky lg:top-4 lg:self-start">
        <PickSummary items={parts.mcq} qmeta={qmeta} total={total} cqTotal={cqTotal} unanswered={unanswered} onNext={onNext} onClear={() => onChange([], {})} nextLabel={nextLabel} />
      </aside>
    </div>
  );
}

function PickSummary({
  items,
  qmeta,
  total,
  cqTotal,
  unanswered,
  onNext,
  onClear,
  nextLabel,
}: {
  nextLabel?: string;
  items: BankItem[];
  qmeta: Record<string, QMeta>;
  total: number;
  cqTotal: number;
  unanswered: number;
  onNext: () => void;
  onClear: () => void;
}) {
  const [confirmClear, setConfirmClear] = useState(false);
  const byChapter = new Map<string, number>();
  const levels: Record<Level | "NONE", number> = { EASY: 0, MEDIUM: 0, HARD: 0, NONE: 0 };
  for (const it of items)
    for (const q of it.questions) {
      const m = qmeta[q.id];
      const name = m?.chapter || it.chapter || "অধ্যায় ছাড়া";
      byChapter.set(name, (byChapter.get(name) ?? 0) + 1);
      levels[m?.difficulty ?? "NONE"]++;
    }
  const max = Math.max(1, ...byChapter.values());
  return (
    <Card className="space-y-4 p-5">
      <div>
        <p className="text-sm font-semibold text-muted">কাগজে যাবে</p>
        <p className="text-3xl font-bold text-text">{bn(total)}টা MCQ</p>
        {cqTotal > 0 && <p className="text-xl font-bold text-text">+ {bn(cqTotal)}টা সৃজনশীল</p>}
      </div>
      {cqTotal > MAX_CQ_QUESTIONS && (
        <Notice tone="warning" icon={AlertTriangle}>
          একটা কাগজে সর্বোচ্চ {bn(MAX_CQ_QUESTIONS)}টা সৃজনশীল প্রশ্ন রাখা ভালো, এখন {bn(cqTotal)}টা। কিছু বাদ দিন।
        </Notice>
      )}
      {total === 0 && cqTotal === 0 ? (
        <p className="text-[15px] text-muted">বাঁ দিকের তালিকা থেকে প্রশ্নে চাপ দিন, বা নিয়ম দিয়ে অটো বাছাই করুন।</p>
      ) : total === 0 ? (
        <p className="text-[15px] text-muted">শুধু সৃজনশীল প্রশ্ন: একটা প্রশ্নপত্র প্রিন্ট হবে, OMR লাগবে না। MCQ যোগ করতে উপরে “MCQ” বাছুন।</p>
      ) : (
        <>
          <ul className="space-y-2">
            {Array.from(byChapter).map(([name, n]) => (
              <li key={name} className="space-y-1">
                <div className="flex justify-between gap-2 text-[15px]">
                  <span className="truncate text-text">{name}</span>
                  <span className="font-semibold text-text">{bn(n)}</span>
                </div>
                <div className="h-2 rounded-full bg-sunken">
                  <div className="h-2 rounded-full bg-primary transition-[width] duration-300 ease-out" style={{ width: `${(n / max) * 100}%` }} />
                </div>
              </li>
            ))}
          </ul>
          <div className="grid grid-cols-3 gap-2 text-center">
            {LEVELS.map((l) => (
              <div key={l} className="rounded-xl bg-sunken px-2 py-2">
                <p className="text-lg font-bold text-text">{bn(levels[l])}</p>
                <p className="text-sm text-muted">{DIFFICULTY_LABEL[l]}</p>
              </div>
            ))}
          </div>
          {levels.NONE > 0 && <p className="text-sm text-muted">{bn(levels.NONE)}টার কঠিনতা ঠিক করা নেই।</p>}
          {total > MAX_OMR_QUESTIONS && (
            <Notice tone="warning" icon={AlertTriangle}>
              OMR শিটে সর্বোচ্চ {bn(MAX_OMR_QUESTIONS)}টা প্রশ্ন থাকে। এর বেশি হলে কাগজটা শুধু প্রিন্ট করা যাবে।
            </Notice>
          )}
          {unanswered > 0 && (
            <Notice tone="warning" icon={AlertTriangle}>
              {bn(unanswered)}টা প্রশ্নের উত্তর দেওয়া নেই। পরের ধাপে এক জায়গায় দিয়ে দিতে পারবেন।
            </Notice>
          )}
        </>
      )}
      <div className="space-y-2">
        <Btn variant="primary" className="w-full" icon={ArrowRight} disabled={total + cqTotal === 0 || cqTotal > MAX_CQ_QUESTIONS} onClick={onNext}>
          {nextLabel ?? "এগুলো দিয়ে কাগজ সাজাও"}
        </Btn>
        {total + cqTotal > 0 && (
          <Btn variant="ghost" className="w-full" icon={Trash2} onClick={() => setConfirmClear(true)}>
            বাছাই মুছে দাও
          </Btn>
        )}
        <ConfirmDialog
          open={confirmClear}
          title={`${bn(total + cqTotal)}টা প্রশ্নের বাছাই মুছবেন?`}
          confirm="বাছাই মুছুন"
          danger
          onCancel={() => setConfirmClear(false)}
          onConfirm={() => {
            setConfirmClear(false);
            onClear();
          }}
        >
          প্রশ্নগুলো ব্যাংকে থেকে যাবে, শুধু এই কাগজের বাছাই খালি হবে।
        </ConfirmDialog>
      </div>
    </Card>
  );
}

// ---------------------------------------------------------------------------

type DiffFilter = Difficulty | "BOARD" | null;

function ManualPick({
  qtype,
  classId,
  subjectId,
  chapterId,
  chapters,
  recent,
  selectedIds,
  onAdd,
  onRemove,
}: {
  qtype: PickType;
  classId: string | null;
  subjectId: string | null;
  chapterId: string | null;
  chapters: ReturnType<typeof sortNodes>;
  recent: RecentMap;
  selectedIds: Set<string>;
  onAdd: (cards: BankCard[]) => void;
  onRemove: (ids: string[]) => void;
}) {
  const [search, setSearch] = useState("");
  const [typed, setTyped] = useState("");
  const [diff, setDiff] = useState<DiffFilter>(null);
  const [recentLast, setRecentLast] = useState(true);
  const [cards, setCards] = useState<BankCard[] | null>(null);
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setSearch(typed.trim()), 300);
    return () => clearTimeout(t);
  }, [typed]);

  const load = useCallback(
    async (p: number) => {
      if (!subjectId) return;
      setLoading(true);
      setError(null);
      const filter: BankFilter = {
        classId,
        subjectId,
        chapterId,
        qtype,
        difficulty: diff && diff !== "BOARD" ? diff : null,
        tag: diff === "BOARD" ? "বোর্ড" : null,
        search,
        page: p,
      };
      const r = await listQuestionsAction(filter);
      setLoading(false);
      if (!r.success) {
        setError(r.message);
        return;
      }
      setCards((prev) => (p === 0 || !prev ? r.data.cards : mergeCards(prev, r.data.cards)));
      setHasMore(r.data.hasMore);
      setPage(p);
    },
    [qtype, classId, subjectId, chapterId, diff, search]
  );
  useEffect(() => {
    setCards(null);
    void load(0);
  }, [load]);

  const shown = useMemo(() => {
    if (!cards) return [];
    if (!recentLast) return cards;
    const used = (c: BankCard) => c.questions.some((q) => recent[q.id]);
    return [...cards.filter((c) => !used(c)), ...cards.filter(used)];
  }, [cards, recent, recentLast]);
  const chapter = chapters.find((c) => c.id === chapterId);
  const allShownOn = shown.length > 0 && shown.every((c) => selectedIds.has(c.id));

  return (
    <div className="space-y-4">
      <div className="space-y-3">
        <label className="relative block">
          <span className="sr-only">প্রশ্নের লেখায় খুঁজুন</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-muted" aria-hidden />
          <input value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="প্রশ্নের লেখায় খুঁজুন" className={cx(inputCls, "pl-10")} />
        </label>
        <div className="flex flex-wrap gap-2">
          {(
            [
              [null, "সব কঠিনতা"],
              ["EASY", "সহজ"],
              ["MEDIUM", "মাঝারি"],
              ["HARD", "কঠিন"],
              ["BOARD", "বোর্ড প্রশ্ন"],
            ] as [DiffFilter, string][]
          ).map(([v, l]) => (
            <Chip key={l} on={diff === v} onClick={() => setDiff(v)}>
              {l}
            </Chip>
          ))}
        </div>
        <CheckBox checked={recentLast} onChange={setRecentLast}>
          গত ৩০ দিনের পরীক্ষায় আসা প্রশ্ন নিচে রাখো
        </CheckBox>
      </div>

      {!subjectId ? (
        <EmptyList text="কোন বিষয়ের প্রশ্ন নেবেন, উপরে বাছাই করুন।" />
      ) : error ? (
        <Notice tone="danger" icon={AlertTriangle} action={<Btn onClick={() => load(0)}>আবার চেষ্টা করুন</Btn>}>
          {error}
        </Notice>
      ) : !cards ? (
        <div className="space-y-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-28 w-full" />
          ))}
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-lg font-bold text-text">
              {chapter ? `${chapter.name} অধ্যায়ের ${qtype === "CQ" ? "সৃজনশীল " : ""}প্রশ্ন` : qtype === "CQ" ? "এই বিষয়ের সৃজনশীল প্রশ্ন" : "এই বিষয়ের প্রশ্ন"}
              {chapter ? ` (${bn(chapter.questionCount)})` : ""}
            </h3>
            {shown.length > 0 && (
              <Btn variant="ghost" icon={Check} onClick={() => (allShownOn ? onRemove(shown.map((c) => c.id)) : onAdd(shown))}>
                {allShownOn ? "দেখানো সব বাদ দাও" : "দেখানো সব বাছাই"}
              </Btn>
            )}
          </div>
          {shown.length === 0 ? (
            <EmptyList
              text={
                qtype === "CQ" && !search && !diff
                  ? "এখানে এখনো কোনো সৃজনশীল প্রশ্ন নেই। প্রশ্ন ব্যাংকে সৃজনশীল প্রশ্নপত্র কেটে বা লিখে তুলুন।"
                  : "এই ছাঁকনিতে কোনো প্রশ্ন নেই। কঠিনতা বা খোঁজার লেখা বদলে দেখুন।"
              }
            />
          ) : (
            <ul className="space-y-3">
              {shown.map((c) => (
                <li key={c.id}>
                  <PickCard card={c} recent={recent} on={selectedIds.has(c.id)} onToggle={(on) => (on ? onAdd([c]) : onRemove([c.id]))} />
                </li>
              ))}
            </ul>
          )}
          {hasMore && (
            <Btn className="w-full" busy={loading} onClick={() => load(page + 1)}>
              আরও প্রশ্ন দেখাও
            </Btn>
          )}
        </>
      )}
    </div>
  );
}

function ChapterSelect({
  chapters,
  value,
  onChange,
  disabled,
}: {
  chapters: ReturnType<typeof sortNodes>;
  value: string | null;
  onChange: (v: string | null) => void;
  disabled: boolean;
}) {
  return (
    <Field label="অধ্যায়">
      {(id) => (
        <select id={id} className={inputCls} disabled={disabled} value={value ?? ""} onChange={(e) => onChange(e.target.value || null)}>
          <option value="">সব অধ্যায়</option>
          {chapters.map((c) => (
            <option key={c.id} value={c.id}>
              {chapterLabel(c)} ({bn(c.questionCount)})
            </option>
          ))}
        </select>
      )}
    </Field>
  );
}

function EmptyList({ text }: { text: string }) {
  return <p className="rounded-2xl border border-dashed border-line-strong bg-card px-4 py-10 text-center text-[15px] text-muted">{text}</p>;
}

function PickCard({ card, recent, on, onToggle }: { card: BankCard; recent: RecentMap; on: boolean; onToggle: (on: boolean) => void }) {
  const used = card.questions.map((q) => recent[q.id]).find(Boolean);
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={() => onToggle(!on)}
      className={cx(
        "flex w-full gap-3 rounded-2xl border-2 bg-card p-4 text-left transition-colors duration-150 ease-out focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary",
        on ? "border-primary bg-primary-tint" : "border-line hover:border-line-strong"
      )}
    >
      <span
        aria-hidden
        className={cx("mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-md border-2", on ? "border-primary bg-primary text-on-primary" : "border-line-strong bg-card")}
      >
        {on && <Check className="h-4 w-4" />}
      </span>
      <span className="min-w-0 flex-1 space-y-2 overflow-hidden">
        {card.kind === "group" && (
          <span className="block space-y-1 rounded-xl bg-sunken p-2">
            <span className="block text-sm font-semibold text-muted">উদ্দীপক + {bn(card.questions.length)}টা প্রশ্ন</span>
            {card.stimulus?.parts.map((p, i) => <PartImage key={i} part={p} className="max-h-40 object-contain object-left" />)}
          </span>
        )}
        {card.questions.map((q) => (
          <QuestionLine key={q.id} q={q} />
        ))}
        {used && (
          <span className="block text-sm font-medium text-warning-ink">
            {shortDate(used.examDate)} {used.examName}-এ এসেছে
          </span>
        )}
      </span>
    </button>
  );
}

function QuestionLine({ q }: { q: BankQuestion }) {
  const cq = q.qtype === "CQ";
  return (
    <span className="block space-y-1.5">
      {q.parts.length ? (
        q.parts.map((p, i) => <PartImage key={i} part={p} />)
      ) : (
        <span className="block space-y-1 text-[15px] text-text">
          {q.questionText && <span className="block whitespace-pre-line">{q.questionText}</span>}
          {cq &&
            q.cqParts
              .filter((p) => p.text)
              .map((p) => (
                <span key={p.label} className="block">
                  {p.label}. {p.text} <span className="text-muted">({bn(p.marks)})</span>
                </span>
              ))}
        </span>
      )}
      <span className="flex flex-wrap items-center gap-2 text-sm">
        {q.difficulty && <span className="rounded-full bg-sunken px-2.5 py-0.5 font-medium text-text">{DIFFICULTY_LABEL[q.difficulty]}</span>}
        {cq ? (
          <span className="rounded-full bg-primary-soft px-2.5 py-0.5 font-semibold text-primary">সৃজনশীল · মান {bn(cqMarksOf(q.cqParts))}</span>
        ) : q.answer !== null ? (
          <span className="font-semibold text-success-ink">উত্তর: {ANSWER_LETTERS[q.answer]}</span>
        ) : (
          <span className="font-semibold text-warning-ink">উত্তর দেওয়া নেই</span>
        )}
        {q.tags.includes("বোর্ড") && <span className="rounded-full bg-info-soft px-2.5 py-0.5 font-medium text-info-ink">বোর্ড</span>}
      </span>
    </span>
  );
}

// ---------------------------------------------------------------------------

function AutoPick({
  qtype,
  classId,
  subjectId,
  chapters,
  recent,
  onPicked,
}: {
  qtype: PickType;
  classId: string | null;
  subjectId: string | null;
  chapters: ReturnType<typeof sortNodes>;
  recent: RecentMap;
  onPicked: (cards: BankCard[], short: number) => void;
}) {
  const [pool, setPool] = useState<Candidate[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [mix, setMix] = useState<Mix>("standard");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!subjectId) return;
    setError(null);
    setPool(null);
    const r = await generatorPoolAction({ classId, subjectId, qtype });
    if (!r.success) return setError(r.message);
    setPool(r.data.pool.map((p) => ({ ...p, recent: !!r.data.recent[p.id] || !!recent[p.id] })));
  }, [qtype, classId, subjectId, recent]);
  useEffect(() => {
    void load();
  }, [load]);

  const byChapter = useMemo(() => (pool ? countByChapter(pool) : new Map()), [pool]);
  const rows = chapters
    .map((c) => {
      const k = byChapter.get(c.id) ?? { EASY: 0, MEDIUM: 0, HARD: 0, NONE: 0 };
      return { c, k, have: k.EASY + k.MEDIUM + k.HARD + k.NONE };
    })
    .filter((r) => r.have > 0);
  const wanted = rows.reduce((s, r) => s + (counts[r.c.id] ?? 0), 0);
  const set = (id: string, n: number, have: number) => setCounts((c) => ({ ...c, [id]: Math.max(0, Math.min(have, n)) }));

  const pick = async () => {
    if (!pool || wanted === 0) return;
    setBusy(true);
    try {
      const rules = rows.map((r) => ({ chapterId: r.c.id, count: counts[r.c.id] ?? 0 }));
      const { ids, short } = pickByRules(pool, rules, mix, Math.floor(Math.random() * 1e9));
      const res = await getQuestionsByIdsAction(ids);
      if (!res.success) throw new Error(res.message);
      onPicked(
        res.data.cards,
        Object.values(short).reduce((s, n) => s + n, 0)
      );
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "প্রশ্ন বাছাই করা যায়নি।");
    } finally {
      setBusy(false);
    }
  };

  if (!subjectId) return <EmptyList text="কোন বিষয়ের প্রশ্ন নেবেন, উপরে বাছাই করুন।" />;
  if (error)
    return (
      <Notice tone="danger" icon={AlertTriangle} action={<Btn onClick={load}>আবার চেষ্টা করুন</Btn>}>
        {error}
      </Notice>
    );
  if (!pool) return <Skeleton className="h-64 w-full" />;

  return (
    <Card className="space-y-4 p-5">
      <div>
        <h3 className="text-lg font-bold text-text">কোন অধ্যায় থেকে কয়টা{qtype === "CQ" ? " সৃজনশীল" : ""}</h3>
        <p className="text-[15px] text-muted">শুধু “প্রস্তুত” প্রশ্ন থেকে এলোমেলো করে নেবে। পরে যেকোনোটা বদলাতে পারবেন।</p>
      </div>
      {rows.length === 0 ? (
        <EmptyList
          text={
            qtype === "CQ"
              ? "এই বিষয়ে এখনো কোনো প্রস্তুত সৃজনশীল প্রশ্ন নেই। প্রশ্ন ব্যাংকে অধ্যায় দিলে সৃজনশীল প্রশ্ন প্রস্তুত হয়।"
              : "এই বিষয়ে এখনো কোনো প্রস্তুত প্রশ্ন নেই। প্রশ্ন ব্যাংকে উত্তর আর অধ্যায় দিলে প্রশ্ন প্রস্তুত হয়।"
          }
        />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[520px] text-left text-[15px]">
            <thead>
              <tr className="border-b border-line text-sm text-muted">
                <th className="py-2 pr-3 font-semibold">অধ্যায়</th>
                <th className="py-2 pr-3 font-semibold">কয়টা</th>
                <th className="py-2 pr-3 font-semibold">সহজ · মাঝারি · কঠিন</th>
                <th className="py-2 font-semibold">ব্যাংকে আছে</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ c, k, have }) => {
                const n = counts[c.id] ?? 0;
                return (
                  <tr key={c.id} className="border-b border-line last:border-0">
                    <td className="py-2 pr-3 text-text">{chapterLabel(c)}</td>
                    <td className="py-2 pr-3">
                      <div className="inline-flex items-center gap-1">
                        <button type="button" aria-label={`${c.name}: একটা কম`} onClick={() => set(c.id, n - 1, have)} className="grid h-12 w-12 place-items-center rounded-xl border border-line-strong sm:h-9 sm:w-9">
                          <Minus className="h-4 w-4" />
                        </button>
                        <input
                          aria-label={`${c.name} থেকে কয়টা`}
                          inputMode="numeric"
                          value={bn(n)}
                          onChange={(e) => {
                            const v = Number(e.target.value.replace(/[০-৯]/g, (d) => String("০১২৩৪৫৬৭৮৯".indexOf(d))).replace(/\D/g, "") || 0);
                            set(c.id, v, have);
                          }}
                          className="h-12 w-14 rounded-xl border border-line-strong bg-card text-center text-base font-semibold sm:h-9"
                        />
                        <button type="button" aria-label={`${c.name}: একটা বেশি`} onClick={() => set(c.id, n + 1, have)} className="grid h-12 w-12 place-items-center rounded-xl border border-line-strong sm:h-9 sm:w-9">
                          <Plus className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                    <td className="py-2 pr-3 text-muted">
                      {bn(k.EASY)} · {bn(k.MEDIUM)} · {bn(k.HARD)}
                      {k.NONE ? ` (+${bn(k.NONE)} ঠিক করা নেই)` : ""}
                    </td>
                    <td className="py-2 font-semibold text-text">{bn(have)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <div className="space-y-2">
        <p className="text-sm font-semibold text-muted">কঠিনতার ভাগ</p>
        <div className="flex flex-wrap gap-2">
          {(Object.keys(MIX_LABEL) as Mix[]).map((m) => (
            <Chip key={m} on={mix === m} onClick={() => setMix(m)}>
              {MIX_LABEL[m]}
            </Chip>
          ))}
        </div>
      </div>
      <Btn variant="primary" icon={Shuffle} busy={busy} disabled={wanted === 0} onClick={pick}>
        {bn(wanted)}টা {qtype === "CQ" ? "সৃজনশীল " : ""}প্রশ্ন বাছাই করো
      </Btn>
    </Card>
  );
}
