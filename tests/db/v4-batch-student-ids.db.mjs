import {freshDb,as} from './pglite-harness.mjs';
import assert from 'node:assert/strict';
import {randomUUID as id} from 'node:crypto';

// Global Student IDs (owner 2026-12-15): prefix + 3-digit serial at admission, unchanged by batch moves; finishing a batch and moving on.
const {db}=await freshDb();
const q=async(sql,p=[])=>(await db.query(sql,p)).rows;
const svc=async(sql,p=[])=>{await db.exec('begin');try{await db.query(`select set_config('request.jwt.claim.role','service_role',true)`);const r=(await db.query(sql,p)).rows;await db.exec('commit');return r;}catch(e){await db.exec('rollback');throw e;}};
const T=id();await q(`insert into auth.users(id,email,email_confirmed_at) values($1,'t@x.test',now())`,[T]);
await q(`update public.profiles set role='teacher',account_status='active',full_name='Office' where id=$1`,[T]);
const [{p:period}]=await q(`select to_char(now() at time zone 'Asia/Dhaka','YYYY-MM') p`);
const batch=async(code,name)=>{const [{b}]=await q(`insert into public.batches(code,name,capacity) values($1,$2,30) returning id b`,[code,name]);await as(db,T,`select public.coaching_add_batch_fee_rule($1,$2,150000,100000,7,'Fees',$3)`,[b,period,id()]);return b;};
const C8=await batch('C8','Class 8 Math'),C9=await batch('C9','Class 9 Math');
const mk=async n=>(await as(db,T,`select public.coaching_create_offline_student($1,$2) r`,[n,id()]))[0].r.id;
const num=async s=>(await q(`select admission_roll from public.student_admission_details where student_id=$1`,[s]))[0].admission_roll;
const S1=await mk('Abdullah Al Saif'),S2=await mk('Rahim Uddin');
// 2026-12-24: a new Student holds an internal 10-digit number until the first enrolment; a batch with no readable
// class (these have none) falls back to the prefix ID. SSC-year IDs: v5-ssc-student-ids.db.mjs.
assert.match(await num(S1),/^[1-9][0-9]{9}$/,'admission gives the internal number first');
await as(db,T,`select public.coaching_request_enrollment($1,$2,$3)`,[S1,C8,id()]);
await as(db,T,`select public.coaching_request_enrollment($1,$2,$3)`,[S2,C8,id()]);
const N1=await num(S1);assert.match(N1,/^1[0-9]{3}$/,'the first enrolment gives the prefix ID (prefix 1 + 3 digits)');assert.equal(Number(await num(S2)),Number(N1)+1,'serials are consecutive');
await q(`insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())`,[S1,N1+'@student-id.invalid']);
assert.equal((await svc(`select public.coaching_resolve_student_login($1) e`,[N1]))[0].e,N1+'@student-id.invalid');
// Finish Class 8, move to Class 9: the ID stays 1001.
await as(db,T,`select public.coaching_admission_fee_relief($1,$2,'waive',null,'Scholarship for test',$3)`,[S1,C8,id()]);
await q(`update public.enrollments set status='active',decided_at=now() where student_id=$1`,[S1]);
await as(db,T,`select public.coaching_complete_enrollment($1,$2,'Passed to Class 9',$3)`,[S1,C8,id()]);
await as(db,T,`select public.coaching_request_enrollment($1,$2,$3)`,[S1,C9,id()]);
assert.equal(await num(S1),N1,'batch move keeps the ID');
const ov=(await as(db,T,`select public.coaching_student_overview($1) r`,[S1]))[0].r;assert.equal(ov.batches.find(b=>b.code==='C8').enrollmentStatus,'completed');
// A new prefix applies to new admissions only; numbers already used are skipped.
await q(`insert into public.coaching_settings(key,value,updated_by) values('admission',jsonb_build_object('studentIdPrefix',2),$1) on conflict(key) do update set value=public.coaching_settings.value||jsonb_build_object('studentIdPrefix',2)`,[T]).catch(()=>{});
const S3=await mk('Karim Ali');await as(db,T,`select public.coaching_request_enrollment($1,$2,$3)`,[S3,C9,id()]);const n3=await num(S3);assert.match(n3,/^[12][0-9]{3}$/,'next ID uses the current prefix');
// Batch prefixes are retired.
await assert.rejects(as(db,T,`select public.coaching_batch_id_prefix($1,$2::smallint)`,[C9,5]),/GLOBAL_STUDENT_IDS/);
await assert.rejects(q(`update public.student_admission_details set admission_roll='1999' where student_id=$1`,[S3]),/STUDENT_NUMBER_IMMUTABLE/,'IDs never change by hand');
console.log('v4 global student IDs: ok');
