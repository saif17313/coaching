import { redirect } from "next/navigation";
import { resolveAuthenticatedDestination } from "@/lib/supabase/auth";
import { QuestionSetStudio } from "@/features/question-sets/components/QuestionSetStudio";

export const dynamic = "force-dynamic";

export default async function QuestionSetsPage({ searchParams }: { searchParams: Promise<{ tab?: string | string[] }> }) {
  const { tab } = await searchParams;
  const { destination } = await resolveAuthenticatedDestination();
  if (destination === "UNAUTHENTICATED") redirect("/portal");
  if (destination !== "TEACHER_DASHBOARD") redirect("/");

  const t = Array.isArray(tab) ? tab[0] : tab;
  const initialTab = t === "bank" || t === "exams" || t === "generate" || t === "extract" || t === "practice" ? t : "bank";

  return <QuestionSetStudio initialTab={initialTab} />;
}
