import {freshDb,as} from './pglite-harness.mjs';
import assert from 'node:assert/strict';
import {randomUUID as id} from 'node:crypto';

// Plan v3 phase 6: one timetable of every running batch, with the class, time changes, a batch break,
// Students on a break and two batches at the same time.
const {db}=await freshDb();
const q=async(sql,p=[])=>(await db.query(sql,p)).rows;
const T=id();await q(`insert into auth.users(id,email,email_confirmed_at) values($1,'t@x.test',now())`,[T]);
await q(`update public.profiles set role='teacher',account_status='active',full_name='Office' where id=$1`,[T]);
const batch=async(code,name,cls,days,st,en)=>(await q(`insert into public.batches(code,name,capacity,lifecycle_status,academic_level,schedule_days,class_start_minute,class_end_minute)
 values($1,$2,30,'running',$3,$4,$5,$6) returning id b`,[code,name,cls,days,st,en]))[0].b;
// Week of Sunday 7 March 2027 (0 = Sunday, 2 = Tuesday).
const P=await batch('PH9','Physics 9','Class 9','{0,2}',960,1050);   // 16:00–17:30
const C=await batch('CH10','Chemistry 10','Class 10','{0}',1020,1080); // 17:00–18:00, meets Physics on Sunday
const M=await batch('MA9','Math 9','Class 9','{2}',960,1020);          // 16:00–17:00, batch break in March
await as(db,T,`select public.coaching_set_billing_month($1,'2027-03',false,'Exam break',$2)`,[M,id()]);
await as(db,T,`select public.coaching_set_schedule_override($1,'2027-03-09','2027-03-09','{2}'::smallint[],1080,1170,'Teacher away',$2)`,[P,id()]);
const S=(await as(db,T,`select public.coaching_create_offline_student('Sumi',$1) r`,[id()]))[0].r.id;
await as(db,T,`select public.coaching_request_enrollment($1,$2,$3)`,[S,C,id()]);
await q(`update public.enrollments set status='active',decided_at=now() where batch_id=$1`,[C]);
await q(`insert into public.enrollment_pauses(student_id,batch_id,from_period,to_period,keep_exam_fee,reason,paid_handling,created_by) values($1,$2,'2027-03','2027-03',false,'Illness','none',$3)`,[S,C,T]);

const tt=(await as(db,T,`select public.coaching_batch_timetable('2027-03-07','2027-03-13') r`))[0].r;
assert.deepEqual(tt.batches.map(b=>[b.name,b.className]),[['Chemistry 10','Class 10'],['Math 9','Class 9'],['Physics 9','Class 9']]);
const at=(date,name)=>tt.classes.find(c=>c.date===date&&c.batchName===name);
assert.equal(tt.classes.length,4,'Sun: Physics + Chemistry; Tue: Physics (changed) + Math');
assert.equal(at('2027-03-07','Physics 9').clash,true,'16:00–17:30 meets 17:00–18:00');
assert.equal(at('2027-03-07','Chemistry 10').clash,true);
const tue=at('2027-03-09','Physics 9');
assert.deepEqual([tue.start,tue.end,tue.changed,tue.clash],['18:00','19:30',true,false],'time change moves it away from Math');
const m=at('2027-03-09','Math 9');
assert.deepEqual([m.batchBreak,m.clash],[true,false],'a batch on a break never counts as a clash');
const c=at('2027-03-07','Chemistry 10');
assert.deepEqual([c.enrolled,c.onBreak,c.className],[1,1,'Class 10']);

// A batch break never makes the other batch clash either.
await as(db,T,`select public.coaching_set_schedule_override($1,'2027-03-16','2027-03-16','{2}'::smallint[],960,1050,'Back to normal',$2)`,[P,id()]);
const w2=(await as(db,T,`select public.coaching_batch_timetable('2027-03-14','2027-03-20') r`))[0].r;
assert.equal(w2.classes.find(x=>x.date==='2027-03-16'&&x.batchName==='Physics 9').clash,false,'Math is on a break that month');

// Limits and access.
await assert.rejects(as(db,T,`select public.coaching_batch_timetable('2027-03-07','2027-05-07')`),/INVALID_INPUT/);
await assert.rejects(as(db,T,`select public.coaching_batch_timetable('2027-03-07','2027-03-01')`),/INVALID_INPUT/);
await assert.rejects(as(db,S,`select public.coaching_batch_timetable('2027-03-07','2027-03-13')`),/FORBIDDEN|permission denied/);
console.log('ok batch timetable');
