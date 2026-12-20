if (process.env.NODE_ENV !== "test" && !process.env.NODE_TEST_CONTEXT) {
  require("server-only");
}
/**
 * File storage of the exam stack. Shifat's Tales keeps these files on Cloudflare R2; EduCentre keeps them in a
 * private Supabase Storage bucket, so Musa sir needs no extra account. The function names stay the same as the
 * reference's src/lib/r2.ts so the ported code reads the same:
 *   upload URL   -> a one-time signed upload URL (the browser PUTs the file to it)
 *   download URL -> a short-lived signed URL
 */
import { createAdminClient } from "./supabase/admin";

export const r2BucketName = "educentre-exam-stack";

const bucket = () => createAdminClient().storage.from(r2BucketName);

export async function generateR2UploadUrl(filename: string, _contentType: string) {
  const { data, error } = await bucket().createSignedUploadUrl(filename, { upsert: true });
  if (error || !data) throw new Error(`Could not prepare the upload: ${error?.message ?? "no URL"}`);
  return data.signedUrl;
}

export async function generateR2DownloadUrl(
  filename: string,
  options: { downloadName?: string; inline?: boolean; expiresIn?: number } = {},
) {
  const download = options.downloadName && !options.inline ? options.downloadName.replace(/[^A-Za-z0-9._-]/g, "_") : undefined;
  const { data, error } = await bucket().createSignedUrl(filename, options.expiresIn ?? 3600, download ? { download } : undefined);
  if (error || !data) throw new Error(`Could not open the file: ${error?.message ?? "no URL"}`);
  return data.signedUrl;
}

/** Size in bytes of a stored file, or null when it isn't there. */
export async function r2ObjectSize(filename: string): Promise<number | null> {
  const slash = filename.lastIndexOf("/");
  const dir = slash >= 0 ? filename.slice(0, slash) : "";
  const name = slash >= 0 ? filename.slice(slash + 1) : filename;
  const { data, error } = await bucket().list(dir, { search: name, limit: 10 });
  if (error || !data) return null;
  const hit = data.find((f) => f.name === name);
  if (!hit) return null;
  const size = (hit.metadata as { size?: unknown } | null)?.size;
  return typeof size === "number" ? size : 0;
}

/** The bytes of a stored file, or null when it isn't there. */
export async function readR2File(filename: string): Promise<Uint8Array | null> {
  const { data, error } = await bucket().download(filename);
  if (error || !data) return null;
  return new Uint8Array(await data.arrayBuffer());
}

export async function deleteR2File(filename: string) {
  const { error } = await bucket().remove([filename]);
  if (error) {
    console.error("Failed to delete stored file:", error);
    return false;
  }
  return true;
}
