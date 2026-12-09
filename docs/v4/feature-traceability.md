# V4 feature traceability

Status legend: **Preserved** (baseline behaviour unchanged, regression tests pass) · **Done-local** (implemented; unit/DB/browser tests pass on the isolated local stack) · **Partial** (subset implemented, gap stated) · **Not started** · **Deferred** (spec/crosswalk). Nothing is **deployed**: the live site still runs the pre-V4 build.
DB column: **hosted** = migration applied to the hosted dev project on 2026-12-08; **pending** = applied locally, hosted push awaits owner approval.

## Baseline workflows (must remain)
| ID | Workflow | V4 impact | Evidence | Status |
|---|---|---|---|---|
| B01 | Public pages, published content only | Page hero gained optional background; resized published-media route checks the same published-path rule | 830/830 tests; Lighthouse runs | Preserved |
| B02 | Offline admission, permanent Student ID | Every Student (incl. offline records) got one opaque QR token; IDs untouched | hosted check 19 students → 19 tokens | Preserved |
| B03 | Separate approval/login/enrollment/finance states | No change | existing tests | Preserved |
| B04 | Batches, capacity, lifecycle | Attendance eligibility uses active enrolment + active lifecycle | db scenario | Preserved |
| B05 | Fees, dues, payments | Read-only use of the ledger formula for alerts/guardian fees | db scenario | Preserved |
| B06 | Refunds, reversals, immutable receipts | Receipt PDF now shapes Bengali correctly; content/layout unchanged | receipt tests 4/4; rendered | Preserved (fixed rendering defect) |
| B07 | Subjects → syllabus → routine → dated sessions | Attendance and question chapters reuse these | e2e | Preserved |
| B08 | Offline exams, attempted/absent, publish | Manual grading writes only exam-marks drafts via the existing function; absent stays distinct | db scenario | Preserved |
| B09 | Student portal | New: My attendance, My ID card; all old pages reachable (drawer + More) | e2e | Preserved |
| B10 | CMS draft → preview → publish | New header fields go through the same typed schema + publish flow | schema parity (43) | Preserved |
| B11 | Demo isolation | No change | existing tests | Preserved |

## Upgrades U01–U26
| ID | Requirement | Location / code | DB | Status |
|---|---|---|---|---|
| U01 | Quick admission wizard: identity/dedupe → batch → fees/payment → review with five gates; resumable; no false "admitted" | Management → Quick admission (`QuickAdmission.tsx`); reuses offline Student, admission details, enrollment request/decision, `payment.review`/`details.save`, collection counter; new `coaching_admission_dedupe/charge/status/unfinished` | pending (`20261208170000`) | Done-local (DB scenario + browser) |
| U02 | Email-independent activation & recovery | **Recovery: done-local.** ID cards → Student → Recovery code (`AccessRecovery.tsx` AccessCodePanel); public `/portal/recover`; route `POST /api/v1/public/account/recover`; `student_access_codes` (SHA-256 only, 2 h, 5 attempts, single use, one active, audit); Auth admin password change ends all sessions (verified). **Activation without email: blocked by provider** — Supabase Auth rejects users with neither email nor phone (verified locally: "Cannot create a user without either an email or phone"); we do not invent emails or mark unverified contacts as verified. Students without a login keep the existing email invitation. | pending (`20261208180000`) | Partial (recovery done; no-email activation documented blocker) |
| U03 | Universal search | More sheet: pages + Students by name/ID/phone (`MobileShell.tsx`) | — | Partial (no receipt/transaction search) |
| U04 | Student 360 | ID cards page: card + attendance + guardian links (`IdCardsWorkspace.tsx`); existing profile unchanged | — | Partial |
| U05 | Guided approval checklist | existing workflow panel | — | Preserved (no change) |
| U06–U08 | Clone/transfer, waiting list, scheduled dues | — | — | Not started |
| U09 | Quick collection counter: search/scan → dues → amount/method/reference → review → post once → receipts | Operations → Collect fees (`OfficeFinance.tsx` CollectionCounter); `coaching_collection_search/student`, `coaching_collect_payment`, `coaching_payment_group_receipt` | pending (`20261208160000`) | Done-local (DB scenario + browser) |
| U10 | Unified payment verification inbox (no automatic bKash/Nagad verification) | Operations → Payment verification (PaymentInbox); `coaching_payment_claims_inbox`; approve/reject reuse `coaching_student_workflow_command('payment.review')` | pending | Done-local |
| U11–U12 | Receipt QR, sibling discounts | — | — | Not started |
| U13 | Daily cash closing (opening, cash in/out, expected, counted, discrepancy + reason, reopen with reason, digital separate) | Operations → Daily cash close (CashClose); `cash_closings`, immutable `cash_closing_events`, `coaching_cash_day/close_write` | pending | Done-local |
| U14 | Recurring expenses | — | — | Not started |
| U15 | Routine conflict detection | — | — | Not started |
| U16 | One-tap attendance (completion separate) | Academics → Attendance (`TeacherAttendance.tsx`) | hosted | Done-local |
| U17 | Syllabus forecast | — | — | Not started |
| U18 | Photo assignment submission | — | — | Not started (existing submission) |
| U19 | Rapid marks entry | Manual grading grid → marks draft | hosted | Partial |
| U20 | Progress card | Student My attendance + existing progress | hosted | Partial |
| U21–U22 | Notifications, resources | existing | — | Preserved |
| U23 | Mobile CMS publishing | existing + header fields | pending | Partial |
| U24–U26 | Linked courses, routine sync, unified calendar | existing calendar (pre-V4 work) | hosted (pre-V4) | Preserved |

