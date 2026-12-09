import {freshDb,as} from './pglite-harness.mjs';
import assert from 'node:assert/strict';
import {randomUUID as id} from 'node:crypto';

// Owner thresholds (Settings → Alerts): missed exams, falling results, overdue fees; Student + guardian see the same list.
const {db}=await freshDb();
const q=async(sql,p=[])=>(await db.query(sql,p)).rows;
const T=id(),S=id(),O=id();
for(const [u,e] of [[T,'t@x.test'],[S,'s@x.test'],[O,'o@x.test']])await q(`insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())`,[u,e]);
await q(`update public.profiles set role='teacher',account_status='active',full_name='Office' where id=$1`,[T]);
for(const [u,n] of [[S,'Tanvir Ahmed'],[O,'Other Student']])await q(`update public.profiles set account_status='active',full_name=$2 where id=$1`,[u,n]);
const [{b:B}]=await q(`insert into public.batches(code,name,capacity) values('HM_A','HSC Math A',30) returning id b`);
await q(`insert into public.enrollments(student_id,batch_id,status,decided_at) values($1,$2,'active',now()),($3,$2,'active',now())`,[S,B,O]);
const [{s:SUB}]=await q(`insert into public.academic_subjects(batch_id,code,title,created_by) values($1,'HM','Higher Math',$2) returning id s`,[B,T]);
const exam=async(title,days,sMarks,oMarks)=>{const [{x}]=await q(`insert into public.exams(batch_id,subject_id,title,scheduled_at,max_marks,status,created_by) values($1,$2,$3,now()-make_interval(days=>$4),50,'published',$5) returning id x`,[B,SUB,title,days,T]);
 if(sMarks!==undefined)await q(`insert into public.exam_results(exam_id,student_id,marks,result_status,rank) values($1,$2,$3,$4,$5)`,[x,S,sMarks,sMarks===null?'draft':'published',sMarks===null?null:2]);
 await q(`insert into public.exam_results(exam_id,student_id,marks,result_status,rank) values($1,$2,$3,'published',1)`,[x,O,oMarks]);};
await exam('Test 1',30,45,40);await exam('Test 2',20,15,40);await exam('Test 3',10,12,40);
let mine=(await as(db,S,`select public.coaching_my_alerts() r`))[0].r.alerts;
assert.deepEqual(mine.map(a=>a.kind),['low_result'],'two marks in a row below 40%');assert.equal(Number(mine[0].lowestPercent),24);
await exam('Test 4',5,undefined,40);await exam('Test 5',2,null,40);
mine=(await as(db,S,`select public.coaching_my_alerts() r`))[0].r.alerts;
assert.ok(mine.some(a=>a.kind==='missed_exam'),'no mark in the last two released exams');
// Overdue fee after the batch payment day.
const [{p:prev}]=await q(`select to_char((now() at time zone 'Asia/Dhaka')-interval '1 month','YYYY-MM') p`);
const [{f:F}]=await q(`insert into public.fee_plans(batch_id,bill_period,amount_minor,due_on,label,created_by) values($1,$2,150000,(now() at time zone 'Asia/Dhaka')::date-3,'Tuition',$3) returning id f`,[B,prev,T]);
await q(`insert into public.monthly_dues(fee_plan_id,student_id,batch_id,bill_period,amount_minor) values($1,$2,$3,$4,150000)`,[F,S,B,prev]);
mine=(await as(db,S,`select public.coaching_my_alerts() r`))[0].r.alerts;
assert.equal(mine.find(a=>a.kind==='overdue_fees')?.overdueMinor,'150000');
assert.equal((await as(db,O,`select public.coaching_my_alerts() r`))[0].r.alerts.length,0,'other Student unaffected');
// Guardian link shows the same alerts; a pause hides them everywhere.
const link=(await as(db,T,`select public.coaching_guardian_share_write('create',$1,null,array['fees'],24,'',$2) r`,[S,id()]))[0].r;
let view=(await as(db,null,`select public.coaching_public_guardian_view($1) v`,[link.token]))[0].v;
assert.deepEqual(view.alerts.map(a=>a.kind).sort(),['low_result','missed_exam','overdue_fees']);
await as(db,T,`select public.coaching_alert_pause_write('create',null,$1,$2)`,[JSON.stringify({studentId:S,type:'low_result',from:'2000-01-01',to:'',reason:'Known illness'}),id()]);
view=(await as(db,null,`select public.coaching_public_guardian_view($1) v`,[link.token]))[0].v;
assert.ok(!view.alerts.some(a=>a.kind==='low_result'),'paused kind hidden from guardian');
const office=(await as(db,T,`select public.coaching_alerts_current() r`))[0].r.alerts.filter(a=>a.studentId===S);
assert.equal(office.find(a=>a.kind==='low_result').paused,true,'office still sees it, marked paused');
await assert.rejects(as(db,T,`select public.coaching_my_alerts()`),/FORBIDDEN/);
console.log('v4 student alerts: ok');
