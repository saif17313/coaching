"use client";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, ArrowRight, CheckCircle2, Combine, Crop, FileUp, Loader2, MousePointer2, PlusSquare, RefreshCw, Scissors, SplitSquareVertical, Trash2, type LucideIcon } from "lucide-react";
import { BoxEditor, asKind, kindColor, kindOf, type BoxKind, type BoxLabel } from "./BoxEditor";
import { CornerEditor } from "./CornerEditor";
import { Btn, Card, Check, ConfirmDialog, Field, Notice, Pill, Segmented, SelectField, StatusChip, Tabs, cx, inputCls } from "./ui";
import { applyCq, applySolutions, autoHeadY, boxHasOptions, detectOnCanvas, flattenCanvas, loadFileAsCanvases, looksLikeCq, newId, orderBoxes, pageCorners, pageText, resetBoxes, splitPoint, straighten } from "../lib/image";
import type { Quad } from "../lib/flatten";
import { isErase, type Box, type PageDoc } from "../lib/types";
import { toBn } from "../lib/layout";
import { EMPTY_PLACEMENT, PlacementPicker, type PlacementValue } from "./bank/PlacementPicker";
import { DifficultyPicker, TagsPicker } from "./bank/LabelsPicker";
import type { Difficulty, Taxonomy } from "@/lib/question-bank/model";

export interface ExtractMeta {
  source: string;
  /** where the questions go in the bank */
  placement: PlacementValue;
  qtype: "MCQ" | "MCQ_MULTI" | "CQ";
  difficulty: Difficulty | null;
  tags: string[];
}

export const EMPTY_META: ExtractMeta = { source: "", placement: EMPTY_PLACEMENT, qtype: "MCQ", difficulty: null, tags: [] };

interface Props {
  pages: PageDoc[];
  setPages: React.Dispatch<React.SetStateAction<PageDoc[]>>;
  meta: ExtractMeta;
  setMeta: React.Dispatch<React.SetStateAction<ExtractMeta>>;
  taxonomy: Taxonomy | null;
  reloadTaxonomy: () => Promise<unknown>;
  onCrop: () => void;
}

const KIND_LABEL: Record<BoxKind, string> = { question: "প্রশ্ন", stimulus: "উদ্দীপক", options: "অপশন (ক খ গ ঘ)", continuation: "আগের প্রশ্নের বাকি অংশ", erase: "মুছে ফেলার জায়গা" };
/** an MCQ is built of up to three boxes: its উদ্দীপক, the question, and its options; a box can also be the rest of a question cut by a column or page */
const MCQ_KINDS: BoxKind[] = ["question", "stimulus", "options", "continuation", "erase"];
/** what a drag on the page draws: the three parts of an MCQ */
const DRAW_KINDS: BoxKind[] = ["stimulus", "question", "options", "erase"];
/** a creative question is one box (stem, picture and ক–ঘ together), so it has no separate উদ্দীপক */
const CQ_KINDS: BoxKind[] = ["question", "continuation", "erase"];

/** Copies of the pages (so state is not changed in place) with the boxes laid out for the question type. */
function layOut(pages: PageDoc[], cq: boolean, only?: Set<string>): { pages: PageDoc[]; note: string | null } {
  const all = pages.map((p) => ({ ...p }));
  const fresh = only ? all.filter((p) => only.has(p.id)) : all;
  resetBoxes(fresh);
  if (cq) {
    // earlier pages are read too, so a question running on from them is kept, but only new pages change
    const keep = new Map(all.filter((p) => !fresh.includes(p)).map((p) => [p.id, p.boxes]));
    const res = applyCq(all);
    for (const p of all) if (keep.has(p.id)) p.boxes = keep.get(p.id)!;
    const notes: string[] = [];
    if (res.solutions) notes.push("উত্তর আর সমাধানের অংশ বাদ দিয়ে শুধু প্রশ্ন কাটা হবে।");
    if (res.movedPictures) notes.push(`নম্বরের আগে ছাপা ${toBn(res.movedPictures)}টা চিত্র যে প্রশ্নে "চিত্রে" বলা আছে সেই প্রশ্নের সাথে বসানো হয়েছে।`);
    if (!res.fromText) notes.push("এটা ছবি বা স্ক্যান, তাই নম্বর দেখে ভাগ করা যায়নি। প্রতিটা প্রশ্ন উদ্দীপক আর ক-ঘ সহ একটা বক্সে আছে কিনা মিলিয়ে নিও।");
    return { pages: all, note: notes.length ? notes.join(" ") : null };
  }
  const sol = applySolutions(fresh);
  return {
    pages: all,
    note: sol.answerLines
      ? `এটা সমাধানসহ পেপার। উত্তর আর সমাধানের অংশ বাদ দিয়ে শুধু প্রশ্ন কাটা হবে, আর ${toBn(sol.answered)}টা প্রশ্নের উত্তর পেপার থেকেই বসানো হয়েছে। পরের ধাপে মিলিয়ে নিও।`
      : null,
  };
}

