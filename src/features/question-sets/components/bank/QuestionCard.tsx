"use client";
import React from "react";
import { Pencil } from "lucide-react";
import { PartImage } from "../PartImage";
import { DifficultyBadge } from "./LabelsPicker";
import { IconBtn, Pill, cx } from "../ui";
import { toBn } from "../../lib/layout";
import { ANSWER_LETTERS, QTYPE_LABEL, chapterLabel, type BankCard, type BankQuestion, type Taxonomy, type TaxonomyNode } from "@/lib/question-bank/model";
import { subtopicLabel, topicLabel } from "@/shared/topic-numbers.mjs";

interface Props {
  card: BankCard;
  taxonomy: Taxonomy | null;
  selected: boolean;
  onToggle: (on: boolean) => void;
  onEdit: (q: BankQuestion) => void;
}

/** One card on the bank page: a single question, or a passage with its questions. */
export function QuestionCard({ card, taxonomy, selected, onToggle, onEdit }: Props) {
  const first = card.questions[0];
  return (
    <article
      className={cx(
        "flex gap-3 rounded-2xl border bg-card p-4 transition-colors duration-150 ease-out",
        selected ? "border-primary bg-primary-tint ring-2 ring-primary-soft" : "border-line hover:border-line-strong"
      )}
    >
      <label className="-m-2 grid h-12 w-12 shrink-0 cursor-pointer place-items-center rounded-xl hover:bg-sunken">
        <input type="checkbox" checked={selected} onChange={(e) => onToggle(e.target.checked)} aria-label="প্রশ্নটা বাছাই করুন" className="h-5 w-5 accent-[var(--color-primary)]" />
      </label>
      <div className="min-w-0 flex-1 space-y-3 overflow-hidden">
        <p className="text-sm text-muted">{[placeText(taxonomy, first), card.sourceName].filter(Boolean).join(" · ")}</p>
        {card.kind === "group" && (
          <div className="space-y-2 rounded-xl border border-warning-soft bg-warning-soft/40 p-3">
            <Pill tone="warning">উদ্দীপক · {toBn(card.questions.length)}টা প্রশ্ন</Pill>
            {card.stimulus?.parts.map((p, i) => <PartImage key={i} part={p} className="max-h-48 object-contain object-left" />)}
            {card.stimulus?.bodyText && <p className="whitespace-pre-wrap text-[15px] text-text">{card.stimulus.bodyText}</p>}
          </div>
        )}
        {card.questions.map((q) => (
          <QuestionRow key={q.id} q={q} onEdit={() => onEdit(q)} />
        ))}
      </div>
    </article>
  );
}

function QuestionRow({ q, onEdit }: { q: BankQuestion; onEdit: () => void }) {
  return (
    <div className="space-y-2 border-t border-line pt-3 first:border-0 first:pt-0">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1 space-y-1">
          {q.parts.map((p, i) => (
            <PartImage key={i} part={p} />
          ))}
          {!q.parts.length && <QuestionText q={q} />}
        </div>
        <IconBtn icon={Pencil} label="প্রশ্নটা ঠিক করুন" onClick={onEdit} className="-mr-2 -mt-2" />
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <Pill>{QTYPE_LABEL[q.qtype]}</Pill>
        {q.qtype !== "CQ" && <Pill tone={q.answer !== null ? "success" : "danger"}>{q.answer !== null ? `উত্তর ${ANSWER_LETTERS[q.answer]}` : "উত্তর নেই"}</Pill>}
        {q.status === "DRAFT" && <Pill tone="warning">খসড়া</Pill>}
        <DifficultyBadge value={q.difficulty} />
        {q.boardName && (
          <Pill tone="info">
            {q.boardName}
            {q.boardYear ? ` ${toBn(q.boardYear)}` : ""}
          </Pill>
        )}
        {q.tags.map((t) => (
          <Pill key={t} tone="primary">
            {t}
          </Pill>
        ))}
        {q.timesAnswered > 0 && (
          <span className="text-sm text-muted">
            {toBn(q.timesAnswered)} জন উত্তর দিয়েছে, ঠিক {toBn(Math.round((q.timesCorrect / q.timesAnswered) * 100))}%
          </span>
        )}
      </div>
    </div>
  );
}

function QuestionText({ q }: { q: BankQuestion }) {
  return (
    <div className="space-y-1 text-[15px] text-text">
      {q.questionText && <p className="whitespace-pre-wrap">{q.questionText}</p>}
      {q.qtype !== "CQ" && q.options.some(Boolean) && (
        <ol className="grid grid-cols-1 gap-x-4 sm:grid-cols-2">
          {q.options.map((o, i) => (
            <li key={i} className={q.answer === i ? "font-semibold text-success-ink" : ""}>
              ({ANSWER_LETTERS[i]}) {o}
            </li>
          ))}
        </ol>
      )}
      {q.qtype === "CQ" &&
        q.cqParts.map((c) => (
          <p key={c.label} className="whitespace-pre-wrap">
            ({c.label}) {c.text} <span className="text-muted">[{toBn(c.marks)}]</span>
          </p>
        ))}
    </div>
  );
}

export function placeText(t: Taxonomy | null, q: { classId: string; subjectId: string; chapterId: string | null; topicId: string | null; subtopicId?: string | null }) {
  if (!t) return "";
  const cls = t.classes.find((c) => c.id === q.classId)?.name;
  const sub = t.subjects.find((s) => s.id === q.subjectId)?.name;
  const ch = t.chapters.find((c) => c.id === q.chapterId);
  const tp = topicLabel(t, t.topics.find((x) => x.id === q.topicId)) || undefined;
  const st = subtopicLabel(t, ((t as { subtopics?: TaxonomyNode[] }).subtopics ?? []).find((x) => x.id === q.subtopicId)) || undefined;
  return [cls, sub, ch ? chapterLabel(ch) : "অধ্যায় ঠিক হয়নি", tp, st].filter(Boolean).join(" › ");
}
