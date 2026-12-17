import {freshDb,as} from './pglite-harness.mjs';
import assert from 'node:assert/strict';
import {randomUUID as id} from 'node:crypto';

// Plan v3 phase 8: what the Student sees: current notices of their batches, their own breaks, the next two weeks
// of classes (changed times, days off) and bills split into monthly, exam and admission fees with plain labels.
const {db}=await freshDb();
const q=async(sql,p=[])=>(await db.query(sql,p)).rows;
const T=id(),A=id(),C=id(),X=id();
for(const [u,e] of [[T,'t@x.test'],[A,'a@x.test'],[C,'c@x.test'],[X,'x@x.test']])await q(`insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())`,[u,e]);
await q(`update public.profiles set role='teacher',account_status='active',full_name='Office' where id=$1`,[T]);
for(const [u,n] of [[A,'Anika'],[C,'Chandni'],[X,'Other']])await q(`update public.profiles set account_status='active',full_name=$2 where id=$1`,[u,n]);
const [{b:B}]=await q(`insert into public.batches(code,name,capacity,lifecycle_status,schedule_days,class_start_minute,class_end_minute) values('PM','Physics',30,'running','{0,1,2,3,4,5,6}',960,1050) returning id b`);
const [{b:O}]=await q(`insert into public.batches(code,name,capacity,lifecycle_status,schedule_days,class_start_minute,class_end_minute) values('CH','Chemistry',30,'running','{0,1,2,3,4,5,6}',600,690) returning id b`);
const [{p:m1,d:today}]=await q(`select to_char(now() at time zone 'Asia/Dhaka','YYYY-MM') p,to_char(now() at time zone 'Asia/Dhaka','YYYY-MM-DD') d`);
const m2=(await q(`select public.coaching__period_add($1,1) p`,[m1]))[0].p;
const plus=async n=>(await q(`select to_char((now() at time zone 'Asia/Dhaka')::date+$1::int,'YYYY-MM-DD') d`,[n]))[0].d;
for(const [s,b] of [[A,B],[C,B],[X,O]])await q(`insert into public.enrollments(student_id,batch_id,status,decided_at) values($1,$2,'active',now()-interval '40 days')`,[s,b]);
await as(db,T,`select public.coaching_add_batch_fee_rule($1,$2,100000,0,7,'Fees',$3)`,[B,m1,id()]);
await as(db,T,`select public.coaching_set_batch_exam_fee($1,$2,20000,'Monthly test',$3)`,[B,m1,id()]);
await as(db,T,`select public.coaching_bill_batch_period($1,$2,$3)`,[B,m1,id()]);
const dueA=(await q(`select id from public.monthly_dues where student_id=$1 and bill_period=$2`,[A,m1]))[0].id;
await as(db,T,`select public.coaching_post_payment($1,$2,50000,'cash','',$3)`,[dueA,A,id()]);

// A class-off notice for the next three days, with the classes cancelled; a notice to the other batch only.
const d0=today,d2=await plus(2);
await as(db,T,`select public.coaching_notice_create($1::uuid[],'class_off',$2,$3,'Class off','No classes these days.',false,false,false,true,$4)`,[[B],d0,d2,id()]);
await as(db,T,`select public.coaching_notice_create($1::uuid[],'notice',$2,$2,'Chemistry only','Bring a lab coat.',false,false,false,false,$3)`,[[O],d0,id()]);
// Chandni takes a break this month and next (the billed month is waived).
await as(db,T,`select public.coaching_pause_enrollments($1::uuid[],$2,$3,$4,false,'Family travel','none',null,null,$5)`,[[C],B,m1,m2,id()]);

const read=async u=>(await as(db,u,`select public.coaching_student_my_updates() r`))[0].r;
const a=await read(A);
assert.equal(a.today,today);
assert.deepEqual(a.notices.map(n=>[n.kind,n.title,n.from,n.to,n.classesOff,n.batches]),[['class_off','Class off',d0,d2,true,['Physics']]],'only notices of my own batch');
assert.deepEqual(a.breaks,[]);
const off=a.classes.filter(c=>c.status==='cancelled').map(c=>c.date);
assert.deepEqual(off,[d0,await plus(1),d2],'the three days are off');
assert.equal(a.classes.length,14);assert.ok(a.classes.every(c=>c.batchName==='Physics'&&c.onBreak===false));
assert.equal(a.bills.length,1);
const bA=a.bills[0];
assert.deepEqual([bA.period,bA.batchName,bA.totalMinor,bA.monthlyMinor,bA.examMinor,bA.admissionMinor,bA.paidMinor],[m1,'Physics','120000','100000','20000','0','50000']);
assert.deepEqual(bA.adjustments,[]);

const c=await read(C);
assert.deepEqual(c.notices,[],'a Student on a break does not get the notice');
assert.deepEqual(c.breaks.map(b=>[b.batchName,b.from,b.to,b.keepExamFee,b.now]),[['Physics',m1,m2,false,true]]);
assert.ok(c.classes.filter(x=>x.date.startsWith(m1)).every(x=>x.onBreak===true));
assert.deepEqual(c.bills[0].adjustments.map(x=>[x.kind,x.amountMinor]).sort(),[['break','100000'],['break','20000']],'break waivers have a plain label, not the office note');
assert.ok(!JSON.stringify(c).includes('Family travel'),'the office reason stays private');

const x=await read(X);
assert.deepEqual(x.notices.map(n=>n.title),['Chemistry only']);
assert.ok(x.classes.every(k=>k.batchName==='Chemistry'));
assert.deepEqual(x.bills,[]);

// Withdrawn notices go away; staff and strangers cannot use the Student read.
const nid=(await q(`select id from public.batch_notices where title='Class off'`))[0].id;
await as(db,T,`select public.coaching_notice_withdraw($1,$2)`,[nid,id()]);
assert.deepEqual((await read(A)).notices,[]);
await assert.rejects(as(db,T,`select public.coaching_student_my_updates()`),/FORBIDDEN/);
assert.equal((await q(`select has_function_privilege('anon','public.coaching_student_my_updates()','execute') a`))[0].a,false,'not open to signed-out visitors');
// Website course cards: a running or coming time change is on the card; a Completed batch leaves the website.
await q(`update public.batches set website_visible=true where id=any($1)`,[[B,O]]);
await q(`insert into public.batch_schedule_overrides(batch_id,from_date,to_date,start_minute,end_minute,reason,created_by) values($1,$2,$3,1230,1320,'Exam month',$4)`,[B,d0,await plus(20),T]);
let pub=(await q(`select public.coaching_public_courses() r`))[0].r;
const pb=pub.find(c=>c.name==='Physics');
assert.deepEqual([pb.timeChange.from,pb.timeChange.startMinute,pb.timeChange.endMinute],[d0,1230,1320]);
assert.equal(pub.find(c=>c.name==='Chemistry').timeChange,null);
await q(`update public.batches set lifecycle_status='completed' where id=$1`,[O]);
pub=(await q(`select public.coaching_public_courses() r`))[0].r;
assert.deepEqual(pub.map(c=>c.name),['Physics'],'a Completed batch leaves the website');
console.log('ok student updates');
