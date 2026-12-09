# EduCentre V4 — মালিকের গাইড (Owner guide) · বাংলা + English

> সব স্ক্রিনশট কাল্পনিক পরীক্ষামূলক তথ্য দিয়ে তোলা (Test students: রহিম, Karim, Nusrat)। কোনো আসল শিক্ষার্থীর তথ্য নেই।
> All screenshots use fictional local test data only.

**অবস্থা (Status, 8 Dec 2026):** নিচের ফিচারগুলো কোডে তৈরি ও পরীক্ষিত, কিন্তু **এখনো লাইভ ওয়েবসাইটে deploy করা হয়নি**। Deploy করার আগে `docs/v4/release-checklist.md` দেখুন। দুটি ডাটাবেস migration (পেজ হেডার ছবি, অভিভাবক লিংক/অ্যালার্ট) চালাতে আপনার অনুমতি লাগবে।

---

## ১. কী বদলেছে / কোথায় পাবেন / কীভাবে ব্যবহার করবেন (What changed · Where · How)

| নতুন কী (What) | কোথায় পাবেন (Where — phone / desktop) | কীভাবে (How, short) |
|---|---|---|
| মোবাইলে নতুন নেভিগেশন (Bottom navigation) | ফোনে স্ক্রিনের নিচে: আজ · Attendance · Students · Payments · More | যে কোনো পেজ: **More** চাপুন → খুঁজুন বা তালিকা থেকে বেছে নিন |
| আজকের প্যানেল (Today panel) | Teacher → Overview (প্রথম পেজ) | আজকের ক্লাস, কোনটায় উপস্থিতি বাকি, দ্রুত বোতাম |
| উপস্থিতি (Attendance: one-tap + QR) | Academics → **Attendance** | ক্লাস বাছুন → Roster-এ P/L/A/E চাপুন, অথবা Scan দিয়ে ID কার্ড স্ক্যান |
| Student ID কার্ড ও QR | Management → **ID cards & QR**; Student: More → **My ID card** | Print card / Download PNG; হারালে "Reissue new QR" |
| MCQ প্রশ্ন ব্যাংক (Question bank) | Academics → **Question bank & papers** | ＋ Add manually অথবা 📷 Scan & Import |
| ছবি থেকে প্রশ্ন (Smart Scan & Import, OCR) | Question bank → **Scan & Import** | ছবি তুলুন → ঠিক করুন → সঠিক উত্তর নিজে বাছুন → Import |
| প্রশ্নপত্রের সেট (Random sets + PDF) | Question bank → **Make sets** → **Saved papers** | কত প্রশ্ন, কত সেট দিন → PDF ডাউনলোড/প্রিন্ট |
| উত্তরমালা QR (Answer key by QR) | Question bank → **Answer key & grading** | পেপারের QR স্ক্যান বা ১০ অক্ষরের সেট কোড লিখুন |
| হাতে নম্বর দেওয়া সহায়ক (Manual grading) | Answer key → **Grade a paper by hand** | ছাত্রের দাগানো উত্তর বসান → নম্বর Exam marks-এ ড্রাফট হিসেবে যায় |
| অভিভাবক লিংক (Guardian link) | ID cards → শিক্ষার্থী বাছুন → **Share progress with a guardian** | কী দেখাবে ও কতদিন বাছুন → WhatsApp-এ পাঠান |
| অ্যালার্ট ও বিরতি (Alerts & pause) | Management → **Alerts & follow-up** (ফোনে More থেকে) | অনুপস্থিতি/কম উপস্থিতি/বকেয়া → WhatsApp বা Pause |
| ফিচার সেটিংস (Feature settings) | Settings → **Feature settings** | উপস্থিতি, ID কার্ড, প্রশ্ন ব্যাংক, OCR, পেপারের নিয়ম |
| পেজ হেডারের ছবি (Page header background) | Website Admin → পেজের Hero section | ডেস্কটপ/মোবাইল ছবি, ফোকাস, ওভারলে → Preview → Publish |
| রসিদে বাংলা ঠিক (Receipt Bengali fix) | আগের মতোই Payment → Receipt | যুক্তাক্ষর এখন সঠিক ছাপা হয় |

![Today](screenshots/01-teacher-today-mobile.webp) ![More](screenshots/02-more-sheet-search.webp)

---

## ২. উপস্থিতি (Attendance) — দুই পদ্ধতি, একই রেকর্ড

**মূল নিয়ম:** উপস্থিতি সবসময় একটি নির্দিষ্ট **dated class (তারিখসহ ক্লাস)**-এর জন্য নেওয়া হয়। ক্লাস না থাকলে আগে Routine → Dated classes → "Fill month from weekly routine" চাপুন।

### ২.১ One-tap roster (তালিকা থেকে)
1. **Attendance** খুলুন → আজকের ক্লাসের পাশে **Roster** চাপুন।
2. সবাই এসেছে? **Mark all unmarked present** চাপুন, তারপর যে আসেনি তার পাশে **A** (Absent), দেরিতে এলে **L**, ছুটিতে থাকলে **E**।
3. নিচের **Save** চাপুন। শেষে **Finalize class** → বাকি অচিহ্নিতদের "Absent" করবেন নাকি "Unmarked" রাখবেন বেছে নিন।
4. Finalize-এর পরে কিছু বদলাতে হলে কারণ (Correction reason) লিখতে হবে — অডিটে থাকে।

