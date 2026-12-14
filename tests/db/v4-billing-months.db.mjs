import {freshDb,as} from './pglite-harness.mjs';
import assert from 'node:assert/strict';
import {randomUUID as id} from 'node:crypto';

// Billing months (owner 2026-12-15): months are ON by default; switching a month OFF waives its unpaid tuition and carries
// tuition already paid to the Student's next billed month; an OFF month cannot be billed; a settled OFF month stays off.
const {db}=await freshDb();
const q=async(sql,p=[])=>(await db.query(sql,p)).rows;
const T=id();await q(`insert into auth.users(id,email,email_confirmed_at) values($1,'t@x.test',now())`,[T]);
await q(`update public.profiles set role='teacher',account_status='active',full_name='Office' where id=$1`,[T]);
const [{b:B}]=await q(`insert into public.batches(code,name,capacity,lifecycle_status) values('HM','HSC Math',30,'running') returning id b`);
const [{p:feb}]=await q(`select to_char(now() at time zone 'Asia/Dhaka','YYYY-MM') p`);
const [{p:mar}]=await q(`select to_char((($1||'-01')::date + interval '1 month'),'YYYY-MM') p`,[feb]);
const [{p:apr}]=await q(`select to_char((($1||'-01')::date + interval '2 month'),'YYYY-MM') p`,[feb]);
await as(db,T,`select public.coaching_add_batch_fee_rule($1,$2,150000,0,7,'Fees',$3)`,[B,feb,id()]);
const mk=async n=>(await as(db,T,`select public.coaching_create_offline_student($1,$2) r`,[n,id()]))[0].r.id;
const Paid=await mk('Paid Student'),Unpaid=await mk('Unpaid Student');
for(const s of [Paid,Unpaid]){await as(db,T,`select public.coaching_request_enrollment($1,$2,$3)`,[s,B,id()]);}
await q(`update public.enrollments set status='active',decided_at=now() where batch_id=$1`,[B]);
const due=async(s,p)=>(await q(`select md.id,public.coaching_due_outstanding(md.id)::int o from public.monthly_dues md where md.student_id=$1 and md.batch_id=$2 and md.bill_period=$3`,[s,B,p]))[0];
await as(db,T,`select public.coaching_bill_batch_period($1,$2,$3)`,[B,feb,id()]);
const febPaid=await due(Paid,feb);assert.ok(febPaid,'month billed');
await as(db,T,`select public.coaching_collect_payment($1,$2,$3,'cash','','Feb',$4)`,[Paid,JSON.stringify([{dueId:febPaid.id,amountMinor:febPaid.o}]),febPaid.o,id()]);
// March already billed before February is switched off.
await as(db,T,`select public.coaching_bill_batch_period($1,$2,$3)`,[B,mar,id()]);
const cal=(await as(db,T,`select public.coaching_billing_months($1,$2) r`,[B,Number(feb.slice(0,4))]))[0].r;
assert.equal(cal.months.find(m=>m.period===feb).billing,true,'months are ON by default');
const r=(await as(db,T,`select public.coaching_set_billing_month($1,$2,false,'Eid holiday',$3) r`,[B,feb,id()]))[0].r;
assert.equal(r.credits,1,'the paid Student gets a credit');assert.equal(r.creditMinor,'150000');assert.equal(r.appliedMinor,'150000','applied to March at once');
assert.equal((await due(Unpaid,feb)).o,0,'unpaid February tuition waived');
assert.equal((await due(Paid,mar)).o,0,'February payment covers March');
assert.equal((await due(Unpaid,mar)).o,150000,'others still owe March');
await assert.rejects(as(db,T,`select public.coaching_bill_batch_period($1,$2,$3)`,[B,feb,id()]),/MONTH_BILLING_OFF/,'an OFF month cannot be billed');
await assert.rejects(as(db,T,`select public.coaching_set_billing_month($1,$2,true,'',$3)`,[B,feb,id()]),/MONTH_ALREADY_SETTLED/,'a settled OFF month stays off');
// Switching a future month off in advance, then back on, before any bill exists.
await as(db,T,`select public.coaching_set_billing_month($1,$2,false,'Exam break',$3)`,[B,apr,id()]);
await assert.rejects(as(db,T,`select public.coaching_bill_batch_period($1,$2,$3)`,[B,apr,id()]),/MONTH_BILLING_OFF/);
await as(db,T,`select public.coaching_set_billing_month($1,$2,true,'',$3)`,[B,apr,id()]);
await as(db,T,`select public.coaching_bill_batch_period($1,$2,$3)`,[B,apr,id()]);
assert.ok(await due(Unpaid,apr),'month billed again after switching on');
await assert.rejects(as(db,T,`select public.coaching_set_billing_month($1,$2,false,'x',$3)`,[B,mar,id()]),/INVALID_INPUT/,'a reason is required');
console.log('v4 billing months: ok');
