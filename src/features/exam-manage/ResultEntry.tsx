"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Eye, FileDown, Keyboard, Loader2, Pencil, ScanLine, Send, Smartphone, Users } from "lucide-react";
import { managementCommand, managementRead } from "@/client/management-api";
import { academicPublish } from "@/client/teacher-academics.mjs";
import { inputCls } from "@/features/question-sets/components/ui";
import { Card, EmptyState, MarkParts, Notice, Pill, Stat, btnCls, cx } from "@/components/results/result-ui";
import { LIFECYCLE_BN, type Sheet, type SheetRow } from "./exam-types";
import { UnpublishButton } from "@/features/exam-wizard/ExamDangerButtons";

type Edit = { participation: SheetRow["participation"]; marks: string; mcq: string; cq: string; remarks: string };

const bn = (n: number) => n.toLocaleString("bn-BD");
const bnMark = (n: number | null | undefined) => (n === null || n === undefined ? "—" : Number(n).toLocaleString("bn-BD", { maximumFractionDigits: 2 }));
const editOf = (r: SheetRow): Edit => ({
  participation: r.participation,
  marks: r.marks === null ? "" : String(r.marks),
  mcq: r.mcqMarks == null ? "" : String(r.mcqMarks),
  cq: r.cqMarks == null ? "" : String(r.cqMarks),
  remarks: r.remarks ?? "",
});

/**
 * One exam's marks, Student by Student, as the OMR Scanner app sent them: MCQ from the OMR sheet, CQ from
 * the CQ strip (owner 2026-12-24: the app is the way marks come in). Typing marks here is an optional
 * fallback for when the app is not at hand, behind "হাতে নম্বর লিখুন". Then publish the result.
 * Uses the portal's own result commands; nothing new in the database.
 */
