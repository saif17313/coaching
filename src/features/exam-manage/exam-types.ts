/** Shapes of the portal's exam sheet read ("exam-sheet"), shared by the exam area's forms and result entry. */
export type ExamType = "class_test" | "weekly" | "monthly" | "model_test" | "assignment" | "final";

export const EXAM_TYPES_BN: Record<ExamType, string> = {
  class_test: "ক্লাস টেস্ট",
  weekly: "সাপ্তাহিক পরীক্ষা",
  monthly: "মাসিক পরীক্ষা",
  model_test: "মডেল টেস্ট",
  assignment: "অ্যাসাইনমেন্ট",
  final: "ফাইনাল পরীক্ষা",
};

export const LIFECYCLE_BN: Record<string, string> = {
  draft: "খসড়া (ছাত্ররা দেখে না)",
  scheduled: "সামনে",
  completed: "পরীক্ষা হয়ে গেছে",
  result_draft: "নম্বর তোলা চলছে",
  result_published: "ফল প্রকাশিত",
  archived: "আর্কাইভ",
};

export type SheetExam = {
  id: string;
  batchId: string;
  batchName: string;
  batchCode: string;
  subject: string;
  title: string;
  scheduledAt: string;
  maxMarks: number;
  passMarks: number | null;
  examType: ExamType;
  durationMinutes: number | null;
  instructions: string;
  coverageUnitIds: string[];
  status: string;
  lifecycle: string;
  partFull?: { mcq: number; cq: number } | null;
};

export type SheetRow = {
  studentId: string;
  fullName: string;
  admissionRoll: string | null;
  participation: "attempted" | "absent" | "not_recorded";
  marks: number | null;
  rank: number | null;
  remarks: string;
  resultStatus: "draft" | "published" | null;
  mcqMarks?: number | null;
  cqMarks?: number | null;
  omrMcq?: boolean;
  omrCq?: boolean;
};

export type Sheet = { exam: SheetExam; rows: SheetRow[]; pausedCount?: number };

/** Dhaka is UTC+6 all year (no daylight saving). */
const DHAKA_MS = 6 * 3600 * 1000;

/** "2026-12-24" and "10:00" in Dhaka time, from an ISO time. */
export function dhakaParts(iso: string): { date: string; time: string } {
  const d = new Date(Date.parse(iso) + DHAKA_MS).toISOString();
  return { date: d.slice(0, 10), time: d.slice(11, 16) };
}

/** The ISO time of a Dhaka date and "HH:MM". */
export function dhakaIso(date: string, time: string): string {
  return new Date(`${date}T${time}:00+06:00`).toISOString();
}
