import {freshDb,as} from './pglite-harness.mjs';
import assert from 'node:assert/strict';
import {randomUUID as id} from 'node:crypto';

// Plan v3 phase 3: several batches per Student by default, and an admission-fee choice (full / discount / none) per batch.
const {db}=await freshDb();
const q=async(sql,p=[])=>(await db.query(sql,p)).rows;
const T=id();await q(`insert into auth.users(id,email,email_confirmed_at) values($1,'t@x.test',now())`,[T]);
await q(`update public.profiles set role='teacher',account_status='active',full_name='Office' where id=$1`,[T]);
const mkBatch=async(code)=>(await q(`insert into public.batches(code,name,capacity,lifecycle_status) values($1,$1,30,'running') returning id b`,[code]))[0].b;
const A=await mkBatch('PHY'),B=await mkBatch('CHEM'),C=await mkBatch('MATH'),D=await mkBatch('BIO');
const [{p:m}]=await q(`select to_char(now() at time zone 'Asia/Dhaka','YYYY-MM') p`);
for(const b of [A,B,C,D])await as(db,T,`select public.coaching_add_batch_fee_rule($1,$2,100000,200000,7,'Fees',$3)`,[b,m,id()]);
const S=(await as(db,T,`select public.coaching_create_offline_student('Tania Islam',$1) r`,[id()]))[0].r.id;
const choose=(b,mode,vk,v,reason)=>as(db,T,`select public.coaching_set_admission_fee_choice($1,$2,$3,$4,$5,$6,$7) r`,[S,b,mode,vk,v,reason,id()]).then(r=>r[0].r);
const enrol=b=>as(db,T,`select public.coaching_request_enrollment($1,$2,$3)`,[S,b,id()]);
const adm=async b=>(await q(`select md.amount_minor::int amount,x.admission_minor::int adm,public.coaching_due_outstanding(md.id)::int o
 from public.monthly_dues md join public.student_due_breakdowns x on x.due_id=md.id where md.student_id=$1 and md.batch_id=$2`,[S,b]))[0];

// 1. Default setting: several batches allowed.
assert.equal((await as(db,T,`select public.coaching_settings_read() r`))[0].r.admission.value.oneBatchPerStudent,false);

// 2. Choices saved before the batch is added: applied when the automatic admission fee lands on the bill.
let r=await choose(A,'full',null,null,'');assert.equal(r.applied,false);
r=await choose(B,'waive',null,null,'Sibling already admitted');assert.equal(r.applied,false,'nothing billed yet');
await choose(C,'discount','percent',25,'Early admission');
await choose(D,'discount','amount',50000,'Old student');
for(const b of [A,B,C,D])await enrol(b);
assert.deepEqual(await adm(A),{amount:300000,adm:200000,o:300000},'full admission fee');
assert.deepEqual(await adm(B),{amount:300000,adm:200000,o:100000},'admission fee waived, monthly fee stays');
assert.deepEqual(await adm(C),{amount:300000,adm:200000,o:250000},'25% off the admission fee');
assert.deepEqual(await adm(D),{amount:300000,adm:200000,o:250000},'৳500 off the admission fee');
const w=await q(`select reason from public.payment_adjustments pa join public.monthly_dues md on md.id=pa.due_id where md.student_id=$1 and md.batch_id=$2 and pa.kind='waiver'`,[S,B]);
assert.deepEqual(w.map(x=>x.reason),['Admission fee waived: Sibling already admitted']);

// 3. Retrying the same choice changes nothing; a different one after billing is refused.
r=await choose(B,'waive',null,null,'Sibling already admitted');assert.equal(r.applied,true);
assert.equal((await adm(B)).o,100000,'no second waiver');
await assert.rejects(choose(B,'discount','amount',1000,'Changed my mind'),/ADMISSION_CHOICE_APPLIED/);

// 4. Waived admission fee counts as settled: the enrollment can become active once the monthly fee is paid.
await assert.rejects(q(`update public.enrollments set status='active',decided_at=now() where student_id=$1 and batch_id=$2`,[S,A]),/ADMISSION_FEE_REQUIRED/);
await q(`update public.enrollments set status='active',decided_at=now() where student_id=$1 and batch_id=$2`,[S,B]);

// 5. Choice saved after the fee is already billed is applied at once (auto fee off: quick admission's charge).
const S2=(await as(db,T,`select public.coaching_create_offline_student('Rafi Ahmed',$1) r`,[id()]))[0].r.id;
const s=(await as(db,T,`select public.coaching_settings_read() r`))[0].r.admission;
await as(db,T,`select public.coaching_settings_write('admission',$1,$2,$3)`,[JSON.stringify({autoAdmissionFee:false}),s.revision,id()]);
await as(db,T,`select public.coaching_request_enrollment($1,$2,$3)`,[S2,A,id()]);
const ch=(await as(db,T,`select public.coaching_admission_charge($1,$2,$3,true,$4) r`,[S2,A,m,id()]))[0].r;
assert.equal(ch.admissionMinor,'200000');
r=(await as(db,T,`select public.coaching_set_admission_fee_choice($1,$2,'discount','amount',150000,'Scholarship test',$3) r`,[S2,A,id()]))[0].r;
assert.deepEqual([r.applied,r.waivedMinor],[true,'150000']);
assert.equal((await q(`select public.coaching_due_outstanding($1)::int o`,[ch.dueId]))[0].o,150000);

// 6. Validation.
await assert.rejects(choose(A,'discount','percent',120,'Too much'),/INVALID_AMOUNT/);
await assert.rejects(choose(A,'waive',null,null,'no'),/INVALID_INPUT/,'reason needed');

// 7. Admission screen read: where admission fees are already on the bills.
const fees=(await as(db,T,`select public.coaching_student_admission_fees($1) r`,[S]))[0].r;
assert.equal(fees.length,4);
const bFee=fees.find(x=>x.batchId===B);assert.deepEqual([bFee.admissionMinor,bFee.waivedMinor],['200000','200000']);
const S3=(await as(db,T,`select public.coaching_create_offline_student('No Fees',$1) r`,[id()]))[0].r.id;
assert.deepEqual((await as(db,T,`select public.coaching_student_admission_fees($1) r`,[S3]))[0].r,[]);
console.log('v4 multi-batch admission: ok');
