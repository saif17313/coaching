import {freshDb,as} from './pglite-harness.mjs';
import assert from 'node:assert/strict';
import {randomUUID as id} from 'node:crypto';

// Online payment: start (Student) → complete (service role, after gateway validation) → one ledger payment; idempotent.
const {db}=await freshDb();
const q=async(sql,p=[])=>(await db.query(sql,p)).rows;
const svc=async(sql,p=[])=>{await db.exec('begin');try{await db.query(`select set_config('request.jwt.claims','{"role":"service_role"}',true),set_config('request.jwt.claim.role','service_role',true)`);const r=(await db.query(sql,p)).rows;await db.exec('commit');return r;}catch(e){await db.exec('rollback');throw e;}};
const T=id(),S=id(),O=id();
for(const [u,e] of [[T,'t@x.test'],[S,'s@x.test'],[O,'o@x.test']])await q(`insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())`,[u,e]);
await q(`update public.profiles set role='teacher',account_status='active',full_name='Office' where id=$1`,[T]);
for(const [u,n] of [[S,'Tanvir Ahmed'],[O,'Other']])await q(`update public.profiles set account_status='active',full_name=$2 where id=$1`,[u,n]);
const [{b:B}]=await q(`insert into public.batches(code,name,capacity) values('HM','HSC Math',30) returning id b`);
const [{f:F}]=await q(`insert into public.fee_plans(batch_id,bill_period,amount_minor,due_on,label,created_by) values($1,'2026-12',150000,'2026-12-07','Tuition December',$2) returning id f`,[B,T]);
const [{d:D}]=await q(`insert into public.monthly_dues(fee_plan_id,student_id,batch_id,bill_period,amount_minor) values($1,$2,$3,'2026-12',150000) returning id d`,[F,S,B]);
const mine=(await as(db,S,`select public.coaching_my_payable_dues() r`))[0].r;assert.equal(mine.dues[0].outstandingMinor,'150000');
await assert.rejects(as(db,O,`select public.coaching_online_payment_start($1,150000)`,[D]),/DUE_NOT_FOUND/,'only own dues');
await assert.rejects(as(db,S,`select public.coaching_online_payment_start($1,150001)`,[D]),/PAYMENT_EXCEEDS_BALANCE/);
const st=(await as(db,S,`select public.coaching_online_payment_start($1,150000) r`,[D]))[0].r;assert.match(st.tranId,/^BM[0-9A-Z]{10,30}$/);
await assert.rejects(as(db,S,`select public.coaching_online_payment_complete($1,true,150000,'v','b','BKASH-BKash')`,[st.tranId]),/FORBIDDEN|permission denied/,'browser/Student cannot complete');
// Amount mismatch from gateway → review, no ledger row.
const st2=(await as(db,S,`select public.coaching_online_payment_start($1,50000) r`,[D]))[0].r;
assert.equal((await svc(`select public.coaching_online_payment_complete($1,true,40000,'v2','b2','BKASH-BKash') r`,[st2.tranId]))[0].r.status,'review');
// Valid → one payment (mobile banking), repeated IPN is a no-op.
assert.equal((await svc(`select public.coaching_online_payment_complete($1,true,150000,'v1','BT123','BKASH-BKash') r`,[st.tranId]))[0].r.status,'paid');
assert.equal((await svc(`select public.coaching_online_payment_complete($1,true,150000,'v1','BT123','BKASH-BKash') r`,[st.tranId]))[0].r.status,'paid');
const pays=await q(`select method,amount_minor::int a,reference from public.payments where due_id=$1`,[D]);
assert.equal(pays.length,1);assert.deepEqual([pays[0].method,pays[0].a],['mobile_banking',150000]);assert.match(pays[0].reference,/BT123/);
assert.equal((await as(db,S,`select public.coaching_my_payable_dues() r`))[0].r.dues.length,0,'due settled');
// Late duplicate payment for an already-settled due → review, not a second ledger row.
await q(`insert into public.online_payments(tran_id,student_id,due_id,amount_minor) values('BMLATE000000001',$1,$2,150000)`,[S,D]);
assert.equal((await svc(`select public.coaching_online_payment_complete('BMLATE000000001',true,150000,'v3','b3','VISA') r`))[0].r.status,'review');
assert.equal((await q(`select count(*)::int n from public.payments where due_id=$1`,[D]))[0].n,1);
assert.ok((await as(db,T,`select public.coaching_online_payments_read() r`))[0].r.items.some(i=>i.status==='review'));
console.log('v4 online payments: ok');
