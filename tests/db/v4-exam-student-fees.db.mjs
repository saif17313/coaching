import {freshDb,as} from './pglite-harness.mjs';
import assert from 'node:assert/strict';
import {randomUUID as id} from 'node:crypto';

// Plan v3 phase 2: batch exam fee on the monthly bill, and a Student's own month fees (off / set / discount).
const {db}=await freshDb();
const q=async(sql,p=[])=>(await db.query(sql,p)).rows;
const T=id();await q(`insert into auth.users(id,email,email_confirmed_at) values($1,'t@x.test',now())`,[T]);
await q(`update public.profiles set role='teacher',account_status='active',full_name='Office' where id=$1`,[T]);
const [{b:B}]=await q(`insert into public.batches(code,name,capacity,lifecycle_status) values('PM','Physics',30,'running') returning id b`);
const [{p:m1}]=await q(`select to_char(now() at time zone 'Asia/Dhaka','YYYY-MM') p`);
const next=async(k)=>(await q(`select to_char((($1||'-01')::date + make_interval(months=>$2)),'YYYY-MM') p`,[m1,k]))[0].p;
const m2=await next(1),m3=await next(2),m4=await next(3);
await as(db,T,`select public.coaching_add_batch_fee_rule($1,$2,100000,0,7,'Fees',$3)`,[B,m1,id()]);
const mk=async n=>(await as(db,T,`select public.coaching_create_offline_student($1,$2) r`,[n,id()]))[0].r.id;
const A=await mk('Alpha'),Bs=await mk('Beta'),C=await mk('Gamma');
for(const s of [A,Bs,C])await as(db,T,`select public.coaching_request_enrollment($1,$2,$3)`,[s,B,id()]);
await q(`update public.enrollments set status='active',decided_at=now() where batch_id=$1`,[B]);
const bill=async p=>as(db,T,`select public.coaching_bill_batch_period($1,$2,$3)`,[B,p,id()]);
const due=async(s,p)=>(await q(`select md.id,md.amount_minor::int amount,public.coaching_due_outstanding(md.id)::int o,public.coaching__due_exam(md.id)::int exam
 from public.monthly_dues md where md.student_id=$1 and md.batch_id=$2 and md.bill_period=$3`,[s,B,p]))[0];
const setFee=(students,periods,kind,mode,vk,v,reason='Scholarship')=>as(db,T,`select public.coaching_set_student_month_fee($1::uuid[],$2,$3::text[],$4,$5,$6,$7,$8,$9) r`,[students,B,periods,kind,mode,vk,v,reason,id()]);

// 1. Exam fee from month 1: added to every new bill as its own part.
const ef=(await as(db,T,`select public.coaching_set_batch_exam_fee($1,$2,20000,'Monthly test',$3) r`,[B,m1,id()]))[0].r;
assert.equal(ef.examFeeMinor,'20000');
assert.equal((await as(db,T,`select public.coaching_batch_exam_fee($1) r`,[B]))[0].r.currentMinor,'20000');
// Gamma: no exam fee in month 1 (set before billing).
await setFee([C],[m1],'exam','off',null,null,'Missed exam month');
await bill(m1);
let a1=await due(A,m1);assert.deepEqual([a1.amount,a1.exam,a1.o],[120000,20000,120000],'monthly + exam fee');
let c1=await due(C,m1);assert.deepEqual([c1.amount,c1.exam],[100000,0],'exam fee off for Gamma');

