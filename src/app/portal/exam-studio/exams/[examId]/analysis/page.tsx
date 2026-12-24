import React from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft, BarChart3, Info, ScanLine } from "lucide-react";
import { resolveAuthenticatedDestination } from "@/lib/supabase/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { loadXsExam } from "@/lib/edu/exams";
import { getExamBatchFigures, getExamQuestionAnalysis } from "@/lib/results/data";
import { bnMark, bnNum, LEVEL_LABEL, MIN_FOR_LEVEL, OPTION_LABELS, SET_LABELS, type QuestionStat } from "@/lib/results/insights";
import { bnDate, btnCls, Card, cx, EmptyState, Meter, Notice, Pill, SectionTitle, Stat } from "@/components/results/result-ui";

interface PageProps {
  params: Promise<{ examId: string }>;
  searchParams: Promise<{ sort?: string }>;
}

const SORTS = [
  { value: "no", label: "প্রশ্নের ক্রমে" },
  { value: "hard", label: "সবচেয়ে কঠিন আগে" },
  { value: "blank", label: "বেশি ফাঁকা আগে" },
] as const;

function sortQuestions(list: QuestionStat[], sort: string) {
  const out = [...list];
  if (sort === "hard") out.sort((a, b) => a.percent - b.percent || a.no - b.no);
  else if (sort === "blank") out.sort((a, b) => b.blank - a.blank || a.no - b.no);
  return out;
}

