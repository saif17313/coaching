# Redundancy audit (V4)

Principle: nothing functional was deleted; consolidation only where equivalence is clear. Items marked "proposed" need owner approval.

| Item | Location(s) | Evidence | Decision | Surviving entry point | Status |
|---|---|---|---|---|---|
| Draft destructive-delete migration | `supabase/migrations/20261107120000…` | never applied, unreferenced, violates never-delete invariant | moved to `supabase/proposals/` (kept) | — | done |
| Lint scanning installer artefacts | `eslint.config.mjs` | 833 errors all from `.tmp-build`/packages | ignore artefact folders | — | done |
| Mobile header actions (Teacher/Website switch, Sign out, Public site) | portal top bar | 245 px header on phones | moved into More sheet on phones; desktop unchanged | More → buttons | done |
| Large page hero on phones | `PortalHero` | duplicated the page title already in the top bar | compact on phones (description/art hidden) | top bar title | done |
| Two image paths for public media | `/api/v1/public/media/<id>` + new `/w/<width>` | original needed for no-store/preview semantics | keep both; public pages use resized | SiteImage | done |
| 3D hero on phones | `HeroDepth` | ~2.3 s CPU on mobile in Lighthouse | desktop only | static art on phones | done |
| About page repeated "approach / philosophy / classroom" sections | live CMS content | three sections with overlapping copy (live About snapshot) | **proposed**: merge into one approach section via CMS (content change, owner decision) | CMS | proposed |
| Home footer three large boxes (Explore / Academics / Get in touch) | `SitePresentation` footer | spec V3-04 | **proposed**: compact CTA band + link groups | — | not started |
| Placeholder "DEMO • …" text on live pages | live CMS | visible on About | **owner action**: replace with real text | CMS | open |
| Duplicate Student search UIs (directory, ID cards, More search) | portal | all read the same directory RPC | keep: different intents (manage vs open card vs jump) | — | reviewed |