![Day](screenshots/03-attendance-day.webp) ![Roster](screenshots/04-attendance-roster.webp)

### ২.২ QR স্ক্যান (Student ID card)
1. **Quick scan** (আজকের পেজে) বা ক্লাসের **Scan** চাপুন → **Start camera** → কার্ডের QR ধরুন।
2. শিক্ষার্থীর একসাথে দুটি ক্লাস থাকলে (যেমন Physics A ও Math B) অ্যাপ **জিজ্ঞেস করবে কোন ক্লাস** — নিজে থেকে দুটোতে উপস্থিতি দেয় না।
3. একবার ক্লাস বেছে নিলে বাকি ছাত্রদের একটানা স্ক্যান করা যায়। একই কার্ড দুবার স্ক্যান করলে কিছু বদলায় না।
4. ক্লাস শুরুর পর ১০ মিনিট (Settings-এ বদলানো যায়) পার হলে স্বয়ংক্রিয়ভাবে **Late**।
5. ক্যামেরা না চললে কার্ডের লিংক পেস্ট করুন, অথবা Roster ব্যবহার করুন।

![Choose class](screenshots/05-quick-scan-choose-class.webp)

**ছুটি (Leave):** নির্দিষ্ট তারিখে ছুটি থাকলে Finalize করার সময় সেই শিক্ষার্থী "Excused" হয়। **বাতিল ক্লাস** অনুপস্থিতি হিসেবে গণনা হয় না।
**হার (Rate) কীভাবে:** (Present + Late) ÷ (Present + Late + Absent)। Excused গণনায় নেবেন কিনা Settings-এ ঠিক করা যায়।

---

## ৩. Student ID কার্ড ও QR যাচাই

- **Management → ID cards & QR** → শিক্ষার্থী খুঁজুন → **Print card** (A4-এ কার্ড সাইজ) বা **Download PNG**। একসাথে সবার: **Print A4 sheet**।
- কার্ডের QR-এ শুধু একটি গোপন লিংক থাকে (`/verify/student/...`)। স্ক্যান করলে **শুধু নাম, Student ID-এর শেষ ৪ সংখ্যা (বাকিটা লুকানো), ক্লাস ও বৈধতা** দেখায় — ফোন, ঠিকানা, বেতন, নম্বর কখনো না।
- কার্ড হারালে: **Lost card? → Reissue new QR** (কারণ লিখুন)। পুরোনো কার্ড আর কাজ করবে না।
- Settings → Feature settings → Student ID card-এ: নাম পুরো/শুধু প্রথম অংশ/আদ্যক্ষর, ক্লাস দেখাবে কিনা, কার্ডের শিরোনাম, পাবলিক যাচাই চালু/বন্ধ।

![ID card](screenshots/06-student-id-card.webp) ![Verify](screenshots/07-public-id-verification.webp)

---

## ৪. MCQ প্রশ্ন ব্যাংক (Question bank)

### ৪.১ হাতে প্রশ্ন লেখা (Add manually)
1. **Question bank & papers** → উপরে Batch ও Subject বাছুন → **＋ Add manually**।
2. Chapter (অধ্যায়), Difficulty, Marks দিন।
3. প্রশ্ন লিখুন। **Bold/Italic/Highlight/x²/x₂** বোতাম আছে।
4. **∑ Math** চাপুন → ভগ্নাংশ (a/b), বর্গমূল (√), ঘাত (x²), Σ, ∫, π, ≤ ইত্যাদি বোতাম → a, b বদলে নিজের মান দিন → **Insert**। LaTeX শিখতে হবে না।
5. চারটি অপশন (ক, খ, গ, ঘ) লিখুন। **সঠিক উত্তরের পাশের বৃত্তে ✓ চাপুন**।
6. "all of the above" ধরনের প্রশ্ন হলে **Keep options in this order** চালু করুন (সেটে অপশন এলোমেলো হবে না)।
7. **Student paper preview** দেখে **Save & make active**। পরেরটা: **Save & add another**।

![Editor](screenshots/08-mcq-editor-preview.webp)

> প্রশ্নটি তখনই সেটে ব্যবহারযোগ্য যখন: চারটি ভিন্ন অপশন + আপনি নিজে সঠিক উত্তর বেছেছেন + Active। নইলে "Needs fixing" দেখায়।

### ৪.২ ছবি থেকে প্রশ্ন (Smart Scan & Import)
1. **Scan & Import** → অধ্যায় ও ভাষা (বাংলা + English) বাছুন।
2. **📷 Take photo** (ফোনের ক্যামেরা) বা **Choose from gallery**। পাতা সমান করে, ভালো আলোয়, ছায়া ছাড়া ছবি তুলুন।
3. অ্যাপ নিজে ছবি সোজা করে (Straighten) দেয়; দরকার হলে ঘোরান, উজ্জ্বলতা/কনট্রাস্ট বদলান, শুধু প্রশ্নের অংশ টেনে নির্বাচন করুন। দুই কলামের পাতায় "Two columns" বাছুন।
4. **Read photos** চাপুন। প্রথমবার প্রায় ৬ MB মডেল নামে (পরে মোবাইলে জমা থাকে)। পড়া হয় **আপনার ফোনেই** — ছবি কোথাও পাঠানো হয় না।
5. প্রতিটি কার্ডে ছবির অংশ পাশে দেখায়। ভুল ঠিক করুন, সূত্র ∑ Math দিয়ে ঠিক করুন, চিত্র লাগলে **Crop diagram from photo**।
6. **সঠিক উত্তর অ্যাপ কখনো অনুমান করে না।** ছাপা উত্তরমালা থাকলে শুধু পরামর্শ দেখায় → **Confirm** চাপলে বসে।
7. **Review & import** → প্রশ্নগুলো **Draft** হিসেবে জমা হয়। উত্তর নিশ্চিত না হলে সেটে যাবে না।
8. ছবি না থাকলে **Paste text** দিয়ে লেখা পেস্ট করেও একইভাবে আনা যায়।

