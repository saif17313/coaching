import {freshDb,as} from './pglite-harness.mjs';
import assert from 'node:assert/strict';
import {randomUUID as id} from 'node:crypto';

// 20261228091100: marks (typed or scanned) and publishing work before the exam's time too
// (owner 2026-12-26: "স্ক্যান এলেই বসুক"). Before, they were refused with EXAM_NOT_HELD.
const {db}=await freshDb();
const q=async(sql,p=[])=>(await db.query(sql,p)).rows;
const T=id();await q(`insert into auth.users(id,email,email_confirmed_at) values($1,'t@x.test',now())`,[T]);
await q(`update public.profiles set role='teacher',account_status='active',full_name='Musa' where id=$1`,[T]);
const [{b:B}]=await q(`insert into public.batches(code,name,capacity,lifecycle_status,schedule_days,class_start_minute,class_end_minute) values('C8','Class 8',30,'running','{0,2}',960,1050) returning id b`);
const mk=async n=>(await as(db,T,`select public.coaching_create_offline_student($1,$2) r`,[n,id()]))[0].r.id;
const A=await mk('Alpha'),Bs=await mk('Beta');
for(const s of [A,Bs])await as(db,T,`select public.coaching_request_enrollment($1,$2,$3)`,[s,B,id()]);
await q(`update public.enrollments set status='active',decided_at=now() where batch_id=$1`,[B]);
const [{s:SUB}]=await q(`insert into public.academic_subjects(batch_id,code,title,created_by) values($1,'GM','Math',$2) returning id s`,[B,T]);
// the exam is tomorrow
const [{x:X}]=await q(`insert into public.exams(batch_id,subject_id,title,scheduled_at,max_marks,status,created_by) values($1,$2,'Class test',now()+interval '1 day',100,'published',$3) returning id x`,[B,SUB,T]);

await as(db,T,`select public.coaching_record_exam_result_parts($1,$2,'attempted',30,40,'',$3)`,[X,A,id()]);
await as(db,T,`select public.coaching_record_exam_attendance($1,$2,'absent',null,'',$3)`,[X,Bs,id()]);
const rows=await q(`select student_id,marks::float m,attendance from public.exam_results where exam_id=$1 order by marks nulls last`,[X]);
assert.deepEqual(rows.map(r=>[r.m,r.attendance]),[[70,'attempted'],[null,'absent']],'marks go in before the exam time');

await as(db,T,`select public.coaching_publish_exam_results($1,$2)`,[X,id()]);
assert.equal((await q(`select count(*)::int n from public.exam_results where exam_id=$1 and result_status='published'`,[X]))[0].n,2,'results publish before the exam time');

console.log('exam marks any time: ok');
