import { redirect } from "next/navigation";
import { resolveAuthenticatedDestination } from "@/lib/supabase/auth";
import { institutionName } from "@/lib/edu/exams";
import { XsShell } from "@/features/exam-stack-shell/XsShell";

export const dynamic = "force-dynamic";

const ITEMS = [
  { key: "self-exams" as const, href: "/student/self-exams", label: "সেলফ পরীক্ষা" },
  { key: "results" as const, href: "/student/self-exams/results", label: "আমার নম্বর" },
  { key: "practice" as const, href: "/student/practice", label: "প্র্যাকটিস" },
];

/** Student frame of the practice PDFs and self exams. */
export default async function StudentExamLayout({ children }: { children: React.ReactNode }) {
  const { destination, profile } = await resolveAuthenticatedDestination();
  if (destination !== "STUDENT_DASHBOARD") redirect("/portal");
  return (
    <XsShell siteName={await institutionName()} userName={profile?.full_name ?? ""} role="STUDENT" roleLabel="শিক্ষার্থী" items={ITEMS}>
      {children}
    </XsShell>
  );
}
