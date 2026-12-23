import {freshDb,as} from './pglite-harness.mjs';
import assert from 'node:assert/strict';
import {randomUUID as id} from 'node:crypto';
const {db}=await freshDb();
const q=async(sql,p=[])=>(await db.query(sql,p)).rows;
const access=async uid=>(await as(db,uid,`select public.coaching_current_teacher_access() as a`))[0].a;

// An existing teacher (made the usual way) is an admin; a Student has no teacher access.
const ADMIN=id(),STUDENT=id();
await q(`insert into auth.users(id,email,email_confirmed_at) values($1,'owner@x.test',now()),($2,'kid@x.test',now())`,[ADMIN,STUDENT]);
await q(`update public.profiles set role='teacher',account_status='active' where id=$1`,[ADMIN]);
await q(`update public.profiles set account_status='active' where id=$1`,[STUDENT]);
assert.equal(await access(ADMIN),'admin');
assert.equal(await access(STUDENT),null);

// Only an admin can prepare a staff account; the email must be free.
await assert.rejects(as(db,STUDENT,`select public.coaching_staff_prepare('desk@x.test','Desk Staff')`),/FORBIDDEN/);
await assert.rejects(as(db,ADMIN,`select public.coaching_staff_prepare('kid@x.test','Taken')`),/EMAIL_ALREADY_REGISTERED/);
await assert.rejects(as(db,ADMIN,`select public.coaching_staff_prepare('not-an-email','Desk Staff')`),/INVALID_INPUT/);
// An email reserved for an offline Student's login is taken too.
const OFF=id();await q(`insert into auth.users(id,email) values($1,'off-login@x.test')`,[OFF]);
await q(`insert into public.student_login_links(student_id,email,status,created_by) values($1,'reserved@x.test','pending',$2)`,[OFF,ADMIN]);
await assert.rejects(as(db,ADMIN,`select public.coaching_staff_prepare('reserved@x.test','Taken')`),/EMAIL_ALREADY_REGISTERED/);
const [{r:prep}]=await as(db,ADMIN,`select public.coaching_staff_prepare('  Desk@X.test ','Desk Staff') as r`);
assert.ok(prep.id);

// The server then creates the login: the profile is born as an active staff teacher, with no Student ID or ID token.
const numberBefore=(await q(`select count(*)::int as n from public.student_admission_details`))[0].n;
const STAFF=id();
await q(`insert into auth.users(id,email,email_confirmed_at) values($1,'desk@x.test',now())`,[STAFF]);
const [profile]=await q(`select role::text,account_status::text,full_name from public.profiles where id=$1`,[STAFF]);
assert.deepEqual(profile,{role:'teacher',account_status:'active',full_name:'Desk Staff'});
assert.equal((await q(`select count(*)::int as n from public.student_admission_details`))[0].n,numberBefore);
assert.equal((await q(`select count(*)::int as n from public.student_admission_details where student_id=$1`,[STAFF]))[0].n,0);
assert.equal((await q(`select count(*)::int as n from public.student_id_tokens where student_id=$1`,[STAFF]))[0].n,0);
assert.equal(await access(STAFF),'staff');
assert.equal(await access(ADMIN),'admin');

// Staff cannot manage staff; the admin sees the list and can turn the login off and on.
await assert.rejects(as(db,STAFF,`select public.coaching_staff_list()`),/FORBIDDEN/);
await assert.rejects(as(db,STAFF,`select public.coaching_staff_prepare('two@x.test','Second Staff')`),/FORBIDDEN/);
const [{r:list}]=await as(db,ADMIN,`select public.coaching_staff_list() as r`);
assert.equal(list.length,1);assert.equal(list[0].email,'desk@x.test');assert.equal(list[0].accountStatus,'active');
await as(db,ADMIN,`select public.coaching_staff_set_active($1,false)`,[STAFF]);
assert.equal((await q(`select account_status::text as s from public.profiles where id=$1`,[STAFF]))[0].s,'disabled');
assert.equal(await access(STAFF),null);
await as(db,ADMIN,`select public.coaching_staff_set_active($1,true)`,[STAFF]);
assert.equal(await access(STAFF),'staff');
// The admin's own account (or any non-staff profile) can never be switched here.
await assert.rejects(as(db,ADMIN,`select public.coaching_staff_set_active($1,false)`,[ADMIN]),/NOT_FOUND/);

// Ordinary sign-ups stay Students; a cancelled or stale preparation never turns a login into staff.
const [{r:late}]=await as(db,ADMIN,`select public.coaching_staff_prepare('late@x.test','Late Staff') as r`);
await as(db,ADMIN,`select public.coaching_staff_cancel($1)`,[late.id]);
const LATE=id(),PLAIN=id();
await q(`insert into auth.users(id,email) values($1,'late@x.test'),($2,'plain@x.test')`,[LATE,PLAIN]);
for(const uid of [LATE,PLAIN]){
 const [p]=await q(`select role::text,account_status::text from public.profiles where id=$1`,[uid]);
 assert.deepEqual(p,{role:'student',account_status:'pending'});
}
await q(`update public.coaching_staff_accounts set created_at=now()-interval '2 hours' where id=(select id from public.coaching_staff_accounts where email='desk@x.test')`);
assert.equal(await access(STAFF),'staff');

// Browser roles cannot read or write the table directly.
await assert.rejects(as(db,ADMIN,`select * from public.coaching_staff_accounts`),/permission denied/);
// Every change is in the audit log.
assert.ok((await q(`select count(*)::int as n from public.audit_logs where action like 'staff.%'`))[0].n>=5);
