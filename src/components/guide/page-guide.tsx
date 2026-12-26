"use client";

import React, { createContext, useCallback, useContext, useEffect, useId, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { ArrowLeft, ArrowRight, BookOpen, Info, X } from "lucide-react";
import { boldParts, guideFor, resolveHref, type GuideLink, type GuideRole, type PageGuide } from "@/content/guides";
import { useModal } from "@/features/question-sets/components/ui";

/*
 * The "i" guide on dashboard pages. The shell wraps its pages in <GuideProvider>; the provider finds the
 * guide for the current page, opens it by itself on the first visit (remembered in this browser only),
 * and draws one drawer. <GuideButton> opens it from the header, from the top of the page on phones,
 * or from a print page's own toolbar.
 */

const SEEN_KEY = "st-guide-seen:v1:";
const AUTO_KEY = "st-guide-auto:v1";
export const SYSTEM_GUIDE_HREF = "/portal/exam-studio/guide";

function readStore(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}
function writeStore(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // private mode or storage full: the guide just opens again next time
  }
}

type GuideState = {
  role: GuideRole;
  /** the guide for this page; null when it has none yet */
  guide: PageGuide | null;
  /** whether this page shows an "i" button at all */
  available: boolean;
  open: () => void;
};

const GuideContext = createContext<GuideState | null>(null);

/** Pages with no guide of their own: teachers get a pointer to the system guide, students get no button. */
function isAvailable(role: GuideRole, pathname: string, guide: PageGuide | null): boolean {
  if (guide) return true;
  if (role !== "TEACHER") return false;
  // teachers get a pointer to the system guide on every exam-stack page
  return pathname.startsWith("/portal/exam-studio") && pathname !== SYSTEM_GUIDE_HREF;
}

export function GuideProvider({ role, children }: { role: GuideRole; children: React.ReactNode }) {
  const pathname = usePathname() ?? "";
  const tab = useSearchParams()?.get("tab") ?? null;
  const guide = useMemo(() => guideFor(role, pathname, tab), [role, pathname, tab]);
  const available = isAvailable(role, pathname, guide);
  // the drawer belongs to the page it was opened on, so a new page or tab closes it by itself
  const pageKey = `${pathname}?${tab ?? ""}`;
  const [openOn, setOpenOn] = useState<string | null>(null);
  const isOpen = openOn === pageKey;

  // a guide not seen before opens once, after the page settles (students only: staff open it from the "?" button)
  useEffect(() => {
    if (!guide || guide.autoOpen === false || role === "TEACHER") return;
    if (readStore(AUTO_KEY) === "off" || readStore(SEEN_KEY + guide.id)) return;
    const t = window.setTimeout(() => {
      writeStore(SEEN_KEY + guide.id, "1");
      setOpenOn(pageKey);
    }, 400);
    return () => window.clearTimeout(t);
  }, [guide, pageKey, role]);

  const open = useCallback(() => {
    if (guide) writeStore(SEEN_KEY + guide.id, "1");
    setOpenOn(pageKey);
  }, [guide, pageKey]);

  const value = useMemo(() => ({ role, guide, available, open }), [role, guide, available, open]);

  return (
    <GuideContext.Provider value={value}>
      {children}
      {available && (
        <GuideDrawer open={isOpen} onClose={() => setOpenOn(null)} role={role} guide={guide} pathname={pathname} />
      )}
    </GuideContext.Provider>
  );
}

/**
 * The "i" button. `header`: beside the bell, from sm up. `inline`: a row at the top of the page on phones.
 * `toolbar`: for print pages that hide the header (only shown where the page's guide says ownButton).
 */
export function GuideButton({ variant }: { variant: "header" | "inline" | "toolbar" }) {
  const ctx = useContext(GuideContext);
  if (!ctx || !ctx.available) return null;
  const own = ctx.guide?.ownButton === true;
  if (variant === "toolbar" ? !own : own) return null;

  const label = "এই পাতার গাইড";
  // header: a small round "?" on every screen size; the guide never takes over the page by itself
  if (variant === "header")
    return (
      <button
        type="button"
        onClick={ctx.open}
        aria-label={label}
        title={label}
        className="grid h-10 w-10 place-items-center rounded-full border border-line-strong font-bengali text-lg font-bold text-primary transition-colors duration-150 ease-out hover:bg-primary-tint focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary print:hidden"
      >
        ?
      </button>
    );
  // the old row at the top of the page on phones is gone: the header's "?" is on phones too
  if (variant === "inline") return null;
  return (
    <button
      type="button"
      onClick={ctx.open}
      aria-label={label}
      title={label}
      className="inline-flex min-h-12 items-center justify-center gap-1.5 rounded-xl border border-line-strong px-4 font-bengali text-[15px] font-semibold text-primary transition-colors duration-150 ease-out hover:bg-primary-tint focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:min-h-10 print:hidden"
    >
      <Info className="h-4 w-4" aria-hidden />
      গাইড
    </button>
  );
}

type DrawerProps = {
  onClose: () => void;
  role: GuideRole;
  guide: PageGuide | null;
  pathname: string;
};

function GuideDrawer({ open, ...props }: DrawerProps & { open: boolean }) {
  return open ? <GuidePanel {...props} /> : null;
}