![Review](screenshots/09-scan-import-review.webp) ![OCR desktop](screenshots/10-ocr-review-desktop.webp)

**কতটা নির্ভুল (Measured accuracy):** পরীক্ষায় ফোনে তোলা ধরনের ছবিতে ১২টির মধ্যে ১২টি প্রশ্ন ধরেছে; প্রশ্নের লেখা ৮৩–৯২% হুবহু, অপশন ৭৪–৮১% হুবহু। তাই **প্রতিটি কার্ড মিলিয়ে দেখা জরুরি** (যেমন "চট্টগ্রাম" কখনো "উট্টগ্রাম" পড়ে)। ঝাপসা/বাঁকা/কম রেজোলিউশনের ছবিতে ভুল বাড়ে।

---

## ৫. প্রশ্নপত্রের সেট, PDF ও উত্তরমালা QR

1. **Make sets** → কোন অধ্যায় থেকে কতটি (চাইলে অধ্যায়ভিত্তিক নির্দিষ্ট সংখ্যা) → প্রতি সেটে প্রশ্ন সংখ্যা → কয়টি সেট (A, B, C … Z, AA…)।
2. "Same questions, different order" (ন্যায্য) অথবা "Different questions per set"। চাইলে অপশনও এলোমেলো।
3. তারিখ, সময়, পূর্ণমান দিন → **Create sets**।
4. **Saved papers** → পেপার খুলুন → **Download question papers (PDF)** / **Open to print** / **Answer keys (PDF)** (আলাদা ফাইল)। একটি সেট আলাদাভাবেও।
5. প্রতিটি সেটে **QR + ১০ অক্ষরের কোড** ছাপা থাকে। প্রতিটি অপশনের পাশে **খালি বৃত্ত** — ছাত্র কালো কলমে ভরাট করবে।
6. একবার তৈরি সেট **কখনো বদলায় না** — পরে প্রশ্ন এডিট করলেও পুরোনো প্রিন্ট ও উত্তরমালা একই থাকে।
7. **Answer key & grading** → পেপারের QR স্ক্যান বা কোড লিখুন → ঠিক ওই সেটের উত্তর (এলোমেলো ক্রমসহ)। শিক্ষার্থী বা বাইরের কেউ QR স্ক্যান করলে **উত্তর দেখে না** — শুধু "Issued question set"।
8. প্রশ্ন ফাঁস হলে: সেটের পাশে **Withdraw**।

![Make sets](screenshots/11-make-sets.webp) ![Paper PDF](screenshots/13-question-paper-pdf.webp) ![Key PDF](screenshots/14-answer-key-pdf.webp) ![Key by code](screenshots/15-answer-key-by-code.webp)

**হাতে নম্বর দেওয়া (Manual grading, optional):** উত্তরমালা খুলে **Grade a paper by hand** → পরীক্ষা ও শিক্ষার্থী বাছুন → প্রতিটি প্রশ্নে ছাত্র কোনটি দাগিয়েছে চাপুন → স্কোর দেখায় (Negative marking Settings-এ, ডিফল্ট বন্ধ) → **Send to marks** = Exam-এর marks-এ **ড্রাফট** হিসেবে যায়; ফল প্রকাশ আগের মতোই Results থেকে। অনুপস্থিত ছাত্রকে এখানে নয়, Exam sheet-এ Absent দিন। (অ্যাপ OMR/ছবি থেকে উত্তর পড়ে না।)

---

## ৬. অভিভাবক লিংক (Guardian read-only link)

1. **ID cards & QR** → শিক্ষার্থী খুঁজুন (বা More → নাম/ID লিখে) → নিচে **Share progress with a guardian**।
2. কী দেখাবে টিক দিন: Attendance, Published results, Next 7 days routine, Fees (ডিফল্ট বন্ধ)।
3. মেয়াদ: ১/৩/৭/৩০ দিন → **Create link** → **Share on WhatsApp** বা Copy।
4. অভিভাবক কোনো লগইন ছাড়া শুধু দেখতে পারেন; কিছু বদলাতে পারেন না। কতবার খোলা হয়েছে দেখা যায়।
5. ⚠️ লিংক যার হাতে যাবে সে-ই দেখতে পারবে — তাই সরাসরি অভিভাবককে পাঠান, ছোট মেয়াদ রাখুন। দরকার হলে **Turn off**।

![Guardian panel](screenshots/18-guardian-link-panel.webp) ![Guardian view](screenshots/19-guardian-view.webp)

