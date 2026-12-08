# V4 implementation report (technical)

## Scope delivered
Attendance (roster + Student ID QR on one record), Student ID tokens and public verification, typed DB feature settings, MCQ question bank with rich text and math, Smart Scan & Import (on-device OCR), randomized paper sets with immutable mappings, A4 PDFs with inline bubbles and set QR, teacher-only answer keys, manual grading into marks drafts, guardian read-only links, rule-based alerts with pauses, mobile shell (57 px header, bottom nav, More + search, Today panel), CMS page-header backgrounds, public image resizing/LCP fixes, Bengali-correct receipt PDFs. See `feature-traceability.md` for what is not done.

## Architecture decisions
- **Same patterns as the existing code:** every write is an allow-listed command (`src/server/management-commands.mjs`) calling one SECURITY DEFINER RPC that re-checks role, validates input, takes an advisory lock on the operation id, stores an idempotency receipt and an audit row. Tables have RLS enabled and no client grants.
- **Single institution.** The current system has one institution and two roles (teacher, student). Multi-tenant `tenant_id` and the Owner/Cashier/Receptionist matrix were not introduced (a big-bang change to every table); recorded as a limitation.
- **Rich text as validated JSON, never HTML.** `{v:1,blocks:[...]}` validated by `pg_jsonschema` in Postgres and the same rules in `src/shared/rich-text.mjs`; rendering escapes all text. Math is a restricted LaTeX subset parsed to an AST (`src/shared/math.mjs`) with length/depth/node limits; unknown commands are rejected. One AST → HTML (`math-html.mjs`) and → PDF (`paper-pdf.mjs`).
- **Immutability.** Questions have immutable versions; a paper set stores the question version id, the printed option order and the printed correct index. Editing a question never changes a saved set.
- **PDF engine.** pdf-lib + fontkit cannot shape Bengali; text is shaped with HarfBuzz (`harfbuzzjs`, MIT) and each glyph outline is written once as a Form XObject (`src/server/pdf/text-engine.mjs`). Fonts: Noto Sans / Bengali / Math (OFL) in `public/fonts/pdf`.
- **OCR.** Tesseract.js 7 with tessdata_fast ben+eng, self-hosted in `public/ocr` (checksums + licences), lazy-loaded only on the Scan & Import screen, one worker per session, terminated on exit. Deterministic parser (`src/shared/mcq-parser.mjs`) tuned on measured OCR output; projection-profile auto-straighten (`deskew.mjs`); upscaling of small images. External OCR providers: none (setting `provider` only allows `local`).
- **Alerts computed on read** (no queued backlog), pauses stored separately, records never changed.
- **Public images:** `/api/v1/public/media/<id>/w/<width>` resizes published media with sharp (fixed widths, WebP, 10-minute cache); the original route keeps `no-store` semantics.

## Database (new)
`coaching_settings`, `student_id_tokens`, `attendance_records`, `attendance_session_states`, `attendance_events`, `attendance_leaves`, `question_media`, `question_imports`, `question_items`, `question_versions`, `exam_papers`, `paper_sets`, `paper_set_items`, `paper_gradings`, `guardian_share_links`, `alert_pauses`; bucket `educentre-question-media` (private). Wrapped: `coaching_cms_field_schema`, replaced: `coaching_cms_content_media_ids` (adds header image keys).

## Routes (new)
Pages: `/verify/student/[token]`, `/exams/sets/verify/[token]`, `/share/student/[token]`. API: `/api/v1/teacher/papers/[paperId]/pdf`, `/api/v1/teacher/questions/media`, `/api/v1/teacher/questions/media/[mediaId]`, `/api/v1/public/media/[mediaId]/w/[width]`; management actions listed in `management-commands.mjs` (attendance-*, id-*, settings*, question*, paper*, set-key, guardian-*, alert*).

## Security notes
Tokens: 244-bit random (two UUIDv4), base64url; ID and set tokens stored to allow reprinting (tables closed to clients); guardian tokens never written to audit. Public endpoints return allow-listed projections, `no-store`, `noindex`, `no-referrer`, per-instance rate limit (best effort on serverless). Uploads: MIME sniffing, size and pixel limits, private bucket, teacher-only read. Students verified 403 on teacher APIs; anon denied on staff RPCs.

## Dependencies added (licences)
`tesseract.js` 7.0.0 (Apache-2.0), `jsqr` 1.4.0 (Apache-2.0), `qrcode-generator` 2.0.4 (MIT), `harfbuzzjs` 1.6.4 (MIT), `sharp` 0.35.5 (Apache-2.0, already used by Next), dev: `@electric-sql/pglite` (Apache-2.0/PostgreSQL). No paid service, no external API at runtime.

## Testing assets
`tests/db/*` (PGlite replay of all migrations + scenarios), `tests/mcq-parser.test.mjs`, `tests/math-rich-text.test.mjs`, `tests/deskew.test.mjs`, `tests/v4-management-commands.test.mjs`, `scripts/v4/*` (local fixtures, browser E2E, OCR benchmarks, Lighthouse runner).

## Known gaps
See `feature-traceability.md` and the owner guide §13. Highest-value next steps: apply the two pending migrations and deploy; office/finance upgrades (U01, U02, U09, U10, U13, A10); public site simplification for mobile performance (Home ~60); SMS adapter (OFF) and DB message templates; role matrix.
