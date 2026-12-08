# Part R — Teacher Academic Studio (UI + Strict API Client)

**Status:** Implemented / sandbox 585 Node tests pass. Windows installation, full build and real write E2E pending until executed on the owner's local checkout.

## Features

Existing authenticated `/portal` teacher workspace now routes **Subjects → Syllabus → Routine → Assignments → Exams → Results** through one responsive academic studio. Uses batch selector from existing protected teacher portal. Syllabus additionally selects subject, Results additionally selects exam and live active-enrollment roster.

- Subjects: List and create (`code`,`title`).
- Syllabus: List ordered units and add an item (`title`,`position`).
- Routine: List and create weekly slots (`subjectId`,`dayOfWeek`,`startMinute`,`endMinute`,`room`).
- Assignments: List, create draft, publish one assignment. Scheduling uses local-form datetime converted to UTC ISO.
- Exams: List, create draft, publish one exam.
- Results: Select exam, list results, choose an actively enrolled student, draft numeric marks (up to two decimals), publish exam results. No auto-grade or PDF generation claims.

All changes go through pre-existing Next proxy injected cookie identity → signed Supabase JWT → audited allowed PostgreSQL RPC. Browser never receives service-role key; request headers are same-origin cookie, `x-musa-ui=1`, new UUID idempotency receipt. Publication requires **empty POST body**. No new SQL, RLS policies, cloud actions, `.env` edits or mutation activation in this package. Existing write switch remains OFF. Thus UI actions can surface an explicit 503 until an independently approved secure write activation workflow is completed.

## Boundaries

1. The UI intentionally does **not** add unsupported edit/delete actions for subjects, syllabus, routine, drafts or published grades. The backend may support more endpoints elsewhere, but only the examined six create/draft routes and publication routes are wired here.
2. Dropdowns use up to 50 subjects or exams and the 20-item batch roster page, with roster paging. Pagination for academic lists: 20 per page. Larger cohorts may require future search endpoints.
3. Live authenticated teacher/student workflow and SQL writes are not certified by unit tests or a successful TypeScript build. Q2's PostgreSQL role simulation transaction PASS does not substitute for signed-JWT PostgREST write acceptance.
4. No section-level 3D scene editor, icon edit, or videos are included; the CMS/content experience is separately planned.
5. React UX honors global reduced-motion style; component-specific hover motion is disabled under `prefers-reduced-motion`.

## Acceptance checklist

- In PowerShell project root run `RUN_MUSA_PARTR.ps1`; installer must verify exact source/migrations and the archive, back up touched files, run `npm test`, `npm run lint`, `npm run typecheck`, `npm run build`; rollback code files if any step fails.
- Start the local-only portal runner from an earlier delivery. Visit `http://127.0.0.1:3000/portal` using local Teacher account. Navigate through the six Academic tabs; choose batch, subject, exam.
- Confirm draft forms send to exact existing APIs. As long as mutation switch is OFF, write attempts must fail closed without falsely claiming a save.
- For real write integration, separately review local signed-JWT PostgREST HTTP write acceptance, audit rows, idempotency and record ownership before any deliberate mutation activation.

## No-go constraints

No Git push/reset, DB reset, unreviewed cloud migration, service role in browser, `.env` change, direct client table writes, mutation activation, SQL execution by installer, or password persistence.
