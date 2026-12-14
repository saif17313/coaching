# Basic Math: premium redesign plan (2026-12-15)

Sources: the owner's reference video (`final_decor.mp4`, a 3-minute walkthrough of another business's website), the owner's brief `EduCentre_Premium_Redesign_Implementation_Reference.pdf`, and the live site.
Rule: structure, routes, data, CMS mapping, auth and every workflow stay the same. Only presentation changes, and every new effect can be switched off from the Website Admin.

## 1. What the reference video teaches (analysis)

| Moment in the video | What happens | How Basic Math uses it (not copied) |
|---|---|---|
| 0–2 s | A monogram outline draws itself in on an ivory page. The letters of the spaced wordmark appear one by one. | A new **"bm" monogram** (stem + bowl + arches, one ribbon stroke) draws itself, and **B A S I C  M A T H** spells in. |
| 2–4.5 s | The monogram fills with one material after another (wood, chevron). A counter runs 000→100 with material names. | The monogram fills with **mathematics textures**: graph paper, formulas, triangle tiling and a teal gradient. The counter follows the real page loading, and topic names show beneath it (editable in Admin). |
| 4.5–5.5 s | The monogram zooms through the screen and acts as a window into the hero. | **Zoom-through mask**: the monogram becomes a hole in the ivory cover and grows until the homepage is fully revealed. |
| Hero | Full-bleed photo, a floating card and panel wipes between slides. | The hero keeps its CMS content. Entrance and panel-wipe image reveals come from GSAP, and the 3D geometry sits behind the mentor photo. |
| Sections | Editorial serif headings with an *italic accent word*, large outline numerals 01/02/03, generous ivory space. | The CMS "highlighted text" is set as an italic serif accent. Card numbers become large outline numerals, and the headings use an editorial serif font (Admin can choose). |
| Interactions | Calm hover lift, soft shadows, dark pill buttons. | A 3–6° tilt on pointer devices only, magnetic buttons, and a scroll progress line. |

The brief's guidance (Bangladesh-first) is kept:
- The intro plays once per visit and can be skipped.
- The intro never plays for reduced-motion visitors, automated browsers or CMS previews.
- Scrolling stays native unless the owner switches on smooth scroll.
- Text is never split into letters, which would break Bangla.
- There is no WebGL on task screens, and 3D only loads on capable desktops after the first interaction.

## 2. Admin controls (Website Admin → Global → **Look & effects / চেহারা ও ইফেক্ট**)

All fields are stored in the existing `GLOBAL_FOOTER.appearance` JSON. The database schema is extended additively by migration `20261215120000_site_appearance_effects.sql`.

| Field | Options | Default |
|---|---|---|
| `introStyle` (opening animation) | `monogram` (new), `classic` (old preloader), `off` | `monogram` |
| `introWords` (words shown during opening) | up to 6 short words | Algebra · Geometry · Calculus · Statistics |
| `logoStyle` (header/footer mark) | `monogram`, `classic` (uploaded logo or old symbol) | `monogram` |
| `headingFont` | `editorial` (Cormorant Garamond), `classic` (Fraunces), `modern` (Manrope) | `editorial` |
| `effectLevel` (scroll effects) | `cinematic` (GSAP), `gentle` (previous reveal only) | `cinematic` |
| `hero3d` | `geometry` (new math solids), `atom` (previous), `off` | `geometry` |
| `smoothScroll` | on/off (Lenis) | off |
| `enableMotion` (existing master switch) | on/off | on |

The panel is written for a non-technical owner:
- Picture cards for each option.
- Bangla and English labels.
- A "what will change" line for each option.
- One **Save & publish** button with a confirmation, plus "Open website".

## 3. Work phases (each is verified before the next)

1. **Foundation:** install GSAP 3.15 (standard no-charge licence, all plugins free) and Lenis 1.3 (MIT). Add the appearance schema (client and DB) and a shared parser with defaults and tests.
2. **Brand:** `BrandMonogram` SVG (static, animated and outline variants) and the wordmark; the header and footer use it when `logoStyle=monogram`.
3. **Opening:** `BrandOpening`, which reuses the tested real-progress logic of the old preloader and adds the zoom-through SVG mask. The old preloader stays available as `classic`. The opening moves from the root layout to the public website, so the portal never shows it.
4. **Typography:** Cormorant Garamond, Fraunces and Manrope for Latin text; Hind Siliguri (body) and Noto Serif Bengali (headings) for Bangla. Bangla fonts load only when a page has Bangla text (unicode-range).
5. **Cinematic motion:** a GSAP + ScrollTrigger layer, loaded only on the public site after the page settles:
   - hero entrance;
   - image wipe reveals;
   - outline-numeral parallax;
   - soft panel scale-in;
   - scroll progress line;
   - optional Lenis smooth scroll.

   The layer is cleaned up on unmount and never runs with reduced motion.
6. **Hero 3D:** a `geometry` scene (icosahedron, torus knot, octahedron and orbit rings in teal, navy and gold) with a capped DPR. It pauses offscreen and mounts only on capable desktops after the first interaction; the static photo is always the fallback.
7. **Admin profile:** the profile page gets a cover band, a large ring-framed portrait with a camera button and role chips. The sidebar gets a profile card. All fields and the upload flow are unchanged.
8. **Website Admin ease of use:** the "Look & effects" studio, clearer section cards and help text. The menu structure is unchanged.
9. **Verify:**
   - unit tests, lint, typecheck and build;
   - local browser screenshots at 390px and 1440px;
   - the reduced-motion path;
   - the intro skip;
   - admin save and publish on the local database;
   - then migration push, commit and live check.

## 4. Performance and accessibility budget

- No loading gate beyond the opening, which releases the page within 6 s at most. The Skip button and Escape work immediately.
- GSAP (~70 KB gzip with ScrollTrigger) is loaded by a dynamic import on the public site only. three.js stays lazy.
- Only `transform`, `opacity` and `clip-path` are animated. Content is visible without JavaScript.
