"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BookOpen,
  ClipboardList,
  FileText,
  PenLine,
  ScanLine,
} from "lucide-react";

export type XsNavKey = "bank" | "exams" | "scanner" | "practice" | "self-exams";

const ICONS = {
  bank: BookOpen,
  exams: ClipboardList,
  scanner: ScanLine,
  practice: FileText,
  "self-exams": PenLine,
} as const;

export interface XsNavItem {
  key: XsNavKey;
  href: string;
  label: string;
  /** another path prefix that also lights this item */
  match?: string;
}

function isActive(path: string, item: XsNavItem, all: XsNavItem[]) {
  const prefix = item.match ?? item.href;
  if (path === item.href) return true;
  if (!path.startsWith(prefix + "/") && path !== prefix) return false;
  // a longer sibling prefix wins (/portal/exam-studio vs /portal/exam-studio/exams)
  return !all.some(
    (o) =>
      o !== item &&
      (o.match ?? o.href).length > prefix.length &&
      path.startsWith(o.match ?? o.href),
  );
}

/**
 * Top tabs on desktop (variant "tabs", in the header), a bottom dock on phones (variant "dock").
 * The dock must sit outside the header: the header's backdrop blur would otherwise pin it to the header.
 */
export function XsNav({
  items,
  variant,
}: {
  items: XsNavItem[];
  variant: "tabs" | "dock";
}) {
  const path = usePathname() ?? "";
  if (variant === "tabs")
    return (
      <nav
        aria-label="পরীক্ষা ব্যবস্থার মেনু"
        className="hidden items-center gap-1 sm:flex"
      >
        {items.map((it) => {
          const Icon = ICONS[it.key];
          const on = isActive(path, it, items);
          return (
            <Link
              key={it.key}
              href={it.href}
              aria-current={on ? "page" : undefined}
              className={`inline-flex min-h-10 items-center gap-2 rounded-full px-4 text-sm font-semibold transition-colors ${
                on
                  ? "bg-primary text-on-primary shadow-card"
                  : "text-muted hover:bg-primary-tint hover:text-primary-dark"
              }`}
            >
              <Icon className="h-4 w-4" aria-hidden />
              {it.label}
            </Link>
          );
        })}
      </nav>
    );
  return (
    <>
      <nav
        aria-label="পরীক্ষা ব্যবস্থার মেনু, ফোন"
        className="xs-no-print fixed inset-x-0 bottom-0 z-40 border-t border-line bg-card/95 px-2 pt-1.5 backdrop-blur sm:hidden"
        style={{ paddingBottom: "max(0.4rem, env(safe-area-inset-bottom))" }}
      >
        <ul
          className="mx-auto grid max-w-md"
          style={{
            gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))`,
          }}
        >
          {items.map((it) => {
            const Icon = ICONS[it.key];
            const on = isActive(path, it, items);
            return (
              <li key={it.key}>
                <Link
                  href={it.href}
                  aria-current={on ? "page" : undefined}
                  className={`flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-xl text-[11px] font-semibold ${
                    on ? "text-primary" : "text-muted"
                  }`}
                >
                  <span
                    className={`grid h-7 w-12 place-items-center rounded-full ${on ? "bg-primary-soft" : ""}`}
                  >
                    <Icon className="h-[18px] w-[18px]" aria-hidden />
                  </span>
                  {it.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </>
  );
}
