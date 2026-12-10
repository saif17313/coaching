import {freshDb,as} from './pglite-harness.mjs';
import assert from 'node:assert/strict';
import {randomUUID as id} from 'node:crypto';

// 4-digit batch IDs (prefix + roll), finishing a batch, and moving to the next batch with a new ID and admission fee.
const {db}=await freshDb();
const q=async(sql,p=[])=>(await db.query(sql,p)).rows;
const svc=async(sql,p=[])=>{await db.exec('begin');try{await db.query(`select set_config('request.jwt.claim.role','service_role',true)`);const r=(await db.query(sql,p)).rows;await db.exec('commit');return r;}catch(e){await db.exec('rollback');throw e;}};
const T=id();await q(`insert into auth.users(id,email,email_confirmed_at) values($1,'t@x.test',now())`,[T]);
await q(`update public.profiles set role='teacher',account_status='active',full_name='Office' where id=$1`,[T]);
const [{p:period}]=await q(`select to_char(now() at time zone 'Asia/Dhaka','YYYY-MM') p`);
const batch=async(code,name)=>{const [{b}]=await q(`insert into public.batches(code,name,capacity) values($1,$2,30) returning id b`,[code,name]);await as(db,T,`select public.coaching_add_batch_fee_rule($1,$2,150000,100000,7,'Fees',$3)`,[b,period,id()]);return b;};
const C8=await batch('C8','Class 8 Math'),C9=await batch('C9','Class 9 Math');
await as(db,T,`select public.coaching_batch_id_prefix($1,$2::smallint)`,[C8,1]);
const mk=async n=>(await as(db,T,`select public.coaching_create_offline_student($1,$2) r`,[n,id()]))[0].r.id;
const S1=await mk('Abdullah Al Saif'),S2=await mk('Rahim Uddin');
const num=async s=>(await q(`select admission_roll from public.student_admission_details where student_id=$1`,[s]))[0].admission_roll;
assert.match(await num(S1),/^[1-9][0-9]{9}$/,'before a batch: registration number');
await as(db,T,`select public.coaching_request_enrollment($1,$2,$3)`,[S1,C8,id()]);
await as(db,T,`select public.coaching_request_enrollment($1,$2,$3)`,[S2,C8,id()]);
assert.equal(await num(S1),'1001');assert.equal(await num(S2),'1002','prefix 1 + roll');
// Login works with the batch ID (the login address does not need to change).
await q(`insert into auth.users(id,email,email_confirmed_at) values($1,'1001@student-id.invalid',now())`,[S1]);
assert.equal((await svc(`select public.coaching_resolve_student_login('1001') e`))[0].e,'1001@student-id.invalid');
// Finish Class 8 for S1 (needs an active enrollment), then assign Class 9: new ID, admission fee again.
await as(db,T,`select public.coaching_admission_fee_relief($1,$2,'waive',null,'Scholarship for test',$3)`,[S1,C8,id()]);
await q(`update public.enrollments set status='active',decided_at=now() where student_id=$1`,[S1]);
await as(db,T,`select public.coaching_complete_enrollment($1,$2,'Passed to Class 9',$3)`,[S1,C8,id()]);
await as(db,T,`select public.coaching_request_enrollment($1,$2,$3)`,[S1,C9,id()]);
const n2=await num(S1);assert.match(n2,/^2[0-9]{3}$/,'second batch got the next free prefix');assert.equal(n2,'2001');
assert.equal((await svc(`select public.coaching_resolve_student_login($1) e`,[n2]))[0].e,'1001@student-id.invalid','login follows the new ID');
assert.equal((await svc(`select public.coaching_resolve_student_login('1001') e`))[0].e,null,'old ID no longer signs in');
const adm=await q(`select md.batch_id,x.admission_minor::int a from public.monthly_dues md join public.student_due_breakdowns x on x.due_id=md.id where md.student_id=$1 order by md.batch_id`,[S1]);
assert.equal(adm.filter(r=>r.a===100000).length,2,'admission fee for each batch');
const ov=(await as(db,T,`select public.coaching_student_overview($1) r`,[S1]))[0].r;
assert.equal(ov.batches.find(b=>b.code==='C8').enrollmentStatus,'completed');assert.equal(ov.batches.find(b=>b.code==='C9').studentNumber,'2001');
// IDs are never reused; prefixes are unique.
const S3=await mk('Karim Ali');await as(db,T,`select public.coaching_request_enrollment($1,$2,$3)`,[S3,C8,id()]);assert.equal(await num(S3),'1003');
await assert.rejects(as(db,T,`select public.coaching_batch_id_prefix($1,$2::smallint)`,[C9,5]),/PREFIX_IN_USE/,'prefix fixed once IDs exist');
const C10=await batch('C10','Class 10 Math');await assert.rejects(as(db,T,`select public.coaching_batch_id_prefix($1,$2::smallint)`,[C10,1]),/PREFIX_TAKEN/);
await assert.rejects(q(`update public.student_admission_details set admission_roll='1999' where student_id=$1`,[S3]),/STUDENT_NUMBER_IMMUTABLE/,'IDs change only through batch assignment');
console.log('v4 batch student IDs: ok');
