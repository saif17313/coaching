import test from "node:test";
import assert from "node:assert/strict";
import { HOME_ACTIONS, summaryLines, todayBangla, bn } from "../../src/components/portal/home-summary";
import { ADMIN_ONLY_TEACHER_PAGES } from "../../src/components/portal/portal-nav-groups";

test("home: six big jobs, none of them admin-only, all in Bangla", () => {
  assert.equal(HOME_ACTIONS.length, 6);
  // The owner's brief: ভর্তি, টাকা নিন, নোটিশ পাঠান, পরীক্ষা নিন, আজকের হিসাব (plus who still owes).
  for (const id of ["admission", "collect", "notices", "questions", "cashclose"]) assert.ok(HOME_ACTIONS.some((a) => a.id === id), id);
  for (const a of HOME_ACTIONS) {
    assert.ok(!ADMIN_ONLY_TEACHER_PAGES.includes(a.id), `${a.id} is open to staff`);
    assert.ok(!/[A-Za-z]/.test(a.label), `${a.label} has no English`);
  }
});

test("home summary: money lines only with the admin's figures", () => {
  const dash = { payments: { dues: 40, unpaid: 20, partial: 0, overdue: 20, expectedMinor: "8400000", collectedMinor: "4200000" }, exams: { awaitingResults: 2, upcomingCount: 1 } };
  const admin = summaryLines({ students: 40, batches: 5, dash }).map((l) => l.text);
  assert.deepEqual(admin, [
    "এই মাসে আদায় ৳৪২,০০০, মোট ৳৮৪,০০০ (৫০%)",
    "বকেয়া আছে ২০টা ফি-তে, ২০টার তারিখ পার হয়েছে",
    "২টা পরীক্ষার ফল প্রকাশ বাকি",
    "ছাত্র ৪০ জন, চালু ব্যাচ ৫টা",
  ]);
  const staff = summaryLines({ students: 40, batches: 5, dash: null }).map((l) => l.text);
  assert.deepEqual(staff, ["ছাত্র ৪০ জন, চালু ব্যাচ ৫টা"]);
  assert.equal(bn(2026), "২০২৬");
  assert.match(todayBangla(new Date("2026-12-25T20:00:00Z")), /২৬/);
});