export default async function ExamAnalysisPage({ params, searchParams }: PageProps) {
  const { examId } = await params;
  const sp = await searchParams;
  const sort = SORTS.some((s) => s.value === sp.sort) ? (sp.sort as string) : "no";

  const { destination } = await resolveAuthenticatedDestination();
  if (destination === "UNAUTHENTICATED") redirect("/portal");
  if (destination !== "TEACHER_DASHBOARD") redirect("/");

  const supabase = createAdminClient();
  const exam = await loadXsExam(supabase, examId);
  if (!exam) notFound();

  const [analysis, figures] = await Promise.all([getExamQuestionAnalysis(supabase, examId), getExamBatchFigures(supabase, [exam])]);
  const fig = figures.get(examId) ?? null;
  const stats = fig?.stats ?? null;
  const batch = exam.batch;
  const questions = sortQuestions(analysis.questions, sort);
  const hardest = [...analysis.questions].filter((q) => q.answered > 0).sort((a, b) => a.percent - b.percent).slice(0, 5);
  const levelMismatch = analysis.questions.filter((q) => q.suggested && q.info?.difficulty && q.suggested !== q.info.difficulty);
  const multiSet = (analysis.config?.setCount ?? 1) > 1;

  return (
    <div className="font-bengali mx-auto max-w-5xl space-y-6">
      <div className="space-y-3">
        <Link href={`/portal/exam-studio/exams/${examId}`} className={btnCls("ghost")}>
          <ArrowLeft className="h-4 w-4" aria-hidden />
          পরীক্ষার পাতা
        </Link>
        <div>
          <p className="text-sm text-muted">
            {batch?.name ?? ""} · {bnDate(exam.exam_date)}
          </p>
          <h1 className="mt-1 text-2xl font-bold text-text sm:text-[28px]">{exam.name}: প্রশ্ন ধরে বিশ্লেষণ</h1>
          <p className="mt-1 text-[15px] text-muted">কোন প্রশ্নে কতজন ঠিক করেছে, কোন ভুল উত্তর বেশি দাগানো হয়েছে, আর প্রশ্নব্যাংকের কঠিনতা ঠিক আছে কি না।</p>
        </div>
      </div>

      {stats && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Stat label="উপস্থিত" value={bnNum(stats.present)} sub={stats.absent ? `অনুপস্থিত ${bnNum(stats.absent)} জন` : undefined} />
          <Stat
            label="গড় নম্বর"
            value={bnMark(stats.average)}
            sub={stats.averageMcq !== null || stats.averageCq !== null ? `MCQ ${bnMark(stats.averageMcq)} · CQ ${bnMark(stats.averageCq)}` : `মোট ${bnMark(Number(exam.total_marks))}`}
          />
          <Stat label="সর্বোচ্চ / সর্বনিম্ন" value={`${bnMark(stats.highest)} / ${bnMark(stats.lowest)}`} />
          {stats.passed !== null && (
            <Stat label="পাস" value={stats.present ? `${bnNum(stats.passed)} জন` : "–"} tone={stats.present && stats.passed < stats.present ? "warning" : undefined} />
          )}
        </div>
      )}

      {!analysis.config ? (
        <EmptyState
          icon={ScanLine}
          title="এই পরীক্ষার OMR সেট করা নেই"
          action={
            <Link href={`/portal/exam-studio/exams/${examId}/omr`} className={btnCls("primary")}>
              OMR পাতায় যাও
            </Link>
          }
        >
          উত্তরমালা ঠিক করে খাতা স্ক্যান করলে এখানে প্রশ্ন ধরে হিসাব দেখা যাবে।
        </EmptyState>
      ) : analysis.scannedStudents === 0 ? (
        <EmptyState
          icon={BarChart3}
          title="এখনো কোনো খাতা নম্বরে বসানো হয়নি"
          action={
            <Link href={`/portal/exam-studio/exams/${examId}/omr`} className={btnCls("primary")}>
              OMR পাতায় যাও
            </Link>
          }
        >
          অ্যাপে খাতা স্ক্যান করে নম্বর বসালে প্রতিটা প্রশ্নের হিসাব এখানে আসবে।
        </EmptyState>
      ) : (
        <>
          <p className="text-[15px] text-text">
            {bnNum(analysis.scannedStudents)} জনের স্ক্যান করা MCQ খাতা থেকে হিসাব।
          </p>

          {!analysis.linkedToBank && (
            <Notice tone="neutral" icon={Info}>
              এই প্রশ্নপত্রের প্রশ্নগুলো প্রশ্নব্যাংকের সাথে মেলানো নেই, তাই প্রশ্নের লেখা আর অধ্যায় দেখানো যাচ্ছে না।
              {multiSet && " কয়েকটা সেট থাকায় প্রতিটা সেটের প্রশ্ন আলাদা ধরা হয়েছে।"} নতুন প্রশ্নপত্র জেনারেটর থেকে বানিয়ে পরীক্ষার সাথে জুড়লে সব সেট মিলিয়ে দেখা যাবে।
            </Notice>
          )}

          {hardest.length > 0 && (
            <Card className="space-y-4 p-5 sm:p-6">
              <SectionTitle title="সবচেয়ে কঠিন ৫টা প্রশ্ন" hint="এগুলো ক্লাসে আরেকবার বুঝিয়ে দেওয়া যায়।" />
              <ul className="space-y-3">
                {hardest.map((q) => (
                  <li key={q.key} className="flex items-start gap-3">
                    <span className="w-14 shrink-0 text-base font-bold text-primary">
                      {bnNum(q.no)}
                      {multiSet && !q.questionId && <span className="text-sm font-normal text-muted"> ({SET_LABELS[q.setIndex]})</span>}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="line-clamp-2 text-[15px] text-text">{q.info?.questionText || "প্রশ্নের লেখা নেই"}</p>
                      <p className="mt-0.5 text-sm text-muted">
                        <span className="font-semibold text-danger">{bnNum(q.percent)}% ঠিক</span>
                        {q.topWrongOption !== null && ` · বেশিরভাগ ভুল দাগিয়েছে ${OPTION_LABELS[q.topWrongOption]}`}
                        {q.info?.chapterName && ` · ${q.info.chapterName}`}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          {levelMismatch.length > 0 && (
            <Notice tone="info" icon={Info}>
              {bnNum(levelMismatch.length)}টা প্রশ্নে প্রশ্নব্যাংকে লেখা কঠিনতা আর এই পরীক্ষার ফল মিলছে না। নিচের তালিকায় সেগুলোর পাশে প্রস্তাব দেখানো আছে। প্রশ্নব্যাংকে কিছু বদলানো হয়নি, চাইলে প্রশ্ন খুলে নিজে বদলাতে পারো।
            </Notice>
          )}

          <section className="space-y-3">
            <SectionTitle
              title="প্রতিটা প্রশ্ন"
              hint={`কঠিনতার প্রস্তাব আসে কমপক্ষে ${bnNum(MIN_FOR_LEVEL)} জনের উত্তর থাকলে: ৭৫% বা বেশি ঠিক হলে সহজ, ৪০% থেকে ৭৫% মাঝারি, তার কম কঠিন।`}
            />
            <nav aria-label="সাজানো" className="flex flex-wrap gap-2">
              {SORTS.map((s) => (
                <Link
                  key={s.value}
                  href={`/portal/exam-studio/exams/${examId}/analysis${s.value === "no" ? "" : `?sort=${s.value}`}`}
                  aria-current={sort === s.value ? "page" : undefined}
                  className={cx(
                    "inline-flex min-h-12 items-center rounded-full border px-4 text-[15px] font-medium transition-colors duration-150 ease-out sm:min-h-9 sm:px-3 sm:text-sm",
                    sort === s.value ? "border-primary bg-primary-soft text-primary" : "border-line-strong bg-card text-text hover:bg-sunken"
                  )}
                >
                  {s.label}
                </Link>
              ))}
            </nav>
            <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-card shadow-card">
              {questions.map((q) => {
                const tone = q.percent < 40 ? "danger" : q.percent >= 75 ? "success" : "warning";
                const mismatch = q.suggested && q.info?.difficulty && q.suggested !== q.info.difficulty;
                return (
                  <li key={q.key} className="flex gap-3 px-4 py-3.5 sm:px-5">
                    <span className="w-14 shrink-0 pt-0.5 text-base font-bold text-primary">
                      {bnNum(q.no)}
                      {multiSet && !q.questionId && <span className="block text-xs font-normal text-muted">{SET_LABELS[q.setIndex]} সেট</span>}
                    </span>
                    <div className="min-w-0 flex-1 space-y-2">
                      {q.info?.questionText && <p className="line-clamp-2 text-[15px] text-text">{q.info.questionText}</p>}
                      <div className="flex items-center gap-3">
                        <div className="flex-1">
                          <Meter percent={q.percent} tone={tone} label={`প্রশ্ন ${q.no}: ${q.percent}% ঠিক`} />
                        </div>
                        <span className={cx("w-16 shrink-0 text-right text-sm font-semibold", tone === "danger" ? "text-danger" : tone === "success" ? "text-success" : "text-text")}>
                          {bnNum(q.percent)}% ঠিক
                        </span>
                      </div>
                      <p className="text-sm text-muted">
                        ঠিক {bnNum(q.correct)} · ভুল {bnNum(q.wrong)} · ফাঁকা {bnNum(q.blank)}
                        {q.correctOption !== null && ` · সঠিক উত্তর ${OPTION_LABELS[q.correctOption]}`}
                        {q.optionCounts && ` · দাগানো: ${q.optionCounts.map((c, o) => `${OPTION_LABELS[o]} ${bnNum(c)}`).join(", ")}`}
                        {q.info?.chapterName && ` · ${q.info.chapterName}`}
                      </p>
                      {(q.info?.difficulty || q.suggested) && (
                        <div className="flex flex-wrap items-center gap-2 text-sm">
                          {q.info?.difficulty && <Pill tone="neutral">ব্যাংকে: {LEVEL_LABEL[q.info.difficulty]}</Pill>}
                          {q.suggested && <Pill tone={mismatch ? "info" : "neutral"}>ফল বলছে: {LEVEL_LABEL[q.suggested]}</Pill>}
                        </div>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        </>
      )}
    </div>
  );
}
