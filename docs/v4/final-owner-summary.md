# V4 — সংক্ষিপ্ত সারাংশ (Final owner summary) · 8 Dec 2026

## এক নজরে (Executive summary)
- **কী ছিল:** ভর্তি, ব্যাচ, রুটিন, পরীক্ষা, ফি, রসিদ, ওয়েবসাইট CMS — সব আগের মতোই আছে, কিছু মোছা হয়নি। পরীক্ষা: আগে ৮০৭/৮০৮ পাস (একটি ব্যর্থ), এখন **৮৩৫/৮৩৫ পাস**।
- **নতুন যা এসেছে:** QR ও এক-ট্যাপ উপস্থিতি · Student ID কার্ড ও QR যাচাই · MCQ প্রশ্ন ব্যাংক (গণিত সূত্রসহ) · ছবি থেকে প্রশ্ন (OCR, ফোনেই) · এলোমেলো সেট + A4 PDF (বৃত্তসহ) + উত্তরমালা QR · হাতে গ্রেডিং · অভিভাবক লিংক · অ্যালার্ট ও বিরতি · মোবাইলে নতুন নেভিগেশন ও Today প্যানেল · পেজ হেডারে ছবি (CMS) · দ্রুত ছবি লোড · রসিদে বাংলা ঠিক · বেতন আদায় (একসাথে একাধিক ব্যাচ) · পেমেন্ট যাচাই তালিকা · দিনের ক্যাশ হিসাব · দ্রুত ভর্তি (৪ ধাপ, ৫টি শর্ত) · অফিসের কোড দিয়ে পাসওয়ার্ড পুনরুদ্ধার।
- **উন্নতি:** Home মোবাইল PageSpeed ৪৫ → ৬০ (LCP ১৫.৮ সে → ৫.০ সে, পেজ ৩.৩ MB → ০.৭৫ MB); About মোবাইল ৭২ → ৮৪, ডেস্কটপ ৯৯; Accessibility ১০০।
- **এখনো বাকি:** লাইভে deploy; দুটি ডাটাবেস migration-এ আপনার অনুমতি; ইমেইল ছাড়া নতুন অ্যাকাউন্ট চালু (Supabase-এর সীমাবদ্ধতা), CRM, CSV import; SMS; ওয়েবসাইটের About/ফুটার/রিভিউ পুনর্বিন্যাস; মোবাইল Home ৯০+।

## আপনার করণীয় (What I need from you)
1. **Migration অনুমতি:** `20261208140000_v4_page_header_backgrounds.sql`, `20261208150000_v4_guardian_share_alerts.sql` `20261208160000_v4_office_collection_cash_close.sql` `20261208170000_v4_quick_admission.sql` ও `20261208180000_v4_student_access_codes.sql` hosted ডাটাবেসে চালানোর অনুমতি (দুটিই শুধু নতুন জিনিস যোগ করে)।
2. **Deploy অনুমতি** এবং চূড়ান্ত ডোমেইন (প্রিন্ট করা QR-এর জন্য `PUBLIC_SITE_ORIGIN`)।
3. **আসল কনটেন্ট:** About পেজের "DEMO" লেখা বদলানো, পেজ হেডারের নিজের ছবি, যাচাইকৃত রিভিউ/ফলাফল।
4. **একবার হাতে পরীক্ষা:** প্রিন্টারে প্রশ্নপত্র ছেপে ফোনে QR স্ক্যান; আসল ফোনে একটি প্রশ্নপত্রের ছবি থেকে Scan & Import।

