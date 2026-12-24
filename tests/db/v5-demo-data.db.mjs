import {freshDb,as} from './pglite-harness.mjs';
import assert from 'node:assert/strict';
import {randomUUID as id} from 'node:crypto';
// Owner 2026-12-24: Settings > Demo data adds a full sample set and removes exactly that set.
const {db}=await freshDb();
const q=async(sql,p=[])=>(await db.query(sql,p)).rows;
const T=id();
await q(`insert into auth.users(id,email,email_confirmed_at) values($1,'admin@x.test',now())`,[T]);
await q(`update public.profiles set role='teacher',account_status='active',full_name='Musa' where id=$1`,[T]);
const count=async t=>(await q(`select count(*)::int n from public.${t}`))[0].n;
// A real Student and batch made before the demo must survive its removal.
const R=(await as(db,T,`select public.coaching_create_offline_student('Real Student',$1) r`,[id()]))[0].r.id;
const [{b:RB}]=await q(`insert into public.batches(code,name,capacity,academic_level,academic_session) values('REAL9','Class 9 Real',30,'Class 9','2026') returning id b`);
const before={profiles:await count('profiles'),batches:await count('batches')};
const st=(await as(db,T,`select public.coaching_demo_seed() r`))[0].r;
console.log('seeded',JSON.stringify(st));
assert.equal(st.present,true);assert.equal(st.batches,5);assert.equal(st.students,40);
assert.ok(st.payments>40,'payments made');assert.equal(st.exams,10);
assert.ok(await count('payment_receipts')>0,'receipts issued');
assert.equal((await q(`select count(*)::int n from public.exam_results where result_status='published'`))[0].n,80);
await assert.rejects(as(db,T,`select public.coaching_demo_seed()`),/DEMO_ALREADY_ADDED/);
const ids=(await q(`select admission_roll r from public.student_admission_details order by 1`)).map(x=>x.r);
console.log('sample ids',ids.slice(0,3),ids.slice(-3),JSON.stringify(await q(`select p.full_name,a.admission_roll from public.student_admission_details a join public.profiles p on p.id=a.student_id where a.admission_roll like '10%'`)));
const cl=(await as(db,T,`select public.coaching_demo_clear() r`))[0].r;
assert.equal(cl.present,false);
assert.equal(await count('profiles'),before.profiles,'only demo profiles removed');
assert.equal(await count('batches'),before.batches,'only demo batches removed');
assert.equal((await q(`select count(*)::int n from public.profiles where id=$1`,[R]))[0].n,1,'real Student kept');
for(const t of ['payments','payment_receipts','monthly_dues','exams','exam_results','enrollments','announcements','office_expenses','demo_seed_rows'])assert.equal(await count(t),0,t);
// Add it again: a real payment on a demo bill now blocks removal, and nothing is removed.
await as(db,T,`select public.coaching_demo_seed()`);
// A real payment on a demo bill blocks removal: nothing is removed, the demo stays whole.
const [open]=await q(`select md.id,md.student_id,md.amount_minor from public.monthly_dues md where md.bill_period='2026-12' and not exists(select 1 from public.payments p where p.due_id=md.id) limit 1`);
const real=(await as(db,T,`select public.coaching_collect_payment($1,$2,$3,'cash','','',$4) r`,[open.student_id,JSON.stringify([{dueId:open.id,amountMinor:Number(open.amount_minor)}]),Number(open.amount_minor),id()]))[0].r;
const rowsBefore=await count('demo_seed_rows');
await assert.rejects(as(db,T,`select public.coaching_demo_clear()`),/DEMO_IN_USE/);
assert.equal(await count('demo_seed_rows'),rowsBefore,'nothing removed');
await assert.rejects(q(`delete from public.payment_receipts`),/IMMUTABLE_RECEIPT/,'receipts stay locked outside the demo removal');

console.log('v5 demo data add and remove: ok');
