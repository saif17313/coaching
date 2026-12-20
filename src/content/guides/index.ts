import { findGuide } from "./match";
import { studentRules } from "./student";
import { teacherRules } from "./teacher";
import type { GuideRole, GuideRule, PageGuide } from "./types";

export const guideRules: GuideRule[] = [...teacherRules, ...studentRules];

export function guideFor(role: GuideRole, pathname: string, tab?: string | null): PageGuide | null {
  return findGuide(guideRules, role, pathname, tab ?? undefined);
}

export { systemGuideIntro, systemStages } from "./system";
export { boldParts, resolveHref } from "./match";
export type { GuideLink, GuideRole, PageGuide } from "./types";
