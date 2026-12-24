import { Suspense } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import "@/features/exam-stack-styles/exam-stack.generated.css";
import { hindSiliguri } from "./font";
import { XsNav, type XsNavItem } from "./XsNav";
import { XsToaster } from "./XsToaster";
import { GuideButton, GuideProvider } from "@/components/guide/page-guide";

/**
 * Frame of the exam-stack pages: the site name, a way back to the portal, and one menu for every page
 * (a row under the header on computers, a bottom bar with "আরও" on phones).
 * The page content is the reference's own screens, inside .xs-root (see exam-stack.css).
 */
export function XsShell({
  siteName,
  userName,
  roleLabel,
  role,
  items,
  children,
}: {
  role: "TEACHER" | "STUDENT";
  siteName: string;
  userName: string;
  roleLabel: string;
  items: XsNavItem[];
  children: React.ReactNode;
}) {
  return (
    <div
      className={`xs-root ${hindSiliguri.variable} font-bengali min-h-dvh bg-bg-soft`}
    >
      <Suspense fallback={null}>
        <GuideProvider role={role}>
          <header
            className="xs-no-print sticky top-0 z-30 border-b border-line bg-card/90 backdrop-blur"
            style={{ paddingTop: "env(safe-area-inset-top)" }}
          >
            <div className="mx-auto flex h-14 max-w-[1200px] items-center gap-3 px-3 sm:h-16 sm:px-6">
              <Link
                href="/portal"
                className="inline-flex min-h-10 items-center gap-1.5 rounded-full px-2.5 text-sm font-semibold text-muted transition-colors hover:bg-primary-tint hover:text-primary-dark"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden />
                <span className="hidden sm:inline">পোর্টালে ফিরুন</span>
                <span className="sm:hidden">পোর্টাল</span>
              </Link>
              <div className="min-w-0 flex-1 sm:flex-none">
                <p className="truncate text-[15px] font-bold leading-tight text-text sm:text-base">
                  {siteName}
                </p>
                <p className="truncate text-xs leading-tight text-muted">
                  {roleLabel}
                  {userName ? ` · ${userName}` : ""}
                </p>
              </div>
              <div className="ml-auto flex items-center gap-2">
                <GuideButton variant="header" />
              </div>
            </div>
            <XsNav items={items} variant="tabs" />
          </header>
          <main className="mx-auto max-w-[1200px] px-3 pb-28 pt-4 sm:px-6 sm:pb-12 sm:pt-6">
            <div className="pt-3 sm:pt-0">
              <GuideButton variant="inline" />
            </div>
            {children}
          </main>
          <XsNav items={items} variant="dock" />
        </GuideProvider>
      </Suspense>
      <XsToaster />
    </div>
  );
}
