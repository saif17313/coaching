import test from "node:test";
import assert from "node:assert/strict";
import { TEACHER_GROUPS, teacherGroupsFor, ADMIN_ONLY_TEACHER_PAGES } from "../../src/components/portal/portal-nav-groups";
import { banglaMonth, duesLine, takaBn } from "../../src/components/portal/dues-simple-text";

const payments = (g: typeof TEACHER_GROUPS) => g.find((x) => x.id === "payments")!;

test("payments: staff see three jobs, the admin also fees; the rest under আরও, nothing removed", () => {
  const all = payments(TEACHER_GROUPS).items;
  for (const id of ["collect", "dues", "cashclose", "fees", "ledger", "verify-payments", "plans", "finance", "expenses", "dues-batch"])
    assert.ok(all.some((i) => i.id === id), `${id} is still there`);
  const main = (g: typeof TEACHER_GROUPS) => payments(g).items.filter((i) => !i.more).map((i) => i.id);
  assert.deepEqual(main(teacherGroupsFor("staff")), ["collect", "dues", "cashclose"]);
  assert.deepEqual(main(teacherGroupsFor("admin")), ["collect", "dues", "cashclose", "fees"]);
  for (const i of payments(teacherGroupsFor("staff")).items) assert.ok(!ADMIN_ONLY_TEACHER_PAGES.includes(i.id));
});

test("dues words", () => {
  assert.equal(takaBn("210000"), "৳২,১০০");
  assert.equal(takaBn("4200050"), "৳৪২,০০০.৫০");
  assert.equal(banglaMonth("2026-12"), "ডিসেম্বর ২০২৬");
  assert.equal(duesLine({ unpaid: 20, partial: 0, notBilled: 0, overdue: 20, outstandingMinor: "4200000" }), "২০ জনের বকেয়া ৳৪২,০০০, ২০ জনের তারিখ পার");
  assert.equal(duesLine({ unpaid: 0, partial: 0, notBilled: 0, overdue: 0, outstandingMinor: "0" }), "এই মাসে কারো বকেয়া নেই।");
});
