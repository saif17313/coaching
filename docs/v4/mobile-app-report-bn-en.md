# মোবাইল অ্যাপ-লুক রিপোর্ট · Phone app layout report (9 December 2026)

Scope: Teacher/Admin portal, Student portal and Website Admin on phones (up to 900px wide).
The desktop layout is unchanged. No backend rule, permission, finance rule or record was changed.

## ১. কী বদলেছে (বাংলা)

**উপরের বার (সব পেজে)**
- হোম পেজে লোগো আর "EduCentre" দেখায়, ভেতরের পেজে ফেরার তীর (‹) আর পেজের নাম দেখায়।
- ডান পাশে ঘণ্টা আর নিজের ছবি থাকে।
  - শিক্ষকের ঘণ্টা Alerts খোলে, শিক্ষার্থীর ঘণ্টা Notifications খোলে।
  - ছবিতে চাপ দিলে শিক্ষকের Settings আর শিক্ষার্থীর Profile খোলে।
- ☰ চাপলে ডেস্কটপের একই সাইডবার (একই ব্যাকগ্রাউন্ড ছবি) ড্রয়ার হয়ে খোলে।
- ড্রয়ার এখন উপরের বার আর নিচের বারের উপরে পুরোটা দেখায়।
- Website Admin-এ কোনো পেজ বেছে নিলে ড্রয়ার নিজে বন্ধ হয়।

**নিচের বার**
- শিক্ষক: Overview · Students · Batches · Exams · More।
- শিক্ষার্থী: Home · Study · Routine · Results · More।
- বাকি সব পেজ More আর ড্রয়ারে আছে।

**Admin dashboard (Overview)**
- সাজানোর ক্রম: ছোট শিরোনাম → আজকের তারিখ ও বাকি উপস্থিতি → ৮টি দ্রুত কাজ → ২×২ পরিসংখ্যান কার্ড → Live analytics → ক্লাস → সাম্প্রতিক কাজ → নোটিশ।
- Admissions & collections, 12-month trend আর Income & expense — এই তিনটি ভারী রিপোর্ট ফোনে ভাঁজ করা থাকে। খুললে তবেই ডেটা লোড হয়।
- ফোনে লুকানো হয়েছে ডুপ্লিকেট "Quick actions" কার্ড, ট্যাব-সারি আর "Empower students" ব্যানার। সব কাজ আগের মতোই অন্য জায়গা থেকে পাওয়া যায়।

**দ্রুত কাজ বদলানো (ডেটাবেসে সংরক্ষিত)**
- More চাপলে আরও কাজ দেখায়: Alerts, Notice, ID cards, Payment history।
- "Customize dashboard" থেকে করা যায়:
  - কোন ৭টি শর্টকাট দেখাবে আর কোন ক্রমে (↑ ↓)।
  - Overview-এর কোন অংশ লুকানো থাকবে।
- এটা সব স্টাফ অ্যাকাউন্টে একই থাকে।

**অন্যান্য পেজ**
- Subjects…Results আর Income…Expenses ট্যাব আগে ৩ সারির গ্রিড ছিল, এখন এক সারির সোয়াইপ-চিপ।
- বড় serif শিরোনাম বাদ দিয়ে সব জায়গায় একই Inter ফন্ট।
- উপরের বার পেজের নাম দেখায়, তাই ভেতরের দ্বিতীয় শিরোনাম ফোনে লুকানো।
- Students ডিরেক্টরি আর Audit log-এর চওড়া টেবিল ফোনে কার্ড হয়ে দেখায়।
- পরিসংখ্যান কার্ড অর্ধেক-কাটা সোয়াইপের বদলে ২ কলামে।
- ব্যাচ বা মাস বাছাই একটি ছোট কার্ডে।
- ব্যাচ-ভিত্তিক পেজ খুললে প্রথম ব্যাচ নিজে থেকে বেছে নেয়, ফাঁকা "Select a batch" পেজ আর আসে না।
- Collect fees-এর বড় কালো ক্যামেরা বাক্সের বদলে একটি ছোট "Scan ID card QR" বোতাম। স্ক্যান শুরু হলে আগের মতো বড় প্রিভিউ দেখায়।
- খালি অবস্থা, পেজ নম্বর আর ফুটার ছোট করা হয়েছে।

