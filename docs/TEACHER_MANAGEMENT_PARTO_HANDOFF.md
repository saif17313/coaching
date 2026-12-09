# Part O — Teacher Management Operations (source-based acceptance)

## Evidence and exact integration

Baseline: User's verified Windows Part N v2.1 installation (553 Node tests, lint 0 errors, typecheck PASS, build PASS), `feature/p00-foundation` metadata SHA `02a33e805040b334c0b6718244ed5ad9bf0322a9`. Prior credential setup and live teacher portal login were separately demonstrated, but no write workflow has yet been proven end-to-end.

Reference: `Shifats-Tale.zip` / `adnan-bin-wahid/Shifats-Tale` functionality; **do not** copy direct Supabase access or its trust model. `docs/BACKEND_MASTER_PLAN.md` remains authoritative.

Part O wires three currently generic Teacher pages to dedicated operation forms and live, strictly validated API projections:

| Surface | Page | Actual API reads | Actual API mutation (never direct table DML) | Contract status |
|---|---|---|---|---|
| Teacher | Students | `GET /api/v1/teacher/students/directory?limit=20&offset=N&accountStatus=...` | `PATCH /api/v1/teacher/students/[studentId]/profile` `{fullName}`; `PATCH /api/v1/teacher/students/[studentId]/status` `{status}` | UI added, real signed-JWT write E2E pending |
| Teacher | Batches | `GET /api/v1/teacher/batches?limit=20&offset=N` | `POST /api/v1/teacher/batch-commands` `{code,name,capacity}`; `PATCH /api/v1/teacher/batch-commands/[batchId]` `{name?,capacity?,isArchived?}` | UI added, real signed-JWT write E2E pending |
| Teacher | Enrollments | `GET /api/v1/teacher/enrollments?limit=20&offset=N&status=...` | `POST /api/v1/teacher/enrollment-requests` `{studentId,batchId}`; `POST /api/v1/teacher/enrollments/[enrollmentId]/decision` `{decision}` | UI added, real signed-JWT write E2E pending |

The reader for students is intentionally the **directory** endpoint (which exposes status). The older `/teacher/students` projection omits status. Input paths and payloads match the existing protected boundaries.

### Behavior and limits

- Real Auth identity, role verification, active status, same-site browser access token in HttpOnly cookie, server proxy, RLS and audited Security Definer RPCs remain unchanged.
- Every POST/PATCH uses a fresh UUID idempotency receipt and `x-musa-ui: 1`; fetch sends same-origin credentials, not a bearer header from browser JS. The CSRF marker does not override the existing Origin check.
- Student profile fields available for editing: **name only**; email/password/role not exposed. Student account creation is **not** implemented because there is no approved teacher provisioning/Auth invitation endpoint. Do not create fake profile rows or leak elevated Auth credentials to browser.
- Destructive actions: no hard deletes. Batch archives are soft lifecycle transitions. Student access changes and enrollment decisions require explicit confirmation.
- Enrollment selection loads up to first 20 active students/open batches. Add server-backed search/pagination as a future enhancement. Do not fake full-directory selection.
- Mutation feature switch remains OFF by default (`COACHING_ENABLE_MUTATION_APIS`); existing real PostgreSQL migration/grant/role/idempotency/rollback/JWT smoke verification and explicit operator activation are prerequisites before treating writes as operational. This package **does not** change the switch, `.env`, any schema, cloud SQL, or existing roles.
- App-wide responsive palette stays navy/jade/ivory/warm gold; mobile row actions and a scrollable modal are implemented.
- A passing static/model-based suite is not real PostgreSQL/JWT/Storage E2E.

### Local acceptance matrix

| Gate | State |
|---|---|
| API routes, DTO fields, idempotency, CSRF marker | Source reviewed, isolated unit tests |
| No service_role/direct client DML | Source reviewed and focused tests |
| Real dev environment Node tests | Windows installer gate |
| Next.js ESLint, `tsc --noEmit`, production build | Windows installer gate |
| Real teacher creates batch / reads updated batch | PENDING (mutation activation remains OFF) |
| Teacher edits student and verifies status RBAC | PENDING |
| Teacher requests/approves student enrollment | PENDING |
| Pending student denied, cross-student IDOR, auditing and replay | PENDING real JWT/PostgreSQL integration |
| Git commit, cloud migration, production deploy | NOT PERFORMED |

### Next milestones

Part O next bundle(s): accepted Auth user provisioning for students and enrollment invitation flow, server-backed directory search, batch roster/occupancy detail, validation for reserved names, and teacher academic CRUD screens. Following that: finance and student task-based pages, reference CMS field parity, PDF reports and complete E2E. Do not claim original reference's 137 routes have been implemented.
