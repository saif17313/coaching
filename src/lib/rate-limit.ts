if (process.env.NODE_ENV !== "test" && !process.env.NODE_TEST_CONTEXT) {
  require("server-only");
}
/** Same keys and windows as Shifat's Tales, on EduCentre's in-process limiter (src/server/public-verify.ts). */
import { headers } from "next/headers";
import { rateLimited } from "@/server/public-verify";

export class RateLimitError extends Error {
  constructor(message = "Too many requests. Please try again later.") {
    super(message);
    this.name = "RateLimitError";
  }
}

export async function getClientIp(): Promise<string> {
  const h = await headers();
  const realIp = h.get("x-real-ip");
  if (realIp) return realIp.trim();
  const forwardedFor = h.get("x-forwarded-for");
  if (forwardedFor) return forwardedFor.split(",")[0].trim();
  return "127.0.0.1";
}

export async function rateLimit(key: string, limit: number, durationSeconds: number) {
  if (rateLimited(`xs:${key}`, limit, durationSeconds * 1000)) throw new RateLimitError();
}
