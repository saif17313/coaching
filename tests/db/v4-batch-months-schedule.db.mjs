import {freshDb,as} from './pglite-harness.mjs';
import assert from 'node:assert/strict';
import {randomUUID as id} from 'node:crypto';

// Plan v3 phase 4: a batch month (monthly fee, exam fee, alert channels) and class time changes for a date range.
const {db}=await freshDb();
const q=async(sql,p=[])=>(await db.query(sql,p)).rows;
const T=id();await q(`insert into auth.users(id,email,email_confirmed_at) values($1,'t@x.test',now())`,[T]);
await q(`update public.profiles set role='teacher',account_status='active',full_name='Office' where id=$1`,[T]);
const [{b:B}]=await q(`insert into public.batches(code,name,capacity,lifecycle_status,schedule_days,class_start_minute,class_end_minute) values('PM','Physics',30,'running','{0,2}',960,1050) returning id b`);
const [{p:m1}]=await q(`select to_char(now() at time zone 'Asia/Dhaka','YYYY-MM') p`);
const next=async(k)=>(await q(`select to_char((($1||'-01')::date + make_interval(months=>$2)),'YYYY-MM') p`,[m1,k]))[0].p;
const m2=await next(1),m3=await next(2),m4=await next(3);
await as(db,T,`select public.coaching_add_batch_fee_rule($1,$2,100000,0,7,'Fees',$3)`,[B,m1,id()]);
await as(db,T,`select public.coaching_set_batch_exam_fee($1,$2,20000,'Monthly test',$3)`,[B,m1,id()]);
const mk=async n=>(await as(db,T,`select public.coaching_create_offline_student($1,$2) r`,[n,id()]))[0].r.id;
const A=await mk('Alpha'),Bs=await mk('Beta');
for(const s of [A,Bs])await as(db,T,`select public.coaching_request_enrollment($1,$2,$3)`,[s,B,id()]);
await q(`update public.enrollments set status='active',decided_at=now() where batch_id=$1`,[B]);
const bill=async p=>as(db,T,`select public.coaching_bill_batch_period($1,$2,$3)`,[B,p,id()]);
const due=async(s,p)=>(await q(`select md.id,md.amount_minor::int amount,public.coaching_due_outstanding(md.id)::int o,public.coaching__due_exam(md.id)::int exam
 from public.monthly_dues md where md.student_id=$1 and md.batch_id=$2 and md.bill_period=$3`,[s,B,p]))[0];
const setMonth=(p,monthly,exam,wa=null,sms=null,reason='Short month')=>as(db,T,`select public.coaching_set_batch_month($1,$2,$3,$4,$5,$6,$7,$8) r`,[B,p,monthly,exam,wa,sms,reason,id()]).then(r=>r[0].r);

// 1. Before billing: the month's own monthly and exam fee are used for every new bill.
await setMonth(m2,60000,0);
await bill(m2);
let a2=await due(A,m2);assert.deepEqual([a2.amount,a2.exam,a2.o],[60000,0,60000],'month fee 600, no exam fee');
const plan2=(await q(`select amount_minor::int a from public.fee_plans where batch_id=$1 and bill_period=$2`,[B,m2]))[0].a;
assert.equal(plan2,60000,'plan made from the month setting');

// 2. After billing: lower at once with waivers; a billed month cannot go back up.
await bill(m1);
assert.equal((await due(A,m1)).o,120000);
const r1=await setMonth(m1,80000,10000,null,null,'Eid holidays');
assert.equal(r1.bills,2);assert.equal(r1.lowered,2);assert.equal(r1.waivedMinor,String(2*(20000+10000)));
const a1=await due(A,m1);assert.equal(a1.o,90000,'800 monthly + 100 exam');
assert.equal(a1.amount,120000,'the bill itself is not rewritten');
await assert.rejects(setMonth(m1,90000,10000),/CANNOT_RAISE_BILLED_FEE/,'cannot raise a billed month');
await assert.rejects(setMonth(m1,null,null),/CANNOT_RAISE_BILLED_FEE/,'cannot go back to the higher default once billed');
// Same amounts again with a new operation: nothing more waived.
const again=await setMonth(m1,80000,10000,null,null,'Eid holidays');
assert.equal(again.lowered,0);assert.equal((await due(A,m1)).o,90000);
// Lower again: only the difference.
await setMonth(m1,50000,0,null,null,'Classes stopped');
assert.equal((await due(A,m1)).o,50000);

