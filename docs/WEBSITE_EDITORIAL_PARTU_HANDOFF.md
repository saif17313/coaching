# Musa Sir — Part U Website Editorial Experience (2026-10-19)

## Purpose and exact extent

Part U improves **the existing approved 15-kind CMS**, rather than introducing a second disconnected page builder. Teacher Website Admin remains the sole authenticated editor and versioned PostgreSQL published snapshots remain the sole public content source.

### What changes

- Public website: distinct, responsive, CMS-driven layouts for hero, gallery, results, testimonials, FAQ, news, materials, academic calendar, class routine, CTA, footer and the existing card/rich-text/contact/courses types.
- Hero: published image selected from the section's uploaded, attached items; primary and secondary CTA buttons take their title and **HTTPS URL** from approved items; site name is from published global settings. No hard-coded marketing CTA.
- Trusted image retrieval remains `/api/v1/public/media/[mediaId]` which enforces published metadata and private-storage validation. Uses a Next `Image` component with unoptimized same-origin media (the server gate remains authoritative).
- Website Admin: 15 quick-start section blueprints that populate only current approved section fields; editorial checklist is advisory and does not block or bypass publish; same revision-checked upsert and media workflows.
- Homepage SEO title/description are now derived from the published `home` snapshot; unpublished home is noindex.
- Accessibility: skip-to-main keyboard link, heading structure, semantic FAQ/details, navigation labels, external-link safety, keyboard-focus styles, reduced-motion support and mobile layouts.

### Security and identity

- No SQL migrations created or edited. Current 27 migrations must stay source-identical.
- No Auth/JWT/RLS/RPC/media-policy changes. No cloud SQL calls, `.env` changes, Git operations, mutation flag activation or database resets.
- No runtime-supplied HTML or arbitrary media URLs. Section and item IDs are issued by the CMS's already validated public DTO; image URLs remain same-origin. Arbitrary CMS URLs are forbidden: only existing reviewed HTTPS links from server DTOs are rendered as external actions.
- Private CMS drafts are never read on the public website. Preview in Admin remains an illustrative draft preview without directly fetching unpublished private media.

### Still NOT implemented; must remain explicit

- **Per-item custom icons** are not supported by `site_section_items`, the `coaching_cms_write` RPC, the DTO allowlists or published snapshot schema.
- **Uploaded videos** are not supported by image-only private Storage bucket, allowed MIME types, media checksum and publication pipeline.
- **Global logo editing** is not accepted by the current strict settings-update client (which requires `logoMediaId:null`).
- Typed Shifat's Tales per-section specialty fields (teacher education, degrees, news date fields, gallery album relations, calendar event schema, public result verification) are NOT modeled by current generic item DTO.
- No live mutation HTTP E2E. Mutation flag remains OFF; no public data changed by installing this code.
- No production screenshot/performance or browser-accessibility audit in this sandbox; Windows test, ESLint, TypeScript and build remain a required acceptance gate.

### Next schema-backed milestone

For icons/video/logo and full reference parity, design a **new additive migration** (do not alter applied migration sources) and explicitly review: icon allowlist and per-item schema; video storage policy and resource size limits; content-type sniff, owner isolation and upload integrity; signing/CDN policy; draft/publish snapshot field validation, versioning and RLS/RPC grants; DTO changes and E2E tests. Cloudinary is optional and must not circumvent the signed authorization/media publication checks. Obtain the operator's explicit approval before any local SQL writes or mutation-switch activation.

### Acceptance

1. Verify exact installed Part T v1.1 fingerprints and all 27 historical migration SHA256s.
2. Stage only the 10 Part U touched files; restore them on failed tests, lint, typecheck or build.
3. Manually inspect `http://localhost:3000/` and a published CMS page with image, CTA, gallery, results, FAQ and contact content when there is authentic local test content. Do not make claims based on placeholder data.
4. Review responsive behavior on phone-width screen, links, keyboard operation and reduced motion.
5. Do not enable mutations or apply cloud SQL as part of this package.
