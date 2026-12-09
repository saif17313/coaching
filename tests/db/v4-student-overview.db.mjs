import {freshDb,as} from './pglite-harness.mjs';
import assert from 'node:assert/strict';
import {randomUUID as id} from 'node:crypto';

// Staff Student overview and batch roster: joins enrollments, attendance, exam results and dues per batch.
const {db}=await freshDb();
// Multi-batch scenario: the owner's one-batch / admission-fee rules (settings, 2026-12-10) are tested in v4-admission-rules.
await db.exec('alter table public.enrollments disable trigger enrollment_owner_rules');
const q=async(sql,p=[])=>(await db.query(sql,p)).rows;
const T=id(),S1=id(),S2=id();
for(const [u,e] of [[T,'t@x.test'],[S1,'s1@x.test'],[S2,'s2@x.test']])await q(`insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())`,[u,e]);
await q(`update public.profiles set role='teacher',account_status='active',full_name='Teacher' where id=$1`,[T]);
for(const [u,n] of [[S1,'Rahim Uddin'],[S2,'Karim Ali']])await q(`update public.profiles set account_status='active',full_name=$2 where id=$1`,[u,n]);
const [{a:A}]=await q(`insert into public.batches(code,name,capacity) values('PHY_A','Physics A',30) returning id a`);
const [{b:B}]=await q(`insert into public.batches(code,name,capacity) values('MATH_B','Math B',30) returning id b`);
await q(`insert into public.enrollments(student_id,batch_id,status,decided_at) values($1,$2,'active',now()),($1,$3,'active',now()),($4,$3,'active',now())`,[S1,A,B,S2]);
const [{s:SUB}]=await q(`insert into public.academic_subjects(batch_id,code,title,created_by) values($1,'PHY','Physics',$2) returning id s`,[A,T]);
const sess=async(d,st='completed')=>(await q(`insert into public.class_sessions(batch_id,subject_id,session_date,start_minute,end_minute,created_by,status,topic) values($1,$2,$3,600,660,$4,$5,'Vectors') returning id`,[A,SUB,d,T,st]))[0].id;
const s1=await sess('2026-12-01'),s2=await sess('2026-12-03'),s3=await sess('2026-12-05'),cx=await sess('2026-12-07','cancelled');
for(const [sid,st] of [[s1,'present'],[s2,'late'],[s3,'absent'],[cx,'present']])
 await q(`insert into public.attendance_records(class_session_id,student_id,status,source,recorded_by) values($1,$2,$3,'manual',$4)`,[sid,S1,st,T]);
const [{x:EX}]=await q(`insert into public.exams(batch_id,subject_id,title,scheduled_at,max_marks,status,created_by) values($1,$2,'Vector test',now(),50,'published',$3) returning id x`,[A,SUB,T]);
await q(`insert into public.exam_results(exam_id,student_id,marks,result_status,rank) values($1,$2,42,'published',1)`,[EX,S1]);

const ov=(await as(db,T,`select public.coaching_student_overview($1) o`,[S1]))[0].o;
assert.equal(ov.student.fullName,'Rahim Uddin');
assert.equal(ov.batches.length,2,'both batches listed');
const phy=ov.batches.find(b=>b.code==='PHY_A');
assert.deepEqual([phy.present,phy.late,phy.absent,phy.excused],[1,1,1,0],'cancelled class is not counted');
assert.equal(phy.outstandingMinor,'0');
assert.equal(ov.attendance.length,3);assert.equal(ov.attendance[0].date,'2026-12-05','newest first');
assert.equal(ov.results.length,1);assert.equal(Number(ov.results[0].marks),42);assert.equal(ov.results[0].published,true);

const roster=(await as(db,T,`select public.coaching_batch_roster($1) r`,[A]))[0].r.students;
assert.equal(roster.length,1);assert.equal(roster[0].fullName,'Rahim Uddin');assert.equal(roster[0].present,1);
assert.equal((await as(db,T,`select public.coaching_batch_roster($1) r`,[B]))[0].r.students.length,2);

await assert.rejects(as(db,S1,`select public.coaching_student_overview($1)`,[S1]),/FORBIDDEN/);
await assert.rejects(as(db,S2,`select public.coaching_batch_roster($1)`,[A]),/FORBIDDEN/);
await assert.rejects(as(db,T,`select public.coaching_student_overview($1)`,[T]),/STUDENT_NOT_FOUND/);
await assert.rejects(as(db,T,`select public.coaching_batch_roster($1)`,[id()]),/BATCH_NOT_FOUND/);
console.log('v4 student overview + batch roster: ok');
