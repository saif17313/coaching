import {freshDb,as} from './pglite-harness.mjs';
import assert from 'node:assert/strict';
import {randomUUID as id} from 'node:crypto';

// Instant Student-ID login: staff only, needs an active Student with a 10-digit ID and no login, idempotent per operation.
const {db}=await freshDb();
const q=async(sql,p=[])=>(await db.query(sql,p)).rows;
const T=id();await q(`insert into auth.users(id,email,email_confirmed_at) values($1,'t@x.test',now())`,[T]);
await q(`update public.profiles set role='teacher',account_status='active',full_name='Teacher' where id=$1`,[T]);
const S=(await as(db,T,`select public.coaching_create_offline_student('Abdullah Al Saif',$1) r`,[id()]))[0].r.id;
const roll=(await q(`select admission_roll from public.student_admission_details where student_id=$1`,[S]))[0]?.admission_roll;
assert.match(roll??'',/^(?:[1-9][0-9]{3,5}|[1-9][0-9]{9})$/,'offline Student has a Student number (the internal 10-digit one until the first batch, 2026-12-24)');
const op=id();
const first=(await as(db,T,`select public.coaching_student_instant_login($1,$2,false) r`,[S,op]))[0].r;
assert.equal(first.studentNumber,roll);assert.equal(first.fullName,'Abdullah Al Saif');assert.equal(first.loginEmail,roll+'@student-id.invalid');assert.equal(first.completed,false);
await assert.rejects(as(db,T,`select public.coaching_student_instant_login($1,$2,true)`,[S,op]),/LOGIN_NOT_CREATED/,'cannot finish before Auth created the user');
await q(`insert into auth.users(id,email,email_confirmed_at,raw_app_meta_data) values($1,$2,now(),$3)`,[S,roll+'@student-id.invalid',JSON.stringify({must_change_password:true,student_reset_operation:op})]);
assert.equal((await as(db,T,`select public.coaching_student_instant_login($1,$2,true) r`,[S,op]))[0].r.completed,true);
await assert.rejects(as(db,T,`select public.coaching_student_instant_login($1,$2,false)`,[S,id()]),/STUDENT_ALREADY_HAS_LOGIN/,'second login refused');
await assert.rejects(as(db,S,`select public.coaching_student_instant_login($1,$2,false)`,[S,id()]),/FORBIDDEN/);
const audits=(await q(`select action from public.audit_logs where entity_id=$1 `,[S])).map(r=>r.action);
assert.ok(audits.includes('student.login.instant.requested')&&audits.includes('student.login.instant.completed'));
console.log('v4 instant login: ok');
