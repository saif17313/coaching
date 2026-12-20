# Exam stack port: Shifat's Tales → EduCentre (Basic Math)

Reference: `effytech10-bot/Shifats-Tale` main @ `e8fe5ab` (PR #43, 16 Dec 2026) and
`Arvi-Saleque/OMR-Scanner` main @ `c6025a9`. Both are read-only references.

Owner answers (Saif, 20 Dec 2026):

- Port the whole system the same way; no Shifat's Tales questions are copied. The bank starts empty
  (a few demo questions only).
- Taxonomy class › subject › chapter › topic is kept. SSC (Class 9–10) General Math and Higher Math
  come pre-filled with every chapter and sub-topic.
- The OMR roll is the Student ID (`student_admission_details.admission_roll`, 4–6 digits).
- The phone app signs students in with their Student ID (email optional).
- No staff role. Work continues without per-phase approval, but every unit is a separate commit on a
  branch, so going back to the existing site needs no clean-up.
- Phone and desktop views both matter (the owner will scan with the phone app).

## Architecture decisions

| Topic | Shifat's Tales | EduCentre port |
|---|---|---|
| Writes | server actions + service-role client | Same shape, server-side only. Exam-stack tables have RLS on with `anon`/`authenticated` revoked, so only the server's service-role client (`createAdminClient`, `SUPABASE_AUTH_ADMIN_KEY`, never sent to the browser) reads or writes them, after a teacher/student check. Every mutating action calls `requireWritesEnabled()`. `exam_results` is never written directly: scans go through `coaching_xs_write_scan_result`, and the portal result sheet uses the management command `exam-result-parts` → `coaching_record_exam_result_parts` with the teacher's JWT. |
| Exams | `exams.status` DRAFT…RESULT_PUBLISHED | EduCentre `exams` unchanged. "Results published" = any `exam_results.result_status='published'` row; "closed" = `exams.status='archived'`. |
| Result parts | `exam_results.mcq_marks/cq_marks` + trigger | Same two nullable columns and a `BEFORE` trigger that keeps `marks = mcq + cq` when a part is set. Publish/rank RPCs untouched. |
| Student identity | `student_profiles.id`, `student_code` | `profiles.id` (role student), roll from `student_admission_details.admission_roll`. Batch membership = `enrollments.status='active'`. |
| Files | Cloudflare R2 | Private Supabase Storage bucket `educentre-exam-stack`, read through server routes with the same paths the app expects. |
| UI | Tailwind + lucide in `/teacher/...` | Same components (Tailwind utilities precompiled to one CSS file, no preflight, so the rest of the site is untouched) under `/portal/exam-studio/...`, linked from the portal menu. |
| Mobile API | `/api/omr/v1/**` | Identical paths, JSON, headers, codes and messages. Outside `/api/v1`, outside the cookie proxy, bearer-token only. When `COACHING_ENABLE_MUTATION_APIS` is off, write endpoints answer `503 NOT_READY`. |
| Rate limits | DB limiter | EduCentre's in-memory `rateLimited` helper with the same keys and windows. |

## Feature inventory and status

All of it is ported: question bank and taxonomy, question cutting, paper generator, OMR sheets, CQ strips and stickers, scanner app API (`/api/omr/v1/**`, same contract), practice PDFs, self exams, page guides and the system guide. Migration run order, setup, use and rollback (in Bangla for the owner): `docs/EXAM_STACK_GUIDE_BN.md`.

Checks: `npm test` (reference unit tests adapted in `tests/exam-stack/`), `npm run test:db` (`tests/db/v4-exam-stack.db.mjs`), `npm run build:exam-css` after changing exam-stack class names.

## Rollback

Every migration of the port is additive (new tables, new nullable columns, new or redefined functions).
The undo SQL lives in `supabase/rollback/exam_stack_rollback.sql` (kept out of `supabase/migrations/`
because the migration checks forbid `drop table`). It restores the previous
`coaching_teacher_exam_sheet` / `coaching_student_exam_history`, then drops the new RPCs, tables and
columns. Empty and delete the `educentre-exam-stack` bucket in the Dashboard afterwards.

Reverting the merge commit returns the site to the previous version. The old question bank stays
reachable from the portal ("আগের প্রশ্ন ব্যাংক" on the Question bank, OMR & exams page) the whole time.
