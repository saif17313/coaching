"use client";
import React, { useId, useState } from "react";
import toast from "react-hot-toast";
import { Plus, Check, X } from "lucide-react";
import { IconBtn, cx, inputCls } from "../ui";
import { saveTaxonomyNodeAction } from "@/app/actions/question-bank";
import { TAXONOMY_LABEL, chapterLabel, type Taxonomy, type TaxonomyLevel, type TaxonomyNode } from "@/lib/question-bank/model";
import { subtopicLabel, topicLabel } from "@/shared/topic-numbers.mjs";

export interface PlacementValue {
  classId: string | null;
  subjectId: string | null;
  chapterId: string | null;
  topicId: string | null;
  /** subtopic under the topic (preset syllabus); optional for older callers */
  subtopicId?: string | null;
}

export const EMPTY_PLACEMENT: PlacementValue = { classId: null, subjectId: null, chapterId: null, topicId: null, subtopicId: null };

interface Props {
  taxonomy: Taxonomy | null;
  value: PlacementValue;
  onChange: (v: PlacementValue) => void;
  /** reload the lists after something was added */
  onAdded: () => Promise<unknown>;
  /** let the teacher add a new subject, chapter or topic from here */
  allowAdd?: boolean;
  /** filter mode: every level may stay "all" */
  forFilter?: boolean;
  compact?: boolean;
}

/** শ্রেণি > বিষয় > অধ্যায় > টপিক, each list limited to the level above it. */
export function PlacementPicker({ taxonomy, value, onChange, onAdded, allowAdd = true, forFilter = false, compact = false }: Props) {
  const subjects = (taxonomy?.subjects ?? []).filter((s) => s.parentId === value.classId);
  const chapters = (taxonomy?.chapters ?? []).filter((c) => c.parentId === value.subjectId);
  const topics = (taxonomy?.topics ?? []).filter((t) => t.parentId === value.chapterId);
  const subtopics = ((taxonomy as { subtopics?: TaxonomyNode[] } | null)?.subtopics ?? []).filter((s) => s.parentId === value.topicId);
  const subtopicId = useId();
  const any = forFilter ? "সব" : "বাছুন";

  const set = (level: TaxonomyLevel, id: string | null) => {
    if (level === "class") onChange({ classId: id, subjectId: null, chapterId: null, topicId: null, subtopicId: null });
    else if (level === "subject") onChange({ ...value, subjectId: id, chapterId: null, topicId: null, subtopicId: null });
    else if (level === "chapter") onChange({ ...value, chapterId: id, topicId: null, subtopicId: null });
    else onChange({ ...value, topicId: id, subtopicId: null });
  };

  return (
    <div className={cx("grid gap-3", compact ? "grid-cols-1 sm:grid-cols-2 lg:grid-cols-4" : "grid-cols-1 sm:grid-cols-2")}>
      <Level level="class" nodes={taxonomy?.classes ?? []} value={value.classId} any={any} parentId={null} disabled={!taxonomy} onSelect={set} onAdded={onAdded} allowAdd={allowAdd} />
      <Level level="subject" nodes={subjects} value={value.subjectId} any={any} parentId={value.classId} disabled={!value.classId} onSelect={set} onAdded={onAdded} allowAdd={allowAdd} />
      <Level
        level="chapter"
        nodes={chapters}
        value={value.chapterId}
        any={forFilter ? "সব" : "পরে ঠিক করব"}
        parentId={value.subjectId}
        disabled={!value.subjectId}
        onSelect={set}
        onAdded={onAdded}
        allowAdd={allowAdd}
      />
      <Level level="topic" nodes={topics} labelOf={(n) => topicLabel(taxonomy, n)} value={value.topicId} any={forFilter ? "সব" : "নেই"} parentId={value.chapterId} disabled={!value.chapterId} onSelect={set} onAdded={onAdded} allowAdd={allowAdd} />
      {value.topicId && subtopics.length > 0 && (
        <div className="grid min-w-0 gap-1.5">
          <div className="flex min-h-6 items-center">
            <label htmlFor={subtopicId} className="text-sm font-semibold text-muted">সাবটপিক</label>
          </div>
          <select id={subtopicId} className={inputCls} value={value.subtopicId ?? ""} onChange={(e) => onChange({ ...value, subtopicId: e.target.value || null })}>
            <option value="">{forFilter ? "সব" : "নেই"}</option>
            {subtopics.map((s) => (
              <option key={s.id} value={s.id}>{subtopicLabel(taxonomy, s)}</option>
            ))}
          </select>
        </div>
      )}
    </div>
  );
}