## Smart features S01–S05
| ID | Requirement | Location / code | DB | Status |
|---|---|---|---|---|
| S01 / V3-01 | Unified QR + one-tap attendance, multi-batch choice, finalize, corrections, leave | `TeacherAttendance.tsx`, `qr-scanner.ts`, RPCs `coaching_attendance_*` | hosted (`20261208120000`) | Done-local (db scenario + e2e) |
| S02 | Student ID token, public verification, print/PNG, revoke/reissue | `StudentIdCard.tsx`, `/verify/student/[token]` | hosted | Done-local |
| S03 | Communication hub | Prepared bilingual WhatsApp messages (alerts, guardian link); no SMS | — | Partial (no DB templates, SMS adapter not built, OFF by design) |
| S04 | Rule-based alerts with pauses | `GuardianAlerts.tsx` AlertsCenter; `coaching_alerts_current`, `alert_pauses` | pending (`20261208150000`) | Done-local (3 rules) |
| S05 | Guardian read-only share | GuardianSharePanel, `/share/student/[token]` | pending | Done-local |

## Shortlist A01–A12
- **A10 multi-batch combined payment — Done-local.** One interaction allocates the amount across a Student's dues in any batches (preview oldest-first via `src/shared/allocation.mjs`, editable); one transaction, all-or-nothing; never above a due's outstanding amount (no advance/overpayment); one shared reference allowed only within the same `payment_groups` row; idempotent by operation id; one immutable receipt per due. Migration `20261208160000` pending hosted approval.
- Others **Not started** (A06/A07 makeup/holiday exist partially via cancelled sessions and calendar events from earlier work).

## V3 / V4 specific
| ID | Requirement | Status / evidence |
|---|---|---|
| V3-02 | MCQ bank, rich text + math editor, versions, images | Done-local — `QuestionEditor.tsx`, `RichTextEditor.tsx`, `src/shared/math*.mjs`, `rich-text.mjs`; DB hosted (`20261208130000`) |
| V3-03 | Random sets, immutable mapping, A4 PDF with inline bubbles, set QR key, grading assistant | Done-local — `paper-pdf.mjs`, `text-engine.mjs`, `/exams/sets/verify/[token]`; PDFs rendered and inspected; QR decoded from rasters |
| V3-04 | Public website redesign | Partial — per-page header backgrounds (pending migration), resized images, LCP fixes; About dedupe, footer redesign, verified reviews **not started** |
| V3-05 | Baseline fixes and mobile UX | Partial — failing SQL invariant restored, lint baseline, 57 px header, bottom nav, More/search, Today panel, compact KPIs; fixture archiving, readable audit log, password change **not started** |
| V4-01 | Smart Scan & Import (local OCR) | Done-local — benchmarks in `qa-performance-report.md`; no answer is ever guessed; drafts only |

## Old → new navigation map
Nothing was removed. Desktop sidebar keeps every original page; new pages: Teacher → Attendance, Question bank & papers, ID cards & QR, Alerts & follow-up; Student → My attendance, My ID card. Phones: bottom nav (Today/Attendance/Students/Payments or Home/Study/Routine/Results) + More (all pages, searchable). Deep links added: `/portal?scanToken=…` (ID card), `/portal?setToken=…` (answer key).
