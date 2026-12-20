import type { GuideRole, GuideRule, PageGuide } from "./types";

/** True when `path` fits `pattern` segment by segment; `*` stands for any one segment. */
export function pathMatches(pattern: string, path: string): boolean {
  const clean = (p: string) => p.split("?")[0].split("#")[0].replace(/\/+$/, "").split("/").filter(Boolean);
  const want = clean(pattern);
  const have = clean(path);
  if (want.length !== have.length) return false;
  return want.every((seg, i) => seg === "*" || seg === have[i]);
}

/**
 * The guide for a page, or null when the page has none yet.
 * Rules are tried in order, so a rule with `tabs` should come before a catch-all rule for the same path.
 */
export function findGuide(rules: GuideRule[], role: GuideRole, pathname: string, tab?: string | null): PageGuide | null {
  const t = tab ?? "";
  for (const r of rules) {
    if (r.role !== role || !pathMatches(r.path, pathname)) continue;
    if (r.tabs && !r.tabs.includes(t)) continue;
    return r.guide;
  }
  return null;
}

/**
 * A link written with `*` (e.g. the OMR page of "this" exam) gets the segment at the same place in
 * the current path. Returns null when the current path is too short to fill it.
 */
export function resolveHref(href: string, pathname: string): string | null {
  if (!href.includes("*")) return href;
  const have = pathname.split("?")[0].split("/");
  const parts = href.split("/");
  for (let i = 0; i < parts.length; i++) {
    if (parts[i] !== "*") continue;
    const seg = have[i];
    if (!seg) return null;
    parts[i] = seg;
  }
  return parts.join("/");
}

/** Splits a step into plain and bold parts: "চাপুন **সেভ করুন**" → [["চাপুন ", false], ["সেভ করুন", true]]. */
export function boldParts(text: string): Array<[string, boolean]> {
  const out: Array<[string, boolean]> = [];
  text.split("**").forEach((part, i) => {
    if (part) out.push([part, i % 2 === 1]);
  });
  return out;
}
