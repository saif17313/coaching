import {freshDb,as} from './pglite-harness.mjs';
import assert from 'node:assert/strict';
import {randomUUID as id} from 'node:crypto';

// Auto admission fee on enrollment, admission fee relief, and month fee adjustments (batch / one Student).
const {db}=await freshDb();
const q=async(sql,p=[])=>(await db.query(sql,p)).rows;
const T=id();await q(`insert into auth.users(id,email,email_confirmed_at) values($1,'t@x.test',now())`,[T]);
await q(`update public.profiles set role='teacher',account_status='active',full_name='Office' where id=$1`,[T]);
const [{b:B}]=await q(`insert into public.batches(code,name,capacity) values('HM','HSC Math',30) returning id b`);
const [{p:period}]=await q(`select to_char(now() at time zone 'Asia/Dhaka','YYYY-MM') p`);
await as(db,T,`select public.coaching_add_batch_fee_rule($1,$2,150000,100000,7,'Fees',$3)`,[B,period,id()]);
const mk=async n=>(await as(db,T,`select public.coaching_create_offline_student($1,$2) r`,[n,id()]))[0].r.id;
const S1=await mk('Abdullah Al Saif'),S2=await mk('Rahim Uddin'),S3=await mk('Karim Ali');
for(const s of [S1,S2,S3])await as(db,T,`select public.coaching_request_enrollment($1,$2,$3)`,[s,B,id()]);
const bill=async s=>(await q(`select md.id,md.amount_minor::int a,x.admission_minor::int adm,public.coaching_due_outstanding(md.id)::int o from public.monthly_dues md join public.student_due_breakdowns x on x.due_id=md.id where md.student_id=$1 and md.batch_id=$2`,[s,B]))[0];
assert.deepEqual([(await bill(S1)).a,(await bill(S1)).adm],[250000,100000],'assigning to the batch added tuition + admission fee');
// Admission fee relief.
await as(db,T,`select public.coaching_admission_fee_relief($1,$2,'discount',30000,'Sibling discount',$3)`,[S1,B,id()]);
assert.equal((await bill(S1)).o,220000);
await as(db,T,`select public.coaching_admission_fee_relief($1,$2,'waive',null,'Full scholarship',$3)`,[S2,B,id()]);
assert.equal((await bill(S2)).o,150000,'admission fee fully waived');
await assert.rejects(as(db,T,`select public.coaching_admission_fee_relief($1,$2,'discount',200000,'Too much',$3)`,[S3,B,id()]),/INVALID_AMOUNT/);
// Month adjustments: one Student discount, then whole batch "set to ৳1,000".
let r=(await as(db,T,`select public.coaching_month_fee_adjust($1,$2,$3,'discount',20000,'Missed two classes',$4) r`,[B,period,S3,id()]))[0].r;
assert.deepEqual([r.adjusted,r.totalMinor],[1,'20000']);assert.equal((await bill(S3)).o,230000);
r=(await as(db,T,`select public.coaching_month_fee_adjust($1,$2,null,'set',100000,'Fewer classes this month',$3) r`,[B,period,id()]))[0].r;
assert.equal(r.bills,3);
assert.equal((await bill(S2)).o,100000,'tuition set to 1,000 (admission part untouched; S2 admission waived)');
assert.equal((await bill(S1)).o,170000,'S1: 70,000 admission left + 1,000 tuition');
r=(await as(db,T,`select public.coaching_month_fee_adjust($1,$2,null,'off',null,'Eid holiday month',$3) r`,[B,period,id()]))[0].r;
assert.equal((await bill(S2)).o,0,'month off: nothing left for S2');assert.equal((await bill(S1)).o,70000,'S1 still owes the admission fee');
await assert.rejects(as(db,T,`select public.coaching_month_fee_adjust($1,'2031-01',null,'off',null,'Future month',$2)`,[B,id()]),/MONTH_NOT_BILLED/);
await assert.rejects(as(db,S1,`select public.coaching_month_fee_adjust($1,$2,null,'off',null,'Nope nope',$3)`,[B,period,id()]),/FORBIDDEN/);
// Turning the setting off stops the automatic fee.
await as(db,T,`select public.coaching_settings_write('admission',$1,0,$2)`,[JSON.stringify({autoAdmissionFee:false,oneBatchPerStudent:false}),id()]);
const [{b:B2}]=await q(`insert into public.batches(code,name,capacity) values('SM','SSC Math',30) returning id b`);
await as(db,T,`select public.coaching_add_batch_fee_rule($1,$2,120000,80000,7,'Fees',$3)`,[B2,period,id()]);
await as(db,T,`select public.coaching_request_enrollment($1,$2,$3)`,[S3,B2,id()]);
assert.equal((await q(`select count(*)::int n from public.monthly_dues where student_id=$1 and batch_id=$2`,[S3,B2]))[0].n,0);
console.log('v4 fee controls: ok');
