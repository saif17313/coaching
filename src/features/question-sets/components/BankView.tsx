"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import toast from "react-hot-toast";
import {
  X,
  Shuffle,
  Trash2,
  Library,
  Search,
  FolderInput,
  Gauge,
  Tags,
  CheckCircle2,
  Plus,
  FolderTree,
  Download,
  RotateCcw,
  Send,
  ListChecks,
} from "lucide-react";
import { QuestionCard } from "./bank/QuestionCard";
import { QuestionEditor } from "./bank/QuestionEditor";
import { ManualAdd } from "./bank/ManualAdd";
import { ImportOld } from "./bank/ImportOld";
import { TaxonomyManager } from "./bank/TaxonomyManager";
import { Modal } from "./bank/Modal";
import { Btn, Card, Chip, ConfirmDialog, EmptyState, IconBtn, SelectField, Skeleton, cx, inputCls } from "./ui";
import { EMPTY_PLACEMENT, PlacementPicker, type PlacementValue } from "./bank/PlacementPicker";
import { DifficultyPicker, TagsPicker } from "./bank/LabelsPicker";
import { cardsToItems } from "../lib/cloud";
import { listItems } from "../lib/store";
import { toBn } from "../lib/layout";
import type { BankItem } from "../lib/types";
import { bulkUpdateQuestionsAction, deleteQuestionsAction, listAllMatchingAction, listQuestionsAction, listUploadsAction } from "@/app/actions/question-bank";
import { MAX_PRACTICE_QUESTIONS } from "@/lib/practice/model";
import {
  DIFFICULTIES,
  DIFFICULTY_LABEL,
  QTYPES,
  QTYPE_LABEL,
  STATUSES,
  STATUS_LABEL,
  SUGGESTED_TAGS,
  type BankCard,
  type BankFilter,
  type BankQuestion,
  type BulkPatchInput,
  type Difficulty,
  type QStatus,
  type QType,
  type Taxonomy,
} from "@/lib/question-bank/model";

interface Props {
  refreshKey: number;
  taxonomy: Taxonomy | null;
  reloadTaxonomy: () => Promise<unknown>;
  onUse: (items: BankItem[]) => void;
  /** send the chosen questions to students as a practice PDF */
  onPractice?: (items: BankItem[]) => void;
  onUpload: () => void;
}

interface Filters {
  place: PlacementValue;
  chapterNone: boolean;
  qtype: QType | null;
  difficulty: Difficulty | null;
  status: QStatus | null;
  tag: string | null;
  uploadId: string | null;
  search: string;
}

const NO_FILTERS: Filters = { place: EMPTY_PLACEMENT, chapterNone: false, qtype: null, difficulty: null, status: null, tag: null, uploadId: null, search: "" };

type Bulk = "move" | "difficulty" | "addTags" | "removeTags" | null;
type Dialog = { kind: "edit"; q: BankQuestion } | { kind: "add" } | { kind: "import" } | { kind: "tree" } | null;
type BulkPatch = Omit<BulkPatchInput, "ids">;

/** Cards that continue across a page boundary (one passage) are joined into one. */
export function mergeCards(prev: BankCard[], next: BankCard[]): BankCard[] {
  const out = [...prev];
  const at = new Map(out.map((c, i) => [c.id, i]));
  for (const c of next) {
    const i = at.get(c.id);
    if (i === undefined) {
      at.set(c.id, out.length);
      out.push(c);
    } else {
      const seen = new Set(out[i].questions.map((q) => q.id));
      out[i] = {
        ...out[i],
        questions: [...out[i].questions, ...c.questions.filter((q) => !seen.has(q.id))].sort((a, b) => (a.stimulusOrder ?? 0) - (b.stimulusOrder ?? 0)),
      };
    }
  }
  return out;
}

