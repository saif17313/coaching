# Part Y — Shifat's Tales public information architecture, Musa Sir identity

## Reference (actual ZIP)
`Shifats-Tale.zip` `src/app/(public)/HomeClient.tsx` renders hero → trust stats → featured courses → why choose → teacher → top students → student success results → YouTube classes → testimonials → news & events → gallery. `src/components/layout/Navbar.tsx` has Home, About, Academic dropdown, Gallery, News & Events, Contact and dashboard. The implementation follows those **layout and section patterns**, with a distinct Musa Sir palette.

## Data
`publicPage` reads the reviewed anonymous published-snapshot RPC. Homepage additionally reads published `about`, `courses`, `results`, `reviews`, `news-events`, and `gallery` pages in parallel. Media can appear only with a verified `mediaId` and exact same-origin public media route. No private bucket paths or placeholder teacher identity copied from reference. Generic interface labels are static; course/result/review claims are published CMS content. If no published video item exists, show an empty state, not fictitious media.

## Teacher portal mode switch
A signed active teacher sees a topbar two-option switch. The same cookie and same `WebsiteAdminStudio` component are reused without separately authorizing a website-admin role. Students do not see the switch. Existing sidebar, finance, academic and student portal remain unchanged.

## Teacher → Students → Add Student
With existing global mutation gate enabled only for explicit testing, signed active teacher and CSRF origin can call `/api/v1/teacher/students/onboard` with exact `{fullName,email,initialPassword}`. This route validates input, signs the user up using the *publishable* API key and the public Auth signup endpoint; DB `auth_user_student_profile` trigger creates `student/pending`. Teacher JWT then invokes existing audited `coaching_update_student_profile` RPC for the full name; if this secondary step fails, API explicitly responds 202 partial success so the teacher can edit the student's name in the directory. Email confirmation, Teacher activation, and enrollment are distinct subsequent steps. New signup may be disabled by Supabase Auth policy; no bypass, service-role admin action or global flag activation is attempted. Strong temporary password must be transmitted privately to student and replaced via managed Auth recovery; no password is logged, stored in website tables or returned in API response.

## Outstanding acceptance checks
- Windows guarded local installer lint/typecheck/test/build.
- Real hosted Auth signup with an email belonging to a consenting test student; confirmation, profile name, activation, enrollment, and student login.
- Responsive browser screenshots versus reference (desktop/tablet/mobile).
- Media upload/attach/publish/public response for an approved image; CMS editor layout/content changes and republish.
- No automatic creation of fabricated testimonials, numeric success rates or real-person portraits.