// 3. A Student's own month setting is applied on top of the batch month (discount from the lower amount).
await as(db,T,`select public.coaching_set_student_month_fee($1::uuid[],$2,$3::text[],'monthly','discount','percent',50,'Scholarship',$4)`,[[Bs],B,[m3],id()]);
await setMonth(m3,80000,null);
await bill(m3);
assert.equal((await due(Bs,m3)).o,40000+20000,'50% of the 800 batch month + exam');
assert.equal((await due(A,m3)).o,80000+20000);
// A setting of 0: plan stays above zero, bills are waived in full.
await setMonth(m4,0,0,null,null,'Batch break');
await bill(m4);
assert.equal((await due(A,m4)).o,0,'month at 0');
assert.ok((await q(`select amount_minor from public.fee_plans where batch_id=$1 and bill_period=$2`,[B,m4]))[0].amount_minor>=1);

// 4. Read: a year of months with defaults and settings.
const yr=Number(m2.slice(0,4));
const view=(await as(db,T,`select public.coaching_batch_month_settings($1,$2) r`,[B,yr]))[0].r;
assert.equal(view.months.length,12);
const v2=view.months.find(m=>m.period===m2);
assert.deepEqual([v2.monthlyDefaultMinor,v2.monthlyMinor,v2.examDefaultMinor,v2.examMinor,v2.billing,v2.alertsWhatsapp,v2.alertsSms,v2.billed],['100000','60000','20000','0',true,true,true,true]);

// 5. Validation and access.
await assert.rejects(setMonth(m2,50000,null,null,null,''),/INVALID_INPUT/,'reason needed when a fee is set');
await assert.rejects(setMonth('2026-13',null,null),/INVALID_INPUT/);
await assert.rejects(as(db,A,`select public.coaching_set_batch_month($1,$2,null,null,false,null,'',$3)`,[B,m2,id()]),/FORBIDDEN|permission denied/);

// 6. Alert channels: auto = on unless billing is off; each channel can be set for the month.
const cand=async()=>{await db.exec('begin');await q(`select set_config('request.jwt.claim.role','service_role',true),set_config('request.jwt.claim.sub','',true)`);await db.exec('set local role service_role');
 try{const r=(await q(`select public.coaching_alert_sms_candidates() r`))[0].r;await db.exec('commit');return r;}catch(e){await db.exec('rollback');throw e;}};
const onFor=async s=>{const l=(await cand()).filter(x=>x.studentId===s);return l.length?{sms:l[0].sms,whatsapp:l[0].whatsapp}:null;};
const base=await onFor(A);
assert.ok(base,'Alpha has a fee alert this month');assert.deepEqual(base,{sms:true,whatsapp:true});
await setMonth(m1,50000,0,false,null,'Classes stopped');
assert.deepEqual(await onFor(A),{sms:true,whatsapp:false},'WhatsApp off for this month only');
await setMonth(m1,50000,0,false,false,'Classes stopped');
assert.equal(await onFor(A),null,'both channels off: no alerts');
await setMonth(m1,50000,0,null,null,'Classes stopped');
assert.deepEqual(await onFor(A),{sms:true,whatsapp:true},'back to auto');
// Break month (billing off): alerts off by default, a channel can be switched back on.
const on=async(p,ch)=>(await q(`select public.coaching__batch_alert_on($1,$2,$3) v`,[B,p,ch]))[0].v;
await as(db,T,`select public.coaching_set_billing_month($1,$2,false,'Batch break',$3)`,[B,m3,id()]);
assert.deepEqual([await on(m3,'sms'),await on(m3,'whatsapp')],[false,false],'break month: alerts off');
await setMonth(m3,80000,null,true,null,'Batch break');
assert.deepEqual([await on(m3,'sms'),await on(m3,'whatsapp')],[false,true],'break month with WhatsApp switched back on');