export function BankView({ refreshKey, taxonomy, reloadTaxonomy, onUse, onPractice, onUpload }: Props) {
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const [searchText, setSearchText] = useState("");
  const [cards, setCards] = useState<BankCard[] | null>(null);
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [uploads, setUploads] = useState<{ id: string; sourceName: string; questionCount: number }[]>([]);
  const [sel, setSel] = useState<Map<string, BankCard>>(new Map());
  const [bulk, setBulk] = useState<Bulk>(null);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [working, setWorking] = useState(false);
  const [oldCount, setOldCount] = useState(0);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const loadSeq = useRef(0);

  const query = useCallback(
    (p: number): BankFilter => ({
      classId: filters.place.classId,
      subjectId: filters.place.subjectId,
      chapterId: filters.chapterNone ? null : filters.place.chapterId,
      topicId: filters.chapterNone ? null : filters.place.topicId,
      subtopicId: filters.chapterNone ? null : (filters.place.subtopicId ?? null),
      chapterNone: filters.chapterNone,
      qtype: filters.qtype,
      difficulty: filters.difficulty,
      status: filters.status,
      tag: filters.tag,
      uploadId: filters.uploadId,
      search: filters.search,
      page: p,
    }),
    [filters]
  );

  const load = useCallback(
    async (p: number) => {
      const seq = ++loadSeq.current;
      setLoading(true);
      const res = await listQuestionsAction(query(p));
      if (seq !== loadSeq.current) return;
      setLoading(false);
      if (!res.success) {
        toast.error(res.message);
        if (p === 0) setCards([]);
        return;
      }
      setCards((prev) => (p === 0 || !prev ? res.data.cards : mergeCards(prev, res.data.cards)));
      setPage(p);
      setHasMore(res.data.hasMore);
    },
    [query]
  );

  useEffect(() => {
    void load(0);
  }, [load, refreshKey]);

  const loadSide = useCallback(() => {
    void listUploadsAction().then((r) => {
      if (r.success) setUploads(r.data);
    });
    listItems()
      .then((items) => setOldCount(items.reduce((s, it) => s + it.questions.length, 0)))
      .catch(() => setOldCount(0));
  }, []);
  useEffect(() => {
    loadSide();
  }, [loadSide, refreshKey]);

  // search after the teacher stops typing
  useEffect(() => {
    const t = setTimeout(() => setFilters((f) => (f.search === searchText.trim() ? f : { ...f, search: searchText.trim() })), 400);
    return () => clearTimeout(t);
  }, [searchText]);

  const refresh = () => {
    void load(0);
    void reloadTaxonomy();
    loadSide();
  };

  const selCards = useMemo(() => Array.from(sel.values()), [sel]);
  const selIds = useMemo(() => selCards.flatMap((c) => c.questions.map((q) => q.id)), [selCards]);
  const shown = useMemo(() => cards ?? [], [cards]);
  const allShownSelected = shown.length > 0 && shown.every((c) => sel.has(c.id));
  const filtered = JSON.stringify(filters) !== JSON.stringify(NO_FILTERS);

  const toggle = (list: BankCard[], on: boolean) =>
    setSel((s) => {
      const n = new Map(s);
      list.forEach((c) => (on ? n.set(c.id, c) : n.delete(c.id)));
      return n;
    });

  const replaceQuestion = (q: BankQuestion) => {
    const fix = (c: BankCard) =>
      c.questions.some((x) => x.id === q.id) ? { ...c, questions: c.questions.map((x) => (x.id === q.id ? { ...q, parts: x.parts } : x)) } : c;
    setCards((cs) => cs && cs.map(fix));
    setSel((s) => new Map(Array.from(s.entries()).map(([k, c]) => [k, fix(c)])));
  };
  const dropQuestions = (ids: Set<string>) => {
    const fix = (list: BankCard[]) => list.map((c) => ({ ...c, questions: c.questions.filter((q) => !ids.has(q.id)) })).filter((c) => c.questions.length > 0);
    setCards((cs) => cs && fix(cs));
    setSel((s) => new Map(fix(Array.from(s.values())).map((c) => [c.id, c])));
  };

  const pickForPaper = () => {
    // creative questions come too: the generator prints them in a section of their own
    const { items, skipped } = cardsToItems(selCards, taxonomy, { cq: true });
    if (!items.length) {
      toast.error("বাছাই করা প্রশ্নের কোনোটা কাগজে বসানো যায় না। কাগজে বসে ছবিসহ MCQ, আর ছবি বা লেখাসহ সৃজনশীল।");
      return;
    }
    if (skipped) toast(`${toBn(skipped)}টা প্রশ্ন বাদ গেল: ছবি বা লেখা ছাড়া প্রশ্ন কাগজে বসে না।`, { icon: "ℹ️", duration: 6000 });
    const noAnswer = items.filter((i) => !i.cq).flatMap((i) => i.questions).filter((q) => !q.answer).length;
    if (noAnswer) toast(`${toBn(noAnswer)}টা প্রশ্নের উত্তর দেওয়া নেই, উত্তরপত্রে ফাঁকা থাকবে।`, { icon: "⚠️", duration: 6000 });
    onUse(items);
  };

  const sendToStudents = () => {
    if (!onPractice) return;
    const { items, skipped } = cardsToItems(selCards, taxonomy);
    if (!items.length) {
      toast.error("বাছাই করা প্রশ্নের কোনোটা PDF এ বসানো যায় না। এখন শুধু ছবিসহ MCQ বসে।");
      return;
    }
    const count = items.reduce((t, it) => t + it.questions.length, 0);
    if (count > MAX_PRACTICE_QUESTIONS) {
      toast.error(`একটা প্র্যাকটিস PDF এ সর্বোচ্চ ${toBn(MAX_PRACTICE_QUESTIONS)}টা প্রশ্ন যায়। এখন ${toBn(count)}টা বাছাই করা, কিছু বাদ দিন বা অধ্যায় ধরে ভাগ করুন।`, { duration: 7000 });
      return;
    }
    if (skipped) toast(`${toBn(skipped)}টা প্রশ্ন বাদ গেল: সৃজনশীল আর ছবি ছাড়া প্রশ্ন এখনো PDF এ বসে না।`, { icon: "ℹ️", duration: 6000 });
    onPractice(items);
  };

  // every MCQ the filter finds, not only the loaded page (a whole chapter for a practice PDF)
  const [pickingAll, setPickingAll] = useState(false);
  const selectAllMatching = async () => {
    setPickingAll(true);
    const res = await listAllMatchingAction(query(0));
    setPickingAll(false);
    if (!res.success) {
      toast.error(res.message);
      return;
    }
    toggle(res.data.cards, true);
    toast.success(
      `${toBn(res.data.total)}টা MCQ বাছাই হলো।` +
        (res.data.capped ? ` আরও আছে, একবারে ${toBn(MAX_PRACTICE_QUESTIONS)}টার বেশি নেওয়া যায় না। অধ্যায় বা টপিক ধরে ছোট করুন।` : ""),
      { duration: 6000 }
    );
  };

  const runBulk = async (patch: BulkPatch, done: string) => {
    setWorking(true);
    const res = await bulkUpdateQuestionsAction({ ids: selIds, ...patch });
    setWorking(false);
    if (!res.success) {
      toast.error(res.message);
      return;
    }
    toast.success(done + (res.data.keptDraft ? ` ${toBn(res.data.keptDraft)}টা খসড়াই রইল, কারণ উত্তর বা অধ্যায় নেই।` : ""), { duration: 6000 });
    setBulk(null);
    setSel(new Map());
    refresh();
  };

  const removeSelected = async () => {
    if (!selIds.length) return;
    setWorking(true);
    const res = await deleteQuestionsAction(selIds);
    setWorking(false);
    setConfirmDelete(false);
    if (!res.success) {
      toast.error(res.message);
      return;
    }
    toast.success(`${toBn(res.data.deleted)}টা প্রশ্ন মুছে গেছে।`);
    dropQuestions(new Set(selIds));
    setSel(new Map());
    refresh();
  };

  const tagOptions = useMemo(() => {
    const set = new Set<string>(SUGGESTED_TAGS);
    shown.forEach((c) => c.questions.forEach((q) => q.tags.forEach((t) => set.add(t))));
    if (filters.tag) set.add(filters.tag);
    return Array.from(set);
  }, [shown, filters.tag]);

  const activeFilters = [
    filters.place.classId,
    filters.chapterNone,
    filters.qtype,
    filters.difficulty,
    filters.status,
    filters.tag,
    filters.uploadId,
    filters.search,
  ].filter(Boolean).length;
  const bulkOff = !sel.size || working;

  return (
    <div className="space-y-4 font-bengali">
      {/* ways to add questions */}
      <div className="flex flex-wrap gap-2">
        <Btn variant="primary" icon={Plus} onClick={() => setDialog({ kind: "add" })}>
          হাতে প্রশ্ন যোগ
        </Btn>
        <Btn icon={FolderInput} onClick={onUpload}>
          প্রশ্নপত্র আপলোড
        </Btn>
        <Btn icon={FolderTree} onClick={() => setDialog({ kind: "tree" })}>
          শ্রেণি, বিষয়, অধ্যায় সাজানো
        </Btn>
        {oldCount > 0 && (
          <Btn icon={Download} onClick={() => setDialog({ kind: "import" })}>
            পুরনো {toBn(oldCount)}টা প্রশ্ন আনো
          </Btn>
        )}
      </div>

      {/* what to show */}
      <Card className="space-y-4 p-4 sm:p-5">
        <label className="relative block">
          <span className="sr-only">প্রশ্নের লেখায় খুঁজুন</span>
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-muted" aria-hidden />
          <input
            type="search"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            placeholder="প্রশ্নের লেখায় খুঁজুন"
            className={cx(inputCls, "pl-11")}
          />
        </label>
        <PlacementPicker
          taxonomy={taxonomy}
          value={filters.place}
          onChange={(place) => setFilters((f) => ({ ...f, place, chapterNone: place.chapterId ? false : f.chapterNone }))}
          onAdded={reloadTaxonomy}
          allowAdd={false}
          forFilter
          compact
        />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <SelectField label="ধরন" value={filters.qtype} options={QTYPES.map((t) => [t, QTYPE_LABEL[t]])} onChange={(v) => setFilters((f) => ({ ...f, qtype: v as QType | null }))} />
          <SelectField label="কঠিনতা" value={filters.difficulty} options={DIFFICULTIES.map((d) => [d, DIFFICULTY_LABEL[d]])} onChange={(v) => setFilters((f) => ({ ...f, difficulty: v as Difficulty | null }))} />
          <SelectField label="অবস্থা" value={filters.status} options={STATUSES.map((st) => [st, STATUS_LABEL[st]])} onChange={(v) => setFilters((f) => ({ ...f, status: v as QStatus | null }))} />
          <SelectField label="ট্যাগ" value={filters.tag} options={tagOptions.map((t) => [t, t])} onChange={(tag) => setFilters((f) => ({ ...f, tag }))} />
          <SelectField
            label="কোন প্রশ্নপত্র থেকে"
            value={filters.uploadId}
            options={uploads.map((u) => [u.id, `${u.sourceName} (${toBn(u.questionCount)})`])}
            onChange={(uploadId) => setFilters((f) => ({ ...f, uploadId }))}
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Chip
            on={filters.chapterNone}
            onClick={() => setFilters((f) => ({ ...f, chapterNone: !f.chapterNone, place: { ...f.place, chapterId: null, topicId: null, subtopicId: null } }))}
          >
            শুধু অধ্যায় ঠিক না হওয়াগুলো
          </Chip>
          {filtered && (
            <Btn
              variant="ghost"
              icon={RotateCcw}
              className="ml-auto"
              onClick={() => {
                setFilters(NO_FILTERS);
                setSearchText("");
              }}
            >
              {toBn(activeFilters)}টা ফিল্টার মুছে সব দেখাও
            </Btn>
          )}
        </div>
      </Card>

      {/* list */}
      {cards === null ? (
        <div className="grid gap-3 md:grid-cols-2" aria-busy="true" aria-label="প্রশ্ন আসছে">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-44" />
          ))}
        </div>
      ) : !cards.length ? (
        filtered ? (
          <EmptyState
            icon={Search}
            title="এই ফিল্টারে কোনো প্রশ্ন নেই"
            action={
              <Btn
                icon={RotateCcw}
                onClick={() => {
                  setFilters(NO_FILTERS);
                  setSearchText("");
                }}
              >
                সব প্রশ্ন দেখাও
              </Btn>
            }
          >
            অন্য শ্রেণি, বিষয় বা ট্যাগ বেছে দেখুন।
          </EmptyState>
        ) : (
          <EmptyState
            icon={Library}
            title="প্রশ্ন ব্যাংক এখনো খালি"
            action={
              <>
                <Btn variant="primary" icon={FolderInput} onClick={onUpload}>
                  প্রশ্নপত্র আপলোড করো
                </Btn>
                <Btn icon={Plus} onClick={() => setDialog({ kind: "add" })}>
                  হাতে প্রশ্ন যোগ
                </Btn>
              </>
            }
          >
            প্রশ্নপত্র আপলোড করে উত্তর দিয়ে সেভ করলে, বা হাতে যোগ করলে প্রশ্ন এখানে জমা হবে।
          </EmptyState>
        )
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-[15px] text-muted">
              {toBn(shown.length)}টা কার্ড দেখানো হচ্ছে{hasMore ? ", আরও আছে" : ""}
            </p>
            <Chip on={allShownSelected} onClick={() => toggle(shown, !allShownSelected)} className="ml-auto">
              {allShownSelected ? "দেখানোগুলো বাদ দাও" : "দেখানো সব বাছাই"}
            </Chip>
            {hasMore && filtered && (
              <Btn icon={ListChecks} busy={pickingAll} onClick={() => void selectAllMatching()}>
                {filters.place.chapterId && !filters.place.topicId ? "পুরো অধ্যায়ের সব MCQ বাছাই" : "ফিল্টারের সব MCQ বাছাই"}
              </Btn>
            )}
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            {cards.map((c) => (
              <QuestionCard key={c.id} card={c} taxonomy={taxonomy} selected={sel.has(c.id)} onToggle={(on) => toggle([c], on)} onEdit={(q) => setDialog({ kind: "edit", q })} />
            ))}
          </div>
          {hasMore && (
            <div className="flex justify-center">
              <Btn busy={loading} onClick={() => void load(page + 1)}>
                আরও দেখাও
              </Btn>
            </div>
          )}
        </>
      )}

      {/* what to do with the chosen ones */}
      {sel.size > 0 && (
        <div className="qs-rise sticky bottom-0 z-20 -mx-4 border-t border-line bg-card/95 px-4 py-3 shadow-sheet backdrop-blur sm:mx-0 sm:rounded-2xl sm:border">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-[15px] font-semibold text-text">{toBn(selIds.length)}টা প্রশ্ন বাছাই</p>
            <IconBtn icon={X} label="বাছাই মুছে দাও" onClick={() => setSel(new Map())} />
            {onPractice && (
              <Btn icon={Send} disabled={bulkOff} onClick={sendToStudents} className="ml-auto">
                ছাত্রদের পাঠাও
              </Btn>
            )}
            <Btn variant="primary" icon={Shuffle} disabled={bulkOff} onClick={pickForPaper} className={onPractice ? undefined : "ml-auto"}>
              সেট বানাও
            </Btn>
          </div>
          <div className="-mx-1 mt-2 flex gap-2 overflow-x-auto px-1 pb-1">
            <Btn icon={FolderInput} disabled={bulkOff} onClick={() => setBulk("move")} className="shrink-0">
              সরাও
            </Btn>
            <Btn icon={Gauge} disabled={bulkOff} onClick={() => setBulk("difficulty")} className="shrink-0">
              কঠিনতা
            </Btn>
            <Btn icon={Tags} disabled={bulkOff} onClick={() => setBulk("addTags")} className="shrink-0">
              ট্যাগ যোগ
            </Btn>
            <Btn icon={Tags} disabled={bulkOff} onClick={() => setBulk("removeTags")} className="shrink-0">
              ট্যাগ বাদ
            </Btn>
            <Btn icon={CheckCircle2} disabled={bulkOff} busy={working && !confirmDelete} onClick={() => void runBulk({ status: "READY" }, "প্রস্তুত করা হয়েছে।")} className="shrink-0">
              প্রস্তুত করো
            </Btn>
            <Btn variant="danger" icon={Trash2} disabled={bulkOff} onClick={() => setConfirmDelete(true)} className="shrink-0">
              মুছে ফেলো
            </Btn>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirmDelete}
        title={`${toBn(selIds.length)}টা প্রশ্ন একেবারে মুছবেন?`}
        cancel="না, থাক"
        confirm={working ? "মুছছি…" : `${toBn(selIds.length)}টা মুছে ফেলো`}
        danger
        onCancel={() => setConfirmDelete(false)}
        onConfirm={() => void removeSelected()}
      >
        প্রশ্নগুলো আর তাদের ছবি ব্যাংক থেকে চলে যাবে, আর ফেরানো যাবে না।
      </ConfirmDialog>

      {bulk && (
        <BulkDialog mode={bulk} count={selIds.length} taxonomy={taxonomy} reloadTaxonomy={reloadTaxonomy} working={working} onClose={() => setBulk(null)} onRun={runBulk} />
      )}
      {dialog?.kind === "edit" && (
        <QuestionEditor
          question={dialog.q}
          taxonomy={taxonomy}
          reloadTaxonomy={reloadTaxonomy}
          onClose={() => setDialog(null)}
          onSaved={replaceQuestion}
          onDeleted={(id) => dropQuestions(new Set([id]))}
        />
      )}
      {dialog?.kind === "add" && <ManualAdd taxonomy={taxonomy} reloadTaxonomy={reloadTaxonomy} initialPlace={filters.place} onClose={() => setDialog(null)} onAdded={refresh} />}
      {dialog?.kind === "import" && <ImportOld taxonomy={taxonomy} reloadTaxonomy={reloadTaxonomy} onClose={() => setDialog(null)} onImported={refresh} />}
      {dialog?.kind === "tree" && <TaxonomyManager taxonomy={taxonomy} reload={reloadTaxonomy} onClose={() => setDialog(null)} />}
    </div>
  );
}

