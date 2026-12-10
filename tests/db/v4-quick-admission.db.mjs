import {freshDb,as} from './pglite-harness.mjs';
import assert from 'node:assert/strict';
import {randomUUID as id} from 'node:crypto';
const {db}=await freshDb();
// Multi-batch scenario: the owner's one-batch / admission-fee rules (settings, 2026-12-10) are tested in v4-admission-rules.
await db.exec('alter table public.enrollments disable trigger enrollment_owner_rules');
const q=async(sql,p=[])=>(await db.query(sql,p)).rows;
const T=id(),OLD=id();
for(const [u,e] of [[T,'t@x.test'],[OLD,'old@x.test']])await q(`insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())`,[u,e]);
await q(`update public.profiles set role='teacher',account_status='active',full_name='Office' where id=$1`,[T]);
await q(`update public.profiles set account_status='active',full_name='Sadia Islam' where id=$1`,[OLD]);
await q(`insert into public.student_details(student_id,phone,class_name) values($1,'01811-000111','Class 8')`,[OLD]);
await q(`insert into public.student_guardians(student_id,full_name,mobile) values($1,'Mr Islam','01911-222333')`,[OLD]);
const [{b:B}]=await q(`insert into public.batches(code,name,capacity) values('PHY9','Physics 9',30) returning id b`);
const [{b:NORULE}]=await q(`insert into public.batches(code,name,capacity) values('ART','Art',30) returning id b`);
const [{p:period}]=await q(`select to_char(now() at time zone 'Asia/Dhaka','YYYY-MM') p`);
await as(db,T,`select public.coaching_add_batch_fee_rule($1,$2,150000,50000,10,'Initial fee',$3)`,[B,period,id()]);
await q(`insert into public.batch_admission_policies(batch_id,require_review,require_settled,minimum_paid_minor,updated_by) values($1,true,false,100000,$2)`,[B,T]);

// 1. Duplicate check: same phone/name are strong; a shared guardian mobile is only a sibling hint.
let dup=(await as(db,T,`select public.coaching_admission_dedupe($1,$2,$3) r`,['sadia  islam','','']))[0].r;assert.deepEqual(dup[0].reasons,['same_name']);
dup=(await as(db,T,`select public.coaching_admission_dedupe($1,$2,$3) r`,['Tania','+8801811000111','']))[0].r;assert.deepEqual(dup[0].reasons,['same_phone']);
dup=(await as(db,T,`select public.coaching_admission_dedupe($1,$2,$3) r`,['Tania Islam','','01911222333']))[0].r;assert.deepEqual(dup[0].reasons,['same_guardian_mobile']);
assert.equal((await as(db,T,`select public.coaching_admission_dedupe('Nobody','','') r`))[0].r.length,0);
await assert.rejects(as(db,OLD,`select public.coaching_admission_dedupe('x','','')`),/FORBIDDEN/);

// 2. New offline Student → pending enrollment → first charge (monthly + admission) → status gates.
const S=(await as(db,T,`select public.coaching_create_offline_student('Tania Islam',$1) r`,[id()]))[0].r.id;
let st=(await as(db,T,`select public.coaching_admission_status($1) r`,[S]))[0].r;
assert.equal(st.admitted,false);assert.deepEqual(st.missing,['className','guardianName','guardianMobile']);assert.equal(st.gates.login.state,'none');assert.equal(st.batches.length,0);
assert.ok((await as(db,T,`select public.coaching_admission_unfinished() r`))[0].r.some(x=>x.studentId===S),'resume list');
await assert.rejects(as(db,T,`select public.coaching_admission_charge($1,$2,$3,true,$4)`,[S,B,period,id()]),/STUDENT_NOT_ENROLLED/,'no billing of unrelated Students');
const E=(await as(db,T,`select public.coaching_request_enrollment($1,$2,$3) r`,[S,B,id()]))[0].r.id;
await as(db,T,`select public.coaching_request_enrollment($1,$2,$3) r`,[S,NORULE,id()]);
await assert.rejects(as(db,T,`select public.coaching_admission_charge($1,$2,$3,true,$4)`,[S,NORULE,period,id()]),/NO_FEE_RULE/);
const op=id();const ch=(await as(db,T,`select public.coaching_admission_charge($1,$2,$3,true,$4) r`,[S,B,period,op]))[0].r;
assert.equal(ch.amountMinor,'200000');assert.equal(ch.admissionMinor,'50000');
assert.equal((await as(db,T,`select public.coaching_admission_charge($1,$2,$3,true,$4) r`,[S,B,period,op]))[0].r.dueId,ch.dueId,'idempotent');
assert.equal((await as(db,T,`select public.coaching_admission_charge($1,$2,$3,false,$4) r`,[S,B,period,id()]))[0].r.existing,true,'an existing bill for the month is returned, never doubled');
assert.equal((await q(`select count(*)::int n from public.monthly_dues where batch_id=$1`,[B]))[0].n,1,'only this Student was charged');
assert.equal((await q(`select admission_due_id from public.student_admission_details where student_id=$1`,[S]))[0].admission_due_id,ch.dueId);

// 3. Enrollment approval obeys the batch policy (review + minimum verified payment); nothing is bypassed.
await assert.rejects(as(db,T,`select public.coaching_decide_enrollment($1,'approve',$2)`,[E,id()]),/ADMISSION_REVIEW_REQUIRED/);
await as(db,T,`select public.coaching_student_admission_write($1,$2,$3,$4)`,[S,JSON.stringify({className:'Class 9',guardianName:'Mrs Islam',guardianMobile:'01911222333',relationship:'Mother'}),(await q(`select revision from public.student_admission_details where student_id=$1`,[S]))[0].revision,id()]);
const wf={gender:'',guardianEmail:'',previousSchool:'',previousClass:'',previousResult:'',privateNotes:'',applicationStatus:'approved',reviewReason:'',documents:[],expectedRevision:0};
await as(db,T,`select public.coaching_student_workflow_command($1,'details.save',$2,$3)`,[S,JSON.stringify(wf),id()]);
await assert.rejects(as(db,T,`select public.coaching_decide_enrollment($1,'approve',$2)`,[E,id()]),/VERIFIED_PAYMENT_REQUIRED/,'pending claims or nothing paid → no admission');
await as(db,T,`select public.coaching_collect_payment($1,$2,100000,'cash','','Admission',$3)`,[S,JSON.stringify([{dueId:ch.dueId,amountMinor:100000}]),id()]);
st=(await as(db,T,`select public.coaching_admission_status($1) r`,[S]))[0].r;
const pb=st.batches.find(x=>x.batchId===B);assert.equal(pb.paidMinor,'100000');assert.equal(pb.outstandingMinor,'100000');assert.equal(pb.feeRule.admissionFeeMinor,'50000');
assert.equal(st.gates.review.status,'approved');assert.deepEqual(st.missing,[]);assert.equal(st.admitted,false);
await as(db,T,`select public.coaching_decide_enrollment($1,'approve',$2)`,[E,id()]);
st=(await as(db,T,`select public.coaching_admission_status($1) r`,[S]))[0].r;assert.equal(st.admitted,true);
assert.ok(!(await as(db,T,`select public.coaching_admission_unfinished() r`))[0].r.some(x=>x.studentId===S),'finished admissions leave the resume list');
await assert.rejects(as(db,OLD,`select public.coaching_admission_status($1)`,[S]),/FORBIDDEN/);
await assert.rejects(as(db,OLD,`select public.coaching_admission_charge($1,$2,$3,true,$4)`,[S,B,period,id()]),/FORBIDDEN/);
console.log('quick admission: all scenario assertions passed');
