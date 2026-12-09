import {freshDb,as} from './pglite-harness.mjs';
import assert from 'node:assert/strict';
import {randomUUID as id} from 'node:crypto';
const {db}=await freshDb();
const q=async(sql,p=[])=>(await db.query(sql,p)).rows;
const T=id(),S1=id(),S2=id();
for(const [u,e] of [[T,'t@x.test'],[S1,'s1@x.test'],[S2,'s2@x.test']])await q(`insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())`,[u,e]);
await q(`update public.profiles set role='teacher',account_status='active' where id=$1`,[T]);
await q(`update public.profiles set account_status='active',full_name='Rahim' where id=$1`,[S1]);
await q(`update public.profiles set account_status='active',full_name='Karim' where id=$1`,[S2]);
const [{b:B}]=await q(`insert into public.batches(code,name,capacity) values('PHY','Physics',30) returning id b`);
for(const s of [S1,S2])await q(`insert into public.enrollments(student_id,batch_id,status,decided_at) values($1,$2,'active',now()-interval '40 days')`,[s,B]);
// Six past classes: S1 absent in the last two, S2 present throughout.
for(let i=6;i>=1;i--){const [{c}]=await q(`insert into public.class_sessions(batch_id,session_date,start_minute,end_minute,created_by) values($1,current_date-$2::int,600,660,$3) returning id c`,[B,i,T]);
 await q(`insert into public.attendance_records(class_session_id,student_id,status,source,recorded_by) values($1,$2,$3,'manual',$4),($1,$5,'present','manual',$4)`,[c,S1,i<=2?'absent':'present',T,S2]);}
// Guardian share
const link=(await as(db,T,`select public.coaching_guardian_share_write('create',$1,null,array['attendance','results'],168,'For father',$2) r`,[S1,id()]))[0].r;
assert.match(link.token,/^[A-Za-z0-9_-]{43}$/);
const view=(await as(db,null,`select public.coaching_public_guardian_view($1) v`,[link.token]))[0].v;
assert.equal(view.status,'valid');assert.equal(view.name,'Rahim');assert.ok(view.attendance&&view.results);
assert.ok(!('fees' in view)&&!('routine' in view),'only chosen sections are returned');
assert.ok(!JSON.stringify(view).includes('s1@x.test'),'no email');
assert.equal((await q(`select view_count from public.guardian_share_links where id=$1`,[link.id]))[0].view_count,1);
await assert.rejects(as(db,S1,`select public.coaching_guardian_share_write('create',$1,null,array['fees'],24,'',$2)`,[S2,id()]),/FORBIDDEN/);
await assert.rejects(as(db,T,`select public.coaching_guardian_share_write('create',$1,null,array['passwords'],24,'',$2)`,[S1,id()]),/INVALID_INPUT/);
await assert.rejects(as(db,T,`select public.coaching_guardian_share_write('create',$1,null,array['fees'],9999,'',$2)`,[S1,id()]),/INVALID_INPUT/);
await as(db,T,`select public.coaching_guardian_share_write('revoke',null,$1,null,null,'Phone lost',$2)`,[link.id,id()]);
assert.equal((await as(db,null,`select public.coaching_public_guardian_view($1) v`,[link.token]))[0].v.status,'revoked');
const l2=(await as(db,T,`select public.coaching_guardian_share_write('create',$1,null,array['fees'],24,'',$2) r`,[S1,id()]))[0].r;
await q(`update public.guardian_share_links set expires_at=now()-interval '1 minute' where id=$1`,[l2.id]);
assert.equal((await as(db,null,`select public.coaching_public_guardian_view($1) v`,[l2.token]))[0].v.status,'expired');
assert.equal((await as(db,null,`select public.coaching_public_guardian_view('x'||repeat('y',42)) v`))[0].v.status,'invalid');
await assert.rejects(as(db,null,`select * from public.guardian_share_links`),/permission denied/);
// Alerts + pauses
// Owner thresholds live in Settings → Alerts; this scenario uses a 2-class absence streak.
await as(db,T,`select public.coaching_settings_write('alerts',$1,0,$2)`,[JSON.stringify({absenceStreak:2}),id()]);
let al=(await as(db,T,`select public.coaching_alerts_current() r`))[0].r;
const s1abs=al.alerts.find(a=>a.studentId===S1&&a.kind==='absence');assert.ok(s1abs&&!s1abs.paused,'two consecutive absences raise an alert');
assert.ok(!al.alerts.some(a=>a.studentId===S2),'regular attendee has no alert');
await as(db,T,`select public.coaching_alert_pause_write('create',null,$1,$2)`,[JSON.stringify({studentId:S1,type:'absence',from:'2099-01-01',to:'2099-01-05',reason:'Exam leave'}),id()]);
al=(await as(db,T,`select public.coaching_alerts_current() r`))[0].r;assert.equal(al.alerts.find(a=>a.studentId===S1).paused,false,'future pause not active today');
assert.equal(al.pauses[0].state,'scheduled');
const [{d:today}]=await q(`select to_char(now() at time zone 'Asia/Dhaka','YYYY-MM-DD') d`);
const pz=(await as(db,T,`select public.coaching_alert_pause_write('create',null,$1,$2) r`,[JSON.stringify({studentId:S1,type:'all',from:today,reason:'Ill, doctor note'}),id()]))[0].r;
al=(await as(db,T,`select public.coaching_alerts_current() r`))[0].r;assert.equal(al.alerts.find(a=>a.studentId===S1).paused,true,'permanent all-type pause hides the alert');
assert.equal((await q(`select count(*)::int n from public.attendance_records where student_id=$1 and status='absent'`,[S1]))[0].n,2,'records unchanged by pausing');
await as(db,T,`select public.coaching_alert_pause_write('cancel',$1,'{}',$2)`,[pz.id,id()]);
al=(await as(db,T,`select public.coaching_alerts_current() r`))[0].r;assert.equal(al.alerts.find(a=>a.studentId===S1).paused,false,'resumes after cancel; computed on read, no backlog');
await assert.rejects(as(db,S1,`select public.coaching_alerts_current()`),/FORBIDDEN/);
console.log('guardian/alerts: all scenario assertions passed');
