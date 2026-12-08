# Musa Sir Part S — Teacher Finance Studio (2026-10-19)

## Scope and source of truth

Part S follows `BACKEND_MASTER_PLAN.md`, the verified Part R on-disk baseline, and the concrete protected finance HTTP contracts already present. No backend schema, migration, Auth/RLS, Git, local/cloud database, `.env*`, or mutation activation is changed by this delivery.

The Teacher portal now provides four interconnected views for the **selected batch**:

1. **Cashflow & reports** — reconciled UTC-posted cashflow, BDT minor units safely rendered, official complete-only CSV export.
2. **Fee plans** — period-filtered read, exactly validated monthly plan creation, idempotent dues generation.
3. **Student dues** — period-filtered read, student derived from the verified due DTO (never user input), audited payments, waivers, payment/adjustment history, refund controls.
4. **Expenses** — period-filtered read, exactly validated creation, audited reversal, complete-only CSV export.

The app uses `src/client/teacher-finance.mjs` (validated cookie-bound requests, CSRF marker, idempotency receipt) and `src/components/portal/TeacherFinanceStudio.tsx` (responsive UI, confirmation). The existing server authorization, transactional RPC functions and RLS remain authoritative. No service-role token or JWT is embedded in the browser client.

## Endpoint contract mapping

| View/action | Existing endpoint | Contract |
|---|---|---|
| Cashflow | `GET /api/v1/teacher/batches/{batch}/cashflow?period=YYYY-MM` | exact server-reconciled JSON with `unit=paisa` |
| Plan list | `GET /api/v1/teacher/batches/{batch}/fee-plans?billPeriod=YYYY-MM&limit=20&offset=0` | `items` and `batch` |
| Plan create | `POST /api/v1/teacher/batches/{batch}/fee-plans/create` | `{period,amountMinor,dueOn,label}` |
| Generate dues | `POST /api/v1/teacher/fee-plans/{plan}/dues/generate` | `{}` |
| Dues list | `GET /api/v1/teacher/batches/{batch}/dues?billPeriod=YYYY-MM&limit=20&offset=0` | `items` and `batch` |
| Payment | `POST /api/v1/teacher/dues/{due}/payments/post` | `{studentId,amountMinor,method,reference}` from selected due |
| Waiver | `POST /api/v1/teacher/dues/{due}/waive` | `{amountMinor,reason}` |
| Payment history | `GET /api/v1/teacher/dues/{due}/payments?limit=50&offset=0` | RLS-scoped `items` |
| Adjustments | `GET /api/v1/teacher/dues/{due}/adjustments?limit=50&offset=0` | RLS-scoped `items` |
| Refund | `POST /api/v1/teacher/payments/{payment}/refund` | `{amountMinor,reason}` |
| Expenses | `GET /api/v1/teacher/batches/{batch}/expenses?period=YYYY-MM&limit=20&offset=0` | `{period,batchId,total,items}` |
| Expense create | `POST /api/v1/teacher/batches/{batch}/expenses/create` | `{expenseOn,category,payee,notes,amountMinor,method,reference}` |
| Expense reversal | `POST /api/v1/teacher/expenses/{expense}/reverse` | `{reason}` |
| Exports | `GET /.../cashflow/export?period=YYYY-MM`, `GET /.../expenses/export?period=YYYY-MM` | complete-only CSV and formula-injection-safe server output |

## Verification / outstanding gates

- Sandbox source regression and focused browser contract tests pass.
- The Windows guarded installer runs `npm run test`, `npm run lint`, `npm run typecheck`, `npm run build`. This environment does not have complete installed Next.js dependencies, so the operator must provide actual Windows results.
- **Real HTTP write E2E remains pending**. Both signed-JWT local read proof and PostgreSQL simulated-role rollback proof had previously passed; neither proves the full browser write chain.
- **Global write feature flag must remain OFF** until separately authorized, local-only live-JWT/HTTP acceptance is completed. Do not edit `.env.local` or activate mutation flags during installation.
- Further parity still needed: teacher print-ready receipts/invoices, advanced finance correction UX, real student billing interaction, account provisioning, CMS icon/video/schema parity, timed MCQ and rich public 3D UI.

## Operator

Extract final bundle into `E:\projects\Musa Sir\coaching` and run `RUN_MUSA_PARTS.ps1`. If source drift occurs, do **not** force, reset or delete Git/SQL; provide the exact sanitized log. Backups are stored outside source lint/typecheck scope. Repeated invocation after matching installed hashes is a no-op.
