"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import {
  BarChart3,
  BookOpen,
  ClipboardList,
  FileText,
  FileUp,
  HelpCircle,
  MoreHorizontal,
  PenLine,
  ScanLine,
  Shuffle,
  X,
} from "lucide-react";

export type XsNavKey =
  | "bank"
  | "upload"
  | "generate"
  | "exams"
  | "results"
  | "scanner"
  | "practice"
  | "guide"
  | "self-exams";

const ICONS = {
  bank: BookOpen,
  upload: FileUp,
  generate: Shuffle,
  exams: ClipboardList,
  results: BarChart3,
  scanner: ScanLine,
  practice: FileText,
  guide: HelpCircle,
  "self-exams": PenLine,
} as const;

export interface XsNavItem {
  key: XsNavKey;
  href: string;
  label: string;
  /** another path prefix that also lights this item */
  match?: string;
  /** pages that share one address and differ by ?tab=: the tabs that light this item */
  tabs?: readonly string[];
  /** the tab the address opens when it has no ?tab= */
  defaultTab?: string;
  /** on phones, kept in the bottom bar (the rest go under "আরও") */
  dock?: boolean;
  /** other pages that belong to this item and light it: a path ("/a/b", with its sub-pages) or a tab ("/a?tab=x") */
  alsoOn?: readonly string[];
}

const pathOf = (href: string) => href.split("?")[0];

export function isActive(path: string, tab: string | null, item: XsNavItem, all: readonly XsNavItem[]) {
  for (const o of item.alsoOn ?? []) {
    const [p, q] = o.split("?tab=");
    if (q !== undefined ? path === p && tab === q : path === p || path.startsWith(p + "/")) return true;
  }
  const base = pathOf(item.href);
  if (item.tabs) return path === base && item.tabs.includes(tab ?? item.defaultTab ?? "");
  const prefix = item.match ?? base;
  if (path !== prefix && !path.startsWith(prefix + "/")) return false;
  // a longer sibling prefix wins (/portal/exam-studio vs /portal/exam-studio/exams)
  return !all.some((o) => {
    if (o === item || o.tabs) return false;
    const p = o.match ?? pathOf(o.href);
    return p.length > prefix.length && (path === p || path.startsWith(p + "/"));
  });
}

/**
 * The exam system's one menu: a row of links under the header on computers (variant "tabs"),
 * a bottom bar on phones (variant "dock") with the main pages and "আরও" for the rest.
 * The dock must sit outside the header: the header's backdrop blur would otherwise pin it to the header.
 */
export function XsNav({ items, variant }: { items: XsNavItem[]; variant: "tabs" | "dock" }) {
  const path = usePathname() ?? "";
  const tab = useSearchParams()?.get("tab") ?? null;
  const [more, setMore] = useState(false);
  const on = (it: XsNavItem) => isActive(path, tab, it, items);

  if (variant === "tabs")
    return (
      <nav aria-label="পরীক্ষা ব্যবস্থার মেনু" className="hidden border-t border-line sm:block">
        <ul className="mx-auto flex max-w-[1200px] gap-1 overflow-x-auto px-3 py-2 sm:px-6">
          {items.map((it) => {
            const Icon = ICONS[it.key];
            const active = on(it);
            return (
              <li key={it.key} className="shrink-0">
                <Link
                  href={it.href}
                  aria-current={active ? "page" : undefined}
                  className={`inline-flex min-h-10 items-center gap-2 rounded-full px-4 text-sm font-semibold transition-colors ${
                    active ? "bg-primary text-on-primary shadow-card" : "text-muted hover:bg-primary-tint hover:text-primary-dark"
                  }`}
                >
                  <Icon className="h-4 w-4" aria-hidden />
                  {it.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    );

  const docked = items.some((it) => it.dock) ? items.filter((it) => it.dock) : items.slice(0, 4);
  const rest = items.filter((it) => !docked.includes(it));
  const restActive = rest.some(on);
  const cols = docked.length + (rest.length ? 1 : 0);
  return (
    <>
      {more && rest.length > 0 && (
        <div className="xs-no-print fixed inset-0 z-40 bg-text/20 sm:hidden" onClick={() => setMore(false)} aria-hidden />
      )}
      <nav
        aria-label="পরীক্ষা ব্যবস্থার মেনু, ফোন"
        className="xs-no-print fixed inset-x-0 bottom-0 z-50 border-t border-line bg-card/95 px-2 pt-1.5 backdrop-blur sm:hidden"
        style={{ paddingBottom: "max(0.4rem, env(safe-area-inset-bottom))" }}
      >
        {more && rest.length > 0 && (
          <ul id="xs-more" className="mx-auto mb-2 grid max-w-md grid-cols-2 gap-1.5 border-b border-line pb-2">
            {rest.map((it) => {
              const Icon = ICONS[it.key];
              const active = on(it);
              return (
                <li key={it.key}>
                  <Link
                    href={it.href}
                    onClick={() => setMore(false)}
                    aria-current={active ? "page" : undefined}
                    className={`flex min-h-12 items-center gap-2 rounded-xl px-3 text-sm font-semibold ${
                      active ? "bg-primary-soft text-primary-dark" : "bg-sunken text-text"
                    }`}
                  >
                    <Icon className="h-[18px] w-[18px] shrink-0" aria-hidden />
                    {it.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
        <ul className="mx-auto grid max-w-md" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
          {docked.map((it) => {
            const Icon = ICONS[it.key];
            const active = on(it);
            return (
              <li key={it.key}>
                <Link
                  href={it.href}
                  onClick={() => setMore(false)}
                  aria-current={active ? "page" : undefined}
                  className={`flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-xl text-[11px] font-semibold ${active ? "text-primary" : "text-muted"}`}
                >
                  <span className={`grid h-7 w-12 place-items-center rounded-full ${active ? "bg-primary-soft" : ""}`}>
                    <Icon className="h-[18px] w-[18px]" aria-hidden />
                  </span>
                  {it.label}
                </Link>
              </li>
            );
          })}
          {rest.length > 0 && (
            <li>
              <button
                type="button"
                onClick={() => setMore((m) => !m)}
                aria-expanded={more}
                aria-controls="xs-more"
                className={`flex min-h-12 w-full flex-col items-center justify-center gap-0.5 rounded-xl text-[11px] font-semibold ${
                  more || restActive ? "text-primary" : "text-muted"
                }`}
              >
                <span className={`grid h-7 w-12 place-items-center rounded-full ${more || restActive ? "bg-primary-soft" : ""}`}>
                  {more ? <X className="h-[18px] w-[18px]" aria-hidden /> : <MoreHorizontal className="h-[18px] w-[18px]" aria-hidden />}
                </span>
                আরও
              </button>
            </li>
          )}
        </ul>
      </nav>
    </>
  );
}
