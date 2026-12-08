# Part Z — Shifat’s Tales Reference vs Musa Sir Dependency / Button Parity Audit

## Evidence and scope
- Reference: user-provided `Shifats-Tale.zip` (actual source), particularly `src/components/dashboard/teacher-sidebar.tsx`, `teacher-shell.tsx`, `dashboard-header.tsx`, `src/app/(public)/page.tsx`, `HomeClient.tsx`, `src/components/home/*`, `src/components/three/HeroScene.tsx` and `src/features/website-cms/actions/*`.
- Current baseline: installed Part Y verified in Windows log (650/650 tests, Next build PASS); the local source copy provided to this audit is `/mnt/data/musa_party_work`, used for exact Part Z file checksum baseline.
- Public live reference: `https://www.shifatstales.com/` reviewed on Oct 20, 2026. Online content may subsequently change.
- **Do not interpret navigation/menu parity as database schema / field / business-rule parity.** This package fixes sidebar navigation and shared editor destinations. It does not silently convert Shifat’s Tales direct Supabase writes into Musa Sir database writes.

## Authenticated teacher navigation dependency
| Reference | Actual data-flow | Musa Sir present state / Part Z |
|---|---|---|
| Teacher login | Supabase auth + protected teacher layout, `TeacherShell` client adminMode | Signed Auth JWT HttpOnly cookie; active `teacher` verified against DB, not user-supplied metadata |
| Teacher / Website Admin toggle | Header switches `adminMode` and `router.push`, `TeacherSidebar` changes `teacherNavItems` to `websiteAdminNavItems` | Part Y topbar toggle previously changed **only main pane**. Part Z now conditionally renders a distinct grouped left-side tree under the same Teacher session |
| CMS section button | Each menu child opens dedicated `/teacher/website/<page>/<section>` editor | Part Z routes child to existing authenticated CMS Studio, fetches page by slug, selects compatible section by kind, and exposes schema gaps; no fabricated editor/API |
| Teacher functionality | Overview → students/batches/enrollments → academic programs/syllabus/routine/exams/results → finances/materials/reports | Existing dedicated teachers screens/API/RPCs remain unchanged. No role escalation or student navigation leakage |

## Shifat’s Tales public and CMS dependencies, as implemented in the reference source
1. A public Next server page (`src/app/(public)/page.tsx`) calls `getPageSection(pageKey, sectionKey)` for each page area, using the public `vw_public_site_page_sections` view.
2. `getSectionItems(sectionKey)` reads `vw_public_site_section_items` and resolves approved asset IDs through `vw_public_media_assets`.
3. `src/features/website-cms/actions/content-actions.ts::updatePageSection()` checks `requireTeacher()`, resolves `site_pages` by `page_key`, inserts/updates `site_page_sections` by `section_key`, stores `content` as nested JSON plus status, and calls `revalidatePath("/", "layout")`. The reference uses direct Supabase table operations behind guards; this must **not** be copied into Musa Sir without reviewing grants and RLS.
4. `HomeClient.tsx` consumes 11 ordered components (Hero, Trust Stats, Courses, Why Choose, Teacher, Top Students, Results, YouTube, Testimonials, News, Gallery); the reference uses Framer Motion and React Three Fiber for hero animation, including a real teacher portrait and floating physics/chemistry/mathematics objects.
5. Featured homepage courses/results/gallery/reviews are **relations**: homepage content keeps `selectedCourseIds`, `selectedStudentIds`, `selectedAlbumIds`, `selectedTestimonialIds` and filters curated records while preserving selection order.
6. Course cards are a perspective carousel with active index, arrow keys, draggable/swipe motion, hover pause, autoplay and a details view; the Part Y site used a static grid.

## Musa Sir secured CMS dependency (authoritative implementation)
`Teacher account (active) → secured API route → signed JWT verification → restricted SECURITY DEFINER RPC → site_pages → site_page_sections (sort_order / kind / visibility) → site_section_items (sort_order / title / description / link_url / media_id) → draft revision → explicit publish → published JSON snapshot → anonymous public RPC → Next dynamic public page`.
- Media separately flows: signed Teacher upload → signature/type/size validation → private Storage bucket + `media_assets` metadata → attach to draft item → page publish → same-origin public media delivery only if authorized published metadata allows it.
- Section/item writes are guarded by optimistic `expectedRevision` + UUID idempotency receipts. The global mutation APIs are default OFF. Part Z does not touch Auth credentials, env, migrations, SQL, RLS or cloud data.
- Full reference key-based JSON functionality is **not equivalent** to the current kind-based generic schema. Important missing columns/fields cannot be invented by navigation shortcuts.

