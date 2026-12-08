import {freshDb,as} from './pglite-harness.mjs';
import assert from 'node:assert/strict';
import {randomUUID as id} from 'node:crypto';
const {db}=await freshDb();
const q=async(sql,p=[])=>(await db.query(sql,p)).rows;
const T=id(),S1=id(),S2=id();
for(const [u,e] of [[T,'t@x.test'],[S1,'s1@x.test'],[S2,'s2@x.test']])await q(`insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())`,[u,e]);
await q(`update public.profiles set role='teacher',account_status='active',full_name='Office' where id=$1`,[T]);
await q(`update public.profiles set account_status='active',full_name='Rahim Uddin' where id=$1`,[S1]);
await q(`update public.profiles set account_status='active',full_name='Karim' where id=$1`,[S2]);
await q(`insert into public.student_details(student_id,phone,class_name) values($1,'01711-223344','Class 9')`,[S1]);
const [{b:PHY}]=await q(`insert into public.batches(code,name,capacity) values('PHY','Physics',30) returning id b`);
const [{b:MAT}]=await q(`insert into public.batches(code,name,capacity) values('MAT','Math',30) returning id b`);
const due=async(batch,student,period,amount)=>{
 let [plan]=await q(`select id from public.fee_plans where batch_id=$1 and bill_period=$2`,[batch,period]);
 if(!plan)[plan]=await q(`insert into public.fee_plans(batch_id,bill_period,amount_minor,due_on,label,created_by) values($1,$2,$3,$4,'Monthly tuition',$5) returning id`,[batch,period,amount,period+'-10',T]);
 return (await q(`insert into public.monthly_dues(fee_plan_id,student_id,batch_id,bill_period,amount_minor) values($1,$2,$3,$4,$5) returning id`,[plan.id,student,batch,period,amount]))[0].id;
};
const D1=await due(PHY,S1,'2026-10',150000),D2=await due(MAT,S1,'2026-11',120000),D3=await due(PHY,S1,'2026-12',150000),DX=await due(PHY,S2,'2026-12',150000);
// Partial earlier payment on D1 through the existing single-due path.
await as(db,T,`select public.coaching_post_payment($1,$2,50000,'cash','',$3)`,[D1,S1,id()]);

// Search: name, roll and phone digits; students only; short queries return nothing.
let hits=(await as(db,T,`select public.coaching_collection_search('rahim') r`))[0].r;assert.equal(hits.length,1);assert.equal(hits[0].outstandingMinor,String(100000+120000+150000));
assert.equal((await as(db,T,`select public.coaching_collection_search('223344') r`))[0].r[0].studentId,S1,'phone digits');
assert.equal((await as(db,T,`select public.coaching_collection_search('r') r`))[0].r.length,0);
assert.equal((await as(db,T,`select public.coaching_collection_search('office') r`))[0].r.length,0,'teachers never listed');
await assert.rejects(as(db,S1,`select public.coaching_collection_search('karim')`),/FORBIDDEN/);

let st=(await as(db,T,`select public.coaching_collection_student($1) r`,[S1]))[0].r;
assert.deepEqual(st.dues.map(d=>d.dueId),[D1,D2,D3],'oldest first');
assert.equal(st.dues[0].state,'partial-overdue');assert.equal(st.dues[0].outstandingMinor,'100000');

