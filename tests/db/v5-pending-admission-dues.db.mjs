import {freshDb,as} from './pglite-harness.mjs';
import assert from 'node:assert/strict';
import {randomUUID as id} from 'node:crypto';

// Owner 2026-12-24: a Student does not see the fees of a batch whose admission is still pending; the charge stays.
const {db}=await freshDb();
const q=async(sql,p=[])=>(await db.query(sql,p)).rows;
await db.exec('alter table public.enrollments disable trigger enrollment_owner_rules');
const T=id(),S=id();
for(const [u,e] of [[T,'t@x.test'],[S,'s@x.test']])await q(`insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())`,[u,e]);
await q(`update public.profiles set role='teacher',account_status='active',full_name='Office' where id=$1`,[T]);
await q(`update public.profiles set account_status='active',full_name='Tanvir Ahmed' where id=$1`,[S]);
const batch=async c=>(await q(`insert into public.batches(code,name,capacity) values($1,$1,30) returning id b`,[c]))[0].b;
const ACT=await batch('ACT'),PEN=await batch('PEN');
await q(`insert into public.enrollments(student_id,batch_id,status,decided_at) values($1,$2,'active',now()),($1,$3,'pending',null)`,[S,ACT,PEN]);
const due=async b=>{const [{f}]=await q(`insert into public.fee_plans(batch_id,bill_period,amount_minor,due_on,label,created_by) values($1,'2026-11',120000,'2026-11-07','Tuition',$2) returning id f`,[b,T]);
 return (await q(`insert into public.monthly_dues(fee_plan_id,student_id,batch_id,bill_period,amount_minor) values($1,$2,$3,'2026-11',120000) returning id d`,[f,S,b]))[0].d;};
const DA=await due(ACT),DP=await due(PEN);
const mine=(await as(db,S,`select public.coaching_my_payable_dues() r`))[0].r.dues;
assert.deepEqual(mine.map(d=>d.dueId),[DA],'only the confirmed batch is listed to the Student');
assert.equal((await q(`select count(*)::int n from public.monthly_dues where id=$1`,[DP]))[0].n,1,'the pending batch charge is kept');
const over=(await as(db,S,`select public.coaching_my_alerts() r`))[0].r.alerts.find(a=>a.kind==='overdue_fees');
if(over)assert.equal(over.overdueMinor,'120000','overdue counts only the confirmed batch');
// Once the admission is confirmed, its fee shows.
await q(`update public.enrollments set status='active',decided_at=now() where student_id=$1 and batch_id=$2`,[S,PEN]);
assert.equal((await as(db,S,`select public.coaching_my_payable_dues() r`))[0].r.dues.length,2);
console.log('v5 pending admission dues hidden from the Student: ok');
