import {freshDb,as} from './pglite-harness.mjs';
import assert from 'node:assert/strict';
import {randomUUID as id} from 'node:crypto';

// Owner 2026-12-24: Student ID = last two digits of the SSC exam year + a 3-digit serial (Class 9 in 2026 → 28001).
// Moving up is a new enrolment with the same ID; leavers keep theirs; each SSC year starts at 001.
const {db}=await freshDb();
const q=async(sql,p=[])=>(await db.query(sql,p)).rows;
const T=id();await q(`insert into auth.users(id,email,email_confirmed_at) values($1,'t@x.test',now())`,[T]);
await q(`update public.profiles set role='teacher',account_status='active',full_name='Office' where id=$1`,[T]);
const [{p:period}]=await q(`select to_char(now() at time zone 'Asia/Dhaka','YYYY-MM') p`);
const batch=async(code,level,session='',starts=null)=>{const [{b}]=await q(`insert into public.batches(code,name,capacity,academic_level,academic_session,starts_on) values($1,$1,30,$2,$3,$4) returning id b`,[code,level,session,starts]);await as(db,T,`select public.coaching_add_batch_fee_rule($1,$2,150000,100000,7,'Fees',$3)`,[b,period,id()]);return b;};
const mk=async n=>(await as(db,T,`select public.coaching_create_offline_student($1,$2) r`,[n,id()]))[0].r.id;
const num=async s=>(await q(`select admission_roll from public.student_admission_details where student_id=$1`,[s]))[0].admission_roll;
const join=(s,b)=>as(db,T,`select public.coaching_request_enrollment($1,$2,$3)`,[s,b,id()]);

const C9=await batch('C9-26','Class 9','2026');
const C10=await batch('C10-26','Class 10','2026');
const C10n=await batch('C10-27','Class 10','','2027-01-01');
const C6=await batch('C6-26','Class 6','Session 2026');
const LEG=await batch('LEG','SSC 2029');
const ODD=await batch('ODD','Spoken English');
const SPLIT=await batch('SPLIT','SSC','2026-2027');
const SESS=await batch('SESS','','SSC 2030');

const L=[];for(const n of ['Arif Hasan','Bina Akter','Chandan Roy','Dilara Khan','Emon Ali','Farhana Islam','Golam Rabbi'])L.push(await mk(n));
const [A,B,C,D,E,F,G]=L;
assert.match(await num(A),/^[1-9][0-9]{9}$/,'no ID before the first batch');
await join(A,C9);await join(B,C9);
assert.equal(await num(A),'28001','Class 9 in 2026 sits SSC 2028');
assert.equal(await num(B),'28002','next serial in the same SSC year');
await join(C,C10);assert.equal(await num(C),'27001','Class 10 in 2026 sits SSC 2027, own serial from 001');
await join(D,C10n);assert.equal(await num(D),'28003','a batch starting 2027 for Class 10 is SSC 2028');
await join(E,C6);assert.equal(await num(E),'31001','Class 6 in 2026 sits SSC 2031');
await join(F,LEG);assert.equal(await num(F),'29001','a batch named SSC 2029 uses that year');
await join(G,ODD);assert.match(await num(G),/^1[0-9]{3}$/,'no readable class: the centre-wide prefix ID as before');

// Moving up: finish Class 9, join Class 10. Same ID.
await as(db,T,`select public.coaching_admission_fee_relief($1,$2,'waive',null,'Scholarship for test',$3)`,[A,C9,id()]);
await q(`update public.enrollments set status='active',decided_at=now() where student_id=$1`,[A]);
await as(db,T,`select public.coaching_complete_enrollment($1,$2,'Passed to Class 10',$3)`,[A,C9,id()]);
await join(A,C10);
assert.equal(await num(A),'28001','re-admission to the next class keeps the ID');

// The ID signs in, and it is never set by hand.
await q(`insert into auth.users(id,email,email_confirmed_at) values($1,'28001@student-id.invalid',now())`,[A]);
await db.exec('begin');await db.query(`select set_config('request.jwt.claim.role','service_role',true)`);
const [{e}]=(await db.query(`select public.coaching_resolve_student_login('28001') e`)).rows;await db.exec('commit');
assert.equal(e,'28001@student-id.invalid');
await assert.rejects(q(`update public.student_admission_details set admission_roll='28999' where student_id=$1`,[B]),/STUDENT_NUMBER_IMMUTABLE/);

// The batch page shows the batch's SSC year and the next free ID.
const yr=async b=>(await q(`select public.coaching__batch_ssc_year($1) y`,[b]))[0].y;
assert.equal(await yr(SPLIT),null,'"SSC" with session 2026-2027 has no SSC year (not 2026)');
assert.equal(await yr(SESS),2030,'"SSC 2030" in the session is read');
const st=(await as(db,T,`select public.coaching_batch_id_status($1) r`,[C9]))[0].r;
assert.equal(st.sscYear,2028);assert.equal(st.nextId,'28004');
console.log('v5 SSC-year student IDs: ok');
