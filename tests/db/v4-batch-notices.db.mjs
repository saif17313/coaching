import {freshDb,as} from './pglite-harness.mjs';
import assert from 'node:assert/strict';
import {randomUUID as id} from 'node:crypto';

// Plan v3 phase 7: a notice to several batches reaches the portal, WhatsApp and SMS (guardian and Student numbers,
// one message per number), leaves out Students on a break, cancels the classes of those days and can be withdrawn.
const {db}=await freshDb();
const q=async(sql,p=[])=>(await db.query(sql,p)).rows;
const T=id();await q(`insert into auth.users(id,email,email_confirmed_at) values($1,'t@x.test',now())`,[T]);
await q(`update public.profiles set role='teacher',account_status='active',full_name='Office' where id=$1`,[T]);
const batch=async(code,name,days)=>(await q(`insert into public.batches(code,name,capacity,lifecycle_status,academic_level,schedule_days,class_start_minute,class_end_minute)
 values($1,$2,30,'running','Class 9',$3,960,1050) returning id b`,[code,name,days]))[0].b;
const P=await batch('PH9','Physics 9','{0}');   // Sundays
const Q=await batch('MA9','Math 9','{2}');      // Tuesdays
const student=async(name,guardian,phone,batches)=>{
 const s=(await as(db,T,`select public.coaching_create_offline_student($1,$2) r`,[name,id()]))[0].r.id;
 await q(`insert into public.student_guardians(student_id,mobile) values($1,$2) on conflict(student_id) do update set mobile=excluded.mobile`,[s,guardian]);
 await q(`insert into public.student_details(student_id,phone) values($1,$2) on conflict(student_id) do update set phone=excluded.phone`,[s,phone]);
 for(const b of batches)await as(db,T,`select public.coaching_request_enrollment($1,$2,$3)`,[s,b,id()]);
 await q(`update public.enrollments set status='active',decided_at=now() where student_id=$1`,[s]);return s;};
const A=await student('Anika','01711-111111','01811111111',[P]);
await student('Bilal','০১৭১১১১১১১১','',[P,Q]);   // same guardian number as Anika (Bangla digits)
await student('Chandni','','',[Q]);             // no number at all
const D=await student('Dipu','01911111111','',[Q]);      // on a break in March
await q(`insert into public.enrollment_pauses(student_id,batch_id,from_period,to_period,keep_exam_fee,reason,paid_handling,created_by) values($1,$2,'2027-03','2027-03',false,'Illness','none',$3)`,[D,Q,T]);
assert.equal((await q(`select public.coaching__bd_mobile('০১৭১১-১১১১১১') m`))[0].m,'8801711111111');
assert.equal((await q(`select public.coaching__bd_mobile('12345') m`))[0].m,'');

// Physics: a dated class on 7 March (not taken) and one on 14 March that already has attendance.
const s7=(await q(`insert into public.class_sessions(batch_id,session_date,start_minute,end_minute,created_by) values($1,'2027-03-07',960,1050,$2) returning id`,[P,T]))[0].id;
const s14=(await q(`insert into public.class_sessions(batch_id,session_date,start_minute,end_minute,created_by) values($1,'2027-03-14',960,1050,$2) returning id`,[P,T]))[0].id;
await q(`insert into public.attendance_records(class_session_id,student_id,status,source,recorded_by) values($1,$2,'present','manual',$3)`,[s14,A,T]);

const pv=(await as(db,T,`select public.coaching_notice_preview($1::uuid[],'2027-03-07','2027-03-14',true,true) r`,[[P,Q]]))[0].r;
assert.deepEqual(pv.batches.map(b=>[b.name,b.students,b.onBreak,b.classes,b.taken]),[['Physics 9',2,0,1,1],['Math 9',1,1,1,0]]);
assert.deepEqual([pv.students,pv.guardianNumbers,pv.studentNumbers,pv.numbers,pv.noNumber],[3,1,1,2,1]);
const pv2=(await as(db,T,`select public.coaching_notice_preview($1::uuid[],'2027-03-07','2027-03-14',false,false) r`,[[P,Q]]))[0].r;
assert.deepEqual([pv2.numbers,pv2.noNumber,pv2.batches[0].classes],[1,1,0],'without Student numbers only the guardian number');

const op=id();
const create=()=>as(db,T,`select public.coaching_notice_create($1::uuid[],'class_off','2027-03-07','2027-03-14','Class off','Classes are off this week.',true,true,true,true,$2) r`,[[P,Q],op]);
const n=(await create())[0].r;
assert.equal((await create())[0].r.id,n.id,'same request twice gives the same notice');
assert.deepEqual([n.students,n.classesCancelled,n.kept,n.status],[3,2,1,'active']);
assert.deepEqual(n.delivery.whatsapp,{total:2,sent:0,failed:0,skipped:0,pending:2});
assert.equal(n.delivery.noNumber,1);
assert.equal((await q(`select count(*)::int c from public.notifications where title='Class off'`))[0].c,3,'portal: one each, nobody on a break');
assert.equal((await q(`select count(*)::int c from public.notifications where recipient_id=$1`,[D]))[0].c,0);
assert.deepEqual((await q(`select status from public.class_sessions where id=any($1) order by session_date`,[[s7,s14]])).map(r=>r.status),['cancelled','scheduled']);
const feed=(await as(db,T,`select public.coaching_calendar_feed('2027-03-07','2027-03-13') r`))[0].r;
assert.deepEqual(feed.classes.map(c=>[c.date,c.batchName,c.status]),[['2027-03-07','Physics 9','cancelled'],['2027-03-09','Math 9','cancelled']]);
const rows=await q(`select channel,recipient,to_number,status from public.notice_deliveries where notice_id=$1 order by channel,to_number`,[n.id]);
assert.deepEqual(rows.map(r=>[r.channel,r.recipient,r.to_number,r.status]),[
 ['sms','guardian','','no_number'],['sms','guardian','8801711111111','pending'],['sms','student','8801811111111','pending'],
 ['whatsapp','guardian','','no_number'],['whatsapp','guardian','8801711111111','pending'],['whatsapp','student','8801811111111','pending']]);

