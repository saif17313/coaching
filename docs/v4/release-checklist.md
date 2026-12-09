# V4 release checklist

Branch `feature/v4-effy-edu` (not pushed). Live site = previous build. Do not deploy until every box below is checked.

## 1. Database migrations (in this order)
| Migration | Hosted dev project | Notes |
|---|---|---|
| `20261208120000_v4_settings_student_qr_attendance.sql` | **Applied 2026-12-08** | backfilled 19 tokens |
| `20261208130000_v4_question_bank_papers.sql` | **Applied 2026-12-08** | creates private bucket `educentre-question-media` |
| `20261208140000_v4_page_header_backgrounds.sql` | **Applied** | page header background fields |
| `20261208150000_v4_guardian_share_alerts.sql` | **Applied** | Alerts and Guardian links |
| `20261208160000_v4_office_collection_cash_close.sql` | **Applied** | Collect fees, Payment verification, Daily cash close |
| `20261208170000_v4_quick_admission.sql` | **Applied** | Quick admission |
| `20261208180000_v4_student_access_codes.sql` | **Applied** | Login recovery codes |
| `20261208190000_v4_student_form_and_id_login.sql` | **Applied 2026-12-09** | Student admission form and Student-ID activation |
| `20261209000100` … `20261209000300` | **Applied 2026-12-09** | Student password reset to Student ID, temporary login, optional public contact (student-access release) |
| `20261209120000_v4_dashboard_preferences.sql` | **Pending owner approval** | Adds the `dashboard` settings key (quick-action order, hidden Overview sections). Additive: widens the key check, adds a uniqueness check and replaces three settings functions with the same bodies plus the new key. Code works without it (defaults shown, Customize disabled). |
| `20261209130000_v4_student_overview_batch_roster.sql` | **Pending owner approval** | Read-only staff functions: Student overview (batches, attendance, results, assignments, dues) and batch roster. No table changes. The UI falls back to the older roster list until it is applied. |

Status checked with `npx supabase migration list --linked` on 2026-12-09.

Command (from `coaching/`): `npx supabase db push --linked` → it lists exactly the pending files; confirm only the pending file(s) above appear.
Not a migration: `supabase/proposals/20261107120000_dependency_checked_deletes.sql` (never apply without a separate decision).

## 2. Environment variables (names only)
`SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_AUTH_ADMIN_KEY` (existing), `COACHING_ENABLE_MUTATION_APIS=enabled-after-db-verification` (existing write gate), optional `PUBLIC_SITE_ORIGIN` (stable domain printed in paper/ID QR codes — set it to the final domain so printed QR codes keep working).

## 3. Pre-deploy checks
- [ ] `npm test` (830+), `npx tsc --noEmit`, `npx eslint src tests scripts`, `npx next build` all pass on the commit being deployed.
- [ ] `npm run test:db` passes.
- [ ] Vercel function size: `/api/v1/teacher/papers/*/pdf` and receipt routes include `public/fonts/pdf/*.ttf` and `harfbuzzjs` (configured in `next.config.ts`).
- [ ] `public/ocr/` (≈ 13 MB incl. three engine variants) is deployed as static files.

## 4. Post-deploy smoke (live site, owner account)
- [ ] Portal opens on a phone: bottom nav, More, search a Student.
- [ ] Attendance: create today's dated class, mark roster, finalize; scan one printed ID card.
- [ ] `/verify/student/<token>` from a printed card shows only name/masked ID/class.
- [ ] Question bank: write one MCQ with a fraction; Scan & Import one real photo; make 2 sets; print; scan the printed set QR while signed in → correct key; while signed out → no answers.
- [ ] Guardian link opens on another phone and expires/turns off.
- [ ] Collect fees: one real small cash payment across two dues → two receipts with numbers; Payment history shows both rows.
- [ ] Payment verification: one pending Student report shows balance/duplicate hints; approve or reject with reason.
- [ ] Daily cash close: count the drawer, close the day, then reopen with a reason and close again.
- [ ] Recovery code: for one Student with a verified login, issue a code, set a new password at `/portal/recover`, confirm the old session on another device is signed out.
- [ ] Quick admission: admit one real new Student end to end (details → batch → first fee → payment → approve application → approve enrollment); check the receipt and ID card.
- [ ] Receipt PDF with a Bengali name prints correctly.
- [ ] About page header image set in CMS → preview → publish → visible.

## 5. Rollback
- App: redeploy the previous Vercel deployment (no data change needed).
- DB: all V4 migrations are additive (new tables/functions; two schema functions wrapped, originals kept as `coaching_cms_field_schema_20261208` / `_20261029`). To disable features without dropping data use Feature settings (attendance / question bank / Smart Scan / public verification). Do not drop tables with records.
- Data created by V4 (attendance, questions, papers, tokens, links, pauses) is independent of finance records.
