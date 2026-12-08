# V4 QA & performance report

Environment unless stated: Windows 11 laptop (16 logical CPUs), Node 24.20, Chromium headless 1248, Next.js 16.4 dev server,
**isolated local Supabase (Docker)** with fictional fixtures. No write test used the hosted project (it holds the live site's data).

## 1. Automated checks (2026-12-08)
| Gate | Result |
|---|---|
| `npm test` (unit, integration, DB scenarios) | **835 / 835 pass** (baseline before V4: 807 / 808) |
| `npm run test:db` (all migrations replayed on PGlite + V4 scenarios) | 4 / 4 scenario files pass |
| `npx tsc --noEmit` | pass |
| `npx eslint src tests scripts` | 0 errors (30 pre-existing-style warnings) |
| `next build` | pass |
| Migrations on hosted dev project | applied 2026-12-08 (owner authorized); 19 students → 19 tokens, 0 duplicates; RLS on; advisors: only intended anon functions |
| Migrations on local Supabase (real Postgres 17 + pg_jsonschema) | all applied cleanly |

## 2. Browser end-to-end (scripts/v4/e2e-local.mjs) — 18 / 18 steps pass
Teacher at 390 px: attendance day view; roster mark-all + absent + save + finalize (DB verified); quick scan of a Student ID link where the
Student has two overlapping classes → explicit class choice → recorded Late via QR in the chosen class only; ID card; feature settings save
(revision incremented); MCQ with inline formula written in the editor (active, ready); paste-text import (2 drafts; 1 ready after confirming
the printed-key suggestion); 3 shuffled sets generated in the UI, paper + key PDFs downloaded and rendered; answer key by set code.
Desktop 1440 px: attendance, question bank, ID cards — no horizontal overflow. Student: own attendance and ID card; teacher APIs → 403.
Public: Student verification shows name/masked ID only (no email); set verification shows set label/code only (no answers).

Defects found by these runs and fixed: QR scan/key lookup 503 (missing token pattern), invisible selected attendance buttons in full-screen
panels, formula insertion splitting paragraphs, switch layout, batch not remembered.

## 2a. Office/finance browser check (390 px, local stack, fictional data)
Collect fees: search in Bangla → 3 open dues across 2 batches → ৳2,000 "Fill oldest first" → ৳1,500 + ৳500 → bKash with transaction ID → review → Post
(tapped twice) → **one** group of 2 payment rows, 2 receipts. Reusing the same transaction ID in a new payment was refused (duplicate guard).
Payment verification: approve posted through the existing ledger guard; a report larger than the remaining due had Approve disabled; reject required a reason.
Daily cash close: ৳1 difference required a reason, close recorded, history kept. Desktop 1440 px: no horizontal overflow.
Defects found and fixed: confirmation sheet under the phone navigation (now rendered into the page body), error text lowercased by double mapping.

## 3. Question-paper PDF
HarfBuzz-shaped Bengali verified visually (conjuncts, pre-base vowels), fractions, roots, Σ with limits, vectors, degree sign, delimiters.
26-question set: ~0.4 s, ~190 KB. Printed set QR decoded by jsQR from page rasters at 150 dpi and 72 dpi (page 1) and the smaller running
QR at 150 dpi. **Not yet verified: physical print on a real printer and phone-camera scan of the paper** (owner step).
Known limitation: pdf-lib alone cannot shape Bengali — the existing receipt PDF generator (`src/server/receipts/pdf.mjs`) likely prints
broken conjuncts; fix pending using the new engine.

## 4. Smart Scan & Import OCR (V4-01 §6)
Ground truth: 12 MCQs over 2 printed A4 pages (Bangla with conjuncts, English, mixed, digits, two-column options with printed bubbles,
one deliberately missing option). Pages printed with the paper engine, rasterized at 200 dpi, then degraded (scripts/v4/ocr-degrade.py).
Engine: tesseract.js 7.0.0, LSTM only, tessdata_fast `ben`+`eng`. Same parser as the app. Metrics: questions found, exact stem/option
match after whitespace normalization, character error rate (Levenshtein / truth length). **No answers are ever set by OCR** (0 in all runs).

### 4a. Node benchmark (scripts/v4/ocr-benchmark.mjs), final parser
| Variant | Found | Exact stems | Exact options | Char error |
|---|---|---|---|---|
| clean 200 dpi | 12/12 | 67% | 79% | 10.4% |
| phone photo (2.5° tilt, tint, blur, JPEG q72) — auto-straightened | 12/12 | 92% | 81% | 4.8% |
| phone photo — without straightening | 11/12 | 67% | 65% | 31.1% |
| rotated 6° — auto-straightened | 11/12 | 58% | 67% | 28.8% |
| rotated 6° — without straightening | 11/12 | 8% | 20% | 101.1% |
| blurred (σ 1.6) | 12/12 | 67% | 66% | 22.4% |
| low contrast (35%) | 12/12 | 67% | 64% | 22.6% |
| 100 dpi, upscaled 2× before OCR | 11/12 | 67% | 74% | 24.4% |
| 100 dpi, not upscaled | 8/12 | 25% | 35% | 91.1% |

Evidence-driven parser history: first run 0% exact (printed bubbles read as `0`/`00`/`O`/`0)` and merged with labels, e.g. `Ox.` for
`○ খ.`); fixed with layout-aware gap segmentation, bubble look-alikes, guessed-label flags, misread-number recovery, page-furniture
filtering and answer-key false-positive guard. Automatic straightening (projection profile, `src/shared/deskew.mjs`) and 2× upscaling of
small images were added because of these measurements.

Typical remaining errors (all shown to the teacher with low-confidence/label warnings): `চট্টগ্রাম→উট্টগ্রাম`, `পূর্ণ→পুর্ণ`, `ফাঁকি→ফাকি`,
`?→ঃ`, chemical formulas in a Bangla page (`H2O→1729`). These need teacher correction; the review cards show the source crop beside each.

### 4b. Real browser (scripts/v4/ocr-browser-bench.mjs): Smart Scan screen, Web Worker, self-hosted models, 2 photo pages
| Run | Read → review | OCR files loaded | Found | Exact stems | Exact options | Char error |
|---|---|---|---|---|---|---|
| Desktop, first use | 3.6 s | 6.4 MB (engine 3.9 MB + models 2.5 MB) | 12/12 | 83% | 74% | 10.8% |
| Desktop, warm | 3.3 s | language data from IndexedDB cache | 12/12 | 83% | 74% | 10.8% |
| 390 px phone emulation, CPU 4× slower, 1.6 Mbps / 150 ms, first use | 31.6 s | 6.4 MB | 12/12 | 83% | 74% | 10.8% |

Interpretation: on a low/mid Android phone the first scan is dominated by the one-time download; later scans should take roughly
CPU-bound time (≈4× desktop ≈ 10–15 s for two pages, estimated, not measured on a physical phone). Real-device measurement with an
actual camera photo is still pending (owner device).

### 4c. Manual vs scan
Manual entry of a 4-option MCQ with formula in the editor: E2E step completes in ≈15 s scripted; human timing not measured. Scan import
saves typing but every card still needs a teacher check and an explicit answer.

## 5. Public site performance (Lighthouse 12.8.2, median of 3 runs, mobile = default throttled Moto G Power profile)
PageSpeed Insights API was tried first and returned **HTTP 429 (daily anonymous quota exceeded)**, so Lighthouse (same engine) was run locally.
Baseline = deployed live site (old build). Before/after = local production build of this branch against the same live CMS content (public reads only).

| Page | Form | Live baseline | Local before fixes | Local after fixes |
|---|---|---|---|---|
| Home | mobile perf / LCP / TBT / weight | 43 / 14.3 s / 1400 ms / 3.3 MB | 45 / 15.8 s / 1650 ms / 3.3 MB | **60 / 5.0 s / 843 ms / 0.75 MB** |
| Home | desktop perf / LCP | 71 / 2.7 s | 67 / 2.9 s | 67–82 / 1.2–1.6 s (3D variance) |
| Home | a11y / BP / SEO | 96 / 100 / 91 | 96 / 100 / 91 | **100** / 100 / 91 |
| About | mobile / desktop | 72 / 95 | — | **84 / 99** |
| Courses | mobile / desktop | — | — | 84 / 97 |
| Contact | mobile / desktop | — | — | 58 / 99 (mobile TBT ~1 s, not yet investigated) |
| /verify/student (invalid token) | mobile / desktop | — | — | 89 / 100 (SEO 60 by design: noindex) |

Fixes: preloaded hero portrait (was lazy), resized WebP + srcset for published images, no WebGL on phones, meta description fallback, 24 px carousel targets.
**SEO 91** remains a lab artefact: Next 16 streams metadata to non-bot user agents (Lighthouse included); Google/Bing crawlers receive blocking metadata (Next default bot list). We did not add a Lighthouse-specific path.
Remaining mobile cost on Home: style/layout ~1.3 s and main-thread other ~1.4 s from large stylesheets and many home sections — needs the planned public-site simplification; 90+ on mobile not reached.
Field (CrUX) data: not available for this origin in this session.

## 6. Not yet measured (pending)
Authenticated portal Lighthouse; physical print + phone QR scan of papers and ID cards; real Android camera OCR; screen-reader pass; 200% zoom; landscape.
