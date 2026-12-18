import {freshDb,as} from './pglite-harness.mjs';
import assert from 'node:assert/strict';
import {randomUUID as id} from 'node:crypto';

// Payments → Paid / not paid for one month (owner 2026-12-18): every Student of a batch (or all batches) for a month,
// paid / partial / unpaid from the bill, not billed yet for active Students without a bill, break and OFF months;
// and Student faces (photo on file + gender) for lists and ID cards.
const {db}=await freshDb();
const q=async(sql,p=[])=>(await db.query(sql,p)).rows;
const T=id();await q(`insert into auth.users(id,email,email_confirmed_at) values($1,'t@x.test',now())`,[T]);
await q(`update public.profiles set role='teacher',account_status='active',full_name='Office' where id=$1`,[T]);
const [{p:m1}]=await q(`select to_char(now() at time zone 'Asia/Dhaka','YYYY-MM') p`);
const [{p:m2}]=await q(`select to_char((($1||'-01')::date + interval '1 month'),'YYYY-MM') p`,[m1]);
const [{p:m0}]=await q(`select to_char((($1||'-01')::date - interval '3 month'),'YYYY-MM') p`,[m1]);
const batch=async(code,name)=>{const [{b}]=await q(`insert into public.batches(code,name,capacity,lifecycle_status) values($1,$2,30,'running') returning id b`,[code,name]);
 await as(db,T,`select public.coaching_add_batch_fee_rule($1,$2,100000,0,7,'Fees',$3)`,[b,m1,id()]);return b;};
const A=await batch('HA','HSC A'),B=await batch('HB','HSC B');
const mk=async n=>(await as(db,T,`select public.coaching_create_offline_student($1,$2) r`,[n,id()]))[0].r.id;
const Paid=await mk('Asha Paid'),Part=await mk('Bina Part'),Unpaid=await mk('Chand Unpaid'),Late=await mk('Dipu Late'),Other=await mk('Esha Other');
for(const s of [Paid,Part,Unpaid,Late])await as(db,T,`select public.coaching_request_enrollment($1,$2,$3)`,[s,A,id()]);
await as(db,T,`select public.coaching_request_enrollment($1,$2,$3)`,[Other,B,id()]);
await q(`update public.enrollments set status='active',decided_at=now()-interval '10 days'`);
await as(db,T,`select public.coaching_bill_batch_period($1,$2,$3)`,[A,m1,id()]);
// A Student admitted after the month was billed has no bill yet.
await as(db,T,`select public.coaching_request_enrollment($1,$2,$3)`,[Late,B,id()]);
await q(`update public.enrollments set status='active',decided_at=now() where student_id=$1 and batch_id=$2`,[Late,B]);
const due=async s=>(await q(`select id,public.coaching_due_outstanding(id)::int o from public.monthly_dues where student_id=$1 and batch_id=$2 and bill_period=$3`,[s,A,m1]))[0];
const pay=async(s,amt)=>{const d=await due(s);await as(db,T,`select public.coaching_post_payment($1,$2,$3,'cash','',$4)`,[d.id,s,amt,id()]);};
await pay(Paid,(await due(Paid)).o);await pay(Part,30000);
await q(`insert into public.student_application_workflows(student_id,gender) values($1,'female'),($2,'male')`,[Paid,Unpaid]);

const status=(args)=>as(db,T,`select public.coaching_month_fee_status($1,$2,$3,$4,$5,$6) r`,[args.period??m1,args.batch??null,args.status??'',args.q??'',args.limit??50,0]).then(r=>r[0].r);
const all=await status({});
const by=(r,s,b)=>r.rows.find(x=>x.studentId===s&&(!b||x.batchId===b));
assert.equal(by(all,Paid).status,'paid');assert.equal(by(all,Part).status,'partial');assert.equal(by(all,Unpaid).status,'unpaid');
assert.equal(by(all,Other,B).status,'not_billed','active in batch B, month not billed there yet');
assert.equal(by(all,Late,A).status,'unpaid');assert.equal(by(all,Late,B).status,'not_billed','one row per batch');
assert.equal(by(all,Paid).batchName,'HSC A','the batch is on every row');
assert.equal(by(all,Paid).gender,'female');assert.equal(by(all,Unpaid).gender,'male');assert.equal(by(all,Part).gender,'');
assert.equal(all.summary.paid,1);assert.equal(all.summary.partial,1);assert.equal(all.summary.unpaid,2);assert.equal(all.summary.notBilled,2);assert.equal(all.summary.students,5);
assert.equal(all.rows[0].status,'unpaid','not paid first');
const onlyB=await status({batch:B});assert.deepEqual(onlyB.rows.map(r=>r.batchId).filter(b=>b!==B),[],'batch filter');assert.equal(onlyB.total,2);
const dueRows=await status({status:'due'});assert.equal(dueRows.total,5,'due = unpaid + partial + not billed');
assert.equal((await status({status:'paid'})).rows[0].studentId,Paid);
assert.equal((await status({q:'chand'})).total,1,'search by name');
assert.equal((await status({period:m0})).total,0,'months before joining are empty');
// Billing OFF for batch B next month; batch A next month not billed yet.
await as(db,T,`select public.coaching_set_billing_month($1,$2,false,'Holiday',$3)`,[B,m2,id()]);
const next=await status({period:m2});assert.equal(by(next,Other,B).status,'off');assert.equal(by(next,Paid,A).status,'not_billed');
await assert.rejects(status({period:'2026-13'}),/INVALID_FILTER/);

// Faces: staff any Student; a Student only themself.
const faces=(await as(db,T,`select public.coaching_student_faces($1::uuid[]) r`,[[Paid,Part]]))[0].r;
assert.deepEqual(faces[Paid],{hasPhoto:false,gender:'female'});assert.deepEqual(faces[Part],{hasPhoto:false,gender:''});
await q(`update public.profiles set account_status='active' where id=$1`,[Unpaid]);
const own=(await as(db,Unpaid,`select public.coaching_student_faces($1::uuid[]) r`,[[Paid]]))[0].r;
assert.deepEqual(Object.keys(own),[Unpaid],'a Student sees only their own face');
await assert.rejects(as(db,Unpaid,`select public.coaching_month_fee_status($1,null,'','',50,0)`,[m1]),/FORBIDDEN/);
console.log('v4 month fee status: ok');
