import { redirect } from "next/navigation";
import { resolveAuthenticatedDestination } from "@/lib/supabase/auth";
import { QuestionSetStudio } from "@/features/question-sets/components/QuestionSetStudio";

export const dynamic = "force-dynamic";

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export default async function QuestionSetsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const tab = sp.tab;
  const { destination } = await resolveAuthenticatedDestination();
  if (destination === "UNAUTHENTICATED") redirect("/portal");
  if (destination !== "TEACHER_DASHBOARD") redirect("/");

  const t = Array.isArray(tab) ? tab[0] : tab;
  const initialTab = t === "bank" || t === "exams" || t === "generate" || t === "extract" || t === "practice" ? t : "bank";

  // the new-exam wizard sends staff here to add questions, then back to the same exam (owner, 2026-12-26)
  const back = one(sp.back);
  const returnTo = /^\/portal\/exam-studio\/exams\/[0-9a-f-]{36}\/setup\?step=2$/i.test(back) ? back : null;
  const id = (v: string) => (/^[0-9a-f-]{36}$/i.test(v) ? v : null);
  const place = returnTo ? { classId: id(one(sp.class)), subjectId: id(one(sp.subject)) } : null;

  return <QuestionSetStudio initialTab={initialTab} returnTo={returnTo} place={place} />;
}
