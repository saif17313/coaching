# Part V — Premium Published YouTube Video Links (2026-10-19)

## New capability, exact scope

The existing CMS **item.url** field already accepts reviewed HTTPS links and is part of revisioned drafts, publication snapshots, and public DTO validation. Part V adds **safe published YouTube video playback** without introducing a second content service, changing the database, or bypassing the private-image publication gate.

- Website Admin can add an item to Gallery, News, Courses, Cards, Materials, etc., set a YouTube HTTPS URL, title/description and visibility, and save using the **existing strict `cmsFetch('item')` upsert**, optimistic `expectedRevision` and UUID operation receipt.
- A recognized YouTube URL shows a video-status hint in the editor and a simple link badge in the *local unpublished draft preview*. This preview NEVER requests YouTube or private images.
- Once the existing CMS content is **published**, public section layouts show an accessible responsive video card with a **click-to-load** button. Only after visitor activation does the browser load `youtube-nocookie.com/embed/<validated 11-character ID>`.
- Accepted domains are exact `youtube.com`, `www.youtube.com`, `m.youtube.com`, `youtu.be`, `youtube-nocookie.com`, and `www.youtube-nocookie.com` on **HTTPS** and only known URL path shapes (`watch?v=`, `shorts/`, `live/`, `embed/`, or short link). Never interpolate a raw CMS URL into an iframe.
- Other HTTPS URLs remain regular external links. If no video URL is present, gallery/images behavior remains unchanged. When an item has both video and attached image, the gallery video takes precedence to keep the Play control operable.
- The site has an optional same-origin URL consumer for an already published `logoMediaId`, but global logo **editing remains disabled in the current RPC** and cannot be used to add a new logo. It does not bypass the public media resolver.

## Privacy and trust boundaries

- Video player is entirely client-side and has **no external network request before click**. Afterwards, playback is subject to YouTube's own privacy and availability rules. This is an embedded third-party video link, **NOT** a file upload or local video delivery.
- `cms-video.mjs` rejects arbitrary hosts, insecure schemes, credentials, fragments, dot-path tricks, duplicate query IDs, malformed IDs and custom ports. The iframe destination is constructed only from an approved fixed host and the validated ID.
- No arbitrary HTML, `dangerouslySetInnerHTML`, custom HTML embed, inline scripts, dynamic iframe hosts, storage credentials or service role.
- Site image URLs stay same-origin and continue to require already-published verified media.
- All previous SQL, Auth/RLS and JWT routes remain unchanged; no migrations are applied or generated.
- Database writes stay gated by existing configuration; **installation does not activate mutation flags**. CMS publishing and saving are not operationally certified by this package.

## Next approvals and remaining parity work

True uploaded MP4/WebM video files, per-item custom icon definitions, and editable global logo need an additive migration plus audited RPC/API, strict MIME sniffing, size/format policy, private Storage policies, DTO/snapshot revision, media resolver and end-to-end signed-JWT tests. Those must be separately reviewed and explicitly approved before any local SQL writes. Cloud SQL, `.env`, Git, mutation flags and DB resets remain outside this delivery.

## Manual acceptance after Windows installer

1. Verify installer exact hashes, `npm run test`, ESLint, TypeScript and Next production build.
2. Existing teacher signs in and can view Website Admin. *With writes still OFF, do not enable them just to demo this card.*
3. For **already published** item URL matching a video example, open its public page; click the video card. Before click there must be no YouTube iframe request.
4. Confirm mobile card layouts, keyboard button focus, safe external link handling and reduced-motion behavior. Videos are not silently auto-played.
5. Record unsupported features and real write E2E as pending; do not report full Shifats Tales parity.
