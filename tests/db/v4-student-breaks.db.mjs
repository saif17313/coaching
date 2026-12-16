import {freshDb,as} from './pglite-harness.mjs';
import assert from 'node:assert/strict';
import {randomUUID as id} from 'node:crypto';

// Plan v3 phase 5: a Student's break in a batch (one or many), credit or refund of money already paid, resume,
// and what a break switches off (attendance, exam results, exams shown, materials, auto alerts).
const {db}=await freshDb();
const q=async(sql,p=[])=>(await db.query(sql,p)).rows;
const T=id();await q(`insert into auth.users(id,email,email_confirmed_at) values($1,'t@x.test',now())`,[T]);
await q(`update public.profiles set role='teacher',account_status='active',full_name='Office' where id=$1`,[T]);
const [{b:B}]=await q(`insert into public.batches(code,name,capacity,lifecycle_status,schedule_days,class_start_minute,class_end_minute) values('PM','Physics',30,'running','{0,2}',960,1050) returning id b`);
const [{p:m1}]=await q(`select to_char(now() at time zone 'Asia/Dhaka','YYYY-MM') p`);
const next=async(k)=>(await q(`select public.coaching__period_add($1,$2) p`,[m1,k]))[0].p;
const m2=await next(1),m3=await next(2),m4=await next(3),m5=await next(4),m0=await next(-1);
await as(db,T,`select public.coaching_add_batch_fee_rule($1,$2,100000,0,7,'Fees',$3)`,[B,m1,id()]);
await as(db,T,`select public.coaching_set_batch_exam_fee($1,$2,20000,'Monthly test',$3)`,[B,m1,id()]);
const mk=async n=>(await as(db,T,`select public.coaching_create_offline_student($1,$2) r`,[n,id()]))[0].r.id;
const A=await mk('Alpha'),Bs=await mk('Beta'),C=await mk('Gamma'),D=await mk('Delta'),E=await mk('Echo');
const all=[A,Bs,C,D,E];
for(const s of all)await as(db,T,`select public.coaching_request_enrollment($1,$2,$3)`,[s,B,id()]);
await q(`update public.enrollments set status='active',decided_at=now()-interval '40 days' where batch_id=$1`,[B]);
const bill=async p=>as(db,T,`select public.coaching_bill_batch_period($1,$2,$3)`,[B,p,id()]);
const due=async(s,p)=>(await q(`select md.id,md.amount_minor::int amount,public.coaching_due_outstanding(md.id)::int o from public.monthly_dues md where md.student_id=$1 and md.batch_id=$2 and md.bill_period=$3`,[s,B,p]))[0];
const pay=async(s,p,amt)=>{const d=await due(s,p);await as(db,T,`select public.coaching_post_payment($1,$2,$3,'cash','',$4)`,[d.id,s,amt,id()]);};
const pause=(ids,from,to,keep,handling='none',credit=null,method=null,reason='Exam leave')=>as(db,T,
 `select public.coaching_pause_enrollments($1::uuid[],$2,$3,$4,$5,$6,$7,$8,$9,$10) r`,[ids,B,from,to,keep,reason,handling,credit,method,id()]).then(r=>r[0].r);
const preview=(ids,from,to,keep=false)=>as(db,T,`select public.coaching_pause_preview($1::uuid[],$2,$3,$4,$5) r`,[ids,B,from,to,keep]).then(r=>r[0].r);
const resume=(ids,p)=>as(db,T,`select public.coaching_resume_enrollments($1::uuid[],$2,$3,$4) r`,[ids,B,p,id()]).then(r=>r[0].r);

await bill(m1);await bill(m2);
assert.equal((await due(A,m1)).o,120000,'1,000 monthly + 200 exam');
await pay(A,m1,120000);await pay(A,m2,120000);await pay(C,m2,120000);await pay(D,m1,50000);

// 1. Preview: who can take the break and how much was already paid for those months.
const pv=await preview([A,Bs],m1,m2);
assert.equal(pv.ready,2);assert.equal(pv.paidMinor,'240000','Alpha paid two months');assert.equal(pv.unpaidMinor,'240000','Beta owes two months');
assert.equal(pv.students.find(s=>s.studentId===A).paidMinor,'240000');