// Combined payment across two batches, one reference, all-or-nothing.
const op=id(),alloc=[{dueId:D1,amountMinor:100000},{dueId:D2,amountMinor:50000}];
const args=[S1,JSON.stringify(alloc),150000,'mobile_banking','TRX-77',''];
const r1=(await as(db,T,`select public.coaching_collect_payment($1,$2,$3,$4,$5,$6,$7) r`,[...args,op]))[0].r;
assert.equal(r1.payments.length,2);assert.equal(r1.payments[0].balanceAfterMinor,'0');assert.equal(r1.payments[1].balanceAfterMinor,'70000');
const again=(await as(db,T,`select public.coaching_collect_payment($1,$2,$3,$4,$5,$6,$7) r`,[...args,op]))[0].r;assert.equal(again.groupId,r1.groupId,'idempotent replay');
await assert.rejects(as(db,T,`select public.coaching_collect_payment($1,$2,$3,$4,$5,$6,$7)`,[S1,JSON.stringify(alloc),150000,'cash','',' ',op]),/IDEMPOTENCY_CONFLICT/);
assert.equal((await q(`select count(*)::int n from public.payments where payment_group_id=$1 and reference='TRX-77'`,[r1.groupId]))[0].n,2,'same reference within one group');
const cnt=async()=>(await q(`select count(*)::int n from public.payments`))[0].n;const before=await cnt();
// Overpaying one line rolls back the whole interaction.
await assert.rejects(as(db,T,`select public.coaching_collect_payment($1,$2,$3,'cash','','',$4)`,[S1,JSON.stringify([{dueId:D3,amountMinor:1000},{dueId:D2,amountMinor:70001}]),71001,id()]),/PAYMENT_EXCEEDS_BALANCE/);
assert.equal(await cnt(),before,'no partial posting');
await assert.rejects(as(db,T,`select public.coaching_collect_payment($1,$2,$3,'cash','','',$4)`,[S1,JSON.stringify([{dueId:D3,amountMinor:1000}]),2000,id()]),/ALLOCATION_TOTAL_MISMATCH/);
await assert.rejects(as(db,T,`select public.coaching_collect_payment($1,$2,$3,'cash','','',$4)`,[S1,JSON.stringify([{dueId:DX,amountMinor:1000}]),1000,id()]),/DUE_NOT_FOUND/,'another Student\'s due');
await assert.rejects(as(db,T,`select public.coaching_collect_payment($1,$2,$3,'cash','','',$4)`,[S1,JSON.stringify([{dueId:D3,amountMinor:500},{dueId:D3,amountMinor:500}]),1000,id()]),/INVALID_PAYMENT/,'duplicate due');
await assert.rejects(as(db,T,`select public.coaching_collect_payment($1,$2,$3,'bank','','',$4)`,[S1,JSON.stringify([{dueId:D3,amountMinor:500}]),500,id()]),/INVALID_PAYMENT/,'digital needs a reference');
await assert.rejects(as(db,T,`select public.coaching_collect_payment($1,$2,$3,'mobile_banking','trx-77','',$4)`,[S1,JSON.stringify([{dueId:D3,amountMinor:500}]),500,id()]),/PAYMENT_REFERENCE_EXISTS/,'reference reused by another interaction');
await assert.rejects(as(db,S1,`select public.coaching_collect_payment($1,$2,$3,'cash','','',$4)`,[S1,JSON.stringify([{dueId:D3,amountMinor:500}]),500,id()]),/FORBIDDEN/);
// Cash collection for the cash-close scenario.
await as(db,T,`select public.coaching_collect_payment($1,$2,$3,'cash','','Paid at counter',$4)`,[S1,JSON.stringify([{dueId:D3,amountMinor:30000}]),30000,id()]);
const rec=(await as(db,T,`select public.coaching_payment_group_receipt($1) r`,[r1.groupId]))[0].r;
assert.equal(rec.receipts.length,2);assert.equal(rec.totalMinor,'150000');assert.match(rec.receipts[0].receiptNumber,/^EC-/);
assert.equal((await q(`select count(*)::int n from public.payment_receipts`))[0].n,2,'receipts issued once');
await as(db,T,`select public.coaching_payment_group_receipt($1)`,[r1.groupId]);assert.equal((await q(`select count(*)::int n from public.payment_receipts`))[0].n,2);
assert.ok((await q(`select count(*)::int n from public.audit_logs where action='finance.collection.posted'`))[0].n>=2);

// Verification inbox
await q(`insert into public.student_payment_claims(student_id,due_id,amount_minor,method,reference,paid_on) values($1,$2,20000,'mobile_banking','TRX-77',current_date),($1,$2,10000,'mobile_banking','NEW-1',current_date),($3,$4,500,'bank','BANK-9',current_date)`,[S1,D2,S2,DX]);
let box=(await as(db,T,`select public.coaching_payment_claims_inbox('pending','','',20,0) r`))[0].r;
assert.equal(box.counts.pending,3);assert.equal(box.items.length,3);
const dup=box.items.find(i=>i.reference==='TRX-77');assert.equal(dup.referenceInLedger,true,'duplicate of a posted reference flagged');assert.equal(dup.otherPendingMinor,'10000');
assert.equal(box.items.find(i=>i.reference==='NEW-1').referenceInLedger,false);
assert.equal((await as(db,T,`select public.coaching_payment_claims_inbox('pending','bank','',20,0) r`))[0].r.items.length,1);
assert.equal((await as(db,T,`select public.coaching_payment_claims_inbox('pending','','karim',20,0) r`))[0].r.items.length,1);
const claim=box.items.find(i=>i.reference==='NEW-1');
await as(db,T,`select public.coaching_student_workflow_command($1,'payment.review',$2,$3)`,[S1,JSON.stringify({claimId:claim.claimId,decision:'verify',reason:''}),id()]);
await assert.rejects(as(db,T,`select public.coaching_student_workflow_command($1,'payment.review',$2,$3)`,[S1,JSON.stringify({claimId:dup.claimId,decision:'verify',reason:''}),id()]),/PAYMENT_REFERENCE_EXISTS/,'existing guard still blocks the duplicate');
box=(await as(db,T,`select public.coaching_payment_claims_inbox('verified','','',20,0) r`))[0].r;assert.equal(box.items.length,1);assert.equal(box.items[0].reviewerName,'Office');
await assert.rejects(as(db,S1,`select public.coaching_payment_claims_inbox('pending','','',20,0)`),/FORBIDDEN/);
await assert.rejects(as(db,T,`select public.coaching_payment_claims_inbox('all','','',20,0)`),/INVALID_FILTER/);

