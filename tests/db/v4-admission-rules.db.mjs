import {freshDb,as} from './pglite-harness.mjs';
import assert from 'node:assert/strict';
import {randomUUID as id} from 'node:crypto';

// Owner rules (2026-12-10): one batch per Student; admission fee settled before the enrollment becomes active. Both are settings.
const {db}=await freshDb();
const q=async(sql,p=[])=>(await db.query(sql,p)).rows;
const T=id();await q(`insert into auth.users(id,email,email_confirmed_at) values($1,'t@x.test',now())`,[T]);
await q(`update public.profiles set role='teacher',account_status='active',full_name='Office' where id=$1`,[T]);
const [{b:A}]=await q(`insert into public.batches(code,name,capacity) values('HM_A','HSC Math A',30) returning id b`);
const [{b:B}]=await q(`insert into public.batches(code,name,capacity) values('SM_B','SSC Math B',30) returning id b`);
const [{p:period}]=await q(`select to_char(now() at time zone 'Asia/Dhaka','YYYY-MM') p`);
await as(db,T,`select public.coaching_add_batch_fee_rule($1,$2,150000,100000,7,'Batch fee',$3)`,[A,period,id()]);
const S=(await as(db,T,`select public.coaching_create_offline_student('Abdullah Al Saif',$1) r`,[id()]))[0].r.id;
const s=(await as(db,T,`select public.coaching_settings_read() r`))[0].r;
assert.deepEqual(s.admission.value,{oneBatchPerStudent:false,requireAdmissionFee:true,sendLoginSms:true,autoAdmissionFee:true,batchStudentIds:false,studentIdPrefix:1});
assert.equal(s.alerts.value.absenceStreak,3);assert.equal(s.alerts.value.lowResultPercent,40);
// Since 2026-12-18 several batches are allowed by default; the owner can still switch the one-batch rule on.
await as(db,T,`select public.coaching_settings_write('admission',$1,0,$2)`,[JSON.stringify({oneBatchPerStudent:true}),id()]);

const E=(await as(db,T,`select public.coaching_request_enrollment($1,$2,$3) r`,[S,A,id()]))[0].r.id;
await assert.rejects(as(db,T,`select public.coaching_request_enrollment($1,$2,$3)`,[S,B,id()]),/ONE_BATCH_ONLY/,'second batch refused');
const ch=(await as(db,T,`select public.coaching_admission_charge($1,$2,$3,true,$4) r`,[S,A,period,id()]))[0].r;
await assert.rejects(q(`update public.enrollments set status='active',decided_at=now() where id=$1`,[E]),/ADMISSION_FEE_REQUIRED/,'no admission before the admission fee');
await as(db,T,`select public.coaching_collect_payment($1,$2,60000,'cash','','Part',$3)`,[S,JSON.stringify([{dueId:ch.dueId,amountMinor:60000}]),id()]);
await assert.rejects(q(`update public.enrollments set status='active',decided_at=now() where id=$1`,[E]),/ADMISSION_FEE_REQUIRED/,'partial payment is not enough');
await as(db,T,`select public.coaching_collect_payment($1,$2,40000,'cash','','Rest',$3)`,[S,JSON.stringify([{dueId:ch.dueId,amountMinor:40000}]),id()]);
await q(`update public.enrollments set status='active',decided_at=now() where id=$1`,[E]);
assert.equal((await q(`select status from public.enrollments where id=$1`,[E]))[0].status,'active');

// Owner may switch the rules off in Settings.
await as(db,T,`select public.coaching_settings_write('admission',$1,1,$2)`,[JSON.stringify({oneBatchPerStudent:false}),id()]);
await as(db,T,`select public.coaching_request_enrollment($1,$2,$3)`,[S,B,id()]);
await assert.rejects(as(db,T,`select public.coaching_settings_write('alerts',$1,0,$2)`,[JSON.stringify({absenceStreak:0}),id()]),/INVALID|SETTING/);
await as(db,T,`select public.coaching_settings_write('alerts',$1,0,$2)`,[JSON.stringify({absenceStreak:4,lowResultPercent:50}),id()]);
assert.equal((await as(db,T,`select public.coaching_settings_read() r`))[0].r.alerts.value.absenceStreak,4);
console.log('v4 admission rules: ok');