// 2. Paid months → credit from a chosen month; unpaid months are lowered at once.
await assert.rejects(pause([D],m1,m1,false),/PAID_HANDLING_REQUIRED/,'money already paid needs credit or refund');
const r1=await pause([A],m1,m2,false,'credit',m3);
assert.deepEqual([r1.students,r1.creditedMinor,r1.refundedMinor],[1,'240000','0']);
assert.equal((await due(A,m1)).o,0);
const credits=await q(`select amount_minor::int a,remaining_minor::int r,target_period t from public.student_fee_credits where student_id=$1 order by source_period`,[A]);
assert.deepEqual(credits.map(c=>[c.a,c.r,c.t]),[[120000,120000,m3],[120000,120000,m3]],'credits wait for the chosen month');
await assert.rejects(pause([A],m2,m3,false),/PAUSE_OVERLAP/);

// 3. Keep only the exam fee: unpaid bills drop to the exam fee; new bills in the break are made at the exam fee.
const r2=await pause([Bs],m1,null,true);
assert.equal(r2.waivedMinor,'200000','monthly part of two bills');
assert.equal((await due(Bs,m1)).o,20000);assert.equal((await due(Bs,m2)).o,20000);

// 4. Refund: recorded as a refund on the payment, and the bill is settled.
const r3=await pause([C],m2,m2,false,'refund',null,'cash');
assert.equal(r3.refundedMinor,'120000');
assert.equal((await due(C,m2)).o,0,'refunded and waived');
const refunds=await q(`select sum(a.amount_minor)::int s from public.payment_adjustments a join public.monthly_dues d on d.id=a.due_id where d.student_id=$1 and a.kind='refund'`,[C]);
assert.equal(refunds[0].s,120000,'comes off collections');

// 5. Next month's bills: credit used from the chosen month; a break month is billed at the exam fee only.
await bill(m3);
assert.equal((await due(A,m3)).o,0,'credit taken off the chosen month');
assert.equal((await q(`select sum(remaining_minor)::int r from public.student_fee_credits where student_id=$1`,[A]))[0].r,120000,'the rest waits');
assert.equal((await due(Bs,m3)).o,20000,'open break: exam fee only');
assert.equal((await due(C,m3)).o,120000,'break over: full bill');

// 6. Resume from a month: the break ends the month before; a break that has not started is called off.
const early=(await as(db,T,`select public.coaching_enrollment_pauses(null,$1) r`,[Bs]))[0].r.pauses[0];
assert.equal(early.earliestResume,m4,'months already billed in the break stay off');
await assert.rejects(resume([Bs],m3),/RESUME_MONTH_BILLED/);
const rs=await resume([Bs],m4);
assert.deepEqual([rs.ended,rs.cancelled],[1,0]);
assert.equal((await q(`select to_period from public.enrollment_pauses where student_id=$1`,[Bs]))[0].to_period,m3);
await bill(m4);
assert.equal((await due(Bs,m4)).o,120000,'back to the full bill');
assert.equal((await due(A,m4)).o,0,'remaining credit used');
await pause([E],m3,m3,false);
await assert.rejects(resume([E],m2),/RESUME_MONTH_BILLED/,'its month was already billed without the fee');
await pause([E],m5,m5,false);
const rc=await resume([E],m4);assert.equal(rc.cancelled,1);
await assert.rejects(resume([E],m4),/PAUSE_NOT_FOUND/);
await assert.rejects(resume([A],m0),/INVALID_INPUT/,'resume month cannot be in the past');
await assert.rejects(pause([E],m0,m0,false),/INVALID_INPUT/,'break cannot start in the past');

// 7. Reads: running and upcoming breaks; roster marks who is on a break this month.
const list=(await as(db,T,`select public.coaching_enrollment_pauses($1,null) r`,[B]))[0].r;
assert.deepEqual(list.pauses.map(p=>p.name).sort(),['Alpha','Beta','Echo','Gamma'].sort());
const roster=(await as(db,T,`select public.coaching_batch_roster($1) r`,[B]))[0].r.students;
assert.equal(roster.find(s=>s.studentId===A).onBreak,true);assert.equal(roster.find(s=>s.studentId===A).breakUntil,m2);
assert.equal(roster.find(s=>s.studentId===D).onBreak,false);

