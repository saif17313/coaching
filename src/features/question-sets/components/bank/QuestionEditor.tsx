"use client";
import React, { useState } from "react";
import toast from "react-hot-toast";
import { Save, Trash2 } from "lucide-react";
import { Modal } from "./Modal";
import { Btn, Chip, ConfirmDialog, cx, inputCls, textareaCls } from "../ui";
import { PlacementPicker, type PlacementValue } from "./PlacementPicker";
import { DifficultyPicker, TagsPicker } from "./LabelsPicker";
import { PartImage } from "../PartImage";
import { deleteQuestionsAction, updateQuestionAction } from "@/app/actions/question-bank";
import {
  ANSWER_LETTERS,
  CQ_LABELS,
  QTYPES,
  QTYPE_LABEL,
  type BankQuestion,
  type CqPart,
  type Difficulty,
  type QType,
  type Taxonomy,
} from "@/lib/question-bank/model";

interface Props {
  question: BankQuestion;
  taxonomy: Taxonomy | null;
  reloadTaxonomy: () => Promise<unknown>;
  onClose: () => void;
  onSaved: (q: BankQuestion) => void;
  onDeleted: (id: string) => void;
}

const emptyCq = (): CqPart[] => CQ_LABELS.map((label, i) => ({ label, marks: [1, 2, 3, 4][i], text: "", hint: "" }));

/** Everything a teacher can change on one question. */
export function QuestionEditor({ question: q, taxonomy, reloadTaxonomy, onClose, onSaved, onDeleted }: Props) {
  const [qtype, setQtype] = useState<QType>(q.qtype);
  const [place, setPlace] = useState<PlacementValue>({ classId: q.classId, subjectId: q.subjectId, chapterId: q.chapterId, topicId: q.topicId, subtopicId: q.subtopicId });
  const [answer, setAnswer] = useState<number | null>(q.answer);
  const [difficulty, setDifficulty] = useState<Difficulty | null>(q.difficulty);
  const [tags, setTags] = useState<string[]>(q.tags);
  const [boardName, setBoardName] = useState(q.boardName);
  const [boardYear, setBoardYear] = useState(q.boardYear ? String(q.boardYear) : "");
  const [text, setText] = useState(q.questionText);
  const [options, setOptions] = useState<string[]>([0, 1, 2, 3].map((i) => q.options[i] ?? ""));
  const [explanation, setExplanation] = useState(q.explanation);
  const [cq, setCq] = useState<CqPart[]>(q.cqParts.length ? q.cqParts : emptyCq());
  const [busy, setBusy] = useState<"save" | "delete" | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const isCq = qtype === "CQ";
  const year = boardYear.trim() ? Number(toAscii(boardYear.trim())) : null;

  const save = async () => {
    if (!place.classId || !place.subjectId) {
      toast.error("শ্রেণি আর বিষয় বাছাই করুন।");
      return;
    }
    if (year !== null && (!Number.isInteger(year) || year < 1990 || year > 2100)) {
      toast.error("বোর্ডের সালটা ঠিক করে লিখুন, যেমন ২০২৪।");
      return;
    }
    setBusy("save");
    const res = await updateQuestionAction(q.id, {
      qtype,
      classId: place.classId,
      subjectId: place.subjectId,
      chapterId: place.chapterId,
      topicId: place.topicId,
      subtopicId: place.topicId ? (place.subtopicId ?? null) : null,
      answer: isCq ? null : answer,
      difficulty,
      tags,
      boardName,
      boardYear: year,
      questionText: text,
      options: isCq ? [] : trimOptions(options),
      explanation,
      cqParts: isCq ? cq.filter((c) => c.text.trim() || c.hint.trim()) : [],
    });
    setBusy(null);
    if (!res.success) {
      toast.error(res.message);
      return;
    }
    toast.success(res.data.status === "READY" ? "সেভ হয়েছে, প্রশ্নটা প্রস্তুত।" : "সেভ হয়েছে। উত্তর আর অধ্যায় দিলে প্রশ্নটা প্রস্তুত হবে।");
    onSaved(res.data);
    void reloadTaxonomy();
    onClose();
  };

  const remove = async () => {
    setBusy("delete");
    const res = await deleteQuestionsAction([q.id]);
    setBusy(null);
    setConfirmDelete(false);
    if (!res.success) {
      toast.error(res.message);
      return;
    }
    toast.success("প্রশ্নটা মুছে গেছে।");
    onDeleted(q.id);
    void reloadTaxonomy();
    onClose();
  };

  return (
    <Modal
      title="প্রশ্ন ঠিক করা"
      description={q.status === "DRAFT" ? "খসড়া: উত্তর আর অধ্যায় দিলে প্রশ্নটা প্রস্তুত হবে।" : undefined}
      onClose={onClose}
      wide
      footer={
        <>
          <Btn variant="danger" icon={Trash2} disabled={!!busy} onClick={() => setConfirmDelete(true)} className="sm:mr-auto">
            মুছে ফেলো
          </Btn>
          <Btn variant="ghost" disabled={!!busy} onClick={onClose}>
            বাতিল
          </Btn>
          <Btn variant="primary" icon={Save} busy={busy === "save"} disabled={!!busy} onClick={save}>
            সেভ করো
          </Btn>
        </>
      }
    >
      <div className="space-y-5">
        {q.parts.length > 0 && (
          <div className="space-y-1 rounded-2xl border border-line bg-sunken p-3">
            {q.parts.map((p, i) => (
              <PartImage key={i} part={p} />
            ))}
          </div>
        )}

        <Section label="ধরন">
          <div className="flex flex-wrap gap-1.5">
            {QTYPES.map((t) => (
              <Toggle key={t} on={qtype === t} onClick={() => setQtype(t)}>
                {QTYPE_LABEL[t]}
              </Toggle>
            ))}
          </div>
        </Section>

        <Section label="ব্যাংকের কোথায়">
          <PlacementPicker taxonomy={taxonomy} value={place} onChange={setPlace} onAdded={reloadTaxonomy} compact />
        </Section>

        {!isCq && (
          <Section label="সঠিক উত্তর">
            <div className="flex flex-wrap gap-2">
              {ANSWER_LETTERS.map((l, i) => (
                <Toggle key={l} on={answer === i} onClick={() => setAnswer(answer === i ? null : i)}>
                  {l}
                </Toggle>
              ))}
            </div>
          </Section>
        )}

        <Section label="কঠিনতা">
          <DifficultyPicker value={difficulty} onChange={setDifficulty} />
        </Section>
        <Section label="ট্যাগ">
          <TagsPicker value={tags} onChange={setTags} />
        </Section>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Input label="বোর্ড বা পরীক্ষার নাম" value={boardName} onChange={setBoardName} placeholder="যেমন: ঢাকা বোর্ড" />
          <Input label="সাল" value={boardYear} onChange={setBoardYear} placeholder="যেমন: ২০২৪" />
        </div>

        <Section label={q.parts.length ? "প্রশ্নের লেখা (খোঁজার জন্য, না দিলেও চলে)" : "প্রশ্নের লেখা"}>
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} className={textareaCls} />
        </Section>

        {!isCq && !q.parts.length && (
          <Section label="অপশন">
            <div className="grid gap-2 sm:grid-cols-2">
              {options.map((o, i) => (
                <label key={i} className="flex items-center gap-2 text-base font-semibold text-text">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-sunken">{ANSWER_LETTERS[i]}</span>
                  <input
                    value={o}
                    aria-label={`অপশন ${ANSWER_LETTERS[i]}`}
                    onChange={(e) => setOptions((list) => list.map((x, j) => (j === i ? e.target.value : x)))}
                    className={cx(inputCls, "font-normal")}
                  />
                </label>
              ))}
            </div>
          </Section>
        )}

        {isCq && <CqEditor value={cq} onChange={setCq} />}

        <Section label="ব্যাখ্যা বা সমাধান">
          <textarea value={explanation} onChange={(e) => setExplanation(e.target.value)} rows={2} className={textareaCls} />
        </Section>

      </div>
      <ConfirmDialog
        open={confirmDelete}
        title="প্রশ্নটা একেবারে মুছবেন?"
        confirm={busy === "delete" ? "মুছছি…" : "প্রশ্নটা মুছে ফেলো"}
        danger
        onCancel={() => setConfirmDelete(false)}
        onConfirm={() => void remove()}
      >
        প্রশ্নটা আর এর ছবি ব্যাংক থেকে চলে যাবে, আর ফেরানো যাবে না।
      </ConfirmDialog>
    </Modal>
  );
}

