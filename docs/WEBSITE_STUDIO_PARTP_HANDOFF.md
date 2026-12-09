# Musa Sir — Part P Website Admin Studio and Public Motion

## Evidence / baseline
User's Windows Part O v1.1 log: `563/563` Node tests, lint 0 errors (15 warnings), TypeScript and `next build` PASSED; 27 migration **source files** verified, not proof of applied migrations. Git HEAD metadata `02a33e805040` branch `feature/p00-foundation`, not independently verified Git clean-index. Source/revision hashes in the installer reflect that exact Part O code, not old Part L.

## Included
- Integrated **Website Admin Studio** behind existing `teacher` session with three views: Pages & sections, Media library, Global settings. All read from current protected API responses; no fake datasets.
- Create and edit page metadata, SEO; create or edit existing sections/items with visibility and revision-safe write; publish/archive with explicit confirmation.
- Edit global title, tagline, contact email/phone and footer; save and publish separately. Logo media editing is explicitly deferred because the current settings writer rejects non-null `logoMediaId`.
- Image upload remains an image-signature-verified private Storage operation; media can attach only to a drafted existing item through existing audited RPC.
- Local draft preview shows text and layout but **does not pretend to display unpublished private media** or publicly published content.
- Public hero gets CSS-based, reduced-motion-aware layered 3D depth. No WebGL or uploaded image necessary; public assets are still published CMS snapshots only.

## Security and limitations
- Existing `COACHING_ENABLE_MUTATION_APIS` remains **off by default**. A successful UI installation does **not** turn on writes; real mutation verification is a separate milestone. Keep `.env*` unchanged.
- Not full Shifat's Tales parity. The current typed CMS source DTO contains `heading`, `body`, `item.title`, `description`, `url` and image `mediaId`, **not an icon field or video object**. No icon/video editor is presented to avoid writing discarded or unsafe metadata.
- Reordering existing sections/items, SEO image, icon picker, reusable 3D-scene editor, drag and drop, per-page template field types require explicit backend transaction/API support and are not falsely shown as finished.
- Source tests are mocks/isolated Node tests; real HTTP login, RLS, Storage and browser flows still need operator verification.

## How to verify manually
1. Run guarded `RUN_MUSA_PARTP.ps1` from the root; check Node tests, lint, typecheck and build.
2. Sign in as local active Teacher at `http://localhost:3000/portal` using the configured Supabase environment. Select **Website CMS**.
3. Check `Pages & sections`, `Media library`, `Global settings` load or return a truthful permission/service error. Login/logout should not expose drafts to anonymous users.
4. In a local DB that passed authenticated write-security acceptance, create test page, add section/item, edit heading/description/visibility, attach image, verify published version unchanged until publish; then publish and confirm public page. Do not enable mutation API just to bypass rejection.
5. Confirm mobile navigation, keyboard focus, reduced-motion animations, empty/error/loading states.

## Cloudinary decision
Existing Supabase private Storage is already integrated with signed teacher uploading and public published media gating. **Cloudinary is not required** to implement editable CMS images today. It may be introduced in a later, approved public image/video delivery module only after defining account roles, unsigned-preset policy (disabled), signed uploads, resource ownership and transformation constraints. Do not place Cloudinary API secret in `NEXT_PUBLIC_*` or client code.

## Proposed follow-on delivery batches
| Batch | Surface | Operational acceptance |
|---|---|---|
| Q | Local Auth, 2-role user onboarding, mutation-gate security QA | real signed JWT, audited transactions, RLS, smoke tests; no blanket cloud changes |
| R | Teacher Admin Academics | batch→subjects→syllabus→routine→assignments→exams→marks→results |
| S | Teacher Admin finance, reports, office | fees/dues/payments/refunds/waivers/expenses/CSV/PDF parity |
| T | Student learning workspace | my batches, release-gated content, submission, feedback, results, notifications, billing, settings |
| U | Website CMS full section parity | typed home/about/courses/gallery/news/contact/footer, image/icon/video schema-backed editing |
| V | Public website + motion + mobile | premium responsive 3D-enhanced hero, rich pages, accessibility/performance |
| W | Stabilization | real E2E, deployment, cloud schema strategy, reference parity acceptance audit |

Batch count is a working delivery strategy, not a promised fixed completion timeline.