---

## ৭. অ্যালার্ট ও বিরতি (Alerts & pause)

- **Alerts & follow-up** খুললে তখনই হিসাব হয়: পরপর ২ ক্লাসে অনুপস্থিত · উপস্থিতি ৭৫%-এর কম · আগের মাসের বেতন বাকি।
- **WhatsApp** বোতাম অভিভাবকের নম্বরে বাংলা+ইংরেজি বার্তা তৈরি করে খোলে — **আপনি নিজে Send চাপেন** (স্বয়ংক্রিয় নয়, "delivered" দাবি করে না)।
- অসুস্থতা ইত্যাদিতে **Pause**: সব অ্যালার্ট বা একটি ধরন, শুরুর তারিখ, শেষের তারিখ (খালি রাখলে বন্ধ না করা পর্যন্ত), কারণ। উপস্থিতি/বেতনের রেকর্ড স্বাভাবিকভাবে চলতে থাকে। মেয়াদ শেষে অ্যালার্ট নিজে ফিরে আসে, জমে থাকা বার্তা একসাথে আসে না। **Resume now** দিয়ে আগেই চালু করা যায়।

![Alerts](screenshots/17-alerts.webp)

> **SMS:** এই সংস্করণে কোনো SMS পাঠানো হয় না (ডিফল্ট বন্ধ, কোনো পেইড সার্ভিস যুক্ত নেই)। পরে চাইলে প্রোভাইডার বাছাই ও আপনার অনুমতির পর যুক্ত করা যাবে।

---

## ৮. ফিচার সেটিংস (Feature settings — database-driven)

**Settings → Feature settings**। প্রতিটি গ্রুপ খুলে বদলান → **Save**। ডেপ্লয় ছাড়াই সাথে সাথে কার্যকর।

| গ্রুপ | কী বদলানো যায় | ডিফল্ট |
|---|---|---|
| Attendance | চালু/বন্ধ, Roster, QR, Late-এর সময় (মিনিট), স্ক্যান খোলা/বন্ধের সময়, একটিমাত্র ক্লাস হলে স্বয়ংক্রিয় বাছাই, Excused হারে গণ্য, শব্দ/ভাইব্রেশন | সব চালু, Late ১০ মিনিট |
| Student ID | পাবলিক যাচাই, ক্লাস দেখানো, নাম দেখানোর ধরন, কার্ডের শিরোনাম, বৈধতার নোট | চালু, পুরো নাম |
| Question bank | চালু/বন্ধ, অপশনের লেবেল (ক খ গ ঘ / A B C D), অপশনে ছবি, ছবির সর্বোচ্চ আকার | ক খ গ ঘ, ৬০০ KB |
| Smart Scan | চালু/বন্ধ, ভাষা, সর্বোচ্চ ছবি/আকার/রেজোলিউশন, কম-আস্থার সীমা, উৎস ছবি রাখা | বাংলা+English, ১০টি ছবি, উৎস ছবি রাখা হয় না |
| Papers | হেডারের নাম, নির্দেশনা, সেট লেবেল, ফন্ট সাইজ, বৃত্তের আকার, মার্জিন, নাম/রোলের ঘর, প্রতি পাতায় QR, হাতে গ্রেডিং, Negative marking | ১১pt, ৪mm বৃত্ত, negative ০% |

নিরাপত্তার নিয়ম (লগইন, নিজের ব্যাচ, এক ক্লাসে একটি রেকর্ড, উত্তরমালা গোপন) সেটিংস দিয়ে বন্ধ করা যায় না।

![Settings](screenshots/16-feature-settings.webp)

---

## ৯. ওয়েবসাইট: পেজ হেডারের ছবি (Page header background)

1. **Website Admin** → পেজ বাছুন (About, Courses, Gallery, Results, Materials, Calendar, Routine, News, Reviews, Contact) → **Hero** সেকশন।
2. **Header background image (desktop)** — Media Library থেকে ছবি; মোবাইলের জন্য আলাদা ছবি চাইলে **(mobile)**।
3. **Focal point** (ছবির কোন অংশ মাঝে থাকবে), **Overlay strength** (লেখা পড়ার মতো গাঢ়ত্ব), রং, বাম/মাঝে লেখা, **Photo credit**।
4. **Preview** দেখে **Publish**। ছবি না দিলে আগের মতো রঙিন হেডার থাকে।
5. ⚠️ শুধু নিজের তোলা বা ব্যবহারের অনুমতি আছে এমন ছবি দিন; শিশুদের চেহারা দেখা যায় এমন ছবিতে অভিভাবকের অনুমতি নিন।

![Header mobile](screenshots/22-page-header-background-mobile.webp)

---

## ৯ক. বেতন আদায়, পেমেন্ট যাচাই ও দিনের ক্যাশ হিসাব (Collect fees · Verify payments · Daily cash close)

> এগুলোর জন্য migration `20261208160000` hosted ডাটাবেসে চালানো দরকার (আপনার অনুমতি সাপেক্ষে)। আগের Student dues / Payment history আগের মতোই আছে; নতুন স্ক্রিন একই হিসাবের খাতা (ledger) ব্যবহার করে, আলাদা খাতা নয়।

