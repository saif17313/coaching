"use client";
/**
 * Two buttons that undo (owner, 2026-12-26): "ফল প্রকাশ তুলে নিন" takes a published result back to draft,
 * and "পরীক্ষাটা মুছে দিন" deletes an exam that has no scans and no marks. Each asks once first.
 */
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { Trash2, Undo2 } from "lucide-react";
import { deleteUnusedExamAction, examDeleteCheckAction, unpublishExamResultsAction } from "@/app/actions/exam-wizard";
import { btnCls } from "@/components/results/result-ui";
import { ConfirmDialog, cx } from "@/features/question-sets/components/ui";

export function UnpublishButton({ examId, examName, className, onDone }: { examId: string; examName: string; className?: string; onDone?: () => void }) {
  const router = useRouter();
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  async function go() {
    setBusy(true);
    const r = await unpublishExamResultsAction(examId);
    setBusy(false);
    setAsk(false);
    if (!r.success) return void toast.error(r.message);
    toast.success("ফল প্রকাশ তুলে নেওয়া হয়েছে। ছাত্ররা এখন নম্বর দেখবে না।");
    onDone?.();
    router.refresh();
  }
  return (
    <>
      <button type="button" className={cx(btnCls("secondary"), className)} onClick={() => setAsk(true)}>
        <Undo2 className="h-5 w-5" aria-hidden />
        ফল প্রকাশ তুলে নিন
      </button>
      <ConfirmDialog open={ask} title={`"${examName}"-এর ফল প্রকাশ তুলে নেবেন?`} confirm="ফল প্রকাশ তুলে নিন" danger busy={busy} onCancel={() => setAsk(false)} onConfirm={() => void go()}>
        ছাত্ররা আর এই পরীক্ষার নম্বর দেখবে না। নম্বর আর স্ক্যান যেমন আছে তেমন থাকবে, বদলানো যাবে। ঠিক করে আবার “ফল প্রকাশ করুন” চাপলে আবার দেখবে।
      </ConfirmDialog>
    </>
  );
}

/** Shown only when the exam can be deleted: no scans, no marks, no published result. */
export function DeleteExamButton({ examId, examName, className }: { examId: string; examName: string; className?: string }) {
  const router = useRouter();
  const [can, setCan] = useState(false);
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let live = true;
    examDeleteCheckAction(examId).then((r) => live && setCan(r.success && r.data.blocker === null));
    return () => {
      live = false;
    };
  }, [examId]);
  async function go() {
    setBusy(true);
    const r = await deleteUnusedExamAction(examId);
    setBusy(false);
    setAsk(false);
    if (!r.success) return void toast.error(r.message);
    try {
      window.localStorage.removeItem(`xs-wizard:${examId}`);
    } catch {
      /* ignore */
    }
    toast.success(`"${examName}" মুছে ফেলা হয়েছে।`);
    router.push("/portal/exam-studio/exams/all");
  }
  if (!can) return null;
  return (
    <>
      <button type="button" className={cx("inline-flex min-h-11 items-center gap-2 text-[15px] font-semibold text-danger", className)} onClick={() => setAsk(true)}>
        <Trash2 className="h-4 w-4" aria-hidden />
        পরীক্ষাটা মুছে দিন
      </button>
      <ConfirmDialog open={ask} title={`"${examName}" মুছে দেবেন?`} confirm="মুছে দিন" danger busy={busy} onCancel={() => setAsk(false)} onConfirm={() => void go()}>
        এই পরীক্ষায় এখনো কোনো স্ক্যান বা নম্বর নেই। মুছলে পরীক্ষা, তার প্রশ্নপত্রের যোগ আর OMR সেটিং চলে যাবে, ফিরিয়ে আনা যাবে না। প্রশ্নগুলো ব্যাংকে থেকে যাবে।
      </ConfirmDialog>
    </>
  );
}
