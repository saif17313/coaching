import {freshDb,as} from './pglite-harness.mjs';
import assert from 'node:assert/strict';
import {randomUUID as id} from 'node:crypto';
const {db}=await freshDb();
const q=async(sql,p=[])=>(await db.query(sql,p)).rows;
async function server(sql,params=[]){
 await db.exec('begin');
 try{await db.query(`select set_config('request.jwt.claim.role','service_role',true)`);await db.exec('set local role service_role');const r=await db.query(sql,params);await db.exec('commit');return r.rows;}
 catch(e){await db.exec('rollback');throw e;}
}
const T=id(),S=id();
await q(`insert into auth.users(id,email,email_confirmed_at) values($1,'office@x.test',now()),($2,'kid@x.test',now())`,[T,S]);
await q(`update public.profiles set role='teacher',account_status='active' where id=$1`,[T]);
await q(`update public.profiles set account_status='active' where id=$1`,[S]);
const [{b:OPEN}]=await q(`insert into public.batches(code,name,capacity) values('M9A','Class 9 Math A',30) returning id b`);
const [{b:HIDDEN}]=await q(`insert into public.batches(code,name,capacity) values('M9B','Class 9 Math B',30) returning id b`);
await q(`update public.batches set website_visible=true where id=$1`,[OPEN]);
const H='a'.repeat(64);
const apply=(batch,name='Rafi Ahmed',mobile='01712345678',hash=H)=>server(`select public.coaching_admission_apply($1,'male','Class 9','Model School','',$2,'Father',$3,$4,'Evening batch please',$5) r`,[name,'Karim Ahmed',mobile,batch,hash]);

// Browsers can neither read the list nor submit directly; the server submits after its checks.
await assert.rejects(as(db,null,`select 1 from public.admission_applications`),/permission denied/);
await assert.rejects(as(db,S,`select public.coaching_admission_apply('A','male','Class 9','','','B','Father','01712345678',$1,'',$2)`,[OPEN,H]),/permission denied/);

// Only a batch shown on the website and open for admission takes applications; bad input is refused.
await assert.rejects(apply(HIDDEN),/BATCH_NOT_ACCEPTING/);
await assert.rejects(apply(OPEN,'Rafi','017'),/INVALID_APPLICATION/);
const [{r:first}]=await apply(OPEN);
assert.equal(first.status,'pending');
await assert.rejects(apply(OPEN),/ALREADY_APPLIED/);
await apply(OPEN,'Nadia Ahmed');await apply(OPEN,'Tanim Ahmed');
await assert.rejects(apply(OPEN,'Fourth Child'),/TOO_MANY_APPLICATIONS/);

// Students cannot see the office list; the office (admin or staff teacher) can.
await assert.rejects(as(db,S,`select public.coaching_admission_application_list('pending',20,0)`),/FORBIDDEN/);
const [{l}]=await as(db,T,`select public.coaching_admission_application_list('pending',20,0) l`);
assert.equal(l.counts.pending,3);assert.equal(l.items[2].batchName,'Class 9 Math A');assert.equal(l.items[2].guardianMobile,'01712345678');

// Admitting links the Student made with the usual admission form; nothing else is created here.
const decide=(app,action,student,reason)=>as(db,T,`select public.coaching_admission_application_decide($1,$2,$3,$4,$5) d`,[app,action,student,reason,id()]);
const enrollBefore=(await q(`select count(*)::int n from public.enrollments`))[0].n;
await assert.rejects(decide(first.id,'admitted',T,''),/STUDENT_NOT_FOUND/);
await decide(first.id,'admitted',S,'');
assert.equal((await q(`select count(*)::int n from public.enrollments`))[0].n,enrollBefore);
await assert.rejects(decide(first.id,'rejected',null,'duplicate'),/APPLICATION_ALREADY_DECIDED/);
const second=l.items[1].id;
await assert.rejects(decide(second,'rejected',null,''),/REASON_REQUIRED/);
await decide(second,'rejected',null,'Batch is full');
await decide(second,'reopen',null,'');
const [{l:after}]=await as(db,T,`select public.coaching_admission_application_list('pending',20,0) l`);
assert.equal(after.counts.pending,2);assert.equal(after.counts.admitted,1);
assert.ok((await q(`select count(*)::int n from public.audit_logs where action like 'admission_application.%'`))[0].n>=3);

// When the office stops taking applications, the form is refused.
await as(db,T,`select public.coaching_admission_intake_set(false)`);
await assert.rejects(apply(OPEN,'Late Kid','01812345678','b'.repeat(64)),/APPLICATIONS_CLOSED/);
console.log('v5 admission applications: ok');
