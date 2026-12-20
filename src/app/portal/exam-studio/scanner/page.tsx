import React from "react";
import { redirect } from "next/navigation";
import { resolveAuthenticatedDestination } from "@/lib/supabase/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { loadBatchStudents } from "@/lib/omr/service";
import { loadXsExams } from "@/lib/edu/exams";
import Link from "next/link";
import { ChevronRight, ClipboardList } from "lucide-react";
import { bnDate, EmptyState, Pill, SectionTitle } from "@/components/results/result-ui";
import { bnNum } from "@/lib/results/insights";
import { OmrScanList, type ScanRow } from "@/components/omr/omr-scan-list";
import { DevicePanel, type DeviceRow } from "./device-panel";

export const dynamic = "force-dynamic";

export default async function OmrScannerPage() {
  const { destination } = await resolveAuthenticatedDestination();
  if (destination === "UNAUTHENTICATED") redirect("/portal");
  if (destination !== "TEACHER_DASHBOARD") redirect("/");

  const admin = createAdminClient();
  const [{ data: deviceRows }, { data: scanRows }, { data: configRows }] = await Promise.all([
    admin
      .from("omr_devices")
      .select("id, name, last_seen_at, created_at, revoked_at")
      .is("revoked_at", null)
      .order("created_at", { ascending: false }),
    admin
      .from("omr_scans")
      .select("id, exam_id, kind, roll, set_index, score, status, status_reason, student_id, scanned_at, device:omr_devices ( name ), exam:exams ( name:title, batch_id )")
      .in("status", ["UNMATCHED", "HELD"])
      .order("received_at", { ascending: false })
      .limit(300),
    admin
      .from("omr_exam_configs")
      .select("exam_id, sheet_code, question_count, set_count, roll_digits, scanning_open")
      .order("updated_at", { ascending: false })
      .limit(50),
  ]);

  const devices: DeviceRow[] = (deviceRows ?? []).map((d: any) => ({
    id: d.id,
    name: d.name,
    lastSeenAt: d.last_seen_at,
    createdAt: d.created_at,
  }));

  // Students of each batch that has scans waiting, for the "ছাত্র বাছুন…" lists.
  const batchIds = Array.from(new Set((scanRows ?? []).map((s: any) => s.exam?.batch_id).filter(Boolean))) as string[];
  const batchStudents = new Map<string, Awaited<ReturnType<typeof loadBatchStudents>>>();
  await Promise.all(batchIds.map(async (b) => batchStudents.set(b, await loadBatchStudents(admin, b))));

  const studentsByExam: Record<string, Array<{ id: string; label: string }>> = {};
  const scans: ScanRow[] = (scanRows ?? []).map((s: any) => {
    const list = batchStudents.get(s.exam?.batch_id) ?? [];
    studentsByExam[s.exam_id] = list.map((st) => ({ id: st.studentId, label: `${st.fullName} (${st.studentCode})` }));
    const student = list.find((st) => st.studentId === s.student_id);
    return {
      id: s.id,
      examId: s.exam_id,
      examName: s.exam?.name ?? "পরীক্ষা",
      roll: s.roll,
      setIndex: s.set_index,
      score: s.score === null ? null : Number(s.score),
      status: s.status,
      reason: s.status_reason,
      studentLabel: student ? `${student.fullName} (${student.studentCode})` : null,
      hasStudent: !!s.student_id,
      scannedAt: s.scanned_at,
      deviceName: s.device?.name ?? null,
      kind: s.kind === "CQ" ? ("CQ" as const) : ("MCQ" as const),
    };
  });

  const examBy = new Map((await loadXsExams(admin, (configRows ?? []).map((c: any) => c.exam_id))).map((e) => [e.id, e]));
  const configs = ((configRows ?? []) as any[]).map((c) => ({ ...c, exam: examBy.get(c.exam_id) ?? null }));
  const SET_LABELS = ["ক", "খ", "গ", "ঘ"];

  return (
    <div className="font-bengali mx-auto max-w-5xl space-y-8">
      <div>
        <h1 className="text-2xl font-bold leading-tight text-text sm:text-3xl">OMR স্ক্যানার</h1>
        <p className="mt-1 max-w-2xl text-[15px] leading-relaxed text-muted">
          স্ক্যানার অ্যাপের ফোন জোড়া লাগান, কোন পরীক্ষা স্ক্যান করা যায় দেখুন, আর যে খাতা কোনো ছাত্রের সাথে মেলেনি সেগুলো ঠিক করুন।
        </p>
      </div>

      <DevicePanel devices={devices} />

      <section className="space-y-3">
        <SectionTitle
          title={scans.length ? `যে স্ক্যানে আপনাকে লাগবে (${bnNum(scans.length)})` : "যে স্ক্যানে আপনাকে লাগবে"}
          hint="রোল মেলেনি বা আটকে আছে, তাই এগুলো এখনো কারো নম্বরে বসেনি।"
        />
        <OmrScanList scans={scans} studentsByExam={studentsByExam} showExam emptyText="এখন পর্যন্ত সব স্ক্যান কোনো না কোনো ছাত্রের নম্বরে বসেছে।" />
      </section>

      <section className="space-y-3">
        <SectionTitle title="OMR চালু পরীক্ষা" hint="ফোন শুধু যেসব পরীক্ষায় স্ক্যান চালু, সেগুলোর খাতা নেয়।" />
        {configs.length === 0 ? (
          <EmptyState icon={ClipboardList} title="এখনো কোনো পরীক্ষায় OMR নেই">
            কোনো পরীক্ষা খুলে OMR পাতায় উত্তরমালা দিলে এখানে আসবে।
          </EmptyState>
        ) : (
          <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-card shadow-card">
            {configs.map((c) => (
              <li key={c.exam_id}>
                <Link
                  href={`/portal/exam-studio/exams/${c.exam_id}/omr`}
                  className="flex min-h-16 items-center gap-3 px-4 py-3.5 transition-colors duration-150 ease-out hover:bg-sunken focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary sm:px-5"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-base font-semibold text-text">{c.exam?.name ?? "পরীক্ষা"}</p>
                    <p className="mt-0.5 text-sm text-muted">
                      {bnDate(c.exam?.exam_date)} · {bnNum(c.question_count)}টা প্রশ্ন ·{" "}
                      {c.set_count > 1 ? `সেট ${SET_LABELS.slice(0, c.set_count).join(" ")}` : "১টা সেট"} · {bnNum(c.roll_digits)} অঙ্কের রোল ·{" "}
                      <span className="font-mono">{c.sheet_code}</span>
                    </p>
                  </div>
                  {c.scanning_open ? <Pill tone="success">স্ক্যান চালু</Pill> : <Pill tone="neutral">স্ক্যান বন্ধ</Pill>}
                  <ChevronRight className="h-5 w-5 shrink-0 text-muted" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
