"use client";
import React, { useState } from "react";
import toast from "react-hot-toast";
import { Check, ChevronDown, ChevronRight, FolderTree, Pencil, Plus, Trash2, X } from "lucide-react";
import { Modal } from "./Modal";
import { Btn, ConfirmDialog, EmptyState, IconBtn, Skeleton, cx, inputCls } from "../ui";
import { deleteTaxonomyNodeAction, saveTaxonomyNodeAction } from "@/app/actions/question-bank";
import { TAXONOMY_LABEL, chapterLabel, type Taxonomy, type TaxonomyLevel, type TaxonomyNode } from "@/lib/question-bank/model";
import { topicLabel } from "@/shared/topic-numbers.mjs";
import { toBn } from "../../lib/layout";
import { toAscii } from "./QuestionEditor";

const CHILD: Record<TaxonomyLevel, TaxonomyLevel | null> = { class: "subject", subject: "chapter", chapter: "topic", topic: null };
const LIST: Record<TaxonomyLevel, keyof Taxonomy> = { class: "classes", subject: "subjects", chapter: "chapters", topic: "topics" };

/** The whole tree: add, rename or remove a class, subject, chapter or topic. */
export function TaxonomyManager({ taxonomy, reload, onClose }: { taxonomy: Taxonomy | null; reload: () => Promise<unknown>; onClose: () => void }) {
  return (
    <Modal
      title="শ্রেণি, বিষয়, অধ্যায় আর টপিক সাজানো"
      description="যেটাতে প্রশ্ন বা নিচে কিছু আছে, সেটা মোছা যায় না। আগে প্রশ্নগুলো অন্য জায়গায় সরান।"
      onClose={onClose}
      wide
      footer={
        <Btn variant="primary" onClick={onClose}>
          হয়ে গেছে
        </Btn>
      }
    >
      {!taxonomy ? (
        <div className="space-y-2" aria-busy="true">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-12" />
          ))}
        </div>
      ) : (
        <>
          {!taxonomy.classes.length && (
            <div className="mb-4">
              <EmptyState icon={FolderTree} title="এখনো কোনো শ্রেণি নেই">
                নিচের বোতাম দিয়ে প্রথম শ্রেণি যোগ করুন, তারপর তার ভেতরে বিষয় আর অধ্যায়।
              </EmptyState>
            </div>
          )}
          <Children level="class" parentId={null} taxonomy={taxonomy} reload={reload} depth={0} />
        </>
      )}
    </Modal>
  );
}

function Children({ level, parentId, taxonomy, reload, depth }: { level: TaxonomyLevel; parentId: string | null; taxonomy: Taxonomy; reload: () => Promise<unknown>; depth: number }) {
  const nodes = taxonomy[LIST[level]].filter((n) => n.parentId === parentId);
  const [adding, setAdding] = useState(false);
  return (
    <div className={cx("space-y-1", depth > 0 && "ml-4 border-l border-line pl-2 sm:ml-6")}>
      {nodes.map((n) => (
        <NodeRow key={n.id} level={level} node={n} taxonomy={taxonomy} reload={reload} depth={depth} />
      ))}
      {adding ? (
        <NameForm
          level={level}
          initial={{ name: "", chapterNo: null }}
          onCancel={() => setAdding(false)}
          onSubmit={async (name, chapterNo) => {
            const res = await saveTaxonomyNodeAction({ level, parentId, name, chapterNo });
            if (!res.success) {
              toast.error(res.message);
              return false;
            }
            await reload();
            setAdding(false);
            return true;
          }}
        />
      ) : (
        <Btn variant="ghost" icon={Plus} onClick={() => setAdding(true)} className="text-primary">
          নতুন {TAXONOMY_LABEL[level]}
        </Btn>
      )}
    </div>
  );
}

