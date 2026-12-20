/**
 * The results sheet of a generated paper for Excel. Plain data, no imports from the server,
 * so the screen and the tests can both load it.
 */

export interface ResultsSheetInput {
  setCount: number;
  totalMarks: number;
  students: {
    roll: string | null;
    name: string;
    studentCode: string;
    setIndex: number | null;
    correct: number | null;
    wrong: number | null;
    blank: number | null;
    obtained: number | null;
    grade: string | null;
    scannedAt: string | null;
  }[];
}

const LABELS = ["ক", "খ", "গ", "ঘ"];

const csvCell = (v: string | number | null) => {
  const s = v === null ? "" : String(v);
  // quote anything with a separator, quote or line break; neutralise spreadsheet formulas
  const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
  return /[",\n\r]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
};

/** One row per student, in roll order; students not scanned yet have empty marks. */
export function resultsCsv(data: ResultsSheetInput): string {
  const head = ["রোল", "নাম", "আইডি", "সেট", "সঠিক", "ভুল", "ফাঁকা", "নম্বর", "পূর্ণমান", "গ্রেড", "স্ক্যানের সময়"];
  const rows = data.students.map((s) => [
    s.roll,
    s.name,
    s.studentCode,
    s.setIndex === null ? "" : data.setCount > 1 ? LABELS[s.setIndex] ?? String(s.setIndex + 1) : "",
    s.correct,
    s.wrong,
    s.blank,
    s.obtained,
    s.scannedAt ? data.totalMarks : "",
    s.grade,
    s.scannedAt ? new Date(s.scannedAt).toLocaleString("en-GB", { timeZone: "Asia/Dhaka" }) : "",
  ]);
  // BOM so Excel opens Bangla text as UTF-8
  return "﻿" + [head, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n") + "\r\n";
}