### Collect fees (ফোনে নিচে **Collect**; ডেস্কটপে Operations → Collect fees)
1. নাম, Student number বা ফোন নম্বর লিখে শিক্ষার্থী খুঁজুন — অথবা **Scan ID card QR**।
2. বাকি সব ফি দেখা যায় (সব ব্যাচ মিলিয়ে, পুরোনোটা আগে): **Overdue / Partly paid / Unpaid**।
3. **Amount received**-এ প্রাপ্ত টাকা লিখে **Fill oldest first** চাপুন — পুরোনো ফি আগে পরিশোধ হয়; প্রতিটি ঘরে টাকা বদলানো যায়। মোট টাকা আর প্রাপ্ত টাকা না মিললে পোস্ট করা যায় না। কোনো ফি-তে বাকির বেশি নেওয়া যায় না (অগ্রিম এখানে রাখা হয় না)।
4. পদ্ধতি বাছুন: **Cash / bKash-Nagad / Bank**। bKash/Nagad/Bank হলে Transaction ID বাধ্যতামূলক; একই ID আগে ব্যবহার হয়ে থাকলে সিস্টেম আটকে দেয়।
5. **Review** → মিলিয়ে দেখে **Post**। নগদ হলে টাকা হাতে পাওয়ার পরই পোস্ট করুন। দুবার চাপলেও একবারই জমা হয়।
6. প্রতিটি ফি-র আলাদা রসিদ নম্বর তৈরি হয়; **Receipt PDF** থেকে প্রিন্ট/শেয়ার করুন।
7. কোনো ফি-তে শিক্ষার্থী আগেই "টাকা দিয়েছি" জানিয়ে থাকলে হলুদ সতর্কবার্তা দেখায় — আগে Payment verification দেখুন।

![Collect fees](screenshots/26-collect-fees-dues-mobile.webp) ![Receipts](screenshots/27-collect-fees-receipts-mobile.webp)

### Payment verification (Operations → Payment verification)
শিক্ষার্থীরা পোর্টাল থেকে যে পেমেন্ট জানায় সব এক তালিকায়: **Waiting / Approved / Rejected**, নাম বা Transaction ID দিয়ে খোঁজা ও পদ্ধতি অনুযায়ী ফিল্টার।
- প্রতিটিতে ফি, এখনো বাকি, একই ফি-তে অন্য রিপোর্ট দেখা যায়।
- লাল সতর্কতা: Transaction ID আগেই খাতায় আছে (সম্ভবত ডুপ্লিকেট), অন্য রিপোর্টে একই ID, বা বাকির চেয়ে বেশি টাকা (Approve বন্ধ থাকে)।
- **Approve** = খাতায় পেমেন্ট জমা; **Reject** = কারণ লিখতে হয় (শিক্ষার্থী কারণ দেখে)।
- ⚠️ bKash/Nagad স্বয়ংক্রিয়ভাবে যাচাই হয় না — নিজের স্টেটমেন্টে ID খুঁজে পেলে তবেই Approve করুন।

![Payment verification](screenshots/28-payment-verification-mobile.webp)

### Daily cash close (Operations → Daily cash close)
1. দিন বাছুন (আজ বা আগের দিন; ভবিষ্যৎ নয়)। হিসাব হয় এন্ট্রি **যখন রেকর্ড হয়েছে** সেই সময় ধরে (বাংলাদেশ সময়)।
2. **Opening cash** আগের দিনের গোনা টাকা থেকে আসে (বদলালে কারণ লিখতে হয়)।
3. নগদ আদায় ও বাতিল-করা নগদ খরচ যোগ হয়; নগদ খরচ ও নগদ refund বাদ যায় → **Expected in drawer**।
4. bKash/Nagad ও ব্যাংক আলাদা ঘরে দেখায় — ড্রয়ারের হিসাবে ধরা হয় না।
5. ড্রয়ার গুনে **Cash counted now** লিখুন। কম/বেশি হলে কারণ লিখতে হয়; তারপর **Close the day**।
6. বন্ধ করার পরে নতুন এন্ট্রি হলে কমলা সতর্কতা দেখায় — **Reopen** (কারণসহ) করে আবার Close করুন। সব close/reopen ইতিহাসে থাকে, মুছে ফেলা যায় না।

![Daily cash close](screenshots/29-daily-cash-close-mobile.webp)

---

## ৯খ. দ্রুত ভর্তি (Quick admission) — Management → Quick admission; Today → New admission

> Migration `20261208170000` দরকার (আপনার অনুমতি সাপেক্ষে)। আগের ভর্তি পদ্ধতি (Students → Add) আগের মতোই আছে।

চার ধাপ; প্রতিটি ধাপ সাথে সাথে সেভ হয়। মাঝপথে **Save & close** করে পরে যেকোনো ডিভাইস থেকে **Continue an unfinished admission** তালিকা থেকে আবার শুরু করা যায়।
1. **Student:** নাম, ক্লাস, অভিভাবকের নাম ও মোবাইল (বাধ্যতামূলক), শিক্ষার্থীর ফোন, স্কুল। **Check and create Student** চাপলে আগে মিল খোঁজে:
   - একই ফোন বা একই নাম পেলে দেখায় — **Use this record** চাপলে নতুন রেকর্ড তৈরি হয় না।
   - একই অভিভাবক মোবাইল = সম্ভবত ভাই/বোন; এটা একই শিক্ষার্থী বোঝায় না। নিশ্চিত হলে **Not the same person**।
   - স্থায়ী Student ID সাথে সাথে তৈরি হয় (ইমেইল/পাসওয়ার্ড লাগে না)।
