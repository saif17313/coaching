import { redirect } from "next/navigation";
import { resolveAuthenticatedDestination } from "@/lib/supabase/auth";
import { institutionName } from "@/lib/edu/exams";
import { XsShell } from "@/features/exam-stack-shell/XsShell";
import type { XsNavItem } from "@/features/exam-stack-shell/XsNav";

export const dynamic = "force-dynamic";

const STUDIO = "/portal/exam-studio";
/**
 * The exam system's menu: three places only, so non-technical staff never wonder where to go.
 * Making a paper, OMR, scanning and results all live inside "পরীক্ষা" as one guided flow;
 * pairing the scanner phone is in the portal's Settings, and each page's guide is the "?" in the header.
 * The other pages (generator, scanner, guide) keep their addresses for links and bookmarks.
 */
const ITEMS: XsNavItem[] = [
  { key: "exams", href: `${STUDIO}/exams`, label: "পরীক্ষা", dock: true, alsoOn: [`${STUDIO}?tab=generate`, `${STUDIO}?tab=exams`, `${STUDIO}/scanner`] },
  { key: "bank", href: `${STUDIO}?tab=bank`, label: "প্রশ্ন ব্যাংক", tabs: ["bank", "extract", "answer"], defaultTab: "bank", dock: true },
  { key: "practice", href: `${STUDIO}?tab=practice`, label: "প্র্যাকটিস", tabs: ["practice"], dock: true },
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
