# Opening promotional posters

Open **Website Admin → Promotional offers**. The shortcut is in the Website
Studio sidebar and the Global menu.

1. Select **Add poster**, upload an image or choose one from the media library.
2. Enter its title, image description and optional link/button text.
3. Choose when it starts and stops. Dates use Bangladesh time, regardless of the
   administrator's browser timezone. A blank start means immediately; a blank end
   means no expiry. Hide individual posters without deleting them.
4. Reorder posters with **Move up / Move down**. Up to 12 posters are supported.
5. Choose the opening delay, time between posters, transition style/duration and
   how often the popup appears. Available frequencies are every homepage opening,
   once per tab, or once per day in Bangladesh time. A newly published version has
   its own frequency record so visitors can see newly published offers.
6. **Preview posters** shows every draft design, including future, hidden and
   expired posters. Preview links cannot navigate away. **Save draft**, then
   **Publish offers** to update visitors. Saving alone never changes public content.

Images fit without cropping. Visitors can use arrows/dots, pause rotation, close
the dialog or press Escape. Rotation pauses on pointer hover, when a linked
button receives keyboard focus, and when the browser tab is hidden. Reduced-motion
preferences disable automatic rotation and animations. Focus and page scrolling
are restored when the popup closes.

To stop all offers, turn off **Show promotional offers on the homepage**, save and
publish. The feature is initially off with no published campaign; no test offer
was published to the real website.

## Implementation and verification

- Supabase stores separate draft/published configurations, revisions and audit
  records. Saves/publication use idempotency keys and revision checks.
- Only active teachers can edit/read drafts. Public endpoints return only active,
  published posters. Public media permissions follow the same schedules.
- Referenced images cannot be archived until removed from both draft and
  published configurations. Private student documents keep their existing rules.
- The homepage refreshes campaign data every 30 seconds, checks expiry every
  second, and does not request campaigns on portal or other pages.
- Applied migrations: `20261106144906_scheduled_promotional_posters.sql` and
  `20261106145755_promotion_settings_validation.sql`.
- 792 application tests pass. Database rollback checks verified publication,
  idempotency, draft/image privacy, archive protection and expiry. Browser fixture
  tests cover the admin workflow, timed rotation, dismissal, expiry and mobile fit.
- The real local API was checked against Supabase: admin reads succeed, anonymous
  draft reads fail, and the unpublished public campaign returns null.

Browser regression check:

```powershell
$env:EDUCENTRE_PLAYWRIGHT_MODULE = 'path/to/playwright-core/index.mjs'
node scripts/verify-promotions-browser.mjs
```

Application deployment is still required. The connected Vercel account does not
have the existing EduCentre project. Database support is already applied; deploy
the application changes with the account that owns `educentre-iota.vercel.app`.

## Image hosting

This feature uses the existing Supabase private media pipeline and needs no new
image hosting account. Cloudinary can be considered for public posters, course
covers and gallery images when automatic resizing, compression and format
selection are useful. Private student photos/documents should retain their
protected access rather than being moved into a public image delivery workflow.
