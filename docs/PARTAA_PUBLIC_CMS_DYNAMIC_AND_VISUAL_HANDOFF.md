# Part AA — Public CMS continuity & light cinematic design polish

The user-provided Windows log establishes Part Z v1.1 655/655 tests, TypeScript and production build PASS. This update makes narrowly scoped visual changes ONLY on top of that exact verified baseline:
- Wide, soft, light hero asset from previous originally generated academic image; it is a decorative fallback, **not the actual teacher's photo**.
- A published and verified CMS hero mediaId takes precedence over local fallback (same prior behavior).
- Four neutral decorative course thumbnails only when a verified published CMS item mediaId is absent.
- Light blended responsive backgrounds, improved palette/typography/space/card polish, reduced-motion preservation.
- Separate read-only localhost audit for 12 published pages, navigation, settings and homepage.

Data flow unchanged: authenticated Teacher CMS draft save -> explicit Publish -> published JSON snapshot -> public SSR `cache:no-store` -> new page on next request. Draft is intentionally NOT public. Home pulls several published sections from related pages; changes need to be published on their originating page. No realtime subscriptions, true in-page live preview, dedicated Shifat's Tales structured field parity or actual full WebGL implemented by this visual patch. Treat those as pending.

Installer changes NO `.env`, credentials, Auth, SQL migrations, RLS, cloud content, Git or mutation activation. It refuses source drift, preserves external backups, validates all payload checksums, runs lint/typecheck/test/build, and rolls back the matching installed files on any failure. This Linux workspace has Node 22 but does not have Next project dependencies; Windows full build result is required.

After installation, start Next.js `npm run dev -- --hostname localhost --port 3000`, then run `powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\RUN_MUSA_PUBLIC_CMS_READONLY_AUDIT.ps1`. This checks current published read path only. Full data-mutation parity requires separately authorized live CMS edit/publish/read-back test.
