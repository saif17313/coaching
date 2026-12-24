"use client";
import React, { useEffect, useMemo, useState } from "react";
import toast from "react-hot-toast";
import { Download, Upload } from "lucide-react";
import { Modal } from "./Modal";
import { Btn, Check, EmptyState, Skeleton, cx } from "../ui";
import { EMPTY_PLACEMENT, PlacementPicker, type PlacementValue } from "./PlacementPicker";
import { saveItemsToBank } from "../../lib/cloud";
import { deleteItems, listItems } from "../../lib/store";
import { toBn } from "../../lib/layout";
import type { BankItem } from "../../lib/types";
import type { Taxonomy } from "@/lib/question-bank/model";

interface Props {
  taxonomy: Taxonomy | null;
  reloadTaxonomy: () => Promise<unknown>;
  onClose: () => void;
  onImported: () => void;
}

/**
 * Moves questions from the old bank that lived only in this browser into the
 * shared bank. Each paper is chosen on its own; the place in the bank is picked once.
 */
export function ImportOld({ taxonomy, reloadTaxonomy, onClose, onImported }: Props) {
  const [items, setItems] = useState<BankItem[] | null>(null);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [place, setPlace] = useState<PlacementValue>(EMPTY_PLACEMENT);
  const [removeAfter, setRemoveAfter] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    listItems()
      .then(setItems)
      .catch(() => setItems([]));
  }, []);

  const groups = useMemo(() => {
    const m = new Map<string, BankItem[]>();
    (items ?? []).forEach((it) => {
      const k = it.source || "নাম ছাড়া";
      if (!m.has(k)) m.set(k, []);
      m.get(k)!.push(it);
    });
    return Array.from(m.entries());
  }, [items]);

  const count = (list: BankItem[]) => list.reduce((s, it) => s + it.questions.length, 0);

  const run = async () => {
    if (!place.classId || !place.subjectId) {
      toast.error("কোন শ্রেণি আর বিষয়ে রাখবেন, বাছাই করুন।");
      return;
    }
    const chosen = groups.filter(([k]) => sel.has(k));
    let total = 0;
    try {
      for (const [source, list] of chosen) {
        setBusy(`"${source}" আনছি...`);
        const res = await saveItemsToBank(
          list,
          {
            sourceName: source,
            origin: "IMPORT",
            pageCount: null,
            qtype: "MCQ",
            placement: { classId: place.classId, subjectId: place.subjectId, chapterId: place.chapterId, topicId: place.topicId, subtopicId: place.subtopicId ?? null },
            labels: { difficulty: null, tags: [] },
          },
          (t) => setBusy(`"${source}": ${t}`)
        );
        total += res.questionCount;
        if (removeAfter) await deleteItems(list.map((i) => i.id));
      }
      toast.success(`${toBn(total)}টা প্রশ্ন নতুন ব্যাংকে এসেছে।`);
      onImported();
      void reloadTaxonomy();
      onClose();
    } catch (err) {
      toast.error((err instanceof Error ? err.message : "আনা যায়নি।") + (total ? ` এর আগে ${toBn(total)}টা এসে গেছে।` : ""));
      if (total) onImported();
    } finally {
      setBusy(null);
    }
  };

  const chosenCount = count(groups.filter(([k]) => sel.has(k)).flatMap(([, l]) => l));

  return (
    <Modal
      title="এই ব্রাউজারের পুরনো প্রশ্ন আনা"
      description="আগে প্রশ্নগুলো শুধু এই ব্রাউজারে থাকত। যেগুলো আনতে চান বাছাই করুন, তারপর ব্যাংকের কোথায় যাবে বলুন।"
      onClose={onClose}
      wide
      footer={
        groups.length ? (
          <>
            <Btn variant="ghost" disabled={!!busy} onClick={onClose}>
              বাতিল
            </Btn>
            <Btn variant="primary" icon={Upload} busy={!!busy} disabled={!sel.size} onClick={run}>
              {busy ?? (sel.size ? `${toBn(chosenCount)}টা প্রশ্ন ব্যাংকে আনো` : "ব্যাংকে আনো")}
            </Btn>
          </>
        ) : undefined
      }
    >
      {!items ? (
        <div className="space-y-2" aria-busy="true">
          {[0, 1].map((i) => (
            <Skeleton key={i} className="h-16" />
          ))}
        </div>
      ) : !groups.length ? (
        <EmptyState icon={Download} title="আনার মতো কিছু নেই">
          এই ব্রাউজারে আগের কোনো প্রশ্ন রাখা নেই।
        </EmptyState>
      ) : (
        <div className="space-y-5">
          <div className="space-y-2">
            {groups.map(([source, list]) => {
              const on = sel.has(source);
              return (
                <label
                  key={source}
                  className={cx(
                    "flex min-h-12 cursor-pointer items-center gap-3 rounded-2xl border px-4 py-3 transition-colors duration-150 ease-out",
                    on ? "border-primary bg-primary-tint" : "border-line hover:border-line-strong"
                  )}
                >
                  <input
                    type="checkbox"
                    checked={on}
                    onChange={(e) =>
                      setSel((s) => {
                        const n = new Set(s);
                        if (e.target.checked) n.add(source);
                        else n.delete(source);
                        return n;
                      })
                    }
                    className="h-5 w-5 shrink-0 accent-[var(--color-primary)]"
                  />
                  <span className="min-w-0">
                    <span className="block truncate text-base font-semibold text-text">{source}</span>
                    <span className="block text-sm text-muted">
                      {[list[0].className, list[0].subject, list[0].chapter && `অধ্যায় ${list[0].chapter}`].filter(Boolean).join(" · ")} · {toBn(count(list))}টা প্রশ্ন
                    </span>
                  </span>
                </label>
              );
            })}
          </div>
          <div className="grid gap-2">
            <span className="text-[15px] font-semibold text-text">ব্যাংকের কোথায় যাবে</span>
            <PlacementPicker taxonomy={taxonomy} value={place} onChange={setPlace} onAdded={reloadTaxonomy} compact />
          </div>
          <Check checked={removeAfter} onChange={setRemoveAfter} hint="নতুন ব্যাংকে উঠে গেলে এখানকার পুরনো কপির আর দরকার নেই।">
            আনার পর এই ব্রাউজারের কপি মুছে দাও
          </Check>
        </div>
      )}
    </Modal>
  );
}