// 8. Attendance: not on the roster of a class in a break month.
const [{s:SUB}]=await q(`insert into public.academic_subjects(batch_id,code,title,created_by) values($1,'PH','Physics',$2) returning id s`,[B,T]);
const [{s:S}]=await q(`insert into public.class_sessions(batch_id,subject_id,session_date,start_minute,end_minute,created_by,status) values($1,$2,(now() at time zone 'Asia/Dhaka')::date,960,1050,$3,'scheduled') returning id s`,[B,SUB,T]);
const ros=(await as(db,T,`select public.coaching_attendance_roster($1) r`,[S]))[0].r;
const names=ros.students.map(s=>s.name);
assert.ok(!names.includes('Alpha')&&!names.includes('Beta'),'on a break: left out');assert.ok(names.includes('Delta'));
assert.equal(ros.pausedCount,2);

// 9. Exams in a break month: no new result; left out of the sheet; hidden from the Student.
const [{x:X}]=await q(`insert into public.exams(batch_id,subject_id,title,scheduled_at,max_marks,status,created_by) values($1,$2,'Weekly',now()-interval '1 hour',50,'published',$3) returning id x`,[B,SUB,T]);
await assert.rejects(q(`insert into public.exam_results(exam_id,student_id,marks,result_status,graded_by,attendance) values($1,$2,40,'draft',$3,'attempted')`,[X,A,T]),/STUDENT_ON_BREAK/);
await q(`insert into public.exam_results(exam_id,student_id,marks,result_status,graded_by,attendance) values($1,$2,40,'draft',$3,'attempted')`,[X,D,T]);
const sheet=(await as(db,T,`select public.coaching_teacher_exam_sheet($1) r`,[X]))[0].r;
assert.ok(!sheet.rows.some(r=>r.studentId===A));assert.equal(sheet.pausedCount,2);

// 10. Materials locked during the break.
const up=id();await q(`insert into public.learning_material_uploads(id,batch_id,storage_key,filename,content_type,size_bytes,sha256,created_by) values($1,$2,$3,'notes.pdf','application/pdf',100,$4,$5)`,[up,B,T+'/'+up+'.pdf','a'.repeat(64),T]);
const [{c:M}]=await q(`insert into public.batch_contents(batch_id,upload_id,title,status,created_by) values($1,$2,'Notes','published',$3) returning id c`,[B,up,T]);
const sees=async s=>(await q(`select public.coaching_content_student_visible($1,$2) v`,[M,s]))[0].v;
assert.equal(await sees(A),false,'locked on a break');assert.equal(await sees(D),true);

// 11. Auto alerts skip a batch where the Student is on a break.
await db.exec('begin');await q(`select set_config('request.jwt.claim.role','service_role',true),set_config('request.jwt.claim.sub','',true)`);await db.exec('set local role service_role');
const cand=(await q(`select public.coaching_alert_sms_candidates() r`))[0].r;await db.exec('commit');
const ids=new Set(cand.map(c=>c.studentId));
assert.ok(!ids.has(Bs),'Beta owes the exam fee but is on a break this month');

// 12. Validation and access.
await assert.rejects(pause([A],m3,m2,false),/INVALID_INPUT/,'to before from');
await assert.rejects(pause([E],m3,m3,false,'refund'),/INVALID_INPUT/,'refund needs a method');
await assert.rejects(pause([E],m3,m3,false,'none',null,null,''),/INVALID_INPUT/,'reason');
await assert.rejects(as(db,D,`select public.coaching_pause_enrollments($1::uuid[],$2,$3,null,false,'x x x','none',null,null,$4)`,[[D],B,m3,id()]),/FORBIDDEN|permission denied/);
const op=id();
const once=await as(db,T,`select public.coaching_pause_enrollments($1::uuid[],$2,$3,$3,false,'Trip','none',null,null,$4) r`,[[E],B,m4,op]);
const twice=await as(db,T,`select public.coaching_pause_enrollments($1::uuid[],$2,$3,$3,false,'Trip','none',null,null,$4) r`,[[E],B,m4,op]);
assert.deepEqual(once[0].r,twice[0].r,'same operation is not applied twice');

console.log('v4 student breaks: ok');
