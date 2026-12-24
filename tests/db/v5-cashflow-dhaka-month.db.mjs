import {freshDb,as} from './pglite-harness.mjs';
import assert from 'node:assert/strict';
import {randomUUID as id} from 'node:crypto';
// Owner 2026-12-24: the batch cash statement counts a month in Bangladesh time.
const {db}=await freshDb();
const q=async(sql,p=[])=>(await db.query(sql,p)).rows;
const T=id(),S=id();
for(const [u,e] of [[T,'t@x.test'],[S,'s@x.test']])await q(`insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())`,[u,e]);
await q(`update public.profiles set role='teacher',account_status='active',full_name='Office' where id=$1`,[T]);
await q(`update public.profiles set account_status='active',full_name='Rahim' where id=$1`,[S]);
const [{b:B}]=await q(`insert into public.batches(code,name,capacity) values('PHY','Physics',30) returning id b`);
const [{f}]=await q(`insert into public.fee_plans(batch_id,bill_period,amount_minor,due_on,label,created_by) values($1,'2026-11',150000,'2026-11-10','Tuition',$2) returning id f`,[B,T]);
const [{d}]=await q(`insert into public.monthly_dues(fee_plan_id,student_id,batch_id,bill_period,amount_minor) values($1,$2,$3,'2026-11',150000) returning id d`,[f,S,B]);
await as(db,T,`select public.coaching_post_payment($1,$2,50000,'cash','',$3)`,[d,S,id()]);
// 2 AM on 1 December in Dhaka is still 30 November in UTC.
await q(`update public.payments set created_at='2026-12-01T02:00:00+06:00'`);
const st=async p=>(await as(db,T,`select public.coaching_office_cashflow_statement($1,$2) r`,[B,p]))[0].r;
assert.equal((await st('2026-12')).basis,'posted_dhaka');
assert.equal((await st('2026-12')).grossCollectionsMinor,'50000','counted in December, Bangladesh time');
assert.equal((await st('2026-11')).grossCollectionsMinor,'0');
console.log('v5 cash statement uses the Bangladesh month: ok');