export function CqEditor({ value, onChange }: { value: CqPart[]; onChange: (v: CqPart[]) => void }) {
  const set = (i: number, patch: Partial<CqPart>) => onChange(value.map((c, j) => (j === i ? { ...c, ...patch } : c)));
  return (
    <Section label="সৃজনশীলের অংশ">
      <div className="space-y-2">
        {value.map((c, i) => (
          <div key={c.label} className="grid gap-2 rounded-2xl border border-line bg-card p-3">
            <div className="flex items-center gap-2 text-base font-semibold text-text">
              ({c.label})
              <label className="ml-auto flex items-center gap-2 text-[15px] font-normal text-muted">
                নম্বর
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={100}
                  value={c.marks}
                  onChange={(e) => set(i, { marks: Math.max(0, Math.min(100, Number(e.target.value) || 0)) })}
                  className={cx(inputCls, "w-20")}
                />
              </label>
            </div>
            <textarea value={c.text} onChange={(e) => set(i, { text: e.target.value })} rows={2} placeholder="প্রশ্ন" aria-label={`(${c.label}) প্রশ্ন`} className={textareaCls} />
            <textarea value={c.hint} onChange={(e) => set(i, { hint: e.target.value })} rows={1} placeholder="উত্তরের সংকেত (ঐচ্ছিক)" aria-label={`(${c.label}) উত্তরের সংকেত`} className={textareaCls} />
          </div>
        ))}
      </div>
    </Section>
  );
}

export function Section({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-2">
      <span className="text-[15px] font-semibold text-text">{label}</span>
      {children}
    </div>
  );
}

export function Input({ label, value, onChange, placeholder }: { label: string; value: string; onChange: (v: string) => void; placeholder?: string }) {
  return (
    <label className="grid gap-2 text-[15px] font-semibold text-text">
      {label}
      <input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className={cx(inputCls, "font-normal")} />
    </label>
  );
}

export function Toggle({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <Chip on={on} onClick={onClick}>
      {children}
    </Chip>
  );
}

export const toAscii = (s: string) => s.replace(/[০-৯]/g, (d) => String("০১২৩৪৫৬৭৮৯".indexOf(d)));

/** Keeps four options when any is filled, none otherwise. */
export function trimOptions(o: string[]): string[] {
  return o.some((x) => x.trim()) ? o.map((x) => x.trim()) : [];
}