function NodeRow({ level, node, taxonomy, reload, depth }: { level: TaxonomyLevel; node: TaxonomyNode; taxonomy: Taxonomy; reload: () => Promise<unknown>; depth: number }) {
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const child = CHILD[level];
  const childCount = child ? taxonomy[LIST[child]].filter((n) => n.parentId === node.id).length : 0;

  const [confirming, setConfirming] = useState(false);
  const [removing, setRemoving] = useState(false);
  const remove = async () => {
    setRemoving(true);
    const res = await deleteTaxonomyNodeAction(level, node.id);
    setRemoving(false);
    setConfirming(false);
    if (!res.success) {
      toast.error(res.message);
      return;
    }
    toast.success("মুছে গেছে।");
    await reload();
  };

  return (
    <div>
      {editing ? (
        <NameForm
          level={level}
          initial={{ name: node.name, chapterNo: node.chapterNo }}
          onCancel={() => setEditing(false)}
          onSubmit={async (name, chapterNo) => {
            const res = await saveTaxonomyNodeAction({ level, id: node.id, name, chapterNo });
            if (!res.success) {
              toast.error(res.message);
              return false;
            }
            await reload();
            setEditing(false);
            return true;
          }}
        />
      ) : (
        <div className="flex items-center gap-1 rounded-xl transition-colors duration-150 ease-out hover:bg-sunken">
          {child ? (
            <IconBtn icon={open ? ChevronDown : ChevronRight} label={open ? `${node.name} বন্ধ করো` : `${node.name} খোলো`} aria-expanded={open} onClick={() => setOpen((o) => !o)} />
          ) : (
            <span className="w-12 shrink-0 sm:w-10" />
          )}
          <button type="button" disabled={!child} onClick={() => setOpen((o) => !o)} className="min-w-0 flex-1 py-2 text-left disabled:cursor-default">
            <span className="block truncate text-base font-semibold text-text">{level === "chapter" ? chapterLabel(node) : level === "topic" ? topicLabel(taxonomy, node) : node.name}</span>
            <span className="block text-sm text-muted">
              {toBn(node.questionCount)}টা প্রশ্ন
              {child && childCount > 0 ? ` · ${toBn(childCount)}টা ${TAXONOMY_LABEL[child]}` : ""}
            </span>
          </button>
          <IconBtn icon={Pencil} label={`${node.name}-এর নাম বদলাও`} onClick={() => setEditing(true)} />
          {!node.questionCount && !childCount && <IconBtn icon={Trash2} label={`${node.name} মুছে ফেলো`} danger onClick={() => setConfirming(true)} />}
        </div>
      )}
      <ConfirmDialog
        open={confirming}
        title={`"${node.name}" মুছবেন?`}
        confirm={removing ? "মুছছি…" : `${TAXONOMY_LABEL[level]}টা মুছে ফেলো`}
        danger
        onCancel={() => setConfirming(false)}
        onConfirm={() => void remove()}
      >
        এতে কোনো প্রশ্ন নেই, তাই শুধু নামটা তালিকা থেকে চলে যাবে।
      </ConfirmDialog>
      {open && child && <Children level={child} parentId={node.id} taxonomy={taxonomy} reload={reload} depth={depth + 1} />}
    </div>
  );
}

function NameForm({
  level,
  initial,
  onSubmit,
  onCancel,
}: {
  level: TaxonomyLevel;
  initial: { name: string; chapterNo: number | null };
  onSubmit: (name: string, chapterNo: number | null) => Promise<boolean>;
  onCancel: () => void;
}) {
  const [name, setName] = useState(initial.name);
  const [no, setNo] = useState(initial.chapterNo === null ? "" : toBn(initial.chapterNo));
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    if (!name.trim()) return;
    const n = no.trim() ? Number(toAscii(no.trim())) : null;
    if (n !== null && (!Number.isInteger(n) || n < 0 || n > 999)) {
      toast.error("অধ্যায়ের নম্বরটা ঠিক করে লিখুন।");
      return;
    }
    setBusy(true);
    await onSubmit(name.trim(), level === "chapter" ? n : null);
    setBusy(false);
  };
  return (
    <div className="flex items-center gap-2 rounded-xl bg-sunken p-2">
      {level === "chapter" && (
        <input value={no} onChange={(e) => setNo(e.target.value)} placeholder="নং" aria-label="অধ্যায়ের নম্বর" inputMode="numeric" className={cx(inputCls, "w-16 shrink-0")} />
      )}
      <input
        autoFocus
        value={name}
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") void submit();
          if (e.key === "Escape") {
            e.stopPropagation();
            onCancel();
          }
        }}
        placeholder={`${TAXONOMY_LABEL[level]}-এর নাম`}
        aria-label={`${TAXONOMY_LABEL[level]}-এর নাম`}
        className={cx(inputCls, "flex-1")}
      />
      <IconBtn icon={Check} label="সেভ করো" disabled={busy || !name.trim()} onClick={() => void submit()} className="text-primary" />
      <IconBtn icon={X} label="বাদ দাও" onClick={onCancel} />
    </div>
  );
}
