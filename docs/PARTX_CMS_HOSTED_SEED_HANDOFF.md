# Part X — Hosted DEV website content seed and dimensional public website

## Exact reference scope
`Shifats-Tale.zip` page routing and `features.md` informed the 12 public page taxonomy. No direct source copy of third-party student endorsements, teacher biography, academic success, personal photographs or original project branding; every unverified item is marked `DEMO`.

## Delivered code
- `src/components/website/SiteExperience.tsx` and `SiteOrbital.tsx`: original, CSS-only dimensional orbital hero artwork using only published site branding; only decorative geometry hardcoded.
- `src/app/globals.css`: midnight/iris/champagne responsive visual overrides, reduced-motion branch.
- `data/cms-demo.json`: 12 pages, 29 sections, 47 items; previews, not true course offerings. No images or private URLs.
- `scripts/seed-hosted-cms.mjs`: teacher login, exact hosted project and empty CMS guards, RPC mutations with unique idempotency operation IDs and revision checks, draft/public verification.
- `RUN_MUSA_CMS_SEED_PARTX.ps1`: dry-run by default; requires exact consent phrase and secure password prompt for `-Apply`.

## Threat model / rollback
- Public content will become visible to everyone on the hosted DEV project after seed publishes. Do not use fake achievements as real claims.
- Installer is **local only**, backups/reverts changed application source on validation failures; no Git push, no cloud mutation.
- Seed is **not atomic across 100+ separate RPC calls**. If it stops mid-run, changes can remain; stop and inspect CMS status; never blindly rerun or reset database.
- Password is read from local prompt and piped to Node through stdin, never written into repo, logs, file, command arguments or shared with ChatGPT.
- If an unexpected page is found, seed fails closed; existing CMS pages/settings are not overwritten.
- No media is seeded. Media should be uploaded through existing verified private bucket workflow only with consent-cleared brand assets.

## Local acceptance
1. `RUN_MUSA_PARTX.ps1 -Apply` -> fixed-baseline source SHA256 guard, backed up original files, lint + TypeScript + node tests + build.
2. `RUN_MUSA_CMS_SEED_PARTX.ps1` -> offline dry-run.
3. `RUN_MUSA_CMS_SEED_PARTX.ps1 -Apply` -> interactive account login, published pages, public RPC snapshot verification.
4. Recheck website homepage and `/site/<slug>` in browser; use Teacher CMS for later edits/publish.

## Non-deliverables
No new DB migrations, attendance, live MCQ, external video/photo acquisition, downloadable actual student PDFs, real contact address, production deployment, or guaranteed 1:1 reference CMS parity.
