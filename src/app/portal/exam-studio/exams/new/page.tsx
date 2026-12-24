import { ExamForm } from "@/features/exam-manage/ExamForm";

export const dynamic = "force-dynamic";

/** A new exam, made inside the exam area (same command as the portal's Examinations screen). */
export default function NewExamPage() {
  return <ExamForm />;
}
