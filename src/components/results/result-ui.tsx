/**
 * Building blocks of the student and teacher result pages, drawn from the UI
 * kit: colour tokens only, 4-pt spacing, Bengali text in the Bengali font,
 * colour always together with words. No "use client": these render on the
 * server, so a page can pass icons and data straight in.
 */
import React from "react";
import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { bnMark, bnNum, chapterBand, type ChapterStat, type TrendPoint } from "@/lib/results/insights";

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

export type Tone = "success" | "warning" | "danger" | "info" | "neutral" | "primary";
const TONE: Record<Tone, string> = {
  success: "bg-success-soft text-success-ink",
  warning: "bg-warning-soft text-warning-ink",
  danger: "bg-danger-soft text-danger-ink",
  info: "bg-info-soft text-info-ink",
  neutral: "bg-sunken text-text",
  primary: "bg-primary-soft text-primary",
};

export const EXAM_TYPE_BN: Record<string, string> = {
  CLASS_TEST: "ক্লাস টেস্ট",
  WEEKLY_EXAM: "সাপ্তাহিক পরীক্ষা",
  MONTHLY_EXAM: "মাসিক পরীক্ষা",
  MODEL_TEST: "মডেল টেস্ট",
  ASSIGNMENT: "অ্যাসাইনমেন্ট",
  FINAL_EXAM: "ফাইনাল পরীক্ষা",
};

const MONTHS = ["জানুয়ারি", "ফেব্রুয়ারি", "মার্চ", "এপ্রিল", "মে", "জুন", "জুলাই", "আগস্ট", "সেপ্টেম্বর", "অক্টোবর", "নভেম্বর", "ডিসেম্বর"];

/** "13 December 2026" in Bengali, from a YYYY-MM-DD date. */
export function bnDate(date: string | null | undefined): string {
  if (!date) return "তারিখ নেই";
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(date);
  if (!m) return date;
  return `${bnNum(Number(m[3]))} ${MONTHS[Number(m[2]) - 1] ?? ""} ${bnNum(m[1])}`;
}

export function Card({ className, children, ...rest }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div {...rest} className={cx("rounded-2xl border border-line bg-card shadow-card", className)}>
      {children}
    </div>
  );
}

export function Pill({ tone = "neutral", children, className }: { tone?: Tone; children: React.ReactNode; className?: string }) {
  return <span className={cx("inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-sm font-semibold", TONE[tone], className)}>{children}</span>;
}