## 2. What changed (English)

**Shell**
- The phone app bar has:
  - brand on the home page;
  - back arrow and page title on inner pages;
  - Alerts/Notifications bell and an account avatar.
- The drawer is the desktop sidebar with the same `/portal/sidebar-background.png`. It now covers the bars, and closes after a Website Admin pick.
- The Teacher bottom nav is now Overview, Students, Batches, Exams and More, as in the reference.

**Overview**
- New order: compact "Admin dashboard" title, then Today (date, pending attendance, 7 shortcuts + More), then the 2×2 KPI grid, then analytics, classes, activity and notices.
- Three heavy finance reports fold on phones and load only when opened.
- Hidden on phones: the duplicate shortcut card, the tab row and the promotional banner.

**Configurable from the dashboard**
- Customize dashboard (More → Customize dashboard) stores two things in `coaching_settings` (key `dashboard`):
  - shortcut order and visibility (seven shown, the rest under More);
  - which Overview sections are hidden.
- It reuses the existing validation, revision check, idempotency receipt and audit log. Students cannot read or change it.

**All pages**
- One type family.
- Chip rows instead of three-row step grids.
- Duplicate page headings hidden.
- Card rows instead of wide tables (Student directory, audit log and generic record lists).
- Two-column stat cards.
- A compact batch/month picker.
- Batch pages default to the first batch.
- Compact empty, pager and camera-idle states.
- 16px inputs (no iOS zoom), 44px touch targets and safe-area padding.
- Motion respects reduced motion.

**Website Admin**: verified on a phone. I opened About from the drawer, added a section (autosaved as revision 2) and published it. The public `/site/about` showed the new heading. This ran on the local test database.

## 3. Where relocated items live

| Item | Before | Now on phones |
|---|---|---|
| Alerts, Notice | Today grid | Today → More (or bell for Alerts) |
| ID cards, Payment history | Sidebar only | Today → More, drawer, More sheet |
| Attendance, Collect fees | Bottom nav | Today shortcuts (1st and 5th), drawer, More sheet |
| Quick actions card (admission, batches, assignments, exams) | Overview | Today shortcuts, bottom nav, drawer |
| "Empower students" banner | Overview | Desktop only |
| Dashboard tab row | Overview | Bottom nav + More sheet |
| Admissions & collections, 12-month trend, Income & expense | Open sections | Fold-outs on phones (open on desktop) |
| Practice "Sample workspace" | Selector | Retired by the 9 December student-access release (endpoints return 410). Only registered records exist, so no selector is shown. |

## 4. Verification

**Pages and layout**
- 46 portal pages (27 Teacher, 19 Student) plus Website Admin sections were opened at 320, 390 and 430px.
- No element is wider than the screen, the bottom bar is always visible, and there are no page errors.

**Phone click-through: 17/17 checks passed**
- 8 tiles.
- More sheet.
- Customize: reorder, add, hide a section, save, reload persists, reset.
- Fold loads.
- Bottom nav to Exams opens with a batch chosen.
- Back, bell, avatar.
- Drawer open and navigate.
- Website Admin drawer.

**Desktop and tests**
- Desktop 1440px: same layout. The Today row shows 8 tiles, and More opens a centred dialog.
- Tests: 849/849 unit, 8/8 database scenarios (new: `v4-dashboard-preferences.db.mjs`), lint 0 errors, production build OK.

**Screenshots**: `docs/v4/screenshots/35-…46-` (before | after pairs and new sheets).

## 5. Limits and what needs the owner

- **Saving shortcut order on the live site needs migration `20261209120000_v4_dashboard_preferences.sql`.** It is not applied to the live database yet and needs your approval. Until then:
  - the live dashboard shows the default shortcuts;
  - "Customize dashboard" shows a short note instead of the editor;
  - nothing breaks.
- Shortcut preferences are one setting for all staff accounts, because all staff share the `teacher` role today. Per-person preferences would need the role matrix (Owner/Cashier/Receptionist), which is still on the plan.
- No attendance trend chart or KPI trend arrows were added. The reference mock-up shows them, but the data for honest trends is not collected yet, so none were invented.
- Lighthouse/PageSpeed was not re-run in this pass. Only CSS and small components changed, no new libraries, and the heavy reports now load later on phones.
