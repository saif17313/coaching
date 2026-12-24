import { notFound } from "next/navigation";
import { ExamForm } from "@/features/exam-manage/ExamForm";

export const dynamic = "force-dynamic";

/** Change an exam's name, type, day, time and marks. */
export default async function EditExamPage({ params }: { params: Promise<{ examId: string }> }) {
  const { examId } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(examId)) notFound();
  return <ExamForm examId={examId} />;
}
