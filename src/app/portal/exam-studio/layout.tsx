import { redirect } from "next/navigation";
import { resolveAuthenticatedDestination } from "@/lib/supabase/auth";
import { institutionName } from "@/lib/edu/exams";
import { XsShell } from "@/features/exam-stack-shell/XsShell";
import type { XsNavItem } from "@/features/exam-stack-shell/XsNav";

export const dynamic = "force-dynamic";

const STUDIO = "/portal/exam-studio";
/** Every page of the exam system in one menu, in the order the work goes: questions, paper, exam, results. */
const ITEMS: XsNavItem[] = [
  { key: "bank", href: `${STUDIO}?tab=bank`, label: "প্রশ্ন ব্যাংক", tabs: ["bank"], defaultTab: "bank", dock: true },
  { key: "upload", href: `${STUDIO}?tab=extract`, label: "প্রশ্ন তোলা", tabs: ["extract", "answer"] },
  { key: "generate", href: `${STUDIO}?tab=generate`, label: "প্রশ্নপত্র বানান", tabs: ["generate"], dock: true },
  { key: "exams", href: `${STUDIO}/exams`, label: "পরীক্ষা ও OMR", dock: true },
  { key: "scanner", href: `${STUDIO}/scanner`, label: "স্ক্যানার", dock: true },
  { key: "results", href: `${STUDIO}?tab=exams`, label: "প্রশ্নপত্রের ফল", tabs: ["exams"] },
  { key: "practice", href: `${STUDIO}?tab=practice`, label: "প্র্যাকটিস", tabs: ["practice"] },
  { key: "guide", href: `${STUDIO}/guide`, label: "গাইড" },
];

/** Teacher-only frame of the question bank, papers, OMR and practice screens. */
export default async function ExamStudioLayout({ children }: { children: React.ReactNode }) {
  const { destination, profile } = await resolveAuthenticatedDestination();
  if (destination !== "TEACHER_DASHBOARD") redirect("/portal");
  return (
    <XsShell siteName={await institutionName()} userName={profile?.full_name ?? ""} role="TEACHER" roleLabel="পরীক্ষা ব্যবস্থা" items={ITEMS}>
      {children}
    </XsShell>
  );
}
