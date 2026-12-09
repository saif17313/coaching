import {freshDb,as} from './pglite-harness.mjs';
import assert from 'node:assert/strict';
import {randomUUID as id} from 'node:crypto';

// Calendar feed: class days from the weekly routine (dated sessions override), exams by Dhaka date, scope per caller.
const {db}=await freshDb();
const q=async(sql,p=[])=>(await db.query(sql,p)).rows;
const T=id(),S1=id(),S2=id();
for(const [u,e] of [[T,'t@x.test'],[S1,'s1@x.test'],[S2,'s2@x.test']])await q(`insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())`,[u,e]);
await q(`update public.profiles set role='teacher',account_status='active',full_name='Teacher' where id=$1`,[T]);
for(const [u,n] of [[S1,'Rahim Uddin'],[S2,'Karim Ali']])await q(`update public.profiles set account_status='active',full_name=$2 where id=$1`,[u,n]);
const [{a:A}]=await q(`insert into public.batches(code,name,capacity) values('HM_A','HSC Math A',30) returning id a`);
const [{b:B}]=await q(`insert into public.batches(code,name,capacity) values('SM_B','SSC Math B',30) returning id b`);
const [{c:C}]=await q(`insert into public.batches(code,name,capacity,lifecycle_status) values('OLD','Old batch',30,'completed') returning id c`);
await q(`insert into public.enrollments(student_id,batch_id,status,decided_at) values($1,$2,'active',now()),($3,$4,'active',now())`,[S1,A,S2,B]);
const sub=async(b,code)=>(await q(`insert into public.academic_subjects(batch_id,code,title,created_by) values($1,$2,'Higher Math',$3) returning id`,[b,code,T]))[0].id;
const SA=await sub(A,'HM'),SB=await sub(B,'GM'),SC=await sub(C,'OLDX');
// 2026-12-13 is a Sunday (dow 0). Batch A: Sun + Tue 16:00–17:30. Batch B: Mon 10:00–11:00. Completed batch C: Sun.
const slot=async(b,s,d,st,en)=>(await q(`insert into public.routine_slots(batch_id,subject_id,day_of_week,start_minute,end_minute,room,created_by) values($1,$2,$3,$4,$5,'2',$6) returning id`,[b,s,d,st,en,T]))[0].id;
const A1=await slot(A,SA,0,960,1050);await slot(A,SA,2,960,1050);await slot(B,SB,1,600,660);await slot(C,SC,0,600,660);
// Sunday 2026-12-20 class cancelled; an extra class on Saturday 2026-12-19.
const [{s:X}]=await q(`insert into public.class_sessions(batch_id,subject_id,routine_slot_id,session_date,start_minute,end_minute,created_by,status) values($1,$2,$3,'2026-12-20',960,1050,$4,'cancelled') returning id s`,[A,SA,A1,T]);
const [{s:Y}]=await q(`insert into public.class_sessions(batch_id,subject_id,session_date,start_minute,end_minute,created_by,status,topic) values($1,$2,'2026-12-19',900,990,$3,'completed','Revision') returning id s`,[A,SA,T]);
await q(`insert into public.attendance_records(class_session_id,student_id,status,source,recorded_by) values($1,$2,'present','manual',$3)`,[Y,S1,T]);
await q(`insert into public.exams(batch_id,subject_id,title,scheduled_at,max_marks,status,created_by,duration_minutes) values($1,$2,'Weekly test','2026-12-15 04:00:00+00',50,'published',$3,90),($1,$2,'Draft test','2026-12-16 04:00:00+00',50,'draft',$3,null)`,[A,SA,T]);



const pub=(await as(db,null,`select public.coaching_calendar_feed('2026-12-13','2026-12-20') f`).catch(()=>null))?.[0]?.f;
const [{d:D}]=await q(`insert into public.batches(code,name,capacity,schedule_days,class_start_minute,class_end_minute) values('C8_D','Class 8 Math D',30,'{5}',900,960) returning id d`);
const staff=(await as(db,T,`select public.coaching_calendar_feed('2026-12-13','2026-12-20') f`))[0].f;
assert.equal(staff.scope,'staff');
assert.deepEqual(staff.batches.map(b=>b.code).sort(),['C8_D','HM_A','SM_B'],'completed batches are not on the calendar');
assert.deepEqual(staff.classes.filter(c=>c.batchId===D).map(c=>c.date+' '+c.start+'-'+c.end),['2026-12-18 15:00-16:00'],'batch days/time used when there is no routine');void D;
const aDays=staff.classes.filter(c=>c.batchId===A).map(c=>c.date+':'+c.status);
assert.deepEqual(aDays,['2026-12-13:scheduled','2026-12-15:scheduled','2026-12-19:completed','2026-12-20:cancelled'],'routine days + extra class + cancelled class');
assert.equal(staff.classes.find(c=>c.date==='2026-12-13').start,'16:00');assert.equal(staff.classes.find(c=>c.date==='2026-12-13').end,'17:30');
assert.equal(staff.exams.length,2,'staff sees drafts');assert.equal(staff.exams[0].start,'10:00','Dhaka time');assert.equal(staff.exams[0].end,'11:30');
const mine=(await as(db,S1,`select public.coaching_calendar_feed('2026-12-13','2026-12-20') f`))[0].f;
assert.equal(mine.scope,'student');assert.deepEqual(mine.batches.map(b=>b.code),['HM_A'],'own batch only');
assert.equal(mine.exams.length,1,'no drafts for Students');assert.equal(mine.classes.find(c=>c.date==='2026-12-19').mark,'present');
const other=(await as(db,S2,`select public.coaching_calendar_feed('2026-12-13','2026-12-20') f`))[0].f;
assert.ok(other.classes.every(c=>c.batchId===B)&&other.classes.every(c=>c.mark===null));
assert.ok(pub,'anonymous visitors can read the calendar');{assert.equal(pub.scope,'public');assert.ok(pub.classes.every(c=>c.mark===null&&c.topic===''));}
await assert.rejects(as(db,T,`select public.coaching_calendar_feed('2026-12-01','2027-03-01')`),/INVALID_WINDOW/);
void X;
console.log('v4 calendar feed: ok');
