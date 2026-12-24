import {freshDb,as} from './pglite-harness.mjs';
import assert from 'node:assert/strict';
import {randomUUID as id} from 'node:crypto';

// Payment SMS (2026-12-24): every recorded payment puts one SMS for the guardian's main number in payment_sms
// (a receipt paying several months is one SMS); only the server (service role) takes and records them; the admin
// switches it off and reads the log; a payment never fails because of it; demo data never gets one.
const {db}=await freshDb();
const q=async(sql,p=[])=>(await db.query(sql,p)).rows;
const T=id();await q(`insert into auth.users(id,email,email_confirmed_at) values($1,'t@x.test',now())`,[T]);
await q(`update public.profiles set role='teacher',account_status='active',full_name='Office' where id=$1`,[T]);
const [{b:B}]=await q(`insert into public.batches(code,name,capacity,lifecycle_status,academic_level,schedule_days,class_start_minute,class_end_minute) values('MA9','Math 9',30,'running','Class 9','{0,2}',960,1050) returning id b`);
const [{p:m1}]=await q(`select to_char(now() at time zone 'Asia/Dhaka','YYYY-MM') p`);
const m2=(await q(`select public.coaching__period_add($1,1) p`,[m1]))[0].p;
await as(db,T,`select public.coaching_add_batch_fee_rule($1,$2,100000,0,7,'Fees',$3)`,[B,m1,id()]);
const mk=async(name,mobile)=>{const s=(await as(db,T,`select public.coaching_create_offline_student($1,$2) r`,[name,id()]))[0].r.id;
 await q(`insert into public.student_guardians(student_id,mobile) values($1,$2) on conflict(student_id) do update set mobile=excluded.mobile`,[s,mobile]);
 await as(db,T,`select public.coaching_request_enrollment($1,$2,$3)`,[s,B,id()]);return s;};
const A=await mk('Anika','01711-111111'),N=await mk('Nobody','');
await q(`update public.enrollments set status='active',decided_at=now() where batch_id=$1`,[B]);
for(const p of [m1,m2])await as(db,T,`select public.coaching_bill_batch_period($1,$2,$3)`,[B,p,id()]);
const due=async(s,p)=>(await q(`select id,amount_minor::int a from public.monthly_dues where student_id=$1 and batch_id=$2 and bill_period=$3`,[s,B,p]))[0];
const service=async(sql,p=[])=>{await db.exec('begin');try{await q(`select set_config('request.jwt.claim.role','service_role',true),set_config('request.jwt.claim.sub','',true)`);await db.exec('set local role service_role');
 const r=await q(sql,p);await db.exec('commit');return r;}catch(e){await db.exec('rollback');throw e;}};

// Two months on one receipt: one SMS with both months and the total.
const d1=await due(A,m1),d2=await due(A,m2);
await as(db,T,`select public.coaching_collect_payment($1,$2::jsonb,$3,'cash','','',$4)`,[A,JSON.stringify([{dueId:d1.id,amountMinor:d1.a},{dueId:d2.id,amountMinor:d2.a}]),d1.a+d2.a,id()]);
let rows=await q(`select to_number,periods,amount_minor::int a,status,student_number from public.payment_sms`);
assert.equal(rows.length,1,'one SMS per receipt');
assert.deepEqual([rows[0].to_number,rows[0].periods,rows[0].a,rows[0].status],['8801711111111',[m1,m2],d1.a+d2.a,'pending']);
assert.ok(rows[0].student_number.length>0,'the Student ID goes in the SMS');

// No guardian number: no SMS, and the payment still goes through.
const dn=await due(N,m1);
await as(db,T,`select public.coaching_post_payment($1,$2,$3,'cash','',$4)`,[dn.id,N,dn.a,id()]);
assert.equal((await q(`select count(*)::int c from public.payment_sms`))[0].c,1);
assert.equal((await q(`select count(*)::int c from public.payments where student_id=$1`,[N]))[0].c,1);

// Only the server takes and records them.
await assert.rejects(as(db,T,`select public.coaching_payment_sms_claim(10)`),/FORBIDDEN|permission denied/);
const claim=(await service(`select public.coaching_payment_sms_claim(10) r`))[0].r;
assert.equal(claim.items.length,1);assert.deepEqual(claim.items[0].periods,[m1,m2]);assert.equal(claim.items[0].amountMinor,String(d1.a+d2.a));
assert.equal((await service(`select public.coaching_payment_sms_claim(10) r`))[0].r.items.length,0,'a taken SMS is not taken twice');
const done=(await service(`select public.coaching_payment_sms_record($1::jsonb) r`,[JSON.stringify([{id:claim.items[0].id,status:'sent',provider:'bulksmsbd',ref:'m1',body:'Basic Math: test'},{id:id(),status:'sent'}])]))[0].r;
assert.equal(done,1,'an unknown id is ignored');

// Old waiting SMS are never sent later (e.g. the key was added days after).
await q(`insert into public.payment_sms(event_key,student_id,to_number,amount_minor,created_at) values($1,$2,'8801711111111',100000,now()-interval '3 days')`,[id(),A]);
assert.equal((await service(`select public.coaching_payment_sms_claim(10) r`))[0].r.items.length,0);
assert.equal((await q(`select status from public.payment_sms where created_at<now()-interval '2 days'`))[0].status,'skipped');

// Admin log and switch. Off: new payments get no SMS.
const log=(await as(db,T,`select public.coaching_payment_sms_log(30) r`))[0].r;
assert.equal(log.enabled,true);assert.equal(log.sentThisMonth,1);assert.equal(log.items[0].to.length,4,'only the last 4 digits');
assert.equal((await as(db,T,`select public.coaching_payment_sms_switch(false) r`))[0].r.enabled,false);
const B2=await mk('Bilal','01811111111');await q(`update public.enrollments set status='active',decided_at=now() where student_id=$1`,[B2]);
await as(db,T,`select public.coaching_bill_batch_period($1,$2,$3)`,[B,m1,id()]).catch(()=>null);
const db2=await due(B2,m1);
assert.ok(db2,'Bilal is billed');{await as(db,T,`select public.coaching_post_payment($1,$2,$3,'cash','',$4)`,[db2.id,B2,db2.a,id()]);
 assert.equal((await q(`select count(*)::int c from public.payment_sms where student_id=$1`,[B2]))[0].c,0,'switched off');}
await as(db,T,`select public.coaching_payment_sms_switch(true)`);

// A Student can not read the log or switch it.
await assert.rejects(as(db,A,`select public.coaching_payment_sms_log(30)`),/FORBIDDEN/);
await assert.rejects(as(db,A,`select public.coaching_payment_sms_switch(false)`),/FORBIDDEN/);
await assert.rejects(as(db,T,`select * from public.payment_sms`),/permission denied/);
