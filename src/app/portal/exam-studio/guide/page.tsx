import React from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { DashboardPageHeader } from "@/components/dashboard/dashboard-page-header";
import { GuideSteps } from "@/components/guide/page-guide";
import { systemGuideIntro, systemStages } from "@/content/guides";

export const metadata = { title: "পুরো সিস্টেম কীভাবে চলে" };

/** The whole flow on one page: question paper → bank → exam → print → phone scan → results. */
export default function SystemGuidePage() {
  return (
    <div className="font-bengali">
      <DashboardPageHeader title="পুরো সিস্টেম কীভাবে চলে" description={systemGuideIntro} />

      <ol className="space-y-4">
        {systemStages.map((stage, i) => (
          <li key={stage.id} id={stage.id} className="scroll-mt-6 rounded-2xl border border-line bg-card p-5 sm:p-6">
            <div className="flex items-start gap-4">
              <span
                aria-hidden
                className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-primary text-base font-bold text-on-primary"
              >
                {(i + 1).toLocaleString("bn-BD")}
              </span>
              <div className="min-w-0 flex-1 space-y-4">
                <div>
                  <h2 className="text-lg font-bold text-text">{stage.title}</h2>
                  <p className="mt-1 text-[15px] text-muted">{stage.summary}</p>
                </div>
                <GuideSteps steps={stage.steps} />
                <div className="flex flex-wrap gap-2">
                  {stage.links.map((link) => (
                    <Link
                      key={link.href}
                      href={link.href}
                      className="inline-flex min-h-12 items-center gap-2 rounded-xl border border-line-strong px-4 font-semibold text-primary transition-colors duration-150 ease-out hover:bg-primary-tint sm:min-h-10"
                    >
                      {link.label}
                      <ArrowRight className="h-4 w-4" aria-hidden />
                    </Link>
                  ))}
                </div>
              </div>
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}