## ফিচার তালিকা (Feature table)
| ID | উদ্দেশ্য | কোথায় (ফোন / ডেস্কটপ) | ভূমিকা | সেটিং | অবস্থা ও প্রমাণ |
|---|---|---|---|---|---|
| S01 | QR + এক-ট্যাপ উপস্থিতি | নিচে Attendance / Academics → Attendance | Teacher | Feature settings → Attendance | লোকালে পরীক্ষিত (DB + ব্রাউজার ১৮/১৮); DB hosted |
| S02 | Student ID কার্ড ও QR যাচাই | ID cards & QR; Student: My ID card | Teacher, Student, সবাই (যাচাই) | Student ID | লোকালে পরীক্ষিত; ১৯ জনের টোকেন তৈরি |
| V3-02 | MCQ প্রশ্ন ব্যাংক + সূত্র | Question bank & papers | Teacher | Question bank | লোকালে পরীক্ষিত |
| V4-01 | ছবি থেকে প্রশ্ন (OCR) | Question bank → Scan & Import | Teacher | Smart Scan | মাপা: ১২/১২ প্রশ্ন, লেখা ৮৩–৯২% হুবহু; উত্তর কখনো অনুমান নয় |
| V3-03 | সেট, PDF, উত্তরমালা QR, হাতে গ্রেড | Make sets / Saved papers / Answer key | Teacher | Papers | PDF ও QR যাচাই করা; প্রিন্টার পরীক্ষা বাকি |
| S05 | অভিভাবক লিংক | ID cards → শিক্ষার্থী → Guardian | Teacher, অভিভাবক | — | লোকালে পরীক্ষিত; migration অনুমতি বাকি |
| S04 | অ্যালার্ট ও বিরতি | Alerts & follow-up | Teacher | — | লোকালে পরীক্ষিত; migration অনুমতি বাকি |
| V3-05 | মোবাইল নেভিগেশন, Today | সব পেজ (ফোন) | সবাই | — | লোকালে পরীক্ষিত (হেডার ৫৭px) |
| V3-04 | পেজ হেডারে ছবি | Website Admin → Hero | Teacher | CMS | লোকালে পরীক্ষিত; migration অনুমতি বাকি |
| U01 | দ্রুত ভর্তি (ডুপ্লিকেট যাচাই, ৫টি শর্ত) | Management → Quick admission; Today → New admission | Teacher | — | লোকালে পরীক্ষিত (DB + ব্রাউজার); migration অনুমতি বাকি |
| U02 | অফিসের কোড দিয়ে পাসওয়ার্ড পুনরুদ্ধার | ID cards → শিক্ষার্থী → Recovery code; শিক্ষার্থী: Portal → Forgot password | Teacher, Student | — | লোকালে পরীক্ষিত; ইমেইল ছাড়া নতুন অ্যাকাউন্ট: Supabase-এ সম্ভব নয় (নথিভুক্ত) |
| U09 + A10 | বেতন আদায়, একাধিক ব্যাচ একসাথে | নিচে Collect / Operations → Collect fees | Teacher | — | লোকালে পরীক্ষিত (DB + ব্রাউজার); migration অনুমতি বাকি |
| U10 | পেমেন্ট যাচাই তালিকা | Operations → Payment verification | Teacher | — | লোকালে পরীক্ষিত; migration অনুমতি বাকি |
| U13 | দিনের ক্যাশ হিসাব | Operations → Daily cash close | Teacher | — | লোকালে পরীক্ষিত; migration অনুমতি বাকি |
| B06 | রসিদে বাংলা | Payments → Receipt | Teacher, Student | — | ঠিক করা ও যাচাই করা |

পুরো তালিকা: `feature-traceability.md`। ব্যবহারবিধি: `owner-guide-bn-en.md`। পরীক্ষার ফল: `qa-performance-report.md`। Deploy: `release-checklist.md`।

## খরচ (Costs)
নতুন কোনো পেইড সার্ভিস বা API নেই। OCR, QR, PDF সব ফ্রি ওপেন-সোর্স এবং আপনার সাইটেই চলে। হোস্টিং/স্টোরেজের স্বাভাবিক খরচ আগের মতোই (OCR ফাইল প্রায় ১৩ MB স্ট্যাটিক)।
