import { NextRequest, NextResponse } from "next/server";
import { readR2File } from "@/lib/r2";
import { requireTeacher } from "@/lib/auth-guards";
import { imageTypeOfKey } from "@/lib/question-bank/model";

/**
 * One question-bank image, for teachers only. The site serves it itself (not a
 * signed R2 link) so the paper maker can draw it on a canvas and the page's
 * image policy needs no new host. A key never changes its picture, so the
 * browser may keep it for a day.
 */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ name: string }> }) {
  const { name } = await params;
  const noStore = { "Cache-Control": "private, no-store" };
  const key = `question-bank/${name}`;
  const type = imageTypeOfKey(key);
  if (!type) return NextResponse.json({ error: "Not found" }, { status: 404, headers: noStore });

  try {
    await requireTeacher();
  } catch (err: any) {
    const status = err?.name === "UnauthorizedError" ? 401 : 403;
    return NextResponse.json({ error: "Access denied" }, { status, headers: noStore });
  }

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
    if (!missing) console.error("question bank image failed:", err?.message ?? err);
    return NextResponse.json({ error: missing ? "Not found" : "Failed" }, { status: missing ? 404 : 500, headers: noStore });
  }
}
