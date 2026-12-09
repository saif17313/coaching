import {freshDb,as} from './pglite-harness.mjs';
import assert from 'node:assert/strict';
import {randomUUID as id} from 'node:crypto';
const {db}=await freshDb();
const q=async(sql,p=[])=>(await db.query(sql,p)).rows;
// Server (service role) context, as the recovery route uses it.
async function server(sql,params=[]){
 await db.exec('begin');
 try{await db.query(`select set_config('request.jwt.claim.role','service_role',true)`);await db.exec('set local role service_role');const r=await db.query(sql,params);await db.exec('commit');return r.rows;}
 catch(e){await db.exec('rollback');throw e;}
}
const T=id(),S=id(),NOLOGIN=id();
await q(`insert into auth.users(id,email,email_confirmed_at) values($1,'t@x.test',now()),($2,'s@x.test',now())`,[T,S]);
await q(`update public.profiles set role='teacher',account_status='active' where id=$1`,[T]);
await q(`update public.profiles set account_status='active',full_name='Linked Student' where id=$1`,[S]);
await as(db,T,`select public.coaching_create_offline_student('No Login',$1)`,[id()]);
const [{id:offline}]=await q(`select id from public.profiles where full_name='No Login'`);assert.ok(offline&&NOLOGIN);
const num=async sid=>(await q(`select admission_roll from public.student_admission_details where student_id=$1`,[sid]))[0].admission_roll;
const SN=await num(S);

// Issue: needs an identity note and a verified login; the code is returned once, stored only as a hash.
await assert.rejects(as(db,T,`select public.coaching_access_code_write('issue',$1,'',$2)`,[S,id()]),/IDENTITY_NOTE_REQUIRED/);
assert.equal((await as(db,T,`select public.coaching_access_code_write('issue',$1,'Saw birth certificate',$2) r`,[offline,id()]))[0].r.purpose,'activation','no login yet → Student-ID activation code (owner decision 2026-12-09)');
const op=id();const r=(await as(db,T,`select public.coaching_access_code_write('issue',$1,'Saw Student in person',$2) r`,[S,op]))[0].r;
assert.match(r.code,/^[2-9A-HJKMNP-Z]{4}-[2-9A-HJKMNP-Z]{4}-[2-9A-HJKMNP-Z]{4}$/);
const replay=(await as(db,T,`select public.coaching_access_code_write('issue',$1,'Saw Student in person',$2) r`,[S,op]))[0].r;
assert.equal(replay.code,undefined,'a replay never re-reveals the code');
const stored=JSON.stringify(await q(`select * from public.student_access_codes`))+JSON.stringify(await q(`select * from public.audit_logs`))+JSON.stringify(await q(`select * from public.coaching_mutation_receipts`));
assert.ok(!stored.includes(r.code)&&!stored.includes(r.code.replaceAll('-','')),'plain code is not stored anywhere');
let state=(await as(db,T,`select public.coaching_access_code_state($1) r`,[S]))[0].r;assert.equal(state.latest.status,'active');assert.equal(state.login.state,'linked');
await assert.rejects(as(db,S,`select public.coaching_access_code_write('issue',$1,'self',$2)`,[S,id()]),/FORBIDDEN/);
await assert.rejects(as(db,S,`select public.coaching_access_code_redeem($1,$2)`,[SN,r.code]),/permission denied|FORBIDDEN/,'browsers cannot call redeem');
await assert.rejects(as(db,T,`select * from public.student_access_codes`),/permission denied/);

// Redeem: wrong code counts attempts; right code (any case, without dashes) → redeeming → finish → used, single use.
assert.equal((await server(`select public.coaching_access_code_redeem($1,'AAAA-AAAA-AAAA') r`,[SN]))[0].r.ok,false);
assert.equal((await server(`select public.coaching_access_code_redeem('1999999999',$1) r`,[r.code]))[0].r.ok,false,'other Student ID');
const ok=(await server(`select public.coaching_access_code_redeem($1,$2) r`,[SN,r.code.toLowerCase().replaceAll('-','')]))[0].r;
assert.equal(ok.ok,true);assert.equal(ok.studentId,S);
assert.equal((await server(`select public.coaching_access_code_redeem($1,$2) r`,[SN,r.code]))[0].r.ok,false,'not reusable while redeeming');
assert.equal((await server(`select public.coaching_access_code_finish($1,false) r`,[ok.codeId]))[0].r,true,'password change failed → code usable again');
const ok2=(await server(`select public.coaching_access_code_redeem($1,$2) r`,[SN,r.code]))[0].r;assert.equal(ok2.ok,true);
await server(`select public.coaching_access_code_finish($1,true)`,[ok2.codeId]);
assert.equal((await server(`select public.coaching_access_code_redeem($1,$2) r`,[SN,r.code]))[0].r.ok,false,'single use');
state=(await as(db,T,`select public.coaching_access_code_state($1) r`,[S]))[0].r;assert.equal(state.latest.status,'used');assert.equal(state.latest.attempts,1);
assert.ok((await q(`select count(*)::int n from public.audit_logs where action in ('access.code.issue','access.code.failed','access.code.used')`))[0].n>=3);

// Lockout after five wrong attempts; expiry; revoke; reissue replaces.
const r2=(await as(db,T,`select public.coaching_access_code_write('issue',$1,'Guardian with NID',$2) r`,[S,id()]))[0].r;
for(let i=0;i<5;i++)await server(`select public.coaching_access_code_redeem($1,'ZZZZ-ZZZZ-ZZZZ')`,[SN]);
assert.equal((await server(`select public.coaching_access_code_redeem($1,$2) r`,[SN,r2.code]))[0].r.ok,false,'locked after 5 attempts');
const r3=(await as(db,T,`select public.coaching_access_code_write('issue',$1,'Again in person',$2) r`,[S,id()]))[0].r;
await q(`update public.student_access_codes set expires_at=now()-interval '1 minute' where status='active'`);
assert.equal((await server(`select public.coaching_access_code_redeem($1,$2) r`,[SN,r3.code]))[0].r.ok,false,'expired');
const r4=(await as(db,T,`select public.coaching_access_code_write('issue',$1,'Again in person',$2) r`,[S,id()]))[0].r;
await as(db,T,`select public.coaching_access_code_write('revoke',$1,'',$2)`,[S,id()]);
assert.equal((await server(`select public.coaching_access_code_redeem($1,$2) r`,[SN,r4.code]))[0].r.ok,false,'revoked');
assert.equal((await q(`select count(*)::int n from public.student_access_codes where student_id=$1 and status in ('active','redeeming')`,[S]))[0].n,0);
console.log('access codes: all scenario assertions passed');
