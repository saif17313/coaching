import type { XsExamStatus } from "@/lib/edu/exams";

/** What an exam card says, in the three words staff look for (owner, 2026-12-26). */
export type ExamStage = "PAPER" | "SCAN" | "PUBLISH" | "PUBLISHED" | "PUT_AWAY";

export interface ExamProgress {
  status: XsExamStatus;
  /** Students with an active enrollment in the exam's batch */
  students: number;
  /** Students whose marks are in (scanned, typed or marked absent) */
  marked: number;
  /** a question paper or an OMR setup is linked */
  hasPaper: boolean;
}

export function examStage(p: ExamProgress): ExamStage {
  if (p.status === "ARCHIVED") return "PUT_AWAY";
  if (p.status === "RESULT_PUBLISHED") return "PUBLISHED";
  if (p.students > 0 && p.marked >= p.students) return "PUBLISH";
  if (!p.hasPaper && p.marked === 0) return "PAPER";
  return "SCAN";
}

export const STAGE_TEXT: Record<ExamStage, { label: string; tone: "neutral" | "info" | "warning" | "primary" | "success" }> = {
  PAPER: { label: "প্রশ্নপত্র বাকি", tone: "info" },
  SCAN: { label: "স্ক্যান বাকি", tone: "warning" },
  PUBLISH: { label: "ফল প্রকাশের অপেক্ষায়", tone: "primary" },
  PUBLISHED: { label: "ফল প্রকাশিত", tone: "success" },
  PUT_AWAY: { label: "সরিয়ে রাখা", tone: "neutral" },
};

/** Bangla digits */
const bn = (n: number) => String(n).replace(/\d/g, (d) => "০১২৩৪৫৬৭৮৯"[Number(d)]);

/** One short line under the label: "৮ জনের ৫ জনের নম্বর এসেছে". */
export function stageLine(p: ExamProgress): string {
  const s = examStage(p);
  if (s === "PAPER") return "প্রশ্ন বাছা আর প্রিন্ট বাকি";
  if (s === "PUBLISHED" || s === "PUT_AWAY") return p.students ? `${bn(p.students)} জন ছাত্র` : "";
  if (s === "PUBLISH") return `${bn(p.students)} জনেরই নম্বর এসেছে`;
  return p.students ? `${bn(p.students)} জনের ${bn(p.marked)} জনের নম্বর এসেছে` : "ব্যাচে এখনো ছাত্র নেই";
}
