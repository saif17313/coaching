/**
 * Step-by-step guides behind the "i" button on dashboard pages.
 *
 * Plain data, no React, so the text can be edited without touching any component.
 * In a step, `**words**` is drawn bold: use it for the name of the button or tab to press,
 * spelled exactly as the page shows it.
 */

export type GuideRole = "TEACHER" | "STUDENT";

export interface GuideLink {
  label: string;
  href: string;
}

export interface PageGuide {
  /** stable id; the browser remembers by it that the guide was already shown once */
  id: string;
  /** the page's name, as the teacher would call it */
  title: string;
  /** what happens on this page, in one line */
  summary: string;
  /** what to do, in order: 3 to 6 steps */
  steps: string[];
  /** the page that usually comes before this one in the work */
  before?: GuideLink;
  /** the page that usually comes after this one */
  after?: GuideLink;
  /** common slips and what to do about them */
  mistakes?: { problem: string; fix: string }[];
  /** false: never open by itself on the first visit (short pages, print pages) */
  autoOpen?: boolean;
  /**
   * true: the page hides the dashboard header (print pages) and places its own guide button,
   * so the shell adds none.
   */
  ownButton?: boolean;
}

/** Which pages a guide belongs to. */
export interface GuideRule {
  role: GuideRole;
  /**
   * Path with `*` for one segment, e.g. `/portal/exam-studio/exams/* /omr` (without the space).
   * Matched against the whole path, never a prefix.
   */
  path: string;
  /** for pages that switch views with `?tab=`: the tabs this guide covers; "" = no tab given */
  tabs?: string[];
  guide: PageGuide;
}
