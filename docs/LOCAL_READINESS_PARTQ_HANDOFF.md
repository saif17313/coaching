# Part Q — Read-only Local Readiness and Signed JWT Acceptance

## What this actually delivers
The supplied Part P Windows log verified 572/572 Node tests, zero ESLint errors, typecheck and Next 16.3.4 production build. This bundle adds **non-mutating local evidence** for the next gate: migrations really applied (not merely source files present), required RLS tables, required RPCs, absence of dangerous direct client DML, local Teacher Auth/profile consistency, private media bucket, and local Auth availability.

The optional `-AuthSmoke` runs a **real signed local teacher JWT** through Supabase Auth `/user` and an RLS-scoped PostgREST `profiles` GET. Password is read hidden in PowerShell and placed in a child-process environment only briefly; it is never saved in files, output, URL or command arguments. This checks session validity but **does not certify write workflows**.

## Run, after installing
Open PowerShell in `E:\projects\Musa Sir\coaching` with local Supabase Docker already running.

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\RUN_MUSA_PARTQ_READONLY.ps1
```

For optional signed-JWT verification, run the same script with `-AuthSmoke`; enter the local Teacher1 password at the hidden prompt. Do not paste password or API keys into chat.

The script refuses any SQL database other than Docker `supabase_db_coaching` and never contacts a Supabase cloud URL. It only uses the explicit local `127.0.0.1:54321` Auth and PostgREST APIs. The catalog request runs in `BEGIN READ ONLY; ... ROLLBACK;` and there is no SQL DML. No `.env`, Git, migration, Docker reset, Storage writes, flag changes, new users or role promotions.

## Interpretation
- `[PASS]`: observed required catalog or Auth property.
- `[FAIL]`: current local state does not meet that requirement. STOP; do not enable mutation APIs.
- A full green report is **preflight only**, not a claim that all backend CRUD is enabled or production ready.

## Explicitly excluded
- **No** `COACHING_ENABLE_MUTATION_APIS` activation, even temporarily.
- **No** Git push/local commit, `.env` changes, cloud SQL, local DB reset, or account creation.
- **No** writes, publishing, signup, attendance, exams or payment ledger mutations.
- Existing `scripts/local-jwt-e2e.mjs` turns on a mutation flag in a child process; **do not run it** under the current restrictions.
- Full Shifat's Tales parity, Cloudinary and 3D media editing remain outstanding.

## What the next acceptance needs
Operator-authorized, isolated signed-JWT **write** tests in a disposable local environment (including audited rollback, idempotency, RLS negative tests and cleanup). Any switch activation must be a separately approved step after preflight; this package cannot do that.