// Cash close for today: cash in 50000 (single) + 30000 (counter); one cash expense 5000 and a reversed one.
const [{d:today}]=await q(`select (now() at time zone 'Asia/Dhaka')::date::text d`);
const [{e:E1}]=await q(`insert into public.office_expenses(batch_id,expense_on,category,payee,amount_minor,method,operation_id,created_by) values($1,$2,'supplies','Shop',5000,'cash',$3,$4) returning id e`,[PHY,today,id(),T]);
const [{e:E2}]=await q(`insert into public.office_expenses(batch_id,expense_on,category,payee,amount_minor,method,operation_id,created_by) values($1,$2,'supplies','Shop',2000,'cash',$3,$4) returning id e`,[PHY,today,id(),T]);
await q(`insert into public.office_expense_reversals(expense_id,reason,operation_id,created_by) values($1,'Entered twice',$2,$3)`,[E2,id(),T]);assert.ok(E1);
let day=(await as(db,T,`select public.coaching_cash_day($1::date) r`,[today]))[0].r;
assert.equal(day.figures.cashPaymentsMinor,'80000');assert.equal(day.figures.cashInMinor,'82000');assert.equal(day.figures.cashOutMinor,'7000');
assert.equal(day.figures.digitalInMinor,'160000','150000 combined + 10000 verified claim');assert.equal(day.liveExpectedMinor,'75000');assert.equal(day.closing,null);
await assert.rejects(as(db,T,`select public.coaching_cash_close_write('close',$1::date,0,74000,'',0,$2)`,[today,id()]),/CASH_REASON_REQUIRED/,'shortage needs a reason');
const cl=(await as(db,T,`select public.coaching_cash_close_write('close',$1::date,0,74000,'Gave change from drawer',0,$2) r`,[today,id()]))[0].r;
assert.equal(cl.discrepancyMinor,'-1000');assert.equal(cl.revision,1);
await assert.rejects(as(db,T,`select public.coaching_cash_close_write('close',$1::date,0,75000,'',1,$2)`,[today,id()]),/CASH_DAY_CLOSED/);
await assert.rejects(as(db,T,`select public.coaching_cash_close_write('reopen',$1::date,null,null,'',0,$2)`,[today,id()]),/REVISION_CONFLICT/);
// A later cash posting on a closed day is surfaced, not hidden.
await as(db,T,`select public.coaching_collect_payment($1,$2,$3,'cash','','',$4)`,[S1,JSON.stringify([{dueId:D3,amountMinor:1000}]),1000,id()]);
day=(await as(db,T,`select public.coaching_cash_day($1::date) r`,[today]))[0].r;assert.equal(day.closing.changedSinceClose,true);
await assert.rejects(as(db,T,`select public.coaching_cash_close_write('reopen',$1::date,null,null,'no',1,$2)`,[today,id()]),/CASH_REASON_REQUIRED/);
await as(db,T,`select public.coaching_cash_close_write('reopen',$1::date,null,null,'Late cash payment',1,$2)`,[today,id()]);
const cl2=(await as(db,T,`select public.coaching_cash_close_write('close',$1::date,0,76000,'',2,$2) r`,[today,id()]))[0].r;
assert.equal(cl2.discrepancyMinor,'0');assert.equal(cl2.revision,3);
day=(await as(db,T,`select public.coaching_cash_day($1::date) r`,[today]))[0].r;assert.equal(day.events.length,3);assert.equal(day.closing.changedSinceClose,false);
await assert.rejects(q(`update public.cash_closing_events set reason='x'`),/IMMUTABLE_RECORD/);
await assert.rejects(as(db,T,`select public.coaching_cash_day(($1::date+1))`,[today]),/INVALID_FILTER/,'no future days');
await assert.rejects(as(db,S1,`select public.coaching_cash_day($1::date)`,[today]),/FORBIDDEN/);
await assert.rejects(as(db,T,`select * from public.cash_closings`),/permission denied/);
await assert.rejects(as(db,T,`select * from public.payment_groups`),/permission denied/);
console.log('office collection/inbox/cash close: all scenario assertions passed');
