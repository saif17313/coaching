# Basic Math — upgrade report (2026-12-10) · আপগ্রেড রিপোর্ট

All code is on `main` and live on Vercel. The database parts go live only after the owner approves the migrations (list at the end). Until then each screen falls back safely.
সব কোড `main`-এ আছে, Vercel-এ লাইভ। ডাটাবেসের অংশ লাইভ হবে মালিক মাইগ্রেশন অনুমোদন দিলে। তার আগে প্রতিটি পাতা নিরাপদে আগের মতো চলবে।

## 1. Name and logo · নাম ও লোগো
- "EduCentre" / "Musa Sir" → **Basic Math** everywhere: portal, browser title, app icon, receipts, PDFs and the loading screen. The logo's "E" is now **Σ**.
- The website title changes through migration `20261210160000`, but only if it still says "EduCentre". It can also be changed from Website Admin → Settings.

## 2. Admission form · ভর্তির ফর্ম (Students → View profile → Admission form)
- Fields:
  - Student: photo, name, mobile (optional), email (optional).
  - Guardian: name, relationship, occupation, primary mobile plus up to 3 more numbers, present address.
  - School / College: institution, class (8 / 9 / 10 / HSC), roll, shift, section.
- Previous results follow the class:
  - Class 8: none;
  - Class 9 and 10: JSC;
  - HSC: JSC and SSC.
  
  Each has the institution, board, passing year and GPA.
- **Preview & print**: an A4 form with a photo box, the guardian's signature and the receiver's signature. The signatures appear only on paper.
- Students see this information read-only under "My information". They can only add an email. The database enforces this too.

## 3. Login ID and password · লগইন
- Office: Student profile → Portal login → **Open login with Student ID**. No email is needed.
- First password = last word of the name + Student ID, e.g. *Abdullah Al Saif*, ID 1000001003 → **Saif1000001003**. Password reset gives the same result.
- On first sign-in the Student must choose a private password. Reason: the first password goes by SMS and anyone with the ID card can guess it.

## 4. Batch rules · ব্যাচের নিয়ম (Settings → Admission rules)
- One Student, one batch: on by default, can be switched off.
- Admitted only after the batch's **admission fee** is paid (cash or online). Existing enrollments are not touched.
- Batch form: days and time, maximum Students or **Unlimited**, admission open/closed, status (open / running / completed), admission fee, monthly fee, **Pay within (day of month)**.

## 5. Alerts · সতর্কবার্তা (Settings → Alerts)
- Thresholds are set by the owner:
  - absent N classes in a row (default 3);
  - missed N exams in a row;
  - N results in a row below X%;
  - attendance below X%;
  - fee overdue after the payment day.
- The same alerts appear on the Student dashboard, on the guardian link and on the office Alerts page. A pause hides an alert from the Student and guardian.

## 6. SMS and email · এসএমএস
- **Recommendation: BulkSMSBD.** It is a simple HTTP API, and its advertised non-masking price is about ৳0.25–0.35 per SMS (MiM SMS and Amar SMS are similar). Masking with your own sender name costs about ৳0.45–0.65 and needs the operator's approval.
- Estimate: 150 Students × (login SMS + guardian link + about 2 alerts a month) ≈ 600 SMS ≈ ৳180–210 a month. All messages are in English, so each fits in one SMS; Bangla text costs 2–3 SMS each.
- Who gets what:
  - When the login opens, the login ID and password go to the Student's mobile, or to the guardian's primary mobile if the Student has none.
  - The guardian's primary number gets a one-year profile link.
  - Alerts go out daily at 9 AM, at most once per Student and alert type every 7 days.
- Every SMS is logged with the password hidden (Settings → SMS).
- Switching it on: add `SMS_PROVIDER=bulksmsbd`, `SMS_API_KEY`, `SMS_SENDER_ID` and `CRON_SECRET` in Vercel. For email (optional): `RESEND_API_KEY` and `MAIL_FROM`.

## 7. Online payment · অনলাইন পেমেন্ট (SSLCommerz)
- Student → My dues → **Pay online** (bKash, Nagad, Rocket, cards). Cash is still recorded by the office as before.
- Every payment is checked server-to-server with SSLCommerz before it is posted to the ledger. A payment is posted only once.
- If the amount does not match, or the due was already paid, the payment goes to "Needs review" (Operations → Payment verification).
- Switching it on: `SSLCZ_STORE_ID`, `SSLCZ_STORE_PASSWORD`, and `SSLCZ_SANDBOX=false` once your live account is approved.

## 8. Academic calendar · একাডেমিক ক্যালেন্ডার
- Class days come straight from each batch's routine, or from the batch's days and time. Holidays, exam days and days without class are shown in different colours.
- Clicking a day opens a floating card with each batch, time, room and exam. Students also see their present/absent mark.
- It appears on the website, on the Student portal and on the new staff page "Academic calendar".

## 9. Materials and exams · ম্যাটেরিয়াল ও পরীক্ষা
- Study materials → **Chapter & who can see**: choose the chapter, a "visible until" date, and untick Students who should not see it.
- Publishing an exam, or changing its time, sends a notification to every Student in the batch with the date, time, duration and subject.

## 10. Website · ওয়েবসাইট
- **Student success**: a 3D carousel. Each card has a photo, a medal, a chip such as HSC / Engineering, the year, a highlight such as "BUET merit 112" or "HSC GPA 5.00", and a verified badge.
- **Guardians say**: three columns of review cards that drift slowly in opposite directions. Hovering pauses them. On phones they become one column, and with reduced motion they stand still.
- Content comes from Website Admin (Results, Reviews). The live home page has no such records yet, because sample data was removed. Add real results and reviews and they will appear.

## Checks · যাচাই
- Unit tests: 864/864. Database scenario tests: 15/15, including calendar, instant login, admission rules, alerts, materials, online payment and SMS.
- Lint: 0 errors. Build: OK.
- Browser checks on the local copy at 390 px and 1440 px:
  - calendar and floating day card;
  - admission form and A4 print;
  - logging in with name + ID;
  - SMS log with the password hidden;
  - success carousel and review wall.
- Test data (four Basic Math batches and 16 fictional Students) exists **only on the local copy**, never on the live site.

## Migrations awaiting approval · অনুমোদনের অপেক্ষায়
`20261209120000` … `20261210160000` (12 files, all additive, no deletes):
dashboard preferences, Student overview/roster, calendar feed, instant login, form v2, admission/alert rules, calendar batch schedule, alerts, SMS log, materials/exam notice, online payments, brand title.

Note: once applied, "one batch per Student" and "admission fee before admission" are **on**. Pending enrollments whose batch has an admission fee need that fee collected before approval. Both can be switched off in Settings.