function BulkDialog({
  mode,
  count,
  taxonomy,
  reloadTaxonomy,
  working,
  onClose,
  onRun,
}: {
  mode: Exclude<Bulk, null>;
  count: number;
  taxonomy: Taxonomy | null;
  reloadTaxonomy: () => Promise<unknown>;
  working: boolean;
  onClose: () => void;
  onRun: (patch: BulkPatch, done: string) => Promise<void>;
}) {
  const [place, setPlace] = useState<PlacementValue>(EMPTY_PLACEMENT);
  const [difficulty, setDifficulty] = useState<Difficulty | null>(null);
  const [tags, setTags] = useState<string[]>([]);
  const n = toBn(count);
  const title = { move: `${n}টা প্রশ্ন অন্য জায়গায় সরানো`, difficulty: `${n}টা প্রশ্নের কঠিনতা`, addTags: `${n}টা প্রশ্নে ট্যাগ যোগ`, removeTags: `${n}টা প্রশ্ন থেকে ট্যাগ বাদ` }[mode];
  const action = { move: "এখানে সরাও", difficulty: "কঠিনতা বসাও", addTags: "ট্যাগ যোগ করো", removeTags: "ট্যাগ বাদ দাও" }[mode];

  const run = () => {
    if (mode === "move") {
      if (!place.classId || !place.subjectId) {
        toast.error("শ্রেণি আর বিষয় বাছাই করুন।");
        return;
      }
      void onRun({ placement: { classId: place.classId, subjectId: place.subjectId, chapterId: place.chapterId, topicId: place.topicId, subtopicId: place.subtopicId ?? null } }, "সরানো হয়েছে।");
    } else if (mode === "difficulty") void onRun({ difficulty }, "কঠিনতা বসেছে।");
    else if (!tags.length) toast.error("অন্তত একটা ট্যাগ দিন।");
    else void onRun(mode === "addTags" ? { addTags: tags } : { removeTags: tags }, mode === "addTags" ? "ট্যাগ যোগ হয়েছে।" : "ট্যাগ বাদ গেছে।");
  };

  return (
    <Modal
      title={title}
      onClose={onClose}
      footer={
        <>
          <Btn variant="ghost" onClick={onClose}>
            না, থাক
          </Btn>
          <Btn variant="primary" busy={working} onClick={run}>
            {action}
          </Btn>
        </>
      }
    >
      {mode === "move" && <PlacementPicker taxonomy={taxonomy} value={place} onChange={setPlace} onAdded={reloadTaxonomy} />}
      {mode === "difficulty" && <DifficultyPicker value={difficulty} onChange={setDifficulty} />}
      {(mode === "addTags" || mode === "removeTags") && <TagsPicker value={tags} onChange={setTags} />}
    </Modal>
  );
}
