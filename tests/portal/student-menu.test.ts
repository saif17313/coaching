import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { HIDDEN_STUDENT_PAGES, STUDENT_GROUPS, groupIn } from "../../src/components/portal/portal-nav-groups";

// Every Student page that the portal has (PortalClient's studentPages) sits under exactly one main option.
const client = readFileSync("src/components/portal/PortalClient.tsx", "utf8");
const block = client.slice(client.indexOf("const studentPages"), client.indexOf("];", client.indexOf("const studentPages")));
const pageIds = [...block.matchAll(/\{id:'([a-z]+)'/g)].map((m) => m[1]);

test("student menu: 5 main options, every page kept and listed once (hidden pages kept, not listed)", () => {
  assert.equal(STUDENT_GROUPS.length, 5);
  assert.ok(pageIds.length >= 19);
  assert.ok(!pageIds.includes("assignments"), "old Assignments page removed (owner 2026-12-24)");
  const listed = STUDENT_GROUPS.flatMap((g) => g.items.map((i) => i.id));
  assert.deepEqual([...listed, ...HIDDEN_STUDENT_PAGES].sort(), [...pageIds].sort());
  assert.deepEqual([...HIDDEN_STUDENT_PAGES], ["attendance", "idcard", "payments"]);
  for (const id of ["attendance", "idcard", "payments"]) assert.ok(!listed.includes(id));
  assert.equal(new Set(listed).size, listed.length);
  assert.equal(groupIn(STUDENT_GROUPS, "dues")?.id, "fees");
});