/** Mounted only while open, so the switch below reads the browser's setting each time. */
function GuidePanel({ onClose, role, guide, pathname }: DrawerProps) {
  const box = useModal(true, onClose);
  const titleId = useId();
  const [autoOn, setAutoOn] = useState(() => readStore(AUTO_KEY) !== "off");

  const teacher = role === "TEACHER";
  return (
    <div
      className="fixed inset-0 z-50 flex items-end bg-text/40 sm:items-stretch sm:justify-end print:hidden"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        ref={box}
        data-modal
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="guide-panel flex max-h-[88vh] w-full flex-col rounded-t-3xl bg-card font-bengali shadow-sheet sm:h-full sm:max-h-none sm:max-w-md sm:rounded-none sm:rounded-l-3xl"
      >
        <div className="flex items-start gap-3 border-b border-line px-6 py-4">
          <div className="min-w-0 flex-1">
            <p className="text-sm text-muted">এই পাতার গাইড</p>
            <h2 id={titleId} className="mt-0.5 text-xl font-bold text-text">
              {guide?.title ?? "এই পাতা"}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="বন্ধ করুন"
            className="grid h-12 w-12 shrink-0 place-items-center rounded-xl text-muted transition-colors duration-150 ease-out hover:bg-sunken sm:h-10 sm:w-10"
          >
            <X className="h-5 w-5" aria-hidden />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5">
          {guide ? (
            <GuideBody guide={guide} role={role} pathname={pathname} onNavigate={onClose} />
          ) : (
            <p className="text-[15px] leading-relaxed text-text">
              এই পাতার আলাদা গাইড এখনো লেখা হয়নি। প্রশ্ন থেকে রেজাল্ট পর্যন্ত পুরো কাজ কোন ক্রমে হয়, সেটা নিচের পাতায় আছে।
            </p>
          )}
        </div>

        <div className="space-y-3 border-t border-line px-6 py-4">
          {teacher && (
            <Link
              href={SYSTEM_GUIDE_HREF}
              onClick={onClose}
              className="flex min-h-12 items-center gap-2 rounded-xl bg-primary px-4 font-semibold text-on-primary transition-opacity duration-150 ease-out hover:opacity-90 sm:min-h-10"
            >
              <BookOpen className="h-4 w-4" aria-hidden />
              পুরো সিস্টেম কীভাবে চলে
            </Link>
          )}
          {!teacher && (
          <label className="flex min-h-12 cursor-pointer items-center gap-3 text-[15px] text-text sm:min-h-10">
            <input
              type="checkbox"
              checked={autoOn}
              onChange={(e) => {
                setAutoOn(e.target.checked);
                writeStore(AUTO_KEY, e.target.checked ? "on" : "off");
              }}
              className="h-5 w-5 accent-primary"
            />
            নতুন পাতায় প্রথমবার গাইড নিজে খুলবে
          </label>
          )}
        </div>
      </div>
    </div>
  );
}

/** Bold the parts written as **…** (button and tab names). */
export function GuideText({ text }: { text: string }) {
  return (
    <>
      {boldParts(text).map(([part, bold], i) =>
        bold ? (
          <strong key={i} className="font-semibold text-text">
            {part}
          </strong>
        ) : (
          <React.Fragment key={i}>{part}</React.Fragment>
        ),
      )}
    </>
  );
}

export function GuideSteps({ steps }: { steps: string[] }) {
  return (
    <ol className="space-y-3">
      {steps.map((step, i) => (
        <li key={i} className="flex gap-3">
          <span
            aria-hidden
            className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-primary-soft text-sm font-bold text-primary"
          >
            {(i + 1).toLocaleString("bn-BD")}
          </span>
          <span className="pt-0.5 text-[15px] leading-relaxed text-text">
            <GuideText text={step} />
          </span>
        </li>
      ))}
    </ol>
  );
}

function GuideBody({
  guide,
  role,
  pathname,
  onNavigate,
}: {
  guide: PageGuide;
  role: GuideRole;
  pathname: string;
  onNavigate: () => void;
}) {
  const teacher = role === "TEACHER";
  const near = [
    { link: guide.before, label: "এর আগে", icon: ArrowLeft },
    { link: guide.after, label: "এর পরে", icon: ArrowRight },
  ].filter((n): n is { link: GuideLink; label: string; icon: typeof ArrowLeft } => !!n.link);

  return (
    <div className="space-y-6">
      <p className="text-[15px] leading-relaxed text-muted">{guide.summary}</p>

      <section className="space-y-3">
        <h3 className="text-base font-bold text-text">{teacher ? "কী করবেন" : "কী করবে"}</h3>
        <GuideSteps steps={guide.steps} />
      </section>

      {near.length > 0 && (
        <section className="space-y-2">
          <h3 className="text-base font-bold text-text">কাজের ধারায় এই পাতা</h3>
          <div className="grid gap-2">
            {near.map(({ link, label, icon: Icon }) => {
              const href = resolveHref(link.href, pathname);
              if (!href) return null;
              return (
                <Link
                  key={label}
                  href={href}
                  onClick={onNavigate}
                  className="flex min-h-12 items-center gap-3 rounded-xl border border-line-strong px-4 transition-colors duration-150 ease-out hover:bg-primary-tint sm:min-h-10"
                >
                  <Icon className="h-4 w-4 shrink-0 text-muted" aria-hidden />
                  <span className="text-sm text-muted">{label}</span>
                  <span className="font-semibold text-primary">{link.label}</span>
                </Link>
              );
            })}
          </div>
        </section>
      )}

      {guide.mistakes && guide.mistakes.length > 0 && (
        <section className="space-y-2">
          <h3 className="text-base font-bold text-text">যেখানে সাধারণত আটকায়</h3>
          <ul className="space-y-2">
            {guide.mistakes.map((m, i) => (
              <li key={i} className="rounded-xl bg-sunken px-4 py-3 text-[15px] leading-relaxed">
                <p className="text-text">
                  <GuideText text={m.problem} />
                </p>
                <p className="mt-1 text-muted">
                  <GuideText text={m.fix} />
                </p>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
