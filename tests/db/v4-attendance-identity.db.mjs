import {freshDb,as} from './pglite-harness.mjs';
import assert from 'node:assert/strict';
import {randomUUID as id} from 'node:crypto';

const {db}=await freshDb();
// Multi-batch scenario: the owner's one-batch / admission-fee rules (settings, 2026-12-10) are tested in v4-admission-rules.
await db.exec('alter table public.enrollments disable trigger enrollment_owner_rules');
const q=async(sql,p=[])=>(await db.query(sql,p)).rows;
const T=id(),S1=id(),S2=id(),S3=id();
for(const [u,e] of [[T,'t@x.test'],[S1,'s1@x.test'],[S2,'s2@x.test'],[S3,'s3@x.test']])await q(`insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())`,[u,e]);
await q(`update public.profiles set role='teacher',account_status='active',full_name='Teacher' where id=$1`,[T]);
for(const [u,n] of [[S1,'Rahim Uddin'],[S2,'Karim Ali'],[S3,'Other Batch']])await q(`update public.profiles set account_status='active',full_name=$2 where id=$1`,[u,n]);
const [{a:A}]=await q(`insert into public.batches(code,name,capacity) values('PHY_A','Physics A',30) returning id a`);
const [{b:B}]=await q(`insert into public.batches(code,name,capacity) values('MATH_B','Math B',30) returning id b`);
const [{c:C}]=await q(`insert into public.batches(code,name,capacity) values('CHEM_C','Chem C',30) returning id c`);
for(const [s,b] of [[S1,A],[S1,B],[S2,A],[S3,C]])await q(`insert into public.enrollments(student_id,batch_id,status,decided_at) values($1,$2,'active',now()-interval '30 days')`,[s,b]);
const [{m:nowMin,d:today}]=await q(`select (extract(hour from public.coaching_dhaka_now())*60+extract(minute from public.coaching_dhaka_now()))::int m, to_char(public.coaching_dhaka_now(),'YYYY-MM-DD') d`);
const start=Math.max(0,nowMin-5),end=Math.min(1440,start+60);
const mk=async(b,s,e,d=today)=>(await q(`insert into public.class_sessions(batch_id,session_date,start_minute,end_minute,created_by) values($1,$2,$3,$4,$5) returning id`,[b,d,s,e,T]))[0].id;
const sessA=await mk(A,start,end),sessB=await mk(B,start,end); // overlapping Physics A + Math B
const future=await mk(A,start,end,'2099-01-01');

// Token backfill/trigger
const tokens=await q(`select student_id,token from public.student_id_tokens where status='active'`);
assert.equal(tokens.length,3,'every student got exactly one token automatically');
const card=(await as(db,T,`select public.coaching_student_id_card($1) c`,[S1]))[0].c;
assert.match(card.token,/^[A-Za-z0-9_-]{43}$/);assert.equal(card.batches.length,2);
const tok1=card.token,tok3=tokens.find(t=>t.student_id===S3).token;
// Student can read own card, not others
assert.equal((await as(db,S1,`select public.coaching_student_id_card(null) c`))[0].c.token,tok1);
await assert.rejects(as(db,S1,`select public.coaching_student_id_card($1)`,[S2]),/FORBIDDEN/);
// Public verify (anon): allowlisted only
const pub=(await as(db,null,`select public.coaching_public_verify_student($1) v`,[tok1]))[0].v;
assert.equal(pub.status,'valid');assert.equal(pub.name,'Rahim Uddin');assert.ok(!('studentId' in pub)&&!('token' in pub));
assert.match(pub.maskedId,/^•+\d{2,4}$/,'4-digit batch IDs show only the last 2 digits publicly');
assert.equal((await as(db,null,`select public.coaching_public_verify_student('x'||repeat('a',42)) v`))[0].v.status,'invalid');
// Anon cannot call staff functions
await assert.rejects(as(db,null,`select public.coaching_attendance_scan($1,null,$2)`,[tok1,id()]),/permission denied/);