2. **Batch:** এক বা একাধিক ব্যাচ **Add** — এটা শুধু ভর্তির অনুরোধ; অনুমোদন শেষ ধাপে।
3. **Fees:** এই মাসের ফি যোগ করুন (মাসিক + ইচ্ছা করলে ভর্তি ফি; পরিমাণ ব্যাচের ফি নিয়ম থেকে আসে)। শুধু এই শিক্ষার্থীর ফি যোগ হয়, ব্যাচের অন্য কারও নয়। **Collect payment now** → Collect fees স্ক্রিন খোলে; টাকা হাতে পেলে তবেই পোস্ট।
4. **Review:** পাঁচটি শর্ত (gate) আসল অবস্থাসহ দেখায়:
   1. Application review — **Approve application**
   2. Fees — ব্যাচের নিয়ম অনুযায়ী ন্যূনতম পরিশোধ/সব পরিশোধ (শিক্ষার্থীর "টাকা দিয়েছি" রিপোর্ট যাচাই না হওয়া পর্যন্ত গোনা হয় না)
   3. Enrollment approval — **Approve <batch>**; শর্ত পূরণ না হলে সিস্টেম আটকে দেয় ও কোন gate বাকি বলে দেয়
   4. Account — সক্রিয় রেকর্ড
   5. Portal login — ঐচ্ছিক; ID কার্ড দিয়ে কাজ চলে
   
   কোনো ব্যাচে ভর্তি অনুমোদিত হলেই কেবল "**admitted**" দেখায় — তার আগে কখনো নয়। শেষে **Print ID card**।

![Duplicate check](screenshots/30-quick-admission-duplicate-check-mobile.webp) ![Gates](screenshots/31-quick-admission-gates-mobile.webp) ![Admitted](screenshots/32-quick-admission-admitted-mobile.webp)

---

## ৯গ. পাসওয়ার্ড ভুলে গেলে — অফিসের কোড (Login recovery code)

> Migration `20261208180000` দরকার (আপনার অনুমতি সাপেক্ষে)।

কখন: শিক্ষার্থী পাসওয়ার্ড ভুলে গেছে এবং ইমেইল খুলতে পারছে না।
1. **অফিস:** ID cards & QR → শিক্ষার্থী বাছুন → **Recovery code**। শিক্ষার্থীকে সামনাসামনি চিনে নিন (ID কার্ড / অভিভাবক), কীভাবে চিনলেন তা লিখুন → **Create recovery code**।
2. কোডটি (যেমন `ABCD-EFGH-JKMN`) **একবারই** দেখায় — শুধু শিক্ষার্থীকে দিন, ছবি তুলে গ্রুপে পাঠাবেন না। মেয়াদ ২ ঘণ্টা; ৫ বার ভুল দিলে বন্ধ হয়ে যায়; একবার ব্যবহারের পর আর চলে না। দরকার হলে **Turn off current code**।
3. **শিক্ষার্থী:** Portal → **Forgot password? Use an office code** → Student ID, কোড ও নতুন পাসওয়ার্ড (কমপক্ষে ১০ অক্ষর, শুধু সংখ্যা নয়, Student ID নয়)।
4. পাসওয়ার্ড বদলালে অন্য সব ফোন/কম্পিউটার থেকে স্বয়ংক্রিয়ভাবে sign-out হয়ে যায়।
5. সব কোড তৈরি, ভুল চেষ্টা ও ব্যবহার Audit log-এ থাকে; কোডটি নিজে কোথাও সংরক্ষিত হয় না (শুধু hash)।

যাদের এখনো portal login নেই তাদের জন্য এই কোড কাজ করে না — আগের মতো শিক্ষার্থীর নিজের ইমেইল দিয়ে login চালু করুন (কারণ নিচে ১৩-তে)।

![Recovery code](screenshots/33-recovery-code-office-mobile.webp) ![Recover page](screenshots/34-recovery-student-page-mobile.webp)

---

## ৯ঘ. শিক্ষার্থীর ভর্তি ফরম ও Student ID দিয়ে লগইন

**ভর্তি ফরম (আপনার কাগজের ফরম অনুযায়ী):** শিক্ষার্থী → More → **My admission form**। অফিস: ID cards & QR → শিক্ষার্থী → নিচে একই ফরম।
- অংশ: শিক্ষার্থী (নাম, নিজের মোবাইল, ইমেইল — ঐচ্ছিক), অভিভাবক (নাম, পেশা, সম্পর্ক, মোবাইল, ঠিকানা), বিদ্যালয় (নাম, ক্লাস Eight/Nine/Ten/HSC, রোল, শিফট, সেকশন), JSC/SSC/HSC (প্রতিষ্ঠান, বোর্ড, পাসের বছর, GPA), আর **For office use** (Reg No = Student ID, ব্যাচের দিন/সময়, মাসিক ফি) — শুধু দেখা যায়।
- উপরে কত শতাংশ পূরণ হয়েছে দেখায়। সব তথ্য ডাটাবেসে থাকে।
- অভিভাবকের নাম/মোবাইল শিক্ষার্থী একবারই দিতে পারে; পরে বদলাতে হলে অফিস বদলাবে (অ্যালার্ট ওই নম্বরে যায়)।
- ইমেইল শুধু যোগাযোগের জন্য; লগইন Student ID দিয়েই।

