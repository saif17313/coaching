# EduCentre — Functional parity and safe write recovery (Part AB)

Source baselines: user-supplied `coaching(1).zip` (current Musa Sir working tree) and `Shifats-Tale(1).zip` (reference). This update is a verified incremental repair, **not** a certification that 100% of the original Shifat's Tales application has been ported.

## Verified evidence

- Public website: user's read-only audit of 12 published pages, 29 sections, 47 items, zero failures, HTTP 200. Hosted DEV records independently checked in earlier audit.
- Teacher Auth: signed Supabase session and an active teacher profile previously verified.
- Website Admin screenshot: `Write service unavailable`. The source has a mandatory global mutation gate OFF unless the reviewed write-enabled local process is started. Merely changing another terminal's environment variables cannot modify an already-running Next.js process.
- Upload and public read: private Supabase Storage bucket `musa-site-media`, reviewed `storage.objects` INSERT/SELECT policies, CMS metadata and media RPCs. A complete authenticated upload→attach→publish→public-asset E2E test is still **pending**.
- Real-time: existing server renders from published CMS with `no-store`; Part AB adds 30-second bounded public revision polling and refresh. This is not WebSocket/Supabase Realtime push.
- All 655 Node tests in supplied-source sandbox pass; `npm ci --offline` could not install all Next.js dependencies, so **Windows lint/typecheck/build remain pending**.

## Reference-vs-target dependency map

| Capability | Shifat's Tales reference | Current EduCentre implementation / remaining gap |
|---|---|---|
| Teacher and website admin modes | Different sidebars and page-specific editors | Sidebar switch installed; 13 website groups and shortcuts route to a shared section editor; individual forms incomplete |
| Global website identity | Dedicated settings, branding, footer | Supabase `app_settings` draft → publish; Part AB signed Teacher script publishes `siteTitle=EduCentre` |
| Hero | Dedicated title/subtitle, portrait, CTA and WebGL composition | Generic `hero` section with heading/body and image item; portrait/CTA typed-field and native WebGL parity incomplete |
| Courses & featured selection | Course records and homepage featured IDs | Published `courses` sections and card items; cross-page featured-ID selection and underlying canonical records incomplete |
| Student success & testimonials | Separate structured entity records, featured selection | Published CMS `results`/`reviews` items; relational moderation and verified selection incomplete. DEMO labels must remain until real data exists |
| Media | Cloudinary integration / managed content | Private Supabase Storage plus media upload/attachment RPC; Cloudinary intentionally not added because it is redundant |
| Academic workflows | Students, subjects, routine, assessments and reporting | Many protected RPCs and portal components exist; per-feature live teacher/student CRUD E2E still pending |
| Student onboarding | Account creation and teacher enrollment | Teacher-authenticated signup route for pending student; email confirmation, activation, enrollment, student sign-in live flow pending |
| Finance operations | Due, payment, refunds and summaries | Backend RPC implementations/tests present; real-life reconciliation and role-scoped browser acceptance pending |
| Public updates | Published content visibly updates | no-store server reads + 30-second bounded revision polling after publication; no push subscription |

## Why writing was blocked

`COACHING_ENABLE_MUTATION_APIS` is checked server-side in CMS core, CMS media, settings, Teacher CRUD, academic, finance and student mutation adapters. The user screenshot is compatible with running the default read-only process. Do **not** remove the gate or turn off RLS. Instead stop the existing port-3000 server and run `RUN_EDUCENTRE_DEV_WRITES.ps1 -Start` in a fresh PowerShell window with explicit acknowledgement. The gate is scoped to that process, never persisted in `.env.local`.

Part AB adds authenticated `GET /api/v1/teacher/website/write-status`; it reveals the actual gate state to the signed active Teacher, not an editable client-side flag. The UI shows clear remediation instead of implying that `Connected securely` guarantees writability.

## Data source contract

- Business data (Teacher/Student/Finance), website content, revisions, publish snapshots and media metadata: **Hosted Supabase**. No local JSON or browser localStorage business-data persistence is introduced.
- Compiled Next.js application, styles and decorative fallback images remain deployment assets; they are not the content database. When verified media is attached and published, the public components prefer CMS media IDs.
- Source assets in `public/images/` are not remote-uploaded just by installing Part AB. To remove decorative local fallbacks entirely, upload approved hero/course images via Website Admin → Media Library, attach each verified media ID, publish affected pages, test public delivery; only then remove static fallback assets. Do not claim this migration has already occurred.
- Never identify generated teachers as real staff, or publish fictional student results/reviews as genuine data.

## Authorized Hosted DEV brand update and demo seed

Run `PUBLISH_EDUCENTRE_HOSTED_DEV.ps1` from the project root (dry-run). Use `-Apply` to ask for explicit `PUBLISH EDUCENTRE DEV` confirmation and the Teacher's password privately. The script signs into the exact reviewed Hosted DEV using anon/publishable key, reads draft settings through teacher-only RPC, writes `EduCentre` with optimistic revision + UUID receipt, publishes, and independently reads the public setting back. It also updates any `Musa Sir` occurrences in the **published page title/SEO metadata**, using dedicated page update → publish RPCs and public read-back; it refuses to overwrite pages with unpublished drafts. Existing tagline/email/phone/footer are retained. The optional `-SeedDemoSubjects` flag creates two clearly marked DEMO academic subjects in existing batch `MUSA-DEMO-01` with audited Teacher RPCs and read-back; never creates fake Auth student accounts or personal data. Repeated seed checks avoid duplicate codes. No service-role secret required.

## Cloudinary — when would it be useful?

Cloudinary is **not required** for the current EduCentre CMS: Supabase Storage, upload/attachment, private/public authorization and image delivery are already part of this project's design. Introducing Cloudinary would require adding a second signed-storage provider and coordinating CMS metadata; it would not resolve the write gate.

If image transformation/CDN requirements eventually justify it: (1) create a Cloudinary account, (2) configure unsigned-upload prevention and server-side signed uploads, (3) keep cloud name, API key and API secret in secure deployment server environment only, never `NEXT_PUBLIC_*`, (4) implement a reviewed adapter and table contract binding its public IDs to authenticated CMS media entities, (5) add signed-delete reconciliation and rollback, (6) test draft media cannot be publicly exposed prior to publish. **None of these Cloudinary integration steps is implemented in Part AB, and no credentials were requested.**

## Acceptance test checklist

- Windows `lint`, `typecheck`, `test`, `build` PASS after guarded installer; no automatic Git push.
- Authenticated Teacher `write-status` returns writable=true **from the running process**.
- CMS Contact demo section text changed → Save Draft → page draft revision increases; public unchanged before Publish.
- Publish Contact → public GET revision and content update; browser refresh/30-second watcher shows new text.
- Upload one approved image → private verified media ready → attach to draft item → publish → public image streams successfully; unpublished image denied.
- Teacher adds one real-email pending student (authorized owner only), confirms, activates, enrolls in correct batch → Student Portal reads own data without leaking another user's.
- Each academic and finance write tested under active Teacher, Student and unauthenticated roles including duplicate receipts and rollback.
- Reference-specific featured-ID relationships and type-specific CMS fields implemented and tested before claiming Shifat's Tales full parity.