// Scan without session: two overlapping current sessions -> must choose, never auto multi-mark
let r=(await as(db,T,`select public.coaching_attendance_scan($1,null,$2) r`,[tok1,id()]))[0].r;
assert.equal(r.outcome,'choose_session');assert.equal(r.sessions.length,2);
assert.equal((await q(`select count(*)::int n from public.attendance_records`))[0].n,0,'no write when choice is needed');
// Scan with selected session
r=(await as(db,T,`select public.coaching_attendance_scan($1,$2,$3) r`,[tok1,sessA,id()]))[0].r;
assert.equal(r.outcome,'recorded');assert.equal(r.status,'present');
// Rescan = duplicate, no change
r=(await as(db,T,`select public.coaching_attendance_scan($1,$2,$3) r`,[tok1,sessA,id()]))[0].r;assert.equal(r.outcome,'duplicate');
// Same student in Math B independently
r=(await as(db,T,`select public.coaching_attendance_scan($1,$2,$3) r`,[tok1,sessB,id()]))[0].r;assert.equal(r.outcome,'recorded');
// Wrong batch student
r=(await as(db,T,`select public.coaching_attendance_scan($1,$2,$3) r`,[tok3,sessA,id()]))[0].r;assert.equal(r.outcome,'not_eligible');
// Single current session auto-records (S2 only enrolled in A)
const tok2=tokens.find(t=>t.student_id===S2).token;
r=(await as(db,T,`select public.coaching_attendance_scan($1,null,$2) r`,[tok2,id()]))[0].r;assert.equal(r.outcome,'recorded');
// Idempotent replay of same operation id
const op=id();const r1=(await as(db,T,`select public.coaching_attendance_scan($1,$2,$3) r`,[tok3,sessA,op]))[0].r;
const r2=(await as(db,T,`select public.coaching_attendance_scan($1,$2,$3) r`,[tok3,sessA,op]))[0].r;assert.deepEqual(r1,r2);

// Roster + manual marks + revision conflict
let roster=(await as(db,T,`select public.coaching_attendance_roster($1) r`,[sessA]))[0].r;
assert.equal(roster.students.length,2);
const s2row=roster.students.find(s=>s.studentId===S2);
r=(await as(db,T,`select public.coaching_attendance_mark($1,$2,'',$3) r`,[sessA,JSON.stringify([{studentId:S2,status:'late',expectedRevision:s2row.revision}]),id()]))[0].r;
assert.equal(r.applied,1);
r=(await as(db,T,`select public.coaching_attendance_mark($1,$2,'',$3) r`,[sessA,JSON.stringify([{studentId:S2,status:'absent',expectedRevision:s2row.revision}]),id()]))[0].r;
assert.equal(r.applied,0);assert.equal(r.conflicts.length,1,'stale revision reported');
await assert.rejects(as(db,T,`select public.coaching_attendance_mark($1,$2,'',$3)`,[sessA,JSON.stringify([{studentId:S3,status:'present'}]),id()]),/STUDENT_NOT_ELIGIBLE/);
await assert.rejects(as(db,T,`select public.coaching_attendance_mark($1,$2,'',$3)`,[future,JSON.stringify([{studentId:S1,status:'present'}]),id()]),/SESSION_IN_FUTURE/);
// Students cannot mark
await assert.rejects(as(db,S1,`select public.coaching_attendance_mark($1,$2,'',$3)`,[sessA,JSON.stringify([{studentId:S1,status:'present'}]),id()]),/FORBIDDEN/);

// Finalize: B has S1 recorded; finalize A with 'absent' policy (no unmarked left). Then correction needs reason.
r=(await as(db,T,`select public.coaching_attendance_finalize($1,'absent',$2) r`,[sessA,id()]))[0].r;assert.equal(r.finalized,true);
await assert.rejects(as(db,T,`select public.coaching_attendance_finalize($1,'absent',$2)`,[sessA,id()]),/ALREADY_FINALIZED/);
await assert.rejects(as(db,T,`select public.coaching_attendance_mark($1,$2,'',$3)`,[sessA,JSON.stringify([{studentId:S2,status:'present'}]),id()]),/CORRECTION_REASON_REQUIRED/);
r=(await as(db,T,`select public.coaching_attendance_mark($1,$2,'Teacher saw student',$3) r`,[sessA,JSON.stringify([{studentId:S2,status:'present'}]),id()]))[0].r;assert.equal(r.applied,1);
r=(await as(db,T,`select public.coaching_attendance_scan($1,$2,$3) r`,[tok1,sessA,id()]))[0].r;assert.equal(r.outcome,'duplicate','rescan after finalize does not change status');