function Level({
  level,
  nodes,
  value,
  any,
  parentId,
  disabled,
  onSelect,
  onAdded,
  allowAdd,
  labelOf,
}: {
  level: TaxonomyLevel;
  nodes: TaxonomyNode[];
  /** how an item reads in the list (topics carry their chapter number) */
  labelOf?: (n: TaxonomyNode) => string;
  value: string | null;
  any: string;
  parentId: string | null;
  disabled: boolean;
  onSelect: (level: TaxonomyLevel, id: string | null) => void;
  onAdded: () => Promise<unknown>;
  allowAdd: boolean;
}) {
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [no, setNo] = useState("");
  const [busy, setBusy] = useState(false);
  const label = TAXONOMY_LABEL[level];

  const add = async () => {
    if (!name.trim()) return;
    setBusy(true);
    const n = Number(no.replace(/[০-৯]/g, (d) => String("০১২৩৪৫৬৭৮৯".indexOf(d))));
    const res = await saveTaxonomyNodeAction({
      level,
      parentId,
      name: name.trim(),
      chapterNo: level === "chapter" && no.trim() && Number.isFinite(n) ? Math.round(n) : null,
    });
    setBusy(false);
    if (!res.success) {
      toast.error(res.message);
      return;
    }
    await onAdded();
    onSelect(level, res.data.id);
    toast.success(`নতুন ${label} যোগ হয়েছে।`);
    setAdding(false);
    setName("");
    setNo("");
  };

  const selectId = useId();
  return (
    <div className="grid min-w-0 gap-1.5">
      <div className="flex min-h-6 items-center justify-between gap-2">
        <label htmlFor={selectId} className="text-sm font-semibold text-muted">
          {label}
        </label>
        {allowAdd && !disabled && !adding && (level !== "class" ? !!parentId : true) && (
          <button type="button" onClick={() => setAdding(true)} className="inline-flex min-h-8 items-center gap-1 rounded-lg px-2 text-sm font-semibold text-primary hover:bg-primary-tint">
            <Plus className="h-4 w-4" aria-hidden /> নতুন
          </button>
        )}
      </div>
      {adding ? (
        <div className="flex gap-1">
          {level === "chapter" && <input value={no} onChange={(e) => setNo(e.target.value)} placeholder="নং" aria-label="অধ্যায় নম্বর" className={cx(inputCls, "w-16 px-2")} />}
          <input
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") void add();
              if (e.key === "Escape") {
                e.stopPropagation();
                setAdding(false);
              }
            }}
            placeholder={`নতুন ${label}-এর নাম`}
            aria-label={`নতুন ${label}-এর নাম`}
            className={inputCls}
          />
          <IconBtn icon={Check} label={`${label} যোগ করুন`} disabled={busy || !name.trim()} onClick={add} className="bg-primary text-on-primary hover:bg-primary-dark hover:text-on-primary" />
          <IconBtn icon={X} label="বাদ দিন" onClick={() => setAdding(false)} />
        </div>
      ) : (
        <select id={selectId} value={value ?? ""} disabled={disabled} onChange={(e) => onSelect(level, e.target.value || null)} className={cx(inputCls, "disabled:bg-sunken disabled:text-muted")}>
          <option value="">{any}</option>
          {nodes.map((n) => (
            <option key={n.id} value={n.id}>
              {level === "chapter" ? chapterLabel(n) : labelOf ? labelOf(n) : n.name}
              {n.questionCount ? ` (${n.questionCount.toLocaleString("bn-BD")})` : ""}
            </option>
          ))}
        </select>
      )}
    </div>
  );
}
