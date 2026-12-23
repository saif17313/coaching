"use client";
import React, { useState } from "react";
import toast from "react-hot-toast";
import { ImagePlus, Plus, X } from "lucide-react";
import { Modal } from "./Modal";
import { Btn, Check, IconBtn, cx, inputCls, textareaCls } from "../ui";
import { PlacementPicker, type PlacementValue } from "./PlacementPicker";
import { DifficultyPicker, TagsPicker } from "./LabelsPicker";
import { CqEditor, Input, Section, Toggle, toAscii, trimOptions } from "./QuestionEditor";
import { PartImage } from "../PartImage";
import { storeParts } from "../../lib/cloud";
import { addManualQuestionAction } from "@/app/actions/question-bank";
import { ANSWER_LETTERS, CQ_LABELS, QTYPES, QTYPE_LABEL, type CqPart, type Difficulty, type QType, type Taxonomy } from "@/lib/question-bank/model";
import type { Part } from "../../lib/types";

interface Props {
  taxonomy: Taxonomy | null;
  reloadTaxonomy: () => Promise<unknown>;
  initialPlace: PlacementValue;
  onClose: () => void;
  onAdded: () => void;
}

/** One question typed in by hand, with an optional picture (a CQ, or an MCQ that wasn't on a paper). */
export function ManualAdd({ taxonomy, reloadTaxonomy, initialPlace, onClose, onAdded }: Props) {
  const [qtype, setQtype] = useState<QType>("CQ");
  const [place, setPlace] = useState<PlacementValue>(initialPlace);
  const [text, setText] = useState("");
  const [image, setImage] = useState<Part | null>(null);
  const [options, setOptions] = useState(["", "", "", ""]);
  const [answer, setAnswer] = useState<number | null>(null);
  const [cq, setCq] = useState<CqPart[]>(CQ_LABELS.map((label, i) => ({ label, marks: [1, 2, 3, 4][i], text: "", hint: "" })));
  const [explanation, setExplanation] = useState("");
  const [difficulty, setDifficulty] = useState<Difficulty | null>(null);
  const [tags, setTags] = useState<string[]>([]);
  const [boardName, setBoardName] = useState("");
  const [boardYear, setBoardYear] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [again, setAgain] = useState(false);
  const isCq = qtype === "CQ";

  const pickImage = async (file: File) => {
    if (!file.type.startsWith("image/")) {
      toast.error("একটা ছবি বাছাই করুন।");
      return;
    }
    const src = await new Promise<string>((res, rej) => {
      const r = new FileReader();
      r.onload = () => res(String(r.result));
      r.onerror = () => rej(r.error);
      r.readAsDataURL(file);
    });
    const img = new Image();
    img.src = src;
    await img.decode().catch(() => undefined);
    if (!img.naturalWidth) {
      toast.error("ছবিটা খোলা যায়নি।");
      return;
    }
    // a picture of one question is about half a page wide on the paper
    setImage({ src, w: img.naturalWidth, h: img.naturalHeight, pageWidth: img.naturalWidth * 2, numberW: 0, lineTop: 0, lineH: 0, opts: null });
  };

  const reset = () => {
    setText("");
    setImage(null);
    setOptions(["", "", "", ""]);
    setAnswer(null);
    setCq((list) => list.map((c) => ({ ...c, text: "", hint: "" })));
    setExplanation("");
  };

  const submit = async () => {
    if (!place.classId || !place.subjectId) {
      toast.error("শ্রেণি আর বিষয় বাছাই করুন।");
      return;
    }
    const year = boardYear.trim() ? Number(toAscii(boardYear.trim())) : null;
    if (year !== null && (!Number.isInteger(year) || year < 1990 || year > 2100)) {
      toast.error("বোর্ডের সালটা ঠিক করে লিখুন, যেমন ২০২৪।");
      return;
    }
    try {
      setBusy("ছবি রাখছি...");
      const parts = image ? await storeParts([image]) : [];
      setBusy("সেভ করছি...");
      const res = await addManualQuestionAction({
        qtype,
        placement: { classId: place.classId, subjectId: place.subjectId, chapterId: place.chapterId, topicId: place.topicId, subtopicId: place.subtopicId ?? null },
        labels: { difficulty, tags, boardName, boardYear: year },
        parts,
        questionText: text,
        options: isCq ? [] : trimOptions(options),
        answer: isCq ? null : answer,
        explanation,
        cqParts: isCq ? cq.filter((c) => c.text.trim() || c.hint.trim()) : [],
      });
      if (!res.success) throw new Error(res.message);
      toast.success("প্রশ্নটা ব্যাংকে উঠেছে।");
      onAdded();
      void reloadTaxonomy();
      if (again) reset();
      else onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "সেভ করা যায়নি।");
    } finally {
      setBusy(null);
    }
  };

  return (
    <Modal
      title="হাতে প্রশ্ন যোগ করা"
      description="ছাপা প্রশ্নপত্রে নেই এমন সৃজনশীল বা MCQ এখানে লিখে ব্যাংকে তুলুন।"
      onClose={onClose}
      wide
      footer={
        <>
          <div className="sm:mr-auto">
            <Check checked={again} onChange={setAgain}>
              সেভের পর আরেকটা যোগ করব
            </Check>
          </div>
          <Btn variant="ghost" disabled={!!busy} onClick={onClose}>
            বাতিল
          </Btn>
          <Btn variant="primary" icon={Plus} busy={!!busy} onClick={submit}>
            {busy ?? "ব্যাংকে যোগ করো"}
          </Btn>
        </>
      }
    >
      <div className="space-y-5">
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

        <Section label={isCq ? "উদ্দীপক" : "প্রশ্ন"}>
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} aria-label={isCq ? "উদ্দীপক" : "প্রশ্ন"} className={textareaCls} />
          {image ? (
            <div className="relative rounded-2xl border border-line bg-sunken p-3 pr-14">
              <PartImage part={image} />
              <IconBtn icon={X} label="ছবি বাদ দাও" danger onClick={() => setImage(null)} className="absolute right-1 top-1" />
            </div>
          ) : (
            <label className="inline-flex min-h-12 w-fit cursor-pointer items-center gap-2 rounded-xl border border-dashed border-line-strong px-4 text-[15px] font-medium text-muted transition-colors duration-150 ease-out hover:border-primary hover:text-primary focus-within:outline-2 focus-within:outline-primary sm:min-h-10">
              <ImagePlus className="h-5 w-5" aria-hidden /> ছবি দাও (ঐচ্ছিক)
              <input
                type="file"
                accept="image/*"
                className="sr-only"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void pickImage(f);
                  e.target.value = "";
                }}
              />
            </label>
          )}
        </Section>

        {!isCq && (
          <>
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
            <Section label="সঠিক উত্তর">
              <div className="flex flex-wrap gap-2">
                {ANSWER_LETTERS.map((l, i) => (
                  <Toggle key={l} on={answer === i} onClick={() => setAnswer(answer === i ? null : i)}>
                    {l}
                  </Toggle>
                ))}
              </div>
            </Section>
          </>
        )}
        {isCq && <CqEditor value={cq} onChange={setCq} />}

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
        <Section label="ব্যাখ্যা বা সমাধান">
          <textarea value={explanation} onChange={(e) => setExplanation(e.target.value)} rows={2} className={textareaCls} />
        </Section>

      </div>
    </Modal>
  );
}
