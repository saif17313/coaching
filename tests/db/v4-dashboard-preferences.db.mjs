import {freshDb,as} from './pglite-harness.mjs';
import assert from 'node:assert/strict';
import {randomUUID as id} from 'node:crypto';

// Dashboard preferences (quick actions order + hidden sections) ride on coaching_settings.
const {db}=await freshDb();
const q=async(sql,p=[])=>(await db.query(sql,p)).rows;
const T=id(),S=id();
for(const [u,e] of [[T,'t@x.test'],[S,'s@x.test']])await q(`insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())`,[u,e]);
await q(`update public.profiles set role='teacher',account_status='active',full_name='Teacher' where id=$1`,[T]);
await q(`update public.profiles set account_status='active',full_name='Student' where id=$1`,[S]);

const read=async()=>(await as(db,T,`select public.coaching_settings_read() s`))[0].s;
const first=await read();
assert.deepEqual(first.dashboard.value.quickActions,['attendance','questions','admission','students','collect','verify-payments','cashclose']);
assert.deepEqual(first.dashboard.value.hiddenSections,[]);
assert.equal(first.dashboard.revision,0);
assert.equal(first.attendance.value.graceMinutes,10,'existing settings unchanged');

await as(db,T,`select public.coaching_settings_write('dashboard',$1,0,$2)`,[JSON.stringify({quickActions:['collect','attendance','alerts'],hiddenSections:['trend']}),id()]);
const second=await read();
assert.deepEqual(second.dashboard.value.quickActions,['collect','attendance','alerts']);
assert.deepEqual(second.dashboard.value.hiddenSections,['trend']);
assert.equal(second.dashboard.revision,1);

// Unknown ids, empty list, duplicates, extra keys and stale revisions are refused.
const bad=async(patch,rev=1)=>as(db,T,`select public.coaching_settings_write('dashboard',$1,$2,$3)`,[JSON.stringify(patch),rev,id()]);
await assert.rejects(bad({quickActions:['format-disk']}),/INVALID_SETTINGS/);
await assert.rejects(bad({quickActions:[]}),/INVALID_SETTINGS/);
await assert.rejects(bad({hiddenSections:['everything']}),/INVALID_SETTINGS/);
await assert.rejects(bad({colour:'red'}),/INVALID_SETTINGS/);
await assert.rejects(bad({quickActions:['collect','collect']}),/INVALID_SETTINGS|coaching_settings_dashboard_unique|check constraint/);
await assert.rejects(bad({quickActions:['collect']},0),/SETTINGS_REVISION_CONFLICT/);

// Students cannot read or change it; the change is audited.
await assert.rejects(as(db,S,`select public.coaching_settings_write('dashboard','{"quickActions":["collect"]}',1,$1)`,[id()]),/FORBIDDEN/);
assert.equal((await as(db,S,`select public.coaching_settings_read() s`))[0].s.dashboard,undefined);
assert.equal((await q(`select count(*)::int n from public.audit_logs where action='settings.dashboard.updated'`))[0].n,1);
console.log('v4 dashboard preferences: ok');
