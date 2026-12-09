# Proposals (not migrations)

Files here are preserved drafts that are **not** applied by `supabase db push`.

- `20261107120000_dependency_checked_deletes.sql` — moved here on 2026-12-08 (V4 Stage 0).
  It was never applied to the hosted project and no application code calls it, but it
  permanently deletes Students, batches, enrollments, exam results and unpaid dues. That
  conflicts with the baseline invariants B02/B06/B08 ("never delete history", immutable
  audit) and made `tests/management-commands.test.mjs` fail. Kept for the owner to review;
  re-introduce only with explicit approval and a design that archives instead of deleting.
