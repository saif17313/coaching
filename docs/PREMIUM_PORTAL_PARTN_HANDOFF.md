# Musa Sir — Part N: Secure Authenticated Portal Shell / CMS Workspace

## Source provenance and verification limits

Implementation input: `MusaSir_Current_WORKTREE_02a33e805040_20261019-040612.zip`, a **worktree snapshot**, not a Git archive. Collector recorded branch `feature/p00-foundation`, HEAD from `.git` metadata `02a33e805040b334c0b6718244ed5ad9bf0322a9`, 361 selected source files, and 27 SQL migration source files. Git tracked-index cleanliness, commit contents, local DB migration application, and production status could **not** be independently verified in this session. Part M source exists in the snapshot; Part M live Storage E2E remains pending. Do **not** run Part M or Part N legacy installers blindly.

## Implemented frontend surfaces

| Surface | User actions | Real backend contracts | Limits |
| --- | --- | --- | --- |
| `/portal` | Password login, role-based navigation, logout | Supabase `/auth/v1/token` via server-only route; `verifyActiveActor` (Auth `/user` + active profile RLS), `HttpOnly SameSite=Strict` session cookie | Short-lived access cookie only, no silent refresh. Logout clears local cookie; no upstream JWT revocation. |
| Teacher Overview / roster | Read real counts, paginated students, batches, enrollments | `/api/v1/teacher/overview`, `/students`, `/batches`, `/enrollments` | Server roles/RLS still authoritative. |
| Teacher academic/finance | Select real batch, read assignments, exams, materials, announcements, finance-report, dues | `/api/v1/teacher/batches/{batchId}/...` | No fabricated totals, no client-side ledger mutation. |
| Student portal | Dashboard, batches, batch academics, results, progress, notifications, billing statement + CSV, profile read/write | `/api/v1/student/...` existing contracts | Write requires server's existing default-OFF mutation gate. |
| Teacher CMS | Page list/create/edit/publish, section and item creation, verified media upload/attach | `/api/v1/teacher/website/...` Part I/M | No draft media preview, item/section reorder/edit UI, settings editor, media archive UI, or full Shifat's Tales parity yet. |
| Navigation/UX | Responsive app sidebar/mobile drawer, loading/error/empty states, accessible forms, reduced-motion styling | Same real APIs | Mobile browser smoke/E2E and screen-reader audit pending. |
| Part J fix | Restore absent archive route adapter | `POST /api/v1/teacher/website/pages/{pageId}/archive` -> `cmsSettingsRoute('archive')` | No change to SQL/auth. UI archive action not included. |

## Browser-auth threat model

- Server-only password exchange uses the **anon/publishable key** and config allowlist only, never a `service_role` key. Auth response access token is set as `HttpOnly`, `SameSite=Strict`, secure production cookie (`__Host-musa_access`); never placed in localStorage, sessionStorage, SSR props or JSON response.
- `src/proxy.ts` injects the cookie token as `Authorization: Bearer` **only** into existing `/api/v1/teacher/*` and `/api/v1/student/*` routes. Those routes still call `verifyActiveActor`; this is not alternate authorization or a client role grant.
- For cookie-backed writes, require exact same-origin `Origin` and `x-musa-ui: 1` header, denying cross-site fetch metadata. The login/logout endpoints enforce the same policy; any reverse proxy must preserve the public origin consistently.
- The cookie expires after at most one hour and requires re-login. **No refresh token persistence**: deliberate MVP simplification; a production session-refresh design needs separate threat review.
- The public site is unaffected. Both roles are resolved exclusively from verified Auth identity and database RLS profile, not from editable metadata or login form.
- Publicly accessible password endpoint currently depends on Supabase Auth's rate limiting; perimeter throttling, anti-bruteforce monitoring, secure TLS termination and audit logging need staging review.
- Caller-supplied `Authorization` headers to existing APIs are left untouched, so existing external bearer API clients remain functional.
- Cookie-only logout does **not** invalidate a previously stolen access JWT at Supabase. Use explicit server-side JWT revocation when required by the production security policy.

## Verification and installation

1. Run `RUN_MUSA_PREMIUM_PORTAL_PARTN_SAFE.ps1` **from extracted ZIP**, not legacy Part N script. Expects the configured local repo; absolute source fingerprints + `.git` branch/HEAD must match snapshot. No cloud, Git reset/push, `.env` writes, database migration or default mutation flag toggling.
2. Installer stages backup outside repository and applies only manifest-listed files; it verifies payload digests and restores overwritten/new files on failure. It does **not** create Git commits because the collector reported `git.exe` failing; manual feature-wise local commits are deferred until Git recovers. It stops before applying if known source fingerprints or intended destinations drift.
3. Run `npm test`, `npm run lint`, `npm run typecheck`, `npm run build` on actual Windows project; installer rejects failure. No SQL apply (migration count stays **27 sources**, database state unknown).
4. Exercise real local Supabase Auth and RLS with teacher/student/disabled user and cross-role denial. Then confirm cookie login, mobile navigation, editing/publishing, media upload, loss of session, CSRF rejection and disabled mutations. Both Auth and Storage must be configured for the intended local or hosted environment; no configuration is made by this installer.

## Tests performed in isolated sandbox

- Focused `tests/portal-security-partn.test.mjs`: **6/6 passed** (Node 22.16).
- TypeScript `transpileModule` syntax checks for new TS/TSX: passed. This is **not full TypeScript typechecking**.
- Existing stripped snapshot `node --test`: **533 pass, 2 fail of 535**: missing `.env.example` (collector intentionally excludes .env-like files) and missing Part J archive route. Archive route is restored in payload. The uploaded ZIP does not prove the original local `.env.example` exists.
- `npm ci --offline` failed (`ENOTCACHED`); online fallback failed with registry DNS EAI_AGAIN. Thus ESLint, full typecheck, Next build, and actual browser/Storage E2E **have not run in this environment**.

## Roadmap / known missing

This is a substantial **Part N frontend milestone**, not a claim of 100% Part N functionality, complete Shifat's Tales parity or an audited percentage-progress increase. Continue with richer Teacher management forms, student assignment upload/re-submission, notification actions, CMS settings editor, mobile browser/accessibility E2E, robust token refresh, server-driven navigation counts, and signed-JWT + Storage E2E before staging release. Existing `COACHING_ENABLE_MUTATION_APIS` stays default-OFF.
