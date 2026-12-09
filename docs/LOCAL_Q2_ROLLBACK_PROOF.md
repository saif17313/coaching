# Part Q2 — PostgreSQL Transaction-Only Rollback Proof

**Status:** Local-only optional acceptance harness. No permission to activate mutations is implied.

## Evidence inherited from Part Q

- Windows success: 583/583 tests, typecheck/build PASS, lint 0 errors.
- 38/38 local DB read-only checks passed; 27 migration versions registered, RLS and private storage verified.
- Real local Teacher1 password login, signed JWT `/auth/v1/user`, RLS-scoped active Teacher profile verified.
- A second run of the v1.1 AuthSmoke installer correctly refused to replace already patched source (`Source drift`); this is not a regression.

## This part

Runs a **separate, opt-in** SQL acceptance proof for the existing local `supabase_db_coaching` PostgreSQL instance. The proof:

1. Makes sure Docker context is local and local GoTrue health responds at `127.0.0.1:54321`.
2. Asserts randomly named probe records do not preexist.
3. Opens **one** transaction, simulates `authenticated` SQL role and a known active teacher's `auth.uid()` claims from local database state.
4. Tests `coaching_create_batch`, same-idempotency replay, `coaching_update_batch`, `coaching_cms_write(page.create)`, a forged actor's expected rejection and audit/receipt insertion.
5. Issues `ROLLBACK`, then opens a **second PostgreSQL connection** and requires zero matching batch/page/receipt/audit rows.

**Caveat:** The SQL role/claim simulation is not a signed-JWT HTTP/PostgREST mutation test. It proves *database transaction procedures* under a simulated role, building on the separately verified real JWT read test. HTTP mutation endpoints remain gated OFF, and no Student/Auth user provisioning or media upload is performed.

## Commands

Extract package directly to `E:\projects\Musa Sir\coaching` then install:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\RUN_MUSA_PARTQ_TX_INSTALL.ps1
```

Preview (does not run SQL):

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\RUN_MUSA_PARTQ_TX_ROLLBACK.ps1
```

Optional live local rollback transaction — this **does execute temporary SQL writes before ROLLBACK**:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\RUN_MUSA_PARTQ_TX_ROLLBACK.ps1 -RunRollbackProof
```

The proof never edits `.env`, changes local/cloud migrations, enables `COACHING_ENABLE_MUTATION_APIS`, resets DB, creates Auth users, touches Cloudinary, or pushes Git. If it fails, do not enable writes; send redacted console output. A failed database session automatically rolls back its open transaction. Production readiness and real HTTP signed-JWT writes are still pending.