export function ExtractView({ pages, setPages, meta, setMeta, taxonomy, reloadTaxonomy, onCrop }: Props) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [solutionNote, setSolutionNote] = useState<string | null>(null);
  const [active, setActive] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const [drawAs, setDrawAs] = useState<BoxKind | null>(null);
  const [noOpts, setNoOpts] = useState<Set<string>>(new Set());
  const [expected, setExpected] = useState<string>("");
  const [dragOver, setDragOver] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [cornerMode, setCornerMode] = useState(false);

  const page = pages[active];

  const handleFiles = useCallback(
    async (files: FileList | File[]) => {
      const list = Array.from(files).filter((f) => /^image\//.test(f.type) || /\.pdf$/i.test(f.name) || f.type === "application/pdf");
      if (!list.length) {
        setError("JPG, PNG বা PDF ফাইল দাও।");
        return;
      }
      setError(null);
      const exp = Number(expected) > 0 ? Number(expected) : null;
      const out: PageDoc[] = [];
      try {
        for (const f of list) {
          setBusy(`${f.name} পড়ছি...`);
          await paint();
          const canvases = await loadFileAsCanvases(f);
          for (let i = 0; i < canvases.length; i++) {
            const where = `${f.name}${canvases.length > 1 ? ` (পেজ ${toBn(i + 1)}/${toBn(canvases.length)})` : ""}`;
            const source = canvases[i];
            // a photo of a sheet on a desk: its corners are found and it is pulled out flat and
            // cleaned, as a phone scanner app does (a PDF with its own text is already flat)
            setBusy(`${where}: পাতা সোজা করছি...`);
            await paint();
            const quad = pageText(source).length ? null : pageCorners(source);
            const scan = !!quad;
            const flat = quad ? await flattenCanvas(source, quad, scan) : source;
            const { canvas, skew } = await straighten(flat);
            setBusy(`${where}: প্রশ্ন খুঁজছি...`);
            await paint();
            const { boxes, cols } = await detectOnCanvas(canvas, exp && list.length === 1 && canvases.length === 1 ? exp : null);
            out.push({
              id: newId("page"),
              name: canvases.length > 1 ? `${f.name} · ${i + 1}` : f.name,
              canvas,
              thumb: thumbOf(canvas),
              cols,
              boxes,
              skew,
              detected: boxes.map((b) => ({ ...b })),
              source,
              quad,
              scan,
            });
          }
        }
        // a creative-question paper is cut one whole question (stem, picture, ক–ঘ) per box
        const switchToCq = meta.qtype !== "CQ" && looksLikeCq(out);
        const cq = meta.qtype === "CQ" || switchToCq;
        if (switchToCq) setMeta((m) => ({ ...m, qtype: "CQ" }));
        // a paper with solutions: the solutions stay out (and for MCQ the answers go in)
        const laid = layOut([...pages, ...out], cq, new Set(out.map((p) => p.id)));
        const lead = switchToCq ? "এটা সৃজনশীল প্রশ্নপত্র, তাই প্রতিটা প্রশ্ন উদ্দীপক আর ক-ঘ সহ একসাথে কাটা হচ্ছে। MCQ হলে উপরে প্রশ্নের ধরন বদলে দাও।" : null;
        setSolutionNote([lead, laid.note].filter(Boolean).join(" ") || null);
        setActive(pages.length);
        setPages(laid.pages);
        if (!meta.source && list[0]) setMeta((m) => ({ ...m, source: list[0].name.replace(/\.[^.]+$/, "") }));
      } catch (e) {
        console.error(e);
        setError("ফাইলটা পড়া গেল না। অন্য একটা JPG/PDF দিয়ে চেষ্টা করো।");
      } finally {
        setBusy(null);
      }
    },
    [expected, meta.source, meta.qtype, pages, setMeta, setPages],
  );

  const redetect = async () => {
    if (!page) return;
    setBusy("আবার খুঁজছি...");
    const exp = Number(expected) > 0 ? Number(expected) : null;
    const { boxes, cols } = await detectOnCanvas(page.canvas, exp);
    const np: PageDoc = { ...page, boxes, cols, detected: boxes.map((b) => ({ ...b })) };
    const laid = layOut(
      pages.map((p) => (p.id === page.id ? np : p)),
      meta.qtype === "CQ",
      new Set([page.id]),
    );
    setPages(laid.pages);
    setSelected(null);
    setBusy(null);
  };

  /** The page pulled out flat between the corners the teacher set, and its questions found again. */
  const applyCorners = async (quad: Quad | null, scan: boolean) => {
    if (!page) return;
    setBusy("পাতা সোজা করছি...");
    try {
      const source = page.source ?? page.canvas;
      const flat = await flattenCanvas(source, quad, scan);
      const { canvas, skew } = await straighten(flat);
      const exp = Number(expected) > 0 ? Number(expected) : null;
      const { boxes, cols } = await detectOnCanvas(canvas, exp);
      const np: PageDoc = { ...page, canvas, thumb: thumbOf(canvas), cols, boxes, skew, detected: boxes.map((b) => ({ ...b })), source, quad, scan };
      const laid = layOut(
        pages.map((p) => (p.id === page.id ? np : p)),
        meta.qtype === "CQ",
        new Set([page.id]),
      );
      setPages(laid.pages);
      setSelected(null);
      setCornerMode(false);
    } catch (e) {
      console.error(e);
      setError("পাতাটা সোজা করা গেল না। কোনাগুলো আবার দেখে নাও।");
    } finally {
      setBusy(null);
    }
  };

  /** Changing to or from সৃজনশীল lays the boxes out again for the new type. */
  const changeQtype = (qtype: ExtractMeta["qtype"]) => {
    const cqChanged = (qtype === "CQ") !== (meta.qtype === "CQ");
    setMeta((m) => ({ ...m, qtype }));
    if (!cqChanged || !pages.length) return;
    const laid = layOut(pages, qtype === "CQ");
    setPages(laid.pages);
    setSelected(null);
    setSolutionNote(["প্রশ্নের ধরন বদলেছে, তাই বক্সগুলো নতুন করে সাজানো হয়েছে।", laid.note].filter(Boolean).join(" "));
  };

  const setBoxes = (boxes: Box[]) => setPages((ps) => ps.map((p) => (p.id === page.id ? { ...p, boxes } : p)));

  // numbering across all pages
  const { labels, counts } = useMemo(() => {
    const labels: Record<string, BoxLabel> = {};
    let q = 0;
    let st = 0;
    for (const p of pages) {
      for (const b of orderBoxes(p)) {
        if (b.type === "question") labels[b.id] = { text: toBn(++q), bad: noOpts.has(b.id) };
        else if (b.type === "stimulus") {
          st++;
          labels[b.id] = { text: `উদ্দীপক→${toBn(b.groupSize)}` };
        } else if (b.cqNext) labels[b.id] = { text: `${toBn(q + 1)} এর চিত্র` };
        else if (b.role === "options") labels[b.id] = { text: q ? `${toBn(q)} এর অপশন` : "অপশন", bad: !q };
        else labels[b.id] = { text: q ? `${toBn(q)} এর বাকি` : "বাকি অংশ", bad: !q };
      }
      for (const b of p.boxes) if (isErase(b)) labels[b.id] = { text: "মুছবে" };
    }
    return { labels, counts: { q, st } };
  }, [pages, noOpts]);

  // questions of this page whose ক খ গ ঘ cannot be found (looked for a moment after the boxes stop
  // changing): their numbers turn black, so the teacher knows which to fix. A question followed by
  // an options box or the rest of it is left alone: its options are found once the parts are joined.
  useEffect(() => {
    if (!page || meta.qtype === "CQ") {
      setNoOpts(new Set());
      return;
    }
    let stop = false;
    const t = setTimeout(async () => {
      const order = orderBoxes(page);
      const miss = new Set<string>();
      for (let i = 0; i < order.length; i++) {
        const b = order[i];
        if (stop) return;
        if (b.type !== "question" || order[i + 1]?.type === "continuation") continue;
        try {
          // remembered per box place, so after an edit only the moved boxes are looked at again
          if (!boxHasOptions(page, b)) miss.add(b.id);
        } catch {
          // a box off the page is checked again once it is moved back
        }
        // one box at a time, so taps and drags on a phone are not held up
        await new Promise((r) => setTimeout(r, 0));
      }
      if (!stop) setNoOpts(miss);
    }, 600);
    return () => {
      stop = true;
      clearTimeout(t);
    };
  }, [page, meta.qtype]);

  const sel = page?.boxes.find((b) => b.id === selected) || null;
  const ordered = page ? orderBoxes(page) : [];

  const patchSel = (f: (b: Box) => Box) => sel && setBoxes(page.boxes.map((b) => (b.id === sel.id ? f(b) : b)));
  const deleteSel = useCallback(() => {
    if (!sel || !page) return;
    setPages((ps) => ps.map((p) => (p.id === page.id ? { ...p, boxes: p.boxes.filter((b) => b.id !== sel.id) } : p)));
    setSelected(null);
  }, [sel, page, setPages]);
  const splitSel = () => {
    if (!sel) return;
    // at the blank gap between lines nearest the middle, so no line of print is cut in two
    const h1 = Math.max(10, Math.min(sel.h - 10, splitPoint(page, sel) - Math.round(sel.y)));
    const a: Box = { ...sel, h: h1 };
    const b: Box = { ...sel, id: newId("box"), y: sel.y + h1, h: sel.h - h1, numx: null };
    setBoxes(page.boxes.flatMap((x) => (x.id === sel.id ? [a, b] : [x])));
  };
  const mergeNext = () => {
    if (!sel) return;
    const i = ordered.findIndex((b) => b.id === sel.id);
    const nx = ordered[i + 1];
    if (!nx) return;
    const x = Math.min(sel.x, nx.x);
    const y = Math.min(sel.y, nx.y);
    const m: Box = { ...sel, x, y, w: Math.max(sel.x + sel.w, nx.x + nx.w) - x, h: Math.max(sel.y + sel.h, nx.y + nx.h) - y };
    setBoxes(page.boxes.filter((b) => b.id !== nx.id).map((b) => (b.id === sel.id ? m : b)));
  };
  /** Join the selected box into the one before it (that box keeps its kind). */
  const mergePrev = () => {
    if (!sel) return;
    const i = ordered.findIndex((b) => b.id === sel.id);
    const pv = ordered[i - 1];
    if (!pv) return;
    const x = Math.min(sel.x, pv.x);
    const y = Math.min(sel.y, pv.y);
    const m: Box = { ...pv, x, y, w: Math.max(sel.x + sel.w, pv.x + pv.w) - x, h: Math.max(sel.y + sel.h, pv.y + pv.h) - y };
    setBoxes(page.boxes.filter((b) => b.id !== sel.id).map((b) => (b.id === pv.id ? m : b)));
    setSelected(pv.id);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT")) return;
      // a dialog is open over the page
      if (document.querySelector("[data-modal]")) return;
      if ((e.key === "Delete" || e.key === "Backspace") && sel) {
        e.preventDefault();
        deleteSel();
      }
      if (e.key === "Escape") {
        setSelected(null);
        setDrawAs(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [sel, deleteSel]);

  const isCq = meta.qtype === "CQ";
  const boxKinds = isCq ? CQ_KINDS : MCQ_KINDS;
  const drawKinds: BoxKind[] = isCq ? ["question", "erase"] : DRAW_KINDS;
  const expN = Number(expected) || 0;
  const mismatch = expN > 0 && expN !== counts.q;

  const toolbarNote = mismatch
    ? `পাওয়া গেছে ${toBn(counts.q)}টা প্রশ্ন, তুমি বলেছ ${toBn(expN)}টা`
    : isCq
      ? `পাওয়া গেছে ${toBn(counts.q)}টা সৃজনশীল প্রশ্ন`
      : `পাওয়া গেছে ${toBn(counts.q)}টা প্রশ্ন, ${toBn(counts.st)}টা উদ্দীপক`;

  return (
    <div className="space-y-5 font-bengali">
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
        <label
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(false);
            if (e.dataTransfer.files?.length) handleFiles(e.dataTransfer.files);
          }}
          className={cx(
            "flex min-h-56 cursor-pointer flex-col items-center justify-center gap-3 rounded-3xl border-2 border-dashed p-6 text-center transition-colors duration-150 ease-out focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-primary",
            dragOver ? "border-primary bg-primary-tint" : "border-line-strong bg-card hover:border-primary hover:bg-primary-tint",
            busy && "cursor-wait"
          )}
        >
          <span className={cx("grid h-16 w-16 place-items-center rounded-full bg-primary-soft text-primary", busy && "qs-pulse")}>
            {busy ? <Loader2 className="h-8 w-8 animate-spin" aria-hidden /> : <FileUp className="h-8 w-8" aria-hidden />}
          </span>
          <span className="text-lg font-bold text-text" aria-live="polite">
            {busy || (pages.length ? "আরও পেজ যোগ করো" : "প্রশ্নপত্রের ছবি বা PDF দাও")}
          </span>
          <span className="max-w-sm text-[15px] text-muted">এখানে টেনে আনো, বা চেপে বেছে নাও। JPG, PNG বা PDF, একসাথে কয়েকটা পেজ দেওয়া যাবে।</span>
          {pages.length > 0 && !busy && <Pill tone="success">{toBn(pages.length)}টা পেজ নেওয়া হয়েছে</Pill>}
          <input
            type="file"
            accept="image/*,application/pdf,.pdf"
            multiple
            className="sr-only"
            disabled={!!busy}
            onChange={(e) => {
              if (e.target.files) handleFiles(e.target.files);
              e.target.value = "";
            }}
          />
        </label>
        <Card className="space-y-5 p-4 sm:p-5">
          <Field label="প্রশ্নের উৎস বা নাম">
            {(id) => (
              <input id={id} value={meta.source} onChange={(e) => setMeta((m) => ({ ...m, source: e.target.value }))} placeholder="যেমন: অধ্যায় ২ মডেল টেস্ট" className={inputCls} />
            )}
          </Field>
          <div className="grid gap-2">
            <span className="text-[15px] font-semibold text-text">প্রশ্নগুলো ব্যাংকের কোথায় যাবে</span>
            <PlacementPicker taxonomy={taxonomy} value={meta.placement} onChange={(placement) => setMeta((m) => ({ ...m, placement }))} onAdded={reloadTaxonomy} />
          </div>
          <div className="grid gap-2">
            <span className="text-[15px] font-semibold text-text">প্রশ্নের ধরন</span>
            <Segmented
              label="প্রশ্নের ধরন"
              value={meta.qtype}
              options={[
                { value: "MCQ", label: "সাধারণ MCQ" },
                { value: "MCQ_MULTI", label: "বহুপদী সমাপ্তিসূচক" },
                { value: "CQ", label: "সৃজনশীল (CQ)" },
              ]}
              onChange={changeQtype}
            />
          </div>
          <div className="grid gap-2">
            <span className="text-[15px] font-semibold text-text">কঠিনতা</span>
            <span className="-mt-1 text-sm text-muted">সব প্রশ্নে বসবে, পরে আলাদা করে বদলানো যাবে।</span>
            <DifficultyPicker value={meta.difficulty} onChange={(difficulty) => setMeta((m) => ({ ...m, difficulty }))} />
          </div>
          <div className="grid gap-2">
            <span className="text-[15px] font-semibold text-text">ট্যাগ</span>
            <TagsPicker value={meta.tags} onChange={(tags) => setMeta((m) => ({ ...m, tags }))} />
          </div>
        </Card>
      </div>
      {error && (
        <Notice tone="danger" icon={AlertTriangle}>
          {error}
        </Notice>
      )}
      {solutionNote && pages.length > 0 && (
        <Notice
          tone="info"
          icon={CheckCircle2}
          action={
            <Btn variant="ghost" onClick={() => setSolutionNote(null)}>
              ঠিক আছে
            </Btn>
          }
        >
          {solutionNote}
        </Notice>
      )}

      {pages.length > 0 && (
        <>
          <Card className="space-y-3 p-3 sm:p-4">
            <div className="flex flex-wrap items-end gap-3">
              <Field label="মোট প্রশ্ন কয়টা?">
                {(id) => (
                  <input id={id} type="number" inputMode="numeric" min={1} value={expected} onChange={(e) => setExpected(e.target.value)} className={cx(inputCls, "w-28")} placeholder="২৫" />
                )}
              </Field>
              <Btn icon={RefreshCw} onClick={redetect} disabled={!!busy}>
                এই পেজে আবার খোঁজো
              </Btn>
              <Btn icon={Crop} variant={cornerMode ? "primary" : "secondary"} aria-pressed={cornerMode} onClick={() => setCornerMode((v) => !v)} disabled={!!busy || !page}>
                পাতার কোনা ঠিক করো
              </Btn>
              <StatusChip tone={mismatch ? "danger" : "success"} icon={mismatch ? AlertTriangle : CheckCircle2}>
                {toolbarNote}
              </StatusChip>
            </div>
            {page && page.boxes.length === 0 && (
              <Notice tone="warning" icon={AlertTriangle}>
                এই পেজে কোনো প্রশ্ন পাওয়া যায়নি। দরকার হলে &ldquo;নতুন বক্স আঁকো&rdquo; চেপে নিজে দাগাও।
              </Notice>
            )}
            <div className="flex flex-wrap items-center gap-2 border-t border-line pt-3">
              {drawAs ? (
                <Btn variant="primary" icon={MousePointer2} aria-pressed onClick={() => setDrawAs(null)}>
                  {KIND_LABEL[drawAs]} আঁকা শেষ
                </Btn>
              ) : (
                drawKinds.map((k) => (
                  <Btn key={k} icon={PlusSquare} onClick={() => setDrawAs(k)}>
                    <span className="h-3 w-3 shrink-0 rounded-sm" style={{ backgroundColor: kindColor(k) }} aria-hidden />
                    {k === "erase" ? "মুছে ফেলার বক্স" : isCq ? "নতুন বক্স" : k === "options" ? "অপশন" : KIND_LABEL[k]} আঁকো
                  </Btn>
                ))
              )}
              <Btn variant="primary" icon={Scissors} onClick={onCrop} disabled={!counts.q} className="ml-auto">
                কাটো ও উত্তর দাও
                <ArrowRight className="h-5 w-5" aria-hidden />
              </Btn>
            </div>
          </Card>

          {pages.length > 1 && (
            <Tabs
              label="পেজ"
              value={page?.id ?? ""}
              tabs={pages.map((p, i) => ({ id: p.id, label: `পেজ ${toBn(i + 1)}`, badge: toBn(p.boxes.filter((b) => !isErase(b)).length) }))}
              onChange={(id) => {
                setActive(Math.max(0, pages.findIndex((p) => p.id === id)));
                setSelected(null);
                setCornerMode(false);
              }}
            />
          )}

          {page && cornerMode && (
            <CornerEditor
              key={page.id}
              source={page.source ?? page.canvas}
              quad={page.quad ?? null}
              scan={page.scan ?? false}
              busy={!!busy}
              onApply={applyCorners}
              onCancel={() => setCornerMode(false)}
            />
          )}

          {page && !cornerMode && (
            <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
              <div className="overflow-hidden rounded-2xl border border-line bg-card p-2 shadow-card">
                <BoxEditor
                  page={page}
                  labels={labels}
                  selectedId={selected}
                  drawAs={drawAs}
                  onSelect={setSelected}
                  onChange={setBoxes}
                  onDrawn={() => setDrawAs(null)}
                />
              </div>
              <aside className="space-y-3 xl:sticky xl:top-4 xl:self-start">
                <Card className="p-4">
                  {sel ? (
                    <div className="space-y-4">
                      <p className="text-base font-bold text-text">বাছাই করা বক্স: {labels[sel.id]?.text}</p>
                      <div role="radiogroup" aria-label="বক্সের ধরন" className="grid gap-2">
                        {boxKinds.map((t) => {
                          const on = kindOf(sel) === t;
                          return (
                            <button
                              key={t}
                              type="button"
                              role="radio"
                              aria-checked={on}
                              onClick={() => patchSel((b) => ({ ...b, ...asKind(t), cqNext: t === "continuation" ? b.cqNext : undefined, headY: t === "stimulus" ? (b.headY ?? autoHeadY(page, b)) : b.headY }))}
                              className={cx(
                                "flex min-h-12 items-center gap-3 rounded-xl border px-3 text-left text-base font-medium transition-colors duration-150 ease-out sm:min-h-10",
                                on ? "border-primary bg-primary-soft text-primary" : "border-line-strong text-text hover:bg-sunken"
                              )}
                            >
                              <span className="h-3 w-3 shrink-0 rounded-sm" style={{ backgroundColor: kindColor(t) }} aria-hidden />
                              {KIND_LABEL[t]}
                            </button>
                          );
                        })}
                      </div>
                      {isCq && sel.type === "continuation" && (
                        <Check checked={!!sel.cqNext} onChange={(v) => patchSel((b) => ({ ...b, cqNext: v || undefined }))} hint="নম্বরের আগে ছাপা চিত্র, যেটা পরের প্রশ্নের নিচে বসবে।">
                          এটা পরের প্রশ্নের চিত্র
                        </Check>
                      )}
                      {sel.type === "stimulus" && (
                        <SelectField
                          label="এই উদ্দীপকের প্রশ্ন কয়টা?"
                          value={String(sel.groupSize)}
                          any={null}
                          options={[1, 2, 3, 4, 5].map((n) => [String(n), `${toBn(n)}টা`])}
                          onChange={(v) => patchSel((b) => ({ ...b, groupSize: Number(v) || 1 }))}
                        />
                      )}
                      {sel.type === "stimulus" && (
                        <p className="text-sm leading-relaxed text-muted">
                          কমলা দাগের উপরের অংশ (&ldquo;নিচের তথ্যের আলোকে ... নং প্রশ্নের উত্তর দাও&rdquo;) বাদ যাবে, সেটে নতুন নম্বরসহ এই লাইনটা বসবে। দাগটা টেনে ঠিক করো। উপরে কিছু বাদ দিতে না চাইলে দাগটা বক্সের একদম উপরে তুলে দাও।
                        </p>
                      )}
                      {sel.type === "question" && isCq && (
                        <p className="text-sm leading-relaxed text-muted">উদ্দীপক, চিত্র আর ক-ঘ সব যেন এই বক্সে থাকে। অন্য কলাম বা পেজে চলে গেলে সেই অংশে &ldquo;আগের প্রশ্নের বাকি অংশ&rdquo; বক্স রাখো।</p>
                      )}
                      {sel.type === "question" && (
                        <p className="text-sm leading-relaxed text-muted">
                          সবুজ অংশটা পুরনো প্রশ্ন নম্বর, নতুন সেটে এটা মুছে নতুন নম্বর বসবে। ঠিক না হলে সবুজ দাগটা টেনে সরাও।
                          {sel.numx == null && " নম্বর খুঁজে পাওয়া যায়নি, বাঁ দিকের কিছু অংশ আপনা থেকে মোছা হবে।"}
                        </p>
                      )}
                      {kindOf(sel) === "erase" && (
                        <p className="text-sm leading-relaxed text-muted">এই বক্সের নিচের অংশটা প্রশ্নের ছবি থেকে সাদা হয়ে যাবে, যেমন বাকি থাকা সাল, উত্তর বা দাগ। এটা কোনো প্রশ্ন না।</p>
                      )}
                      {kindOf(sel) === "options" && (
                        <p className="text-sm leading-relaxed text-muted">এই বক্সের ক খ গ ঘ ঠিক আগের প্রশ্নের সাথে জোড়া লাগবে, প্রশ্ন আর অপশন মিলে একটা ছবি হবে।</p>
                      )}
                      {noOpts.has(sel.id) && (
                        <Notice tone="warning" icon={AlertTriangle}>
                          এই প্রশ্নে ক খ গ ঘ খুঁজে পাওয়া যায়নি। বক্সটা বড় করে অপশনগুলো ভেতরে আনো, বা অপশনের উপর &ldquo;অপশন আঁকো&rdquo; দিয়ে আলাদা বক্স দাও।
                        </Notice>
                      )}
                      {kindOf(sel) === "erase" ? (
                        <div className="grid grid-cols-2 gap-2">
                          <ToolBtn onClick={deleteSel} icon={Trash2} label="বক্সটা সরাও" danger />
                        </div>
                      ) : (
                        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                          <ToolBtn onClick={splitSel} icon={SplitSquareVertical} label="ভাগ করো" />
                          <ToolBtn onClick={mergePrev} icon={Combine} label="আগেরটার সাথে জোড়ো" />
                          <ToolBtn onClick={mergeNext} icon={Combine} label="পরেরটার সাথে জোড়ো" />
                          <ToolBtn onClick={deleteSel} icon={Trash2} label="মুছে ফেলো" danger />
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-2 text-[15px] leading-relaxed text-muted">
                      <p className="text-base font-bold text-text">কীভাবে ঠিক করবে</p>
                      <p>বক্সে চেপে বাছাই করো। ভেতরে টেনে সরাও, কোণার সাদা চৌকো টেনে বড়-ছোট করো।</p>
                      <p>যেটা ভুল কেটেছে শুধু সেটা ঠিক করো। দরকার হলে &ldquo;উদ্দীপক আঁকো&rdquo;, &ldquo;প্রশ্ন আঁকো&rdquo; বা &ldquo;অপশন আঁকো&rdquo; চেপে পাতার উপর টেনে বক্স বানাও। উদ্দীপক পরের প্রশ্নগুলোর সাথে, আর অপশন আগের প্রশ্নের সাথে জোড়া লাগবে।</p>
                      <p>প্রশ্নের ভেতরে বাড়তি কিছু (সাল, উত্তর, দাগ) থেকে গেলে &ldquo;মুছে ফেলার বক্স আঁকো&rdquo; চেপে তার উপর টানো, ওই অংশটা সাদা হয়ে যাবে।</p>
                      {noOpts.size > 0 && <p className="font-medium text-danger-ink">কালো নম্বরের {toBn(noOpts.size)}টা প্রশ্নে ক খ গ ঘ খুঁজে পাওয়া যায়নি, ওগুলো আগে দেখো।</p>}
                      <p>কিবোর্ডের Delete চাপলে বাছাই করা বক্স মুছবে।</p>
                    </div>
                  )}
                </Card>
                <Card className="space-y-2 p-4 text-[15px] leading-relaxed text-muted">
                  <p className="text-base font-bold text-text">রঙের মানে</p>
                  {boxKinds.map((t) => (
                    <p key={t} className="flex items-center gap-2">
                      <span className={cx("h-3 w-6 shrink-0 rounded-sm", t === "continuation" && "opacity-70")} style={{ backgroundColor: kindColor(t) }} aria-hidden />
                      {KIND_LABEL[t]}
                      {t === "stimulus" && " (→ কয়টা প্রশ্নের)"}
                      {t === "options" && " (আগের প্রশ্নের)"}
                      {t === "continuation" && " (অন্য কলামে চলে গেলে, ড্যাশ দাগ)"}
                      {t === "erase" && " (প্রশ্নের ছবি থেকে সাদা হবে)"}
                    </p>
                  ))}
                  {page.quad && <p className="border-t border-line pt-2">ছবিতে পাতার চার কোনা খুঁজে পাতাটা টেনে সোজা করা হয়েছে{page.scan ? ", ছায়াও সরানো হয়েছে" : ""}। ঠিক না হলে &ldquo;পাতার কোনা ঠিক করো&rdquo; চাপো।</p>}
                  {page.skew !== 0 && <p className="border-t border-line pt-2">পেজটা {toBn(Math.abs(page.skew))}° বাঁকা ছিল, সোজা করে নেওয়া হয়েছে।</p>}
                </Card>
                <Btn variant="danger" icon={Trash2} className="w-full" onClick={() => setConfirmRemove(true)}>
                  এই পেজটা বাদ দাও
                </Btn>
              </aside>
            </div>
          )}
          <ConfirmDialog
            open={confirmRemove}
            title="এই পেজটা বাদ দেবে?"
            confirm="পেজটা বাদ দাও"
            danger
            onCancel={() => setConfirmRemove(false)}
            onConfirm={() => {
              setPages((ps) => ps.filter((p) => p.id !== page?.id));
              setActive(0);
              setSelected(null);
              setConfirmRemove(false);
            }}
          >
            এই পেজে দাগানো {toBn(page?.boxes.length ?? 0)}টা বক্সও চলে যাবে। পেজটা আবার লাগলে ফাইলটা আবার দিতে হবে।
          </ConfirmDialog>
        </>
      )}
    </div>
  );
}

function ToolBtn({ onClick, icon: Icon, label, danger }: { onClick: () => void; icon: LucideIcon; label: string; danger?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cx(
        "flex min-h-16 flex-col items-center justify-center gap-1 rounded-xl border px-1 py-2 text-sm font-medium leading-tight transition-colors duration-150 ease-out focus-visible:outline-2 focus-visible:outline-primary",
        danger ? "border-danger-soft text-danger-ink hover:bg-danger-soft" : "border-line-strong text-text hover:bg-sunken"
      )}
    >
      <Icon className="h-5 w-5" aria-hidden />
      {label}
    </button>
  );
}

/** Let the browser draw (the busy message) before the next long step. */
function paint(): Promise<void> {
  return new Promise((r) => (typeof requestAnimationFrame === "function" ? requestAnimationFrame(() => setTimeout(r, 0)) : setTimeout(r, 0)));
}

/** The editor's picture of a page: a JPEG at most 1800 px wide. */
function thumbOf(canvas: HTMLCanvasElement): string {
  const k = Math.min(1, 1800 / canvas.width);
  const t = document.createElement("canvas");
  t.width = Math.round(canvas.width * k);
  t.height = Math.round(canvas.height * k);
  t.getContext("2d")!.drawImage(canvas, 0, 0, t.width, t.height);
  return t.toDataURL("image/jpeg", 0.85);
}