## Reference website left sidebar navigation register

`◐` = actual secured editor destination is available, but one-to-one dedicated reference field semantics are NOT verified/implemented. `full` means only the specific named navigation action is directly supported, not the entire section's original reference workflow.

| Website menu group | Section button | Opens current CMS page | Kind / entry point | Status |
|---|---|---|---|---|
| Website Overview | All published pages | home | content | Core editor routed |
| Home Page | Hero | home | hero | ◐ Field parity partial |
| Home Page | Hero Stats | home | cards | ◐ Field parity partial |
| Home Page | Offered Batches | home | courses | ◐ Field parity partial |
| Home Page | Why Learn Section | about | cards | ◐ Field parity partial |
| Home Page | Meet Teacher Section | about | rich-text | ◐ Field parity partial |
| Home Page | Celebrating Excellence | results | results | ◐ Field parity partial |
| Home Page | Student Success Stories | results | results | ◐ Field parity partial |
| Home Page | Concept Breakdown Theater | home | content | ◐ Field parity partial |
| Home Page | Testimonials | reviews | reviews | ◐ Field parity partial |
| Home Page | News & Events | news-events | news | ◐ Field parity partial |
| Home Page | Captured Moments | gallery | gallery | ◐ Field parity partial |
| About Page | About Hero | about | hero | ◐ Field parity partial |
| About Page | Summary Metrics Strip | about | cards | ◐ Field parity partial |
| About Page | Education Timeline | about | rich-text | ◐ Field parity partial |
| About Page | Research Experience | about | rich-text | ◐ Field parity partial |
| About Page | Research Publications | about | rich-text | ◐ Field parity partial |
| About Page | Industrial Training Banner | about | cards | ◐ Field parity partial |
| About Page | Projects Grid | projects | cards | ◐ Field parity partial |
| About Page | Technical Skills | about | cards | ◐ Field parity partial |
| About Page | Extra Curricular Activities | about | cards | ◐ Field parity partial |
| Courses Page | Hero Section | courses | hero | ◐ Field parity partial |
| Courses Page | Card System | courses | courses | ◐ Field parity partial |
| Gallery Page | Hero Section | gallery | hero | ◐ Field parity partial |
| Gallery Page | Photo Albums | gallery | gallery | ◐ Field parity partial |
| Results Page | Hero Section | results | hero | ◐ Field parity partial |
| Results Page | Student Cards | results | results | ◐ Field parity partial |
| Materials Page | Hero Section | materials | hero | ◐ Field parity partial |
| Materials Page | Categories | materials | materials | ◐ Field parity partial |
| Materials Page | Manage Materials | materials | materials | ◐ Field parity partial |
| Academic Calendar | Overview | academic-calendar | content | ◐ Field parity partial |
| Academic Calendar | Hero Banner | academic-calendar | hero | ◐ Field parity partial |
| Academic Calendar | Schedule Flyer | academic-calendar | academic-calendar | ◐ Field parity partial |
| Class Routine | Overview | class-routine | content | ◐ Field parity partial |
| Class Routine | Hero Banner | class-routine | hero | ◐ Field parity partial |
| Class Routine | Routine Flyer | class-routine | routine | ◐ Field parity partial |
| News & Events | Hero Banner | news-events | hero | ◐ Field parity partial |
| News & Events | Categories | news-events | news | ◐ Field parity partial |
| News & Events | Cards & Body | news-events | news | ◐ Field parity partial |
| Reviews Page | Hero Section | reviews | hero | ◐ Field parity partial |
| Reviews Page | Manage Reviews | reviews | reviews | ◐ Field parity partial |
| Contact Page | Hero Section | contact | hero | ◐ Field parity partial |
| Contact Page | Contact Info & Map | contact | contact | ◐ Field parity partial |
| Contact Page | FAQ Section | contact | faq | ◐ Field parity partial |
| Global | Global Settings | Global CMS tools | settings | Core editor routed |
| Global | Global Footer | Global CMS tools | settings | ◐ Field parity partial |
| Global | Media Library | Global CMS tools | media | Core editor routed |

**Total installed menu destinations:** 47 in **13 navigation groups**; the two Calendar/Routine overview shortcuts were included, plus an extra Media Library destination for the current verified-media CMS.

