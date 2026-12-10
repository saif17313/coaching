import {freshDb,as} from './pglite-harness.mjs';
import assert from 'node:assert/strict';
import {randomUUID as id} from 'node:crypto';

// Alert rules per batch and per Student override Settings → Alerts.
const {db}=await freshDb();
await db.exec('alter table public.enrollments disable trigger enrollment_owner_rules');
const q=async(sql,p=[])=>(await db.query(sql,p)).rows;
const T=id(),S=id(),O=id();
for(const [u,e] of [[T,'t@x.test'],[S,'s@x.test'],[O,'o@x.test']])await q(`insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())`,[u,e]);
await q(`update public.profiles set role='teacher',account_status='active',full_name='Office' where id=$1`,[T]);
for(const [u,n] of [[S,'Rahim'],[O,'Karim']])await q(`update public.profiles set account_status='active',full_name=$2 where id=$1`,[u,n]);
const [{b:B}]=await q(`insert into public.batches(code,name,capacity) values('HM','HSC Math',30) returning id b`);
await q(`insert into public.enrollments(student_id,batch_id,status,decided_at) values($1,$3,'active',now()),($2,$3,'active',now())`,[S,O,B]);
const [{s:SUB}]=await q(`insert into public.academic_subjects(batch_id,code,title,created_by) values($1,'HM','Higher Math',$2) returning id s`,[B,T]);
for(const d of ['2026-11-01','2026-11-03']){const [{c}]=await q(`insert into public.class_sessions(batch_id,subject_id,session_date,start_minute,end_minute,created_by,status) values($1,$2,$3,600,660,$4,'completed') returning id c`,[B,SUB,d,T]);
 for(const st of [S,O])await q(`insert into public.attendance_records(class_session_id,student_id,status,source,recorded_by) values($1,$2,'absent','manual',$3)`,[c,st,T]);}
const kinds=async s=>(await as(db,s,`select public.coaching_my_alerts() r`))[0].r.alerts.map(a=>a.kind);
assert.deepEqual(await kinds(S),[],'default streak is 3');
await as(db,T,`select public.coaching_alert_override_write('batch',$1,$2,$3)`,[B,JSON.stringify({absenceStreak:2}),id()]);
assert.deepEqual(await kinds(S),['absence'],'batch rule: 2 classes');assert.deepEqual(await kinds(O),['absence']);
await as(db,T,`select public.coaching_alert_override_write('student',$1,$2,$3)`,[O,JSON.stringify({enabled:false}),id()]);
assert.deepEqual(await kinds(O),[],'alerts switched off for this Student');assert.deepEqual(await kinds(S),['absence']);
await assert.rejects(as(db,T,`select public.coaching_alert_override_write('batch',$1,$2,$3)`,[B,JSON.stringify({absenceStreak:0}),id()]),/INVALID_INPUT/);
await assert.rejects(as(db,T,`select public.coaching_alert_override_write('batch',$1,$2,$3)`,[B,JSON.stringify({hack:true}),id()]),/INVALID_INPUT/);
const r=(await as(db,T,`select public.coaching_alert_overrides_read() r`))[0].r;assert.equal(r.overrides.length,2);
await as(db,T,`select public.coaching_alert_override_write('batch',$1,'{}',$2)`,[B,id()]);
assert.deepEqual(await kinds(S),[],'empty rule = back to defaults');
await assert.rejects(as(db,S,`select public.coaching_alert_overrides_read()`),/FORBIDDEN/);
console.log('v4 alert overrides: ok');
