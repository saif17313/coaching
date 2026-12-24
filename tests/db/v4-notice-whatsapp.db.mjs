import {freshDb,as} from './pglite-harness.mjs';
import assert from 'node:assert/strict';
import {randomUUID as id} from 'node:crypto';

// WhatsApp notices with no API (2026-12-24): a notice gets a send list, one row per guardian WhatsApp number
// (main and extra numbers), each number once, batch by batch; Students with no number come last; each row can be
// marked opened, skipped or back to waiting, so sending can stop and carry on later.
const {db}=await freshDb();
const q=async(sql,p=[])=>(await db.query(sql,p)).rows;
const T=id();await q(`insert into auth.users(id,email,email_confirmed_at) values($1,'t@x.test',now())`,[T]);
await q(`update public.profiles set role='teacher',account_status='active',full_name='Office' where id=$1`,[T]);
const batch=async(code,name)=>(await q(`insert into public.batches(code,name,capacity,lifecycle_status,academic_level,schedule_days,class_start_minute,class_end_minute)
 values($1,$2,30,'running','Class 9','{0}',960,1050) returning id b`,[code,name]))[0].b;
const M=await batch('MA9','Math 9');      // picked first, but "Chemistry 9" comes first by name
const C=await batch('CH9','Chemistry 9');
const student=async(name,guardian,extra,batches)=>{
 const s=(await as(db,T,`select public.coaching_create_offline_student($1,$2) r`,[name,id()]))[0].r.id;
 await q(`insert into public.student_guardians(student_id,mobile) values($1,$2) on conflict(student_id) do update set mobile=excluded.mobile`,[s,guardian]);
 await q(`insert into public.student_form_profiles(student_id,guardian_mobiles_extra) values($1,$2) on conflict(student_id) do update set guardian_mobiles_extra=excluded.guardian_mobiles_extra`,[s,extra]);
 for(const b of batches)await as(db,T,`select public.coaching_request_enrollment($1,$2,$3)`,[s,b,id()]);
 await q(`update public.enrollments set status='active',decided_at=now() where student_id=$1`,[s]);return s;};
const Rafi=await student('Rafi','01711111111',['01911-000000'],[M]);
const Bina=await student('Bina','০১৭১১১১১১১১',[],[M,C]);     // brother and sister: same guardian number, also in Chemistry
await student('Arif','01722222222',['01722222222'],[M]);      // the extra number repeats the main one
await student('Nadia','',[],[M]);                             // no number at all
await student('Zara','',['01833333333'],[C]);                 // only an extra number

const n=(await as(db,T,`select public.coaching_notice_create($1::uuid[],'notice','2027-03-07','2027-03-07','Exam','Exam on Friday.',false,false,false,false,$2) r`,[[M,C],id()]))[0].r;
assert.equal(n.delivery.whatsapp.total,0,'portal only: nothing for the API sender');

const empty=(await as(db,T,`select public.coaching_notice_wa_queue($1) r`,[n.id]))[0].r;
assert.equal(empty.started,false);assert.deepEqual(empty.items,[]);

const s=(await as(db,T,`select public.coaching_notice_wa_start($1) r`,[n.id]))[0].r;
assert.equal(s.started,true);
assert.deepEqual(s.batches.map(b=>b.name),['Chemistry 9','Math 9'],'batches by name');
assert.deepEqual(s.items.map(i=>[i.position,i.to,i.status,i.names.join('+')]),[
 [1,'8801711111111','waiting','Bina+Rafi'],   // Bina is in Chemistry, so the shared number goes there, naming both
 [2,'8801833333333','waiting','Zara'],
 [3,'8801722222222','waiting','Arif'],
 [4,'8801911000000','waiting','Rafi'],         // Rafi's extra number
 [5,'','no_number','Nadia']]);
assert.deepEqual(s.counts,{total:4,opened:0,skipped:0,waiting:4,noNumber:1});
assert.equal(s.notice.body,'Exam on Friday.');

const again=(await as(db,T,`select public.coaching_notice_wa_start($1) r`,[n.id]))[0].r;
assert.deepEqual(again.items.map(i=>i.id),s.items.map(i=>i.id),'starting again keeps the same list');
assert.equal((await q(`select count(*)::int c from public.audit_logs where action='notice.whatsapp_list'`))[0].c,1);

// Mark: opened, skipped, back to waiting. A row with no number cannot be marked.
const m1=(await as(db,T,`select public.coaching_notice_wa_mark($1,'opened') r`,[s.items[0].id]))[0].r;
assert.deepEqual(m1.counts,{total:4,opened:1,skipped:0,waiting:3,noNumber:1});
await as(db,T,`select public.coaching_notice_wa_mark($1,'skipped')`,[s.items[1].id]);
await as(db,T,`select public.coaching_notice_wa_mark($1,'opened')`,[s.items[1].id]);
await as(db,T,`select public.coaching_notice_wa_mark($1,'waiting')`,[s.items[1].id]);
assert.equal((await q(`select opened_at from public.notice_wa_queue where id=$1`,[s.items[1].id]))[0].opened_at,null);
await assert.rejects(as(db,T,`select public.coaching_notice_wa_mark($1,'opened')`,[s.items[4].id]),/INVALID_INPUT/);
await assert.rejects(as(db,T,`select public.coaching_notice_wa_mark($1,'sent')`,[s.items[2].id]),/INVALID_INPUT/);

const prog=(await as(db,T,`select public.coaching_notice_wa_progress() r`))[0].r;
assert.deepEqual(prog.items,[{noticeId:n.id,total:4,opened:1,skipped:0,waiting:3,noNumber:1}]);

// A Student cannot read or mark the list.
await assert.rejects(as(db,Rafi,`select public.coaching_notice_wa_queue($1)`,[n.id]),/FORBIDDEN/);
await assert.rejects(as(db,Bina,`select public.coaching_notice_wa_mark($1,'opened')`,[s.items[2].id]),/FORBIDDEN/);

// A withdrawn notice: rows cannot be opened any more, and a new list cannot be made.
await as(db,T,`select public.coaching_notice_withdraw($1,$2)`,[n.id,id()]);
await assert.rejects(as(db,T,`select public.coaching_notice_wa_mark($1,'opened')`,[s.items[2].id]),/NOTICE_NOT_ACTIVE/);
const n2=(await as(db,T,`select public.coaching_notice_create($1::uuid[],'notice','2027-03-08','2027-03-08','Other','Other notice.',false,false,false,false,$2) r`,[[C],id()]))[0].r;
await as(db,T,`select public.coaching_notice_withdraw($1,$2)`,[n2.id,id()]);
await assert.rejects(as(db,T,`select public.coaching_notice_wa_start($1)`,[n2.id]),/NOTICE_NOT_ACTIVE/);

// The table stays closed to the browser roles.
await assert.rejects(as(db,T,`select * from public.notice_wa_queue`),/permission denied/);
