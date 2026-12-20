import { redirect } from "next/navigation";
import { resolveAuthenticatedDestination } from "@/lib/supabase/auth";
import { institutionName } from "@/lib/edu/exams";
import { XsShell } from "@/features/exam-stack-shell/XsShell";

export const dynamic = "force-dynamic";

const ITEMS = [
  { key: "bank" as const, href: "/portal/exam-studio", label: "প্রশ্ন ব্যাংক" },
  { key: "exams" as const, href: "/portal/exam-studio/exams", label: "পরীক্ষা" },
  { key: "scanner" as const, href: "/portal/exam-studio/scanner", label: "স্ক্যানার" },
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