## Named outstanding business/data dependencies (do NOT certify yet)
| Reference section | Dedicated field/relationship in reference | Musa Sir current contract | Required next implementation |
|---|---|---|---|
| Home Hero | `tagline`, `headline`, `description`, `teacherName`, `teacherTitle`, `teacherSubtitle`, `teacherImage`, variable `features[]` | `heading`, `body`, `item title/url/media` | Reviewed typed Home Hero JSON fields, validated DTO, RPC, public snapshot, dedicated editor |
| Home Stats | Numeric stats and label configuration | Generic `cards` | Dedicated stat fields with claim verification & publishing controls |
| Featured Courses | `selectedCourseIds[]` joins course item catalog | Generic Home `courses` items | Real ordered featured selection by referenced published ID, FK/constraints, preview and public renderer |
| Why Learn | Repeatable icon/title/body methods | generic About cards, no icon schema | Typed icon allowlist and editor ordering |
| Meet Teacher | Portrait, biography, designation, teaching methods | Generic About rich text + media | Actual Teacher profile media/name fields; no fabricated identity photo |
| Achiever / Results | `selectedStudentIds[]` + published achievement data, score, college, category | Generic published results item | Separate public success-card schema, reviewed results/photo and publish approval |
| YouTube Theater | Curated video playlist, featured video, duration | Generic HTTPS YouTube item links and click-to-load | Explicit playlist/editor + reordering + staged preview |
| Testimonials | Published testimonials + featured `selectedTestimonialIds[]` and approval | Generic reviews items | Moderation/consent/approval and reference-specific testimonial entity/featured ordering |
| News & Events | Category, event date/time, venue, body, cover | generic news item | Date/category model and detail-page routes |
| Gallery Albums | Albums with child photos and featured album IDs | Generic gallery items + one verified media per item | Hierarchical album/photo data, thumbnail, navigation/detail page |
| About/Portfolio | Education/training/research/publications/ECA/skills/projects typed records | Multiple alias shortcuts point to generic rich-text/cards | Add separate typed schemas / discriminated section keys; do not reuse one record for unrelated fields |
| Contact/Map | Phone/address/geographic map/FAQ | Settings contact + generic `contact` / `faq` | Reviewed address/map DTO and embeds; no guessed location |
| Calendar / Routine | Image flyer + current records | Generic card/routine items | Media link and actual academic scheduling integration |
| Course card interaction | Framer Motion drag/auto 3D stacking + modal | Part Y static grid | Part Z adds CMS-backed cinematic carousel, keyboard/arrows/dots, details; no unapproved remote links |
| Hero 3D | R3F + Three.js floating atoms, molecule, Mobius, mathematics etc + real teacher portrait | Part Y CSS book scene | Part Z original generated artwork + animated orbit layer, reduced motion. **Not genuine WebGL/3D equivalence yet** |
| Teacher / Student operations | Separate protected role workspaces and task-specific CRUD | Major secured backend routes, Part Y Student Add unverified live | Full per-action browser + signed-user E2E for enrollment, finance, profile, media; no deceptive success claim |

## What Part Z changes (conservative source patch)
1. A distinct website admin left sidebar with collapsible reference groups and 47 navigable destinations under the Teacher role; Teacher and Student menu trees remain intact.
2. Clicking a website child selects the CMS page slug and nearest existing section; unimplemented dedicated reference fields show a visible limitation instead of silently creating misleading data.
3. Existing draft/optimistic revision/publish APIs remain unchanged; separate media/settings menu destinations remain their existing secured panels.
4. Homepage hero uses a newly generated original academic artwork as a **local fallback only**. A published CMS media ID takes precedence; no Shifat Sir portrait is copied or impersonated.
5. Published Course section items render in a perspective carousel with arrows, dots, keyboard support and a detail overlay rather than a flat grid.

## Verification protocol (Windows)
- `RUN_MUSA_PARTZ.ps1` dry-run pin-check; `-Apply` backs up, installs, runs `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, and rolls back on failure.
- Browser: Teacher login → toggle Website Admin → left menu changes → select Home Hero → edit safe text → Save Draft → public unchanged → Publish → new public website text; repeat Courses and gallery with approved media.
- Student portal login must never reveal Website Admin. No login prompts during Teacher ↔ Website Admin switching.
- Check reference-like responsive course carousel at 375px/768px/1440px, next/previous/dots/keyboard, reduced-motion preference.
- **No hosted DB writes performed by Part Z installer.** Live E2E not certified until Windows browser + teacher-signed API validation.
