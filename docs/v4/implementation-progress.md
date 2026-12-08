# Effy Edu V4 — implementation progress (resume checkpoint)

Spec: `../../../Documentation/01-Effy-Edu-Feature-Specification-V4.md` (+ 02 master prompt, 03 audit prompt).
Branch: `feature/v4-effy-edu` (from `feature/premium-public-website` @ 9725b40). Nothing pushed to GitHub, nothing deployed to Vercel.
Docs live in `docs/v4/` because `docs/implementation-progress.md` collides with the existing `docs/IMPLEMENTATION_PROGRESS.md` on Windows.

Status words: **implemented** (code written) · **tested-local** (automated tests pass locally) · **db-applied** (migration on hosted dev Supabase) · **browser-verified** · **deployed** · **pending** · **blocked**.

## Last updated: 2026-12-08

### Stage 0 — baseline (done)
- Baseline: 807/808 tests. The failure came from an unapplied, uncommitted migration `20261107120000_dependency_checked_deletes.sql` that permanently deleted Students/batches/results (violates B02/B06/B08). Moved, not deleted, to `supabase/proposals/` with README. No code referenced it.
- Lint "833 errors" were all from build artifacts (`.tmp-build/`, installer packages); excluded in `eslint.config.mjs`. Source lint: 0 errors.
- Pre-V4 uncommitted owner work (promotions, academic calendar, edits) preserved in commit `b7462a8`.
- Finding: promotions module was never committed/deployed — explains the reported 404 (spec §6 Promotion). It is now in git; deployment still needed.
- Finding: pdf-lib + fontkit cannot shape Bengali (conjuncts/pre-base vowels break; Bengali font lacks ASCII comma). Existing receipt PDFs (`src/server/receipts/pdf.mjs`) are likely affected — **pending fix** (reuse new HarfBuzz engine).

### Slice 1 — settings, Student ID QR, attendance (S01, S02, V3-01)
Migration `20261208120000_v4_settings_student_qr_attendance.sql` — **db-applied** 2026-12-08 (owner authorized). Live check: 19 students → 19 active tokens, 0 duplicates, RLS on.
- `coaching_settings` (typed JSON-schema-validated, revisioned, audited): attendance, studentId, questionBank, smartScan, papers.
- `student_id_tokens` (opaque 244-bit token, one active per Student, auto-issued by trigger + backfill, revoke/reissue, revoked never reactivates).
- Public `/verify/student/<token>`: allow-listed (name per setting, masked ID, class, validity); no-store, noindex, no-referrer, per-instance rate limit.
- Attendance: `attendance_records` (unique session+student), `attendance_session_states` (finalize), `attendance_events` (audit), `attendance_leaves`. RPCs: day, roster, mark (bulk, revision-checked, corrections need reason after finalize), scan (QR; no session → choose; never multi-marks), finalize (keep/absent; leave → excused), leave write, summary (documented denominator).
- UI: Teacher → Academics → **Attendance** (`TeacherAttendance.tsx`), Management → **ID cards & QR** (`IdCardsWorkspace.tsx`, `StudentIdCard.tsx`: print A4/PNG, revoke/reissue, bulk), Settings → **Feature settings** (`FeatureSettings.tsx`), Student → **My attendance**, **My ID card**. Portal deep links: `/portal?scanToken=` → ID cards; `/portal?setToken=` → answer key.
- Tests: `tests/db/v4-attendance-identity.db.mjs` (PGlite, all pass). **browser-verified: pending.**

### Slice 2/3 — MCQ bank, papers, QR key, grading (V3-02, V3-03)
Migration `20261208130000_v4_question_bank_papers.sql` — **db-applied** 2026-12-08.
- Rich text stored as validated JSON (no HTML), checked by `pg_jsonschema` in Postgres and mirrored in `src/shared/rich-text.mjs`.
- Math: restricted LaTeX subset → AST (`src/shared/math.mjs`), HTML renderer (`math-html.mjs`), PDF renderer (`src/server/pdf/paper-pdf.mjs`). Limits on length/depth/nodes; unknown commands rejected.
- `question_items` + immutable `question_versions`, `question_media` (private bucket `educentre-question-media`), `question_imports`, `exam_papers`, `paper_sets` (token + 10-char code), `paper_set_items` (printed option order + correct index), `paper_gradings`.
- Generation in one SQL transaction: active+ready only, chapter quotas, includes/excludes, same/different pools, option shuffle (lockOptions respected), unique orders (re-salt), labels A…Z, AA…; SETS_EXCEED_PERMUTATIONS / INSUFFICIENT_QUESTIONS errors.
- PDF engine: HarfBuzz (harfbuzzjs, MIT) shaping + glyph outlines as vector Form XObjects; Noto Sans/Bengali/Math (OFL) in `public/fonts/pdf/`. Vector bubbles, vector QR (decoded by jsQR from 72/150 dpi rasters), running header QR, keep-together pagination. 26-question set ≈ 0.4 s / 190 KB.
- Routes: `GET /api/v1/teacher/papers/[paperId]/pdf?kind=paper|key&sets=&download=1`, `POST /api/v1/teacher/questions/media`, `GET /api/v1/teacher/questions/media/[mediaId]`, public `/exams/sets/verify/[token]` (no answers).
- UI: Teacher → Academics → **Question bank & papers** (`QuestionBankWorkspace.tsx`, `QuestionEditor.tsx`, `RichTextEditor.tsx`).
- Tests: `tests/db/v4-question-bank-papers.db.mjs`, `tests/math-rich-text.test.mjs`. **browser-verified: pending. Physical print + phone QR scan: pending (owner).**

