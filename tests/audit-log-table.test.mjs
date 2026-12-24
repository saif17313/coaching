import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
test('audit log page shows names and Bangladesh time (owner 2026-12-24)',()=>{
 const src=readFileSync('src/components/portal/AuditLogTable.tsx','utf8');
 assert.match(src,/timeZone:'Asia\/Dhaka'/);
 assert.match(src,/r\.actorName\|\|'Unknown account'/);
 assert.doesNotMatch(src,/r\.actorId\}|r\.entityId\}/,'raw ids are not shown');
 const portal=readFileSync('src/components/portal/PortalClient.tsx','utf8');
 assert.match(portal,/active\?\.id==='audit'\?<AuditLogTable data=\{data\}\/>/);
});
