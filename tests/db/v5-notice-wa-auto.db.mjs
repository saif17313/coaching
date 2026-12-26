import {freshDb,as} from './pglite-harness.mjs';
import assert from 'node:assert/strict';
import {randomUUID as id} from 'node:crypto';

// WhatsApp notices sent automatically by the API (2026-12-26): the server takes the send list's next waiting number,
// at most one every 4 seconds for the whole centre, never the same row twice at once; a sent row is done, a refused
// one is skipped with its reason, so the office can still open it by hand.
const {db}=await freshDb();
const q=async(sql,p=[])=>(await db.query(sql,p)).rows;
const T=id();await q(`insert into auth.users(id,email,email_confirmed_at) values($1,'t@x.test',now())`,[T]);
await q(`update public.profiles set role='teacher',account_status='active',full_name='Office' where id=$1`,[T]);
const [{b:M}]=await q(`insert into public.batches(code,name,capacity,lifecycle_status,academic_level,schedule_days,class_start_minute,class_end_minute) values('MA9','Math 9',30,'running','Class 9','{0}',960,1050) returning id b`);
const student=async(name,guardian)=>{
 const s=(await as(db,T,`select public.coaching_create_offline_student($1,$2) r`,[name,id()]))[0].r.id;
 await q(`insert into public.student_guardians(student_id,mobile) values($1,$2) on conflict(student_id) do update set mobile=excluded.mobile`,[s,guardian]);
 await as(db,T,`select public.coaching_request_enrollment($1,$2,$3)`,[s,M,id()]);
 await q(`update public.enrollments set status='active',decided_at=now() where student_id=$1`,[s]);return s;};
const Anika=await student('Anika','01711111111');await student('Bari','01722222222');await student('Chand','01733333333');
const n=(await as(db,T,`select public.coaching_notice_create($1::uuid[],'notice','2027-03-07','2027-03-07','Exam','Exam on Friday, {নাম}.',false,false,false,false,$2) r`,[[M],id()]))[0].r;
await as(db,T,`select public.coaching_notice_wa_start($1)`,[n.id]);
const next=async()=>(await as(db,T,`select public.coaching_notice_wa_auto_next($1) r`,[n.id]))[0].r;
const record=async(sendId,status,error='')=>(await as(db,T,`select public.coaching_notice_wa_auto_record($1,$2,'waland','ref1',$3) r`,[sendId,status,error]))[0].r;
const allowNext=()=>q(`update public.notice_wa_sends set created_at=created_at-interval '5 seconds'`);

// The first number in list order, with the text and the names.
const a=await next();
assert.deepEqual([a.item.to,a.item.names,a.body],['8801711111111',['Anika'],'Exam on Friday, {নাম}.']);
// Under 4 seconds later the centre has to wait, whichever notice asks.
await assert.rejects(next(),/WA_TOO_FAST/);
await allowNext();
// The row still being sent is not handed out again; the next one is.
const b=await next();assert.equal(b.item.to,'8801722222222');
const r1=await record(a.sendId,'sent');assert.deepEqual([r1.status,r1.counts.opened,r1.counts.waiting],['sent',1,2]);
const r2=await record(b.sendId,'failed','WA_NOT_ON_WHATSAPP');assert.deepEqual([r2.counts.skipped,r2.counts.waiting],[1,1]);
await assert.rejects(record(a.sendId,'sent'),/INVALID_INPUT/,'an answer is recorded once');
await allowNext();
const c=await next();assert.equal(c.item.to,'8801733333333');await record(c.sendId,'sent');
await allowNext();
const done=await next();assert.equal(done.item,null);assert.equal(done.counts.waiting,0);
const queue=(await as(db,T,`select public.coaching_notice_wa_queue($1) r`,[n.id]))[0].r;
assert.deepEqual(queue.items.map(i=>i.status),['opened','skipped','opened']);
// The skipped one can still go by hand (wa.me) from the same list.
const bItem=queue.items.find(i=>i.to==='8801722222222');
await as(db,T,`select public.coaching_notice_wa_mark($1,'waiting')`,[bItem.id]);await allowNext();
assert.equal((await next()).item.to,'8801722222222');
// Only staff; nobody reads the table directly.
await assert.rejects(as(db,Anika,`select public.coaching_notice_wa_auto_next($1)`,[n.id]),/FORBIDDEN/);
await assert.rejects(as(db,T,`select count(*) from public.notice_wa_sends`),/permission denied/);
const rows=await q(`select status,provider,error from public.notice_wa_sends order by created_at`);
assert.deepEqual(rows.map(r=>r.status).sort(),['failed','sending','sent','sent']);
