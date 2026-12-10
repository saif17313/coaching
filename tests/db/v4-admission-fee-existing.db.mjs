import {freshDb,as} from './pglite-harness.mjs';
import assert from 'node:assert/strict';
import {randomUUID as id} from 'node:crypto';

// Admission fee for Students enrolled before the rule: added to this month's bill, once per batch.
const {db}=await freshDb();
// Students enrolled before the rules existed: no automatic admission fee at enrollment.
await db.exec('alter table public.enrollments disable trigger enrollment_owner_rules');
await db.exec('alter table public.enrollments disable trigger enrollment_auto_admission_fee');
const q=async(sql,p=[])=>(await db.query(sql,p)).rows;
const T=id();await q(`insert into auth.users(id,email,email_confirmed_at) values($1,'t@x.test',now())`,[T]);
await q(`update public.profiles set role='teacher',account_status='active',full_name='Office' where id=$1`,[T]);
const [{b:B}]=await q(`insert into public.batches(code,name,capacity) values('MCC','Math Crash Course',30) returning id b`);
const [{p:period}]=await q(`select to_char(now() at time zone 'Asia/Dhaka','YYYY-MM') p`);
await as(db,T,`select public.coaching_add_batch_fee_rule($1,$2,150000,100000,7,'Fees',$3)`,[B,period,id()]);
const mk=async n=>(await as(db,T,`select public.coaching_create_offline_student($1,$2) r`,[n,id()]))[0].r.id;
const S1=await mk('Salek Bin Hossain'),S2=await mk('Rahim Uddin');
await q(`insert into public.enrollments(student_id,batch_id,status,decided_at) values($1,$3,'active',now()),($2,$3,'active',now())`,[S1,S2,B]);
// S1 already has this month's tuition bill; S2 has none.
const ch=(await as(db,T,`select public.coaching_admission_charge($1,$2,$3,false,$4) r`,[S1,B,period,id()]))[0].r;assert.equal(ch.amountMinor,'150000');
let st=(await as(db,T,`select public.coaching_admission_fee_status($1) r`,[B]))[0].r;assert.equal(st.admissionFeeMinor,'100000');assert.equal(st.missing.length,2);
const r=(await as(db,T,`select public.coaching_add_admission_fee($1,null,$2) r`,[B,id()]))[0].r;assert.equal(r.count,2);
const dues=await q(`select md.student_id,md.amount_minor::int a,x.admission_minor::int adm,x.tuition_minor::int tu from public.monthly_dues md join public.student_due_breakdowns x on x.due_id=md.id where md.batch_id=$1 order by md.student_id`,[B]);
for(const d of dues){assert.equal(d.a,250000);assert.equal(d.adm,100000);assert.equal(d.tu,150000);}
assert.equal(dues.length,2,'S1 bill raised, S2 bill created');
await assert.rejects(as(db,T,`select public.coaching_add_admission_fee($1,$2,$3)`,[B,S1,id()]),/ADMISSION_FEE_ALREADY_CHARGED/);
assert.equal((await as(db,T,`select public.coaching_add_admission_fee($1,null,$2) r`,[B,id()]))[0].r.alreadyCharged,2,'bulk skips charged Students');
st=(await as(db,T,`select public.coaching_admission_fee_status($1) r`,[B]))[0].r;assert.equal(st.missing.length,0);
await assert.rejects(as(db,S1,`select public.coaching_add_admission_fee($1,null,$2)`,[B,id()]),/FORBIDDEN/);
console.log('v4 admission fee for existing Students: ok');
