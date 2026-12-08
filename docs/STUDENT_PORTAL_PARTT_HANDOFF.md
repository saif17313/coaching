# Musa Sir Part T — Interactive Student Portal

## Intent

Build one coherent, premium, responsive Student Portal around the existing secured `/api/v1/student` HTTP boundary. No imitation/fabrication of server data, no tokens in JavaScript, no direct client Supabase access.

## Delivered student workflows

1. Dashboard: trusted counts, balance and upcoming activities.
2. My Batches: verified active enrollment and jump into a batch learning space.
3. Subjects: batch subjects with subject-specific syllabus units.
4. Routine: timetable sessions using returned day/minute fields.
5. Assignments: published list, read instructions, read own submission/grade, submit text answer or resubmit only where backend allows.
6. Examinations: published schedules, status and maximum marks; no fake MCQ engine.
7. Materials: published resource metadata; no unauthorized Storage link or invented file download.
8. Announcements, Notifications: publication-aware list and idempotent mark read.
9. Results, Progress: published exam rankings and counts; no unreleased grades.
10. Billing/dues/payments: server-verified BDT minor units, monthly statement and authenticated CSV download.
11. Student Profile: own full name edit via protected PATCH route only.
12. Calendar: date-scoped academic commitments (up to 31 days).

## Real-world boundaries

- Browser uses HttpOnly cookie + same-origin credentials, CSRF marker and UUID operation receipt. No bearer token, Supabase secret, service role, impersonation or direct SQL.
- Mutation global gate OFF by default. Form UI cannot certify successful writes without signed-JWT HTTP E2E and an explicitly approved local-only activation process.
- File answer upload, MCQ timer, material download grants, attendance, PDF/print scorecards, password/email update, and full reference parity are **not delivered**. API/schema/permissions first.
- Public website and Teacher/CMS interfaces remain installed without replacing their backend or altering any migrations.

## Verification requirements

- Confirm Part S source hashes before applying. Confirm 27 migration source hashes. Payload and installer manifest SHA256 verified.
- Automated tests plus lint, typecheck, production build must PASS on the user's Windows checkout. If a test fails, restore only files touched by this Part T ZIP.
- Run live Student Auth + role-scoped E2E only after a securely provisioned test Student account is prepared and the user explicitly approves any mutations. Don't reuse Teacher JWT as Student.
- No cloud SQL, `.env` edits, feature-flag activation, Git commands, DB reset or unexpected dependency operations.

## Part T v1.1 Windows ESLint correction

- Initial v1 installer reached 619/619 tests then lint failed on `react-hooks/set-state-in-effect` in `StudentExperience.tsx`. The installer correctly rolled the 9 touched files back to Part S.
- v1.1 deletes synchronous state-resetting effect. `PortalClient` now keys the student workspace by **section AND selected batch**, resetting ephemeral UI state by component remount. Async fetch effects keep cancellation guards.
- Removed two unused local helper constants. No changes to database, API security, mutation flag, or external service credentials.
- New v1.1 package has independent filenames; do not rerun the v1 installer.
