import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { btnCls } from "@/components/results/result-ui";
import { StepBar } from "@/features/exam-wizard/StepBar";
import { StepBasics } from "@/features/exam-wizard/StepBasics";

export const dynamic = "force-dynamic";

/** "নতুন পরীক্ষা নিন": step 1 of the wizard (owner, 2026-12-26). The exam is made when this step is done. */
export default function NewExamPage() {
  return (
    <div className="mx-auto max-w-[900px] space-y-5 font-bengali">
      <header className="space-y-3">
        <Link href="/portal/exam-studio/exams" className={btnCls("ghost")}>
          <ArrowLeft className="h-5 w-5" aria-hidden />
          পরীক্ষা
        </Link>
        <h1 className="text-2xl font-bold text-text">নতুন পরীক্ষা</h1>
        <StepBar step={1} reached={1} />
      </header>
      <StepBasics />
    </div>
  );
}