// Summary for student self
const sum=(await as(db,S1,`select public.coaching_attendance_summary(null) s`))[0].s;
assert.equal(sum.batches.length,2);assert.ok(sum.batches.every(b=>b.rate===100));
await assert.rejects(as(db,S1,`select public.coaching_attendance_summary($1)`,[S2]),/FORBIDDEN/);
// Day view
const day=(await as(db,T,`select public.coaching_attendance_day($1::date) d`,[today]))[0].d;assert.equal(day.sessions.length,2);

// Leave -> excused on finalize
await as(db,T,`select public.coaching_attendance_leave_write('create',null,$1,$2)`,[JSON.stringify({studentId:S1,from:today,to:today,note:'Ill'}),id()]);
const sessA2=await mk(A,Math.max(0,start-1),end);
r=(await as(db,T,`select public.coaching_attendance_finalize($1,'absent',$2) r`,[sessA2,id()]))[0].r;assert.equal(r.markedFromUnmarked,2);
const st=await q(`select student_id,status from public.attendance_records where class_session_id=$1`,[sessA2]);
assert.equal(st.find(x=>x.student_id===S1).status,'excused');assert.equal(st.find(x=>x.student_id===S2).status,'absent');

// Revoke + reissue
await as(db,T,`select public.coaching_student_id_token_write($1,'reissue','Lost card',$2)`,[S1,id()]);
assert.equal((await as(db,null,`select public.coaching_public_verify_student($1) v`,[tok1]))[0].v.status,'revoked');
await assert.rejects(as(db,T,`select public.coaching_attendance_scan($1,$2,$3)`,[tok1,sessB,id()]),/TOKEN_REVOKED/);
const newTok=(await as(db,T,`select public.coaching_student_id_card($1) c`,[S1]))[0].c.token;assert.notEqual(newTok,tok1);
assert.equal((await q(`select count(*)::int n from public.student_id_tokens where student_id=$1`,[S1]))[0].n,2);

// Settings: write, revision conflict, invalid, disable QR
const set=(await as(db,T,`select public.coaching_settings_read() s`))[0].s;assert.equal(set.attendance.value.graceMinutes,10);assert.equal(set.attendance.revision,0);
await as(db,T,`select public.coaching_settings_write('attendance','{"graceMinutes":5}',0,$1)`,[id()]);
await assert.rejects(as(db,T,`select public.coaching_settings_write('attendance','{"graceMinutes":6}',0,$1)`,[id()]),/SETTINGS_REVISION_CONFLICT/);
await assert.rejects(as(db,T,`select public.coaching_settings_write('attendance','{"graceMinutes":999}',1,$1)`,[id()]),/INVALID_SETTINGS/);
await assert.rejects(as(db,T,`select public.coaching_settings_write('attendance','{"bogus":true}',1,$1)`,[id()]),/INVALID_SETTINGS/);
await as(db,T,`select public.coaching_settings_write('attendance','{"qrEnabled":false}',1,$1)`,[id()]);
await assert.rejects(as(db,T,`select public.coaching_attendance_scan($1,$2,$3)`,[newTok,sessB,id()]),/ATTENDANCE_DISABLED/);
await assert.rejects(as(db,S1,`select public.coaching_settings_write('attendance','{"qrEnabled":true}',2,$1)`,[id()]),/FORBIDDEN/);
await as(db,T,`select public.coaching_settings_write('studentId','{"publicVerification":false}',0,$1)`,[id()]);
assert.equal((await as(db,null,`select public.coaching_public_verify_student($1) v`,[newTok]))[0].v.status,'disabled');
// Direct table access is closed
await assert.rejects(as(db,T,`select * from public.attendance_records`),/permission denied/);
await assert.rejects(as(db,null,`select * from public.student_id_tokens`),/permission denied/);
console.log('slice1: all scenario assertions passed');