// 7. Class time change for a date range (dates in the future: 2027-03-07 is a Sunday).
const [{s:S1}]=await q(`insert into public.class_sessions(batch_id,session_date,start_minute,end_minute,created_by) values($1,'2027-03-07',960,1050,$2) returning id s`,[B,T]);
const [{s:S2}]=await q(`insert into public.class_sessions(batch_id,session_date,start_minute,end_minute,created_by) values($1,'2027-03-09',960,1050,$2) returning id s`,[B,T]);
const [{s:S3}]=await q(`insert into public.class_sessions(batch_id,session_date,start_minute,end_minute,created_by) values($1,'2027-03-14',960,1050,$2) returning id s`,[B,T]);
await q(`insert into public.attendance_records(class_session_id,student_id,status,source,recorded_by) values($1,$2,'present','manual',$3)`,[S3,A,T]);
const set=(from,to,days,st,en,reason='Ramadan time')=>as(db,T,`select public.coaching_set_schedule_override($1,$2,$3,$4::smallint[],$5,$6,$7,$8) r`,[B,from,to,days,st,en,reason,id()]).then(r=>r[0].r);
const ov=await set('2027-03-01','2027-03-31',[0,4],600,690);
assert.deepEqual([ov.moved,ov.cancelled,ov.kept],[1,1,1],'Sunday moved, Tuesday cancelled, class with attendance kept');
const sess=async s=>(await q(`select start_minute::int st,status from public.class_sessions where id=$1`,[s]))[0];
assert.deepEqual(await sess(S1),{st:600,status:'scheduled'});
assert.deepEqual(await sess(S2),{st:960,status:'cancelled'});
assert.deepEqual(await sess(S3),{st:960,status:'scheduled'});
await assert.rejects(set('2027-03-20','2027-04-10',null,600,690),/SCHEDULE_OVERLAP/);
await assert.rejects(set('2027-04-10','2027-04-01',null,600,690),/INVALID_INPUT/);
await assert.rejects(set('2027-04-01','2027-04-10',null,700,690),/INVALID_INPUT/);
// Calendar: in the range, classes are on Sun + Thu at 10:00.
const cal=(await as(db,T,`select public.coaching_calendar_feed('2027-03-07','2027-03-13') f`))[0].f;
const mine=cal.classes.filter(c=>c.batchId===B).map(c=>c.date+' '+c.start+' '+c.status+' '+c.changed);
assert.deepEqual(mine,['2027-03-07 10:00 scheduled true','2027-03-09 16:00 cancelled true','2027-03-11 10:00 scheduled true']);
const after=(await as(db,T,`select public.coaching_calendar_feed('2027-04-04','2027-04-06') f`))[0].f;
assert.deepEqual(after.classes.filter(c=>c.batchId===B).map(c=>c.date+' '+c.start),['2027-04-04 16:00','2027-04-06 16:00'],'normal time after the change');
const list=(await as(db,T,`select public.coaching_batch_schedule_overrides($1) r`,[B]))[0].r;
assert.equal(list.overrides.length,1);assert.equal(list.overrides[0].moved,1);assert.equal(list.overrides[0].cancelled,1);
// Cancel: the changed classes are put back.
const c=(await as(db,T,`select public.coaching_cancel_schedule_override($1,$2) r`,[ov.id,id()]))[0].r;
assert.equal(c.restored,2);
assert.deepEqual(await sess(S1),{st:960,status:'scheduled'});
assert.deepEqual(await sess(S2),{st:960,status:'scheduled'});
await assert.rejects(as(db,T,`select public.coaching_cancel_schedule_override($1,$2)`,[ov.id,id()]),/OVERRIDE_NOT_ACTIVE/);
// Generating classes from the routine during a change uses the changed time.
const [{s:SUB}]=await q(`insert into public.academic_subjects(batch_id,code,title,created_by) values($1,'PH','Physics',$2) returning id s`,[B,T]);
await q(`insert into public.routine_slots(batch_id,subject_id,day_of_week,start_minute,end_minute,room,created_by) values($1,$2,0,960,1050,'1',$3)`,[B,SUB,T]);
await set('2027-05-01','2027-05-31',null,540,600,'Exam month');
const g=(await as(db,T,`select public.coaching_generate_class_sessions($1,'2027-05-01','2027-05-09',$2) r`,[B,id()]))[0].r;
assert.equal(g.created,2,'two Sundays at the changed time');
assert.deepEqual((await q(`select start_minute::int s from public.class_sessions where batch_id=$1 and session_date between '2027-05-01' and '2027-05-09' order by session_date`,[B])).map(r=>r.s),[540,540]);
await assert.rejects(as(db,A,`select public.coaching_batch_schedule_overrides($1)`,[B]),/FORBIDDEN|permission denied/);
console.log('v4 batch months + schedule changes: ok');
