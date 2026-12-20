import { isTeacherAreaRole } from "@/lib/roles";
import { NextRequest, NextResponse } from "next/server";
import { readR2File } from "@/lib/r2";
import { requireActiveStudent, requireActiveUser } from "@/lib/auth-guards";
import { createAdminClient } from "@/lib/supabase/admin";
import { imageTypeOfKey } from "@/lib/question-bank/model";
import { uuid } from "@/lib/practice/model";
import { imageKeysOf, questionViews, selfExamForStudent } from "@/lib/practice/self-exam-service";

/**
 * A question image of a self exam, for answering on the site and for its result page. A student may
 * load only the images of a self exam sent to their batch: while it is open (the same pictures are in
 * its PDF), or once they have submitted a sheet for it; a teacher may load any.
 */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string; name: string }> }) {
  const { id, name } = await params;
  const noStore = { "Cache-Control": "private, no-store" };
  const key = `question-bank/${name}`;
  const type = imageTypeOfKey(key);
  if (!type || !uuid.safeParse(id).success) return NextResponse.json({ error: "Not found" }, { status: 404, headers: noStore });

  const admin = createAdminClient();
  let role: string;
  try {
    role = (await requireActiveUser()).profile.role;
  } catch (err: any) {
    const status = err?.name === "UnauthorizedError" ? 401 : 403;
    return NextResponse.json({ error: "Access denied" }, { status, headers: noStore });
  }

  let questionIds: string[];
  if (isTeacherAreaRole(role)) {
    const { data } = await admin.from("practice_sets").select("question_ids").eq("id", id).maybeSingle();
    questionIds = data?.question_ids ?? [];
  } else {
    let studentId: string;
    try {
      studentId = (await requireActiveStudent()).studentProfile.id;
    } catch {
      return NextResponse.json({ error: "Access denied" }, { status: 403, headers: noStore });
    }
    const exam = await selfExamForStudent(admin, id.toLowerCase(), studentId, new Date());
    if (!exam) return NextResponse.json({ error: "Not found" }, { status: 404, headers: noStore });
    // question pictures hold no answers (the PDF prints them); after it closes, only for those who tried
    if (!exam.open) {
      const { data: tried } = await admin.from("practice_attempts").select("id").eq("practice_set_id", exam.id).eq("student_id", studentId).limit(1);
      if (!tried?.length) return NextResponse.json({ error: "Not found" }, { status: 404, headers: noStore });
    }
    questionIds = exam.questionIds;
  }
  if (!questionIds.length) return NextResponse.json({ error: "Not found" }, { status: 404, headers: noStore });
  const allowed = imageKeysOf(await questionViews(admin, questionIds));
  if (!allowed.has(key)) return NextResponse.json({ error: "Not found" }, { status: 404, headers: noStore });

  try {
    const bytes = await readR2File(key);
    if (!bytes) return NextResponse.json({ error: "Not found" }, { status: 404, headers: noStore });
    const body = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
    return new NextResponse(body, {
      status: 200,
      headers: {
        "Content-Type": type,
        "Content-Length": String(bytes.byteLength),
        "Cache-Control": "private, max-age=86400, immutable",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (err: any) {
    const missing = err?.name === "NoSuchKey" || err?.$metadata?.httpStatusCode === 404;
    if (!missing) console.error("self exam image failed:", err?.message ?? err);
    return NextResponse.json({ error: missing ? "Not found" : "Failed" }, { status: missing ? 404 : 500, headers: noStore });
  }
}