export function ResultEntry({ examId }: { examId: string }) {
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [loadedAt, setLoadedAt] = useState(0);
  const [edits, setEdits] = useState<Record<string, Edit>>({});
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [version, setVersion] = useState(0);
  // scanned marks are the way; typing them here is only for when the app is not at hand
  const [manual, setManual] = useState(false);

  useEffect(() => {
    let live = true;
    managementRead<Sheet>("exam-sheet", { examId })
      .then((s) => {
        if (!live) return;
        setSheet(s);
        setEdits({});
        setLoadedAt(Date.now());
      })
      .catch((e) => live && setError((e as Error).message));
    return () => {
      live = false;
    };
  }, [examId, version]);

  const stats = useMemo(() => {
    if (!sheet) return null;
    const done = sheet.rows.filter((r) => r.participation === "attempted" && r.marks !== null);
    const marks = done.map((r) => Number(r.marks));
    const pass = sheet.exam.passMarks;
    return {
      attempted: done.length,
      absent: sheet.rows.filter((r) => r.participation === "absent").length,
      pending: sheet.rows.filter((r) => r.participation === "not_recorded").length,
      average: marks.length ? marks.reduce((a, b) => a + b, 0) / marks.length : null,
      highest: marks.length ? Math.max(...marks) : null,
      passRate: pass !== null && marks.length ? Math.round((marks.filter((m) => m >= pass).length / marks.length) * 100) : null,
    };
  }, [sheet]);

  const validate = useCallback(
    (row: SheetRow, e: Edit): Record<string, unknown> => {
      if (!sheet) throw new Error("শিট লোড হয়নি।");
      if (e.participation === "not_recorded") throw new Error(`${row.fullName}: উপস্থিত না অনুপস্থিত বাছুন।`);
      const absent = e.participation === "absent";
      const num = (v: string, full: number, name: string) => {
        if (v.trim() === "") return null;
        const n = Number(v);
        if (!Number.isFinite(n) || n < 0 || n > full || Math.round(n * 100) !== n * 100) throw new Error(`${row.fullName}: ${name} ০ থেকে ${bnMark(full)}-এর মধ্যে দিন।`);
        return n;
      };
      const split = sheet.exam.partFull;
      if (split) {
        const mcq = absent ? null : num(e.mcq, split.mcq, "MCQ");
        const cq = absent ? null : num(e.cq, split.cq, "CQ");
        if (!absent && mcq === null && cq === null) throw new Error(`${row.fullName}: MCQ বা CQ নম্বর দিন।`);
        return { kind: "exam-result-parts", body: { examId: sheet.exam.id, studentId: row.studentId, attendance: e.participation, mcq, cq, remarks: e.remarks.trim() } };
      }
      const marks = absent ? null : num(e.marks, sheet.exam.maxMarks, "নম্বর");
      if (!absent && marks === null) throw new Error(`${row.fullName}: নম্বর দিন।`);
      return { kind: "exam-attendance", body: { examId: sheet.exam.id, studentId: row.studentId, attendance: e.participation, marks, remarks: e.remarks.trim() } };
    },
    [sheet]
  );

  const dirtyRows = sheet ? sheet.rows.filter((r) => edits[r.studentId]) : [];

  async function saveRows(rows: SheetRow[]) {
    if (!rows.length) return;
    setBusy(rows.length === 1 ? rows[0].studentId : "all");
    setError("");
    setNotice("");
    let saved = 0;
    try {
      for (const row of rows) {
        const cmd = validate(row, edits[row.studentId]) as { kind: string; body: unknown };
        await managementCommand(cmd.kind, cmd.body);
        saved++;
      }
      setNotice(`${bn(saved)} জনের নম্বর সেভ হয়েছে।`);
    } catch (e) {
      setError((saved ? `${bn(saved)} জনের সেভ হয়েছে। ` : "") + (e as Error).message);
    } finally {
      setBusy("");
      setVersion((v) => v + 1);
    }
  }

  async function publish(kind: "exam" | "results") {
    if (!sheet) return;
    const ask =
      kind === "exam"
        ? `"${sheet.exam.title}" ছাত্রদের দেখাবেন? তারা পরীক্ষার দিন, সময় আর নম্বর দেখবে।`
        : `"${sheet.exam.title}"-এর ফল প্রকাশ করবেন? ছাত্ররা নম্বর, মেধাক্রম আর উপস্থিতি দেখবে। যাদের নম্বর ওঠেনি, তাদের ফল প্রকাশ হবে না।`;
    if (dirtyRows.length && kind === "results") return setError("আগে বদলানো নম্বরগুলো সেভ করুন।");
    if (!window.confirm(ask)) return;
    setBusy(kind);
    setError("");
    setNotice("");
    try {
      await academicPublish(kind, sheet.exam.id);
      setNotice(kind === "exam" ? "পরীক্ষা ছাত্রদের দেখানো হচ্ছে।" : "ফল প্রকাশ হয়েছে।");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy("");
      setVersion((v) => v + 1);
    }
  }

  if (!sheet)
    return error ? (
      <Notice tone="danger">{error}</Notice>
    ) : (
      <Card className="flex items-center gap-2 p-5 text-muted">
        <Loader2 className="h-5 w-5 animate-spin motion-reduce:animate-none" aria-hidden /> নম্বরের শিট আসছে…
      </Card>
    );

  const { exam } = sheet;
  const published = exam.lifecycle === "result_published";
  const held = Date.parse(exam.scheduledAt) <= loadedAt;
  const split = exam.partFull ?? null;
  const setEdit = (row: SheetRow, patch: Partial<Edit>) => setEdits((all) => ({ ...all, [row.studentId]: { ...(all[row.studentId] ?? editOf(row)), ...patch } }));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Pill tone={published ? "success" : exam.lifecycle === "draft" ? "neutral" : "info"}>{LIFECYCLE_BN[exam.lifecycle] ?? exam.lifecycle}</Pill>
        {!published && (
          <Link href={`/portal/exam-studio/exams/${exam.id}/edit`} className={btnCls("secondary")}>
            <Pencil className="h-5 w-5" aria-hidden /> পরীক্ষা বদলান
          </Link>
        )}
        {exam.lifecycle === "draft" && (
          <button type="button" className={btnCls("secondary")} disabled={!!busy} onClick={() => void publish("exam")}>
            <Eye className="h-5 w-5" aria-hidden /> ছাত্রদের দেখান
          </button>
        )}
        <a href={`/api/v1/teacher/reports/exam/${exam.id}`} target="_blank" rel="noopener" className={btnCls("secondary")}>
          <FileDown className="h-5 w-5" aria-hidden /> ফলের শিট (PDF, প্রিন্ট)
        </a>
      </div>

      {stats && (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
          <Stat label="উপস্থিত" value={bn(stats.attempted)} />
          <Stat label="অনুপস্থিত" value={bn(stats.absent)} />
          <Stat label="স্ক্যান বাকি" value={bn(stats.pending)} tone={stats.pending ? "warning" : undefined} />
          <Stat label="গড়" value={stats.average === null ? "—" : bnMark(Math.round(stats.average * 10) / 10)} />
          <Stat label="সর্বোচ্চ" value={bnMark(stats.highest)} />
          <Stat label="পাসের হার" value={stats.passRate === null ? "—" : `${bn(stats.passRate)}%`} />
        </div>
      )}

      <Notice tone="info" icon={Smartphone}>
        নম্বর আসে OMR Scanner অ্যাপ থেকে: OMR শিট স্ক্যান করলে MCQ, CQ স্ট্রিপ স্ক্যান করলে CQ নিজে বসে। অ্যাপ হাতে না থাকলে নিচের <strong>হাতে নম্বর লিখুন</strong> দিয়ে লেখা যায়।
      </Notice>
      {!held && <Notice tone="info">পরীক্ষার সময় পার হলে নম্বর বসবে।</Notice>}
      {published && (
        <div className="space-y-2">
          <Notice tone="success">ফল প্রকাশ হয়ে গেছে। নম্বর বদলাতে হলে আগে “ফল প্রকাশ তুলে নিন” চাপুন, ঠিক করে আবার প্রকাশ করুন।</Notice>
          <UnpublishButton examId={exam.id} examName={exam.title} onDone={() => setVersion((v) => v + 1)} />
        </div>
      )}
      {!!sheet.pausedCount && <Notice tone="info">{bn(sheet.pausedCount)} জন এই মাসে বিরতিতে আছে, তাই তালিকায় নেই।</Notice>}
      {error && (
        <div role="alert">
          <Notice tone="danger">{error}</Notice>
        </div>
      )}
      {notice && (
        <div role="status">
          <Notice tone="success">{notice}</Notice>
        </div>
      )}

      {sheet.rows.length === 0 ? (
        <EmptyState icon={Users} title="এই ব্যাচে কোনো সক্রিয় ছাত্র নেই" />
      ) : (
        <Card className="overflow-hidden">
          <ul className="divide-y divide-line">
            {!manual ? (
              <>
            {sheet.rows.map((row) => {
                const pending = row.participation === "not_recorded";
                const absent = row.participation === "absent";
                return (
                  <li key={row.studentId} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold text-text">
                        {row.fullName}
                        {row.rank !== null && row.rank !== undefined && <span className="ml-2 text-sm font-normal text-muted">মেধাক্রম {bn(row.rank)}</span>}
                      </p>
                      <p className="flex flex-wrap items-center gap-2 text-sm text-muted">
                        {row.admissionRoll ? `আইডি ${row.admissionRoll}` : ""}
                        {row.omrMcq && <Pill tone="primary" className="text-xs">OMR</Pill>}
                        {row.omrCq && <Pill tone="info" className="text-xs">CQ স্ট্রিপ</Pill>}
                        {row.resultStatus === "published" && <Pill tone="success" className="text-xs">প্রকাশিত</Pill>}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-3">
                      {pending ? (
                        <span className="inline-flex items-center gap-1 text-sm text-muted">
                          <ScanLine className="h-4 w-4" aria-hidden /> স্ক্যান হয়নি
                        </span>
                      ) : absent ? (
                        <Pill tone="danger" className="text-xs">অনুপস্থিত</Pill>
                      ) : (
                        <>
                          {split && <MarkParts compact mcq={row.mcqMarks ?? null} cq={row.cqMarks ?? null} partFull={split} />}
                          <span className="min-w-16 text-right text-base font-bold text-text">
                            {bnMark(row.marks)}
                            <span className="text-sm font-normal text-muted">/{bnMark(exam.maxMarks)}</span>
                          </span>
                        </>
                      )}
                    </div>
                  </li>
                );
              })}
                </>
            ) : (
              <>
            {sheet.rows.map((row) => {
                const e = edits[row.studentId] ?? editOf(row);
                const locked = published || !held || row.resultStatus === "published";
                const absent = e.participation === "absent";
                const dirty = !!edits[row.studentId];
                return (
                  <li key={row.studentId} className={cx("grid gap-3 px-4 py-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center", dirty && "bg-primary-tint")}>
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-text">
                        {row.fullName}
                        {row.rank !== null && row.rank !== undefined && <span className="ml-2 text-sm font-normal text-muted">মেধাক্রম {bn(row.rank)}</span>}
                      </p>
                      <p className="flex flex-wrap items-center gap-2 text-sm text-muted">
                        {row.admissionRoll ? `আইডি ${row.admissionRoll}` : ""}
                        {row.omrMcq && <Pill tone="primary" className="text-xs">OMR</Pill>}
                        {row.omrCq && <Pill tone="info" className="text-xs">CQ স্ট্রিপ</Pill>}
                        {row.resultStatus === "published" && <Pill tone="success" className="text-xs">প্রকাশিত</Pill>}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <div role="radiogroup" aria-label={`${row.fullName}: উপস্থিতি`} className="inline-flex rounded-xl border border-line-strong p-0.5">
                        {(["attempted", "absent"] as const).map((p) => (
                          <button
                            key={p}
                            type="button"
                            role="radio"
                            aria-checked={e.participation === p}
                            disabled={locked}
                            onClick={() => setEdit(row, { participation: p })}
                            className={cx(
                              "min-h-10 rounded-lg px-3 text-sm font-semibold",
                              e.participation === p ? (p === "absent" ? "bg-danger-soft text-danger-ink" : "bg-primary text-on-primary") : "text-muted"
                            )}
                          >
                            {p === "attempted" ? "উপস্থিত" : "অনুপস্থিত"}
                          </button>
                        ))}
                      </div>
                      {split ? (
                        <>
                          <label className="flex items-center gap-1 text-sm text-muted">
                            MCQ
                            <input
                              type="number"
                              inputMode="decimal"
                              min={0}
                              max={split.mcq}
                              step="0.5"
                              className={cx(inputCls, "w-20 min-w-0")}
                              value={absent ? "" : e.mcq}
                              disabled={locked || absent}
                              onChange={(ev) => setEdit(row, { mcq: ev.target.value, participation: e.participation === "not_recorded" ? "attempted" : e.participation })}
                              aria-label={`${row.fullName}: MCQ, ${bnMark(split.mcq)}-এর মধ্যে`}
                            />
                            <span>/{bnMark(split.mcq)}</span>
                          </label>
                          <label className="flex items-center gap-1 text-sm text-muted">
                            CQ
                            <input
                              type="number"
                              inputMode="decimal"
                              min={0}
                              max={split.cq}
                              step="0.5"
                              className={cx(inputCls, "w-20 min-w-0")}
                              value={absent ? "" : e.cq}
                              disabled={locked || absent}
                              onChange={(ev) => setEdit(row, { cq: ev.target.value, participation: e.participation === "not_recorded" ? "attempted" : e.participation })}
                              aria-label={`${row.fullName}: CQ, ${bnMark(split.cq)}-এর মধ্যে`}
                            />
                            <span>/{bnMark(split.cq)}</span>
                          </label>
                          <span className="min-w-16 text-right text-base font-bold text-text">
                            {bnMark(row.marks)}
                            <span className="text-sm font-normal text-muted">/{bnMark(exam.maxMarks)}</span>
                          </span>
                        </>
                      ) : (
                        <label className="flex items-center gap-1 text-sm text-muted">
                          নম্বর
                          <input
                            type="number"
                            inputMode="decimal"
                            min={0}
                            max={exam.maxMarks}
                            step="0.5"
                            className={cx(inputCls, "w-24 min-w-0")}
                            value={absent ? "" : e.marks}
                            disabled={locked || absent}
                            onChange={(ev) => setEdit(row, { marks: ev.target.value, participation: e.participation === "not_recorded" ? "attempted" : e.participation })}
                            aria-label={`${row.fullName}: নম্বর, ${bnMark(exam.maxMarks)}-এর মধ্যে`}
                          />
                          <span>/{bnMark(exam.maxMarks)}</span>
                        </label>
                      )}
                      {dirty && !locked && (
                        <button type="button" className={btnCls("primary")} disabled={!!busy} onClick={() => void saveRows([row])}>
                          {busy === row.studentId && <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden />}
                          সেভ
                        </button>
                      )}
                    </div>
                  </li>
                );
              })}
                </>
            )}
          </ul>
        </Card>
      )}

      {!published && held && (
        <div className="xs-no-print sticky bottom-24 z-20 flex flex-wrap items-center gap-2 rounded-2xl border border-line bg-card/95 p-3 shadow-card backdrop-blur sm:bottom-4">
          {manual ? (
            <button type="button" className={btnCls("primary")} disabled={!!busy || dirtyRows.length === 0} onClick={() => void saveRows(dirtyRows)}>
            {busy === "all" && <Loader2 className="h-5 w-5 animate-spin motion-reduce:animate-none" aria-hidden />}
            {dirtyRows.length ? `${bn(dirtyRows.length)} জনের নম্বর সেভ করুন` : "সব সেভ করা আছে"}
            </button>
          ) : null}
          <button
            type="button"
            className={btnCls("secondary")}
            disabled={!!busy || exam.lifecycle === "draft" || (stats?.attempted ?? 0) + (stats?.absent ?? 0) === 0}
            onClick={() => void publish("results")}
          >
            {busy === "results" ? <Loader2 className="h-5 w-5 animate-spin motion-reduce:animate-none" aria-hidden /> : <Send className="h-5 w-5" aria-hidden />}
            ফল প্রকাশ করুন
          </button>
          <button
            type="button"
            className={btnCls("ghost")}
            disabled={!!busy}
            onClick={() => {
              if (manual && dirtyRows.length && !window.confirm("সেভ না করা নম্বর বাদ দিয়ে ফিরবেন?")) return;
              setEdits({});
              setManual((m) => !m);
            }}
          >
            {manual ? <ScanLine className="h-5 w-5" aria-hidden /> : <Keyboard className="h-5 w-5" aria-hidden />}
            {manual ? "স্ক্যানের নম্বর দেখুন" : "হাতে নম্বর লিখুন"}
          </button>
          <span className="text-sm text-muted">
            {exam.lifecycle === "draft" ? "ফল প্রকাশের আগে পরীক্ষাটা ছাত্রদের দেখান।" : stats?.pending ? `${bn(stats.pending)} জনের নম্বর এখনো আসেনি; তাদের ফল এখন প্রকাশ হবে না।` : "সবার নম্বর এসেছে।"}
          </span>
        </div>
      )}
    </div>
  );
}