export function Notice({ tone, icon: Icon, children }: { tone: Exclude<Tone, "primary">; icon?: LucideIcon; children: React.ReactNode }) {
  return (
    <div className={cx("flex items-start gap-3 rounded-xl px-4 py-3 text-[15px] leading-relaxed", TONE[tone])}>
      {Icon && <Icon className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />}
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

/** A section title inside a page, with an optional line under it. */
export function SectionTitle({ title, hint, action }: { title: string; hint?: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-2">
      <div className="min-w-0">
        <h2 className="text-lg font-bold text-text">{title}</h2>
        {hint && <p className="mt-0.5 text-sm leading-relaxed text-muted">{hint}</p>}
      </div>
      {action}
    </div>
  );
}

/** One figure with its name under it. */
export function Stat({ label, value, sub, tone }: { label: string; value: React.ReactNode; sub?: React.ReactNode; tone?: "success" | "danger" | "warning" }) {
  return (
    <div className="rounded-xl bg-sunken px-4 py-3">
      <div className={cx("text-2xl font-bold leading-tight", tone === "success" ? "text-success" : tone === "danger" ? "text-danger" : tone === "warning" ? "text-warning" : "text-text")}>
        {value}
      </div>
      <div className="mt-1 text-sm text-muted">{label}</div>
      {sub && <div className="mt-0.5 text-xs text-muted">{sub}</div>}
    </div>
  );
}

export function EmptyState({ icon: Icon, title, children, action }: { icon: LucideIcon; title: string; children?: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center rounded-2xl border border-dashed border-line-strong bg-card px-6 py-12 text-center">
      <span className="grid h-14 w-14 place-items-center rounded-full bg-primary-soft text-primary">
        <Icon className="h-7 w-7" aria-hidden />
      </span>
      <h3 className="mt-4 text-lg font-bold text-text">{title}</h3>
      {children && <div className="mt-1 max-w-md text-[15px] leading-relaxed text-muted">{children}</div>}
      {action && <div className="mt-5 flex flex-wrap justify-center gap-2">{action}</div>}
    </div>
  );
}

type BtnVariant = "primary" | "secondary" | "ghost";
const BTN: Record<BtnVariant, string> = {
  primary: "bg-primary text-on-primary hover:bg-primary-dark",
  secondary: "border border-line-strong bg-card text-text hover:bg-sunken",
  ghost: "text-primary hover:bg-primary-tint",
};

/** The button look, for a link. 48px tall on phones. */
export const btnCls = (variant: BtnVariant = "secondary") =>
  cx(
    "inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-4 text-base font-semibold transition-colors duration-150 ease-out focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:min-h-10 sm:text-[15px]",
    BTN[variant]
  );

/** A thin bar for a share, 0-100. */
export function Meter({ percent, tone = "primary", label }: { percent: number; tone?: "primary" | "success" | "warning" | "danger"; label: string }) {
  const p = Math.max(0, Math.min(100, percent));
  const fill = tone === "success" ? "bg-success" : tone === "warning" ? "bg-warning" : tone === "danger" ? "bg-danger" : "bg-primary";
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-sunken" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(p)} aria-label={label}>
      <div className={cx("h-full rounded-full transition-[width] duration-300 ease-out", fill)} style={{ width: `${p}%` }} />
    </div>
  );
}

/**
 * The total with its MCQ and CQ parts, each against its full marks when the
 * exam's OMR sheet says how the total splits.
 */
export function MarkParts({
  mcq,
  cq,
  partFull,
  compact,
}: {
  mcq: number | null;
  cq: number | null;
  partFull: { mcq: number; cq: number } | null;
  compact?: boolean;
}) {
  if (mcq === null && cq === null) return null;
  const part = (label: string, v: number | null, full: number | undefined) => (
    <span className="whitespace-nowrap">
      <span className="text-muted">{label}</span> <span className="font-semibold text-text">{bnMark(v)}</span>
      {full !== undefined && full > 0 && <span className="text-muted">/{bnMark(full)}</span>}
    </span>
  );
  return (
    <span className={cx("inline-flex flex-wrap items-center gap-x-3 gap-y-1", compact ? "text-sm" : "text-[15px]")}>
      {part("MCQ", mcq, partFull?.mcq)}
      {part("CQ", cq, partFull?.cq)}
    </span>
  );
}

/** Chapters as bars, weakest first, with words for strong and weak. */
export function ChapterBars({ chapters, limit }: { chapters: ChapterStat[]; limit?: number }) {
  const list = limit ? chapters.slice(0, limit) : chapters;
  return (
    <ul className="space-y-3">
      {list.map((c) => {
        const band = chapterBand(c.percent);
        return (
          <li key={c.chapterId}>
            <div className="mb-1 flex items-baseline justify-between gap-3">
              <span className="min-w-0 truncate text-[15px] font-medium text-text">
                {c.chapterNo !== null && <span className="text-muted">{bnNum(c.chapterNo)}. </span>}
                {c.chapterName}
              </span>
              <span className="shrink-0 text-sm text-muted">
                <span className={cx("font-semibold", band === "weak" ? "text-danger" : band === "strong" ? "text-success" : "text-text")}>{bnNum(c.percent)}%</span>{" "}
                · {bnNum(c.correct)}/{bnNum(c.total)} ঠিক
                {band === "weak" && <span className="ml-1 font-semibold text-danger">· দুর্বল</span>}
                {band === "strong" && <span className="ml-1 font-semibold text-success">· ভালো</span>}
              </span>
            </div>
            <Meter percent={c.percent} tone={band === "weak" ? "danger" : band === "strong" ? "success" : "warning"} label={`${c.chapterName}: ${c.percent}% ঠিক`} />
          </li>
        );
      })}
    </ul>
  );
}

/** Marks over time as a small line chart, a share of each exam's total. */
export function TrendChart({ points }: { points: TrendPoint[] }) {
  if (points.length < 2) return null;
  const w = 600;
  const h = 160;
  const pad = { l: 36, r: 12, t: 12, b: 24 };
  const iw = w - pad.l - pad.r;
  const ih = h - pad.t - pad.b;
  const x = (i: number) => pad.l + (points.length === 1 ? iw / 2 : (i / (points.length - 1)) * iw);
  const y = (p: number) => pad.t + ih - (p / 100) * ih;
  const d = points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p.percent).toFixed(1)}`).join(" ");
  return (
    <figure>
      <svg viewBox={`0 0 ${w} ${h}`} className="h-auto w-full" role="img" aria-label={`শেষ ${bnNum(points.length)}টা পরীক্ষার নম্বর, শতকরা হিসাবে`}>
        {[0, 50, 100].map((g) => (
          <g key={g}>
            <line x1={pad.l} x2={w - pad.r} y1={y(g)} y2={y(g)} className="stroke-line" strokeWidth={1} />
            <text x={pad.l - 6} y={y(g) + 4} textAnchor="end" className="fill-muted" fontSize={11}>
              {bnNum(g)}%
            </text>
          </g>
        ))}
        <path d={d} fill="none" className="stroke-primary" strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />
        {points.map((p, i) => (
          <circle key={p.examId} cx={x(i)} cy={y(p.percent)} r={4} className="fill-card stroke-primary" strokeWidth={2}>
            <title>{`${p.label}: ${bnNum(p.percent)}%`}</title>
          </circle>
        ))}
      </svg>
      <figcaption className="sr-only">
        {points.map((p) => `${p.label} ${p.percent}%`).join(", ")}
      </figcaption>
    </figure>
  );
}

/**
 * Tabs that are links (?tab=...), so they work on the server and a tab can be shared or bookmarked.
 * Underlined like the question-set tabs; 48px tall; scroll sideways on narrow phones.
 */
export function LinkTabs({ tabs, label }: { tabs: { href: string; label: string; count?: number; active: boolean }[]; label: string }) {
  return (
    <nav aria-label={label} className="-mx-1 flex gap-1 overflow-x-auto border-b border-line px-1">
      {tabs.map((t) => (
        <Link
          key={t.href}
          href={t.href}
          aria-current={t.active ? "page" : undefined}
          className={cx(
            "relative inline-flex min-h-12 shrink-0 items-center gap-2 px-4 text-base font-semibold transition-colors duration-150 ease-out focus-visible:outline-2 focus-visible:outline-primary",
            t.active ? "text-primary" : "text-muted hover:text-text"
          )}
        >
          {t.label}
          {t.count !== undefined && <span className="rounded-full bg-sunken px-2 text-sm text-text">{bnNum(t.count)}</span>}
          <span aria-hidden className={cx("absolute inset-x-2 -bottom-px h-[3px] rounded-full", t.active ? "bg-primary" : "bg-transparent")} />
        </Link>
      ))}
    </nav>
  );
}