### Slice 3C — Smart Scan & Import (V4-01)
- Tesseract.js 7 + tessdata_fast `ben`/`eng` self-hosted in `public/ocr/` (SHA256SUMS + licenses). Lazy: only loaded from `SmartScanImport.tsx` (dynamic import).
- `src/client/ocr-engine.ts` (one worker per session, stages, cancel, terminate), `src/client/image-tools.ts` (EXIF-safe decode, rotate/deskew/enhance/threshold, crop, compress, sharpness), `src/shared/mcq-parser.mjs` (deterministic; never guesses answers; printed key = candidate only).
- Tests: `tests/mcq-parser.test.mjs` (10). **OCR accuracy/mobile benchmark: pending** (plan: render known-truth pages with the PDF engine, degrade, run tesseract.js in Node + throttled Playwright).

### Browser verification (2026-12-08, isolated local Supabase in Docker, fictional data)
Hosted DB was not used for write tests (it is the live site's data). `scripts/v4/local-fixtures.mjs` + `scripts/v4/e2e-local.mjs`, Next dev on :3200 with `COACHING_LOCAL_SUPABASE_TESTING`.
**18/18 steps pass**: attendance day view; roster mark-all/absent/save/finalize (DB: absent,present,present + finalized); quick scan with
overlapping Physics+Math → choose sheet → Math recorded Late via QR; ID card QR; feature settings save (revision++); MCQ with inline formula
via editor (active, ready); paste-text import (2 drafts, 1 ready after confirming printed-key suggestion); 3 shuffled sets via UI + paper/key
PDF download (rendered, options shuffled per set); answer key by set code; desktop pages no overflow; Student My attendance / My ID card;
Student → teacher APIs 403; public Student verify valid without PII; public set page without answers.
Bugs found and fixed by this run: undefined `TOKEN` (QR scan/key lookup returned 503); CSS tokens not available in portalled screens
(selected P/L/A/E invisible); formula insert split paragraphs (now Range API); switch rows stacked; batch/subject now remembered.
Not yet: Smart Scan with real camera photos (OCR benchmark), physical print + phone scan.

### Verification at this checkpoint
- `npm test`: **827/827 pass** · `npx tsc --noEmit`: pass · `npx eslint src tests scripts`: 0 errors (30 warnings) · `next build`: pass.
- `npm run test:db`: replays all migrations on PGlite and runs V4 scenarios (also run by `npm test`).

## Next actions (in order)
1. Commit slice; browser test portal pages with a local dev server + teacher account (Playwright at `%TEMP%\educentre-audit-tools`). Requires `COACHING_ENABLE_MUTATION_APIS` for writes.
2. OCR benchmark with ground truth; fix parser/preprocessing from evidence.
3. Fix receipt PDF Bengali shaping using `src/server/pdf/text-engine.mjs`.
4. Mobile shell: bottom nav + More, compact header, global search (V3-05, §7).
5. Public website upgrade (V3-04): per-page header backgrounds (CMS), About dedupe, footer redesign, reviews, image-overlay depth cards; remove WebGL from critical path if measured.
6. S05 guardian share link, S04 alerts/pause, S03 templates + SMS adapter OFF.
7. U01–U14/A-series office & finance upgrades (largest remaining scope).
8. Lighthouse/PSI, audit (03 prompt), owner guide bn/en, release checklist.

## Not done / honest limits
- Single-institution data model; multi-tenant `tenant_id` and Owner/Manager/Cashier role matrix not introduced (all staff are the existing `teacher` role). Documented as a scope decision, not a security bypass.
- Nothing deployed to Vercel; live site still runs the previous code (new DB tables are unused until deploy).
