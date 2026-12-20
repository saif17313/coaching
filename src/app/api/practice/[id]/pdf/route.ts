import { isTeacherAreaRole } from "@/lib/roles";
import { NextRequest, NextResponse } from "next/server";
import { requireActiveStudent, requireActiveUser } from "@/lib/auth-guards";
import { createAdminClient } from "@/lib/supabase/admin";
import { generateR2DownloadUrl } from "@/lib/r2";
import { rateLimit, getClientIp } from "@/lib/rate-limit";
import { practiceFileName, uuid } from "@/lib/practice/model";
import { practiceForStudent } from "@/lib/practice/service";

/**
 * Opens a practice PDF: a teacher may open any; a student only one sent to a batch they are actively
 * in, while it is open. Counts the student's download, then sends them to a short-lived file link.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const headers = new Headers({ "Cache-Control": "private, no-store, max-age=0", Pragma: "no-cache" });
  if (!uuid.safeParse(id).success) return NextResponse.json({ error: "Not found" }, { status: 404, headers });

  try {
    const ip = await getClientIp();
    try {
      await rateLimit(`practice-pdf-${ip}`, 30, 60);
    } catch {
      return NextResponse.json({ error: "Too many requests. Please try again later." }, { status: 429, headers });
    }

    let role: string;
    try {
      role = (await requireActiveUser()).profile.role;
    } catch {
      return NextResponse.json({ error: "Access denied" }, { status: 403, headers });
    }

    const admin = createAdminClient();
    const inline = new URL(request.url).searchParams.get("mode") !== "download";
    let key: string;
    let title: string;

    if (isTeacherAreaRole(role)) {
      const { data } = await admin.from("practice_sets").select("pdf_key, title").eq("id", id).maybeSingle();
      if (!data) return NextResponse.json({ error: "Not found" }, { status: 404, headers });
      key = data.pdf_key;
      title = data.title;
    } else {
      let studentId: string;
      try {
        studentId = (await requireActiveStudent()).studentProfile.id;
      } catch {
        return NextResponse.json({ error: "Access denied" }, { status: 403, headers });
      }
      const found = await practiceForStudent(admin, id, studentId, new Date());
      if (!found) return NextResponse.json({ error: "Not found" }, { status: 404, headers });
      key = found.key;
      title = found.title;
      const { error } = await admin.rpc("record_practice_read", { p_set: id, p_student: studentId });
      if (error) console.error("practice read count:", error);
    }

    const url = await generateR2DownloadUrl(key, { downloadName: practiceFileName(title, id), inline, expiresIn: 300 });
    return NextResponse.redirect(url, { status: 302, headers });
  } catch (err) {
    console.error("practice pdf route:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500, headers });
  }
}