**Student ID দিয়ে লগইন চালু করা:**
1. ID cards & QR → শিক্ষার্থী → **Activate portal login** → কীভাবে চিনলেন লিখুন → **Create activation code** (৭ দিন মেয়াদ, একবার ব্যবহারযোগ্য)।
2. শিক্ষার্থীকে Student ID ও কোড দিন।
3. শিক্ষার্থী Portal → **First time or forgot password?** → Student tab → ID, কোড, নিজের পাসওয়ার্ড।
4. এরপর থেকে **Student ID + পাসওয়ার্ড** দিয়ে লগইন। পাসওয়ার্ড ভুলে গেলে একই জায়গায় নতুন কোড (৯গ)।

## ৯ঙ. অ্যাডমিন/শিক্ষকের পাসওয়ার্ড ভুলে গেলে
1. Portal → **First time or forgot password?** → **Staff / Admin** → লগইনের ইমেইল → **Email me a reset link**।
2. ইমেইলের লিংক খুলুন (১ ঘণ্টার মধ্যে, একই ডিভাইসে) → **Set a new password** (কমপক্ষে ১২ অক্ষর)।
3. ইমেইল না এলে: spam দেখুন; Supabase-এর ফ্রি ইমেইল ঘণ্টায় অল্প কয়েকটি পাঠায় — কিছুক্ষণ পর আবার চেষ্টা করুন।
4. **ইমেইলেও ঢোকা না গেলে (শেষ উপায়):** supabase.com → আপনার project → **Authentication → Users** → অ্যাডমিনের ইমেইল → "Send password recovery" অথবা ইমেইল পরিবর্তন। এই অ্যাকাউন্টের পাসওয়ার্ড নিরাপদে রাখুন; সম্ভব হলে একজন দ্বিতীয় বিশ্বস্ত অ্যাডমিন রাখুন।
5. লিংক সঠিক পেজে না গেলে: Supabase → Authentication → URL Configuration → Redirect URLs-এ `https://<আপনার-ডোমেইন>/portal/accept-invite` আছে কিনা দেখুন।

## ৯চ. ওয়েবসাইট: মোবাইল ডক, মোশন ও ক্যালেন্ডার
- ফোনে নিচে অ্যাপের মতো **ডক**: Home · Courses · Calendar · Contact · Portal।
- ডেস্কটপে কার্ডে মাউস নিলে হালকা 3D টিল্ট ও আলো; উপরে স্ক্রল-প্রগ্রেস লাইন; হিরো শিরোনাম মসৃণভাবে ওঠে। "Reduce motion" চালু থাকলে সব বন্ধ।
- **ক্যালেন্ডার:** উপরে **আসন্ন ইভেন্ট** (কত দিন বাকি), আজকের তারিখ আলোকিত, ফোনে বাঁ/ডানে সোয়াইপ করে মাস বদল, ফোনে তালিকা ভিউ, মাসের ঘরে রঙিন বিন্দু। ইভেন্ট যোগ করুন Website Admin → Academic calendar থেকে (আগের মতো)।
- PageSpeed (লোকাল build, লাইভ কনটেন্ট): Home মোবাইল ৭৯, ডেস্কটপ ৯৭; Calendar মোবাইল ৮৬, ডেস্কটপ ১০০; Accessibility ১০০।

## ১০. শিক্ষার্থীর দিক (Student view)

ফোনে নিচে: **Home · Study · Routine · Results · More**। More-এ **My attendance** (হারসহ) ও **My ID card** (Print / PNG)। শিক্ষার্থী প্রশ্ন ব্যাংক, উত্তরমালা বা অন্যের তথ্য দেখতে পারে না (পরীক্ষিত)।

![Student attendance](screenshots/20-student-my-attendance.webp) ![Student more](screenshots/21-student-more-sheet.webp)

---

## ১১. একটি উদাহরণ (Worked example — fictional)

1. সকালে **Today** প্যানেলে দেখলেন Physics A (৪টা) ও Math B (৪টা) — দুটোই "Attendance not taken"।
2. রহিম দুটো ব্যাচেই আছে। Quick scan-এ তার কার্ড স্ক্যান → অ্যাপ জিজ্ঞেস করল কোন ক্লাস → Physics A বাছলেন → বাকিদের একটানা স্ক্যান।
3. Math B-তে Roster → Mark all present → নুসরাত A → Save → Finalize।
4. নুসরাত পরপর দুই ক্লাসে অনুপস্থিত → **Alerts**-এ দেখাল → WhatsApp-এ অভিভাবককে বার্তা। অভিভাবক জানালেন অসুস্থ → **Pause** ৭ দিন, কারণ "অসুস্থ"।
5. সপ্তাহের পরীক্ষার জন্য ২০টি প্রশ্ন ছবি থেকে আনলেন (Scan & Import), উত্তর নিজে নিশ্চিত করলেন, Active করলেন → **Make sets**: ২০ প্রশ্ন × ৪ সেট → PDF প্রিন্ট।
6. পরীক্ষার পর উত্তরমালার QR স্ক্যান → Set C-এর উত্তর → হাতে গ্রেড → Exam marks-এ ড্রাফট → Results থেকে প্রকাশ।
7. রহিমের বাবাকে ৭ দিনের অভিভাবক লিংক (Attendance + Results) WhatsApp-এ পাঠালেন।
8. About পেজের হেডারে ক্লাসরুমের নিজের তোলা ছবি দিলেন → Preview → Publish।