// Sending: claim, record, retry.
const c1=(await as(db,T,`select public.coaching_notice_claim($1,false,3) r`,[n.id]))[0].r;
assert.equal(c1.items.length,3);assert.equal(c1.remaining,1);assert.equal(c1.body,'Classes are off this week.');
const r1=(await as(db,T,`select public.coaching_notice_record($1,$2::jsonb) r`,[n.id,JSON.stringify([
 {id:c1.items[0].id,status:'sent',provider:'bulksmsbd',ref:'m1'},{id:c1.items[1].id,status:'failed',provider:'bulksmsbd',error:'PROVIDER_1001'},
 {id:c1.items[2].id,status:'skipped',provider:'whatsapp',error:'WHATSAPP_NOT_CONFIGURED'},{id:id(),status:'sent'}])]))[0].r;
assert.equal(r1.recorded,3,'an unknown id is ignored');
const c2=(await as(db,T,`select public.coaching_notice_claim($1,false,40) r`,[n.id]))[0].r;
assert.deepEqual([c2.items.length,c2.remaining],[1,0]);
await as(db,T,`select public.coaching_notice_record($1,$2::jsonb)`,[n.id,JSON.stringify([{id:c2.items[0].id,status:'sent',provider:'whatsapp',ref:'w1'}])]);
assert.equal((await q(`select count(*)::int c from public.sms_outbox where kind='notice'`))[0].c,4);
const rep=(await as(db,T,`select public.coaching_notice_deliveries($1) r`,[n.id]))[0].r;
assert.equal(rep.items[0].status,'failed','failed ones first');
assert.ok(rep.items.every(i=>i.to===''||/^\d{4}$/.test(i.to)),'only the last 4 digits');
const c3=(await as(db,T,`select public.coaching_notice_claim($1,true,40) r`,[n.id]))[0].r;
assert.deepEqual([c3.requeued,c3.items.length],[2,2],'send again: the failed and the skipped one');

// Withdraw: classes come back (taken ones untouched), unsent messages are not sent any more.
const w=(await as(db,T,`select public.coaching_notice_withdraw($1,$2) r`,[n.id,id()]))[0].r;
assert.deepEqual([w.status,w.restored,w.kept],['withdrawn',2,0]);
assert.deepEqual((await q(`select status from public.class_sessions where id=any($1) order by session_date`,[[s7,s14]])).map(r=>r.status),['scheduled','scheduled']);
const feed2=(await as(db,T,`select public.coaching_calendar_feed('2027-03-07','2027-03-13') r`))[0].r;
assert.deepEqual(feed2.classes.map(c=>c.status),['scheduled','scheduled']);
assert.equal((await q(`select count(*)::int c from public.notice_deliveries where notice_id=$1 and status in ('pending','sending')`,[n.id]))[0].c,0);
await assert.rejects(as(db,T,`select public.coaching_notice_claim($1,false,10)`,[n.id]),/NOTICE_NOT_ACTIVE/);
await assert.rejects(as(db,T,`select public.coaching_notice_withdraw($1,$2)`,[n.id,id()]),/NOTICE_NOT_ACTIVE/);
const list=(await as(db,T,`select public.coaching_notices(10) r`))[0].r;
assert.deepEqual(list.items.map(i=>[i.title,i.status,i.batches.length]),[['Class off','withdrawn',2]]);

// A plain notice: portal only, nothing to send.
const n2=(await as(db,T,`select public.coaching_notice_create($1::uuid[],'notice','2027-03-20','2027-03-20','Parents meeting','Meeting on Saturday at 5 pm.',false,false,false,false,$2) r`,[[Q],id()]))[0].r;
assert.deepEqual([n2.students,n2.classesCancelled,n2.delivery.whatsapp.total,n2.delivery.sms.total],[2,0,0,0]);

// Rules and access.
await assert.rejects(as(db,T,`select public.coaching_notice_create($1::uuid[],'notice','2027-03-20','2027-03-20','Hi','Body text',false,false,false,true,$2)`,[[Q],id()]),/INVALID_INPUT/,'only class-off and batch-break notices cancel classes');
await assert.rejects(as(db,T,`select public.coaching_notice_create($1::uuid[],'notice','2027-03-20','2027-08-20','Hi','Body text',false,false,false,false,$2)`,[[Q],id()]),/INVALID_INPUT/);
await assert.rejects(as(db,T,`select public.coaching_notice_create($1::uuid[],'notice','2027-03-20','2027-03-20','Hi','Body text',false,false,false,false,$2)`,[[id()],id()]),/BATCH_NOT_FOUND/);
await assert.rejects(as(db,A,`select public.coaching_notice_preview($1::uuid[],'2027-03-07','2027-03-14',true,true)`,[[P]]),/FORBIDDEN|permission denied/);
await assert.rejects(as(db,A,`select public.coaching_notice_claim($1,false,10)`,[n2.id]),/FORBIDDEN|permission denied/);
console.log('ok batch notices');
