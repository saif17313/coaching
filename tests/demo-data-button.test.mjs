import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
test('Settings has the admin-only Demo data panel and its route calls only the demo functions (owner 2026-12-24)',()=>{
 const portal=readFileSync('src/components/portal/PortalClient.tsx','utf8');
 assert.match(portal,/\{!isStaff&&<><StaffAccounts\/><DemoDataPanel\/>/,'admin only, in Settings');
 const route=readFileSync('src/app/api/v1/teacher/demo-data/route.ts','utf8');
 assert.match(route,/action!=='add'&&action!=='remove'/);
 assert.match(route,/coaching_demo_seed/);assert.match(route,/coaching_demo_clear/);assert.match(route,/allowedBrowserMutation/);
 const sql=readFileSync('supabase/migrations/20261228090700_demo_data_button.sql','utf8');
 assert.match(sql,/coaching__require_admin\(\)/,'adding and removing are admin only');
 assert.match(sql,/raise exception 'DEMO_IN_USE'/);
});