---

## ১২. সমস্যা ও সমাধান (Troubleshooting)

| সমস্যা | কী করবেন |
|---|---|
| ক্যামেরা চালু হয় না | ব্রাউজারে ক্যামেরার অনুমতি দিন; সাইটটি https হতে হবে; না হলে Roster বা লিংক পেস্ট |
| "No dated classes on this day" | Routine → Dated classes → Fill month from weekly routine |
| QR স্ক্যানে "Not eligible" | শিক্ষার্থী ওই ব্যাচে Active নয়, বা ক্লাস বাতিল |
| "Outside the check-in time" | ক্লাসের সময়সীমার বাইরে; Roster ব্যবহার করুন বা Settings-এ সময় বাড়ান |
| OCR লেখা ভুল | ভালো আলোয় কাছ থেকে সোজা ছবি; Straighten/Contrast; প্রতিটি কার্ড ঠিক করুন |
| প্রশ্ন সেটে আসছে না | প্রশ্নটি Active ও "Complete" কিনা দেখুন (চার অপশন + নিশ্চিত উত্তর) |
| "Not enough … unique sets" | অপশন এলোমেলো চালু করুন বা প্রশ্ন বাড়ান বা সেট কমান |
| অভিভাবক লিংক খুলছে না | মেয়াদ শেষ বা বন্ধ — নতুন লিংক দিন |
| Saving is temporarily unavailable | সার্ভারে লেখার অনুমতি বন্ধ (deploy সেটিং) — ডেভেলপারকে জানান |

---

## ১৩. যা এখনো বাকি / সীমাবদ্ধতা (Not yet done · limits)

- **Deploy হয়নি।** লাইভ সাইটে এখনো পুরোনো কোড। Migration `20261208140000`, `20261208150000`, `20261208160000`, `20261208170000` ও `20261208180000` hosted ডাটাবেসে চালাতে আপনার অনুমতি লাগবে।
- **ইমেইল ছাড়া নতুন login চালু করা যায় না:** আমাদের login ব্যবস্থা (Supabase Auth) ইমেইল বা ফোন নম্বর ছাড়া কোনো অ্যাকাউন্ট তৈরি করতে দেয় না — লোকালি পরীক্ষা করে নিশ্চিত হয়েছি। ভুয়া ইমেইল বানানো বা যাচাই না করা নম্বরকে "যাচাইকৃত" দেখানো নিরাপত্তার নিয়মে নিষেধ, তাই তা করিনি। বিকল্প (আপনার সিদ্ধান্ত): (ক) শিক্ষার্থীর নিজের ইমেইলে invitation — এখন যেমন আছে; (খ) শিক্ষার্থীর নিজের মোবাইলে SMS OTP — এর জন্য পেইড SMS সেবা লাগবে; (গ) login ছাড়াই ID কার্ড ও অভিভাবক লিংক দিয়ে চালানো। পাসওয়ার্ড ভুলে গেলে অফিসের কোড (৯গ) কাজ করে।
- **SMS** নেই (ইচ্ছাকৃতভাবে বন্ধ); বার্তা টেমপ্লেট ডাটাবেসে সম্পাদনযোগ্য নয় এখনো।
- **অফিস/ফাইন্যান্স:** বেতন আদায় (একসাথে একাধিক ব্যাচ), পেমেন্ট যাচাই তালিকা ও দিনের ক্যাশ হিসাব তৈরি হয়েছে (৯ক)। দ্রুত ভর্তিও তৈরি (৯খ)। এখনো বাকি: কোড দিয়ে অ্যাকাউন্ট চালু, ভর্তি জিজ্ঞাসা CRM, CSV import।
- **ওয়েবসাইটের বড় পুনর্বিন্যাস** (About-এর পুনরাবৃত্ত অংশ মেলানো, নতুন ফুটার, যাচাইকৃত রিভিউ) বাকি; লাইভ About পেজে এখনো "DEMO" লেখা আছে — আসল লেখা দিতে হবে।
- মোবাইল Home পেজের PageSpeed এখন ~৬০ (আগে ৪৫); ৯০+ পেতে ওয়েবসাইটের CSS/সেকশন হালকা করতে হবে।
- **আসল প্রিন্টারে ছাপা পেপারের QR ফোনে স্ক্যান** এবং আসল Android ফোনে OCR পরীক্ষা আপনাকে একবার করে দেখতে হবে।
- একক প্রতিষ্ঠানের জন্য তৈরি; একাধিক শাখা/ভূমিকা (Cashier, Receptionist আলাদা অনুমতি) এখনো নেই — সব স্টাফ "Teacher" ভূমিকা।

বিস্তারিত: `docs/v4/feature-traceability.md`, `docs/v4/qa-performance-report.md`, `docs/v4/release-checklist.md`।