// 2. Student month fees set before billing: monthly off, monthly set lower, exam set higher, percent discount.
await setFee([A],[m2],'monthly','off',null,null);
await setFee([Bs],[m2],'monthly','set','amount',60000);
await setFee([Bs],[m2],'exam','set','amount',30000,'Extra paper');
await setFee([C],[m2],'monthly','discount','percent',25);
await assert.rejects(setFee([A],[m2],'monthly','set','amount',150000),/FEE_ABOVE_BATCH_FEE/,'monthly fee cannot be set above the batch fee');
// A concession must not be applied on top of a Student's own monthly setting.
await q(`insert into public.student_fee_concessions(student_id,batch_id,kind,value,starts_period,ends_period,reason,created_by) values($1,$2,'amount',10000,$3,$3,'Sibling discount',$4),($5,$2,'amount',10000,$3,$3,'Sibling discount',$4)`,[Bs,B,m2,T,A]);
await bill(m2);
const a2=await due(A,m2),b2=await due(Bs,m2),c2=await due(C,m2);
assert.equal(a2.o,20000,'monthly off: only the exam fee is left');
assert.equal(b2.exam,30000,'exam fee set higher before billing');
assert.equal(b2.o,60000+30000,'monthly set to 600 + exam 300 (no concession on top)');
assert.equal(c2.o,75000+20000,'25% off monthly, exam unchanged');

// 3. After billing: lower at once (waiver), cannot raise, cannot cancel.
const r=(await setFee([A,Bs],[m1],'monthly','discount','amount',30000,'Fewer classes'))[0].r;
assert.equal(r.billedChanged,2);assert.equal(r.waivedMinor,'60000');
assert.equal((await due(A,m1)).o,90000);
await assert.rejects(setFee([A],[m1],'monthly','discount','amount',10000),/CANNOT_RAISE_BILLED_FEE/,'a billed fee cannot go back up');
await setFee([A],[m1],'exam','off',null,null,'Exam cancelled');
assert.equal((await due(A,m1)).o,70000,'exam part waived on the billed month');
const grid=(await as(db,T,`select public.coaching_student_fee_grid($1,$2) r`,[A,Number(m1.slice(0,4))]))[0].r;
const row=grid.batches[0];assert.equal(row.batchId,B);
const gm=row.months.find(m=>m.period===m1);
assert.ok(gm,'grid has the month');{assert.equal(gm.monthly.mode,'discount');assert.equal(gm.exam.mode,'off');assert.equal(gm.due.outstandingMinor,'70000');}
const ov=gm.monthly.id;
await assert.rejects(as(db,T,`select public.coaching_cancel_student_month_fee($1,$2)`,[ov,id()]),/MONTH_ALREADY_BILLED/);
// Paid already: the paid part is reported, not lost.
const c3pay=await due(C,m1);
await as(db,T,`select public.coaching_collect_payment($1,$2,$3,'cash','','m1',$4)`,[C,JSON.stringify([{dueId:c3pay.id,amountMinor:c3pay.o}]),c3pay.o,id()]);
const paid=(await setFee([C],[m1],'monthly','off',null,null,'Refund later'))[0].r;
assert.equal(paid.alreadyPaidMinor,'100000','already-paid amount is reported');

// 4. Cancel before billing works; the month is then billed at the batch fee.
await setFee([A],[m3],'monthly','off',null,null);
const o3=(await q(`select id from public.student_month_fees where student_id=$1 and period=$2 and status='active'`,[A,m3]))[0].id;
await as(db,T,`select public.coaching_cancel_student_month_fee($1,$2)`,[o3,id()]);
await bill(m3);assert.equal((await due(A,m3)).o,120000,'cancelled setting: normal bill');

// 5. Billing month OFF takes off the exam part too.
await bill(m4);
await as(db,T,`select public.coaching_set_billing_month($1,$2,false,'Holiday month',$3)`,[B,m4,id()]);
assert.equal((await due(Bs,m4)).o,0,'monthly and exam both waived when the month is off');

// 6. Exam fee change from a later month does not touch earlier bills; month fee adjust leaves the exam part.
await as(db,T,`select public.coaching_set_batch_exam_fee($1,$2,0,'No tests',$3)`,[B,m3,id()]);
assert.equal((await due(A,m3)).exam,20000,'existing bill unchanged');
await as(db,T,`select public.coaching_month_fee_adjust($1,$2,$3,'off',null,'Whole month off',$4)`,[B,m3,A,id()]);
assert.equal((await due(A,m3)).o,20000,'month fee adjust leaves the exam fee');

// 7. Only staff can use it.
await assert.rejects(as(db,A,`select public.coaching_student_fee_grid($1,2026)`,[A]),/FORBIDDEN|permission denied/);
console.log('v4 exam fee + student month fees: ok');
