# Part W — Published-Only Website Discovery

## Verified prior checkpoint
Part V operator Windows install: 634/634 tests, ESLint 0 errors / 15 warnings, TypeScript and production build PASS. Existing 27 migrations verified. Part W is pending operator Windows acceptance.

## New experience
- Responsive, horizontally scrollable `Explore` section navigation generated from the public published page snapshot; no hard-coded private page content.
- Expandable on-page search with title and body matching; keyboard accessible input and in-page anchors. Capped search results and bounded search query length.
- Mobile-friendly panel, reduced-motion support, and back-to-top link.
- Does not send searches over the network, store search history, or fetch draft settings.
- Search index strips CMS URLs, media keys, private draft metadata and content IDs other than validated published section UUID anchors.

## Scope/limitations
- Only already-published section and item text is searchable, no cross-site full-text search and no server indexing.
- If a page has fewer than two indexable sections, the Explore bar intentionally stays hidden.
- `SiteSection` remains unchanged. No icon schema, global logo edit or uploaded video file support.
- Existing signed JWT / RLS / private media / draft-to-public snapshot boundaries are unchanged. Mutation flag stays OFF.
- This is a public interface improvement, not live signed-JWT writes, Student/Teacher HTTP E2E or complete reference parity.
- Windows acceptance requires `npm run test`, `lint`, `typecheck`, `build` passing via guarded installer; on any failure package files roll back.
