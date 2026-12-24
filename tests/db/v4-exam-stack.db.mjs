import {freshDb,as,ROOT} from './pglite-harness.mjs';
import assert from 'node:assert/strict';
import {randomUUID as id} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';

// Exam stack port (Shifat's Tales): server-only tables, MCQ/CQ parts on exam_results, the scan-result RPC,
// the SSC math taxonomy, the result sheet's new fields and the rollback file.
const {db}=await freshDb();
const q=async(sql,p=[])=>(await db.query(sql,p)).rows;
async function server(sql,params=[]){
 await db.exec('begin');
 try{await db.query(`select set_config('request.jwt.claim.role','service_role',true)`);await db.exec('set local role service_role');const r=await db.query(sql,params);await db.exec('commit');return r.rows;}
 catch(e){await db.exec('rollback');throw e;}
}
const T=id();await q(`insert into auth.users(id,email,email_confirmed_at) values($1,'t@x.test',now())`,[T]);
await q(`update public.profiles set role='teacher',account_status='active',full_name='Musa' where id=$1`,[T]);
const [{b:B}]=await q(`insert into public.batches(code,name,capacity,lifecycle_status,schedule_days,class_start_minute,class_end_minute) values('SSC','SSC Math',30,'running','{0,2}',960,1050) returning id b`);
const mk=async n=>(await as(db,T,`select public.coaching_create_offline_student($1,$2) r`,[n,id()]))[0].r.id;
const A=await mk('Alpha'),Bs=await mk('Beta'),C=await mk('Gamma');
for(const s of [A,Bs])await as(db,T,`select public.coaching_request_enrollment($1,$2,$3)`,[s,B,id()]);
await q(`update public.enrollments set status='active',decided_at=now() where batch_id=$1`,[B]);
const [{s:SUB}]=await q(`insert into public.academic_subjects(batch_id,code,title,created_by) values($1,'GM','General Math',$2) returning id s`,[B,T]);
const [{x:X}]=await q(`insert into public.exams(batch_id,subject_id,title,scheduled_at,max_marks,status,created_by) values($1,$2,'Model test',now()-interval '1 hour',100,'published',$3) returning id x`,[B,SUB,T]);

// 1. Every exam-stack table is closed to browsers; the server (service role) can use them.
const tables=['omr_exam_configs','omr_devices','omr_pairing_codes','omr_scans','omr_cq_configs','question_set_papers','qb_classes','qb_subjects','qb_chapters','qb_topics','qb_uploads','qb_stimuli','qb_questions','practice_sets','practice_set_batches','practice_set_reads','practice_attempts','student_app_tokens'];
for(const t of tables){
 assert.equal((await q(`select relrowsecurity r from pg_class where oid=('public.'||$1)::regclass`,[t]))[0].r,true,`${t} has RLS on`);
 await assert.rejects(as(db,T,`select 1 from public.${t} limit 1`),/permission denied/,`teacher browser cannot read ${t}`);
 await assert.rejects(as(db,null,`select 1 from public.${t} limit 1`),/permission denied/,`anon cannot read ${t}`);
 await server(`select 1 from public.${t} limit 1`);
}
await assert.rejects(as(db,T,`select public.coaching_xs_write_scan_result('MCQ',$1,$2,$3,10,null,$4)`,[X,id(),A,T]),/permission denied/);
assert.equal((await q(`select public from storage.buckets where id='educentre-exam-stack'`))[0].public,false,'bucket is private');

// 2. SSC taxonomy: General Math 17 chapters, Higher Math 14, every chapter has topics; safe to run twice.
const count=async()=>(await q(`select s.name,count(distinct ch.id)::int ch,count(t.id)::int t from public.qb_subjects s join public.qb_classes c on c.id=s.class_id and c.name='নবম-দশম (SSC)'
 join public.qb_chapters ch on ch.subject_id=s.id left join public.qb_topics t on t.chapter_id=ch.id group by s.name order by s.name`));
const before=await count();
assert.deepEqual(before.map(r=>[r.name,r.ch]),[['উচ্চতর গণিত',14],['সাধারণ গণিত',17]]);
assert.equal(before.reduce((a,r)=>a+r.t,0),207);
// (Class 6-8 chapters from 20261228090000 may have no topics yet; this checks the SSC books.)
assert.equal((await q(`select count(*)::int n from public.qb_chapters ch join public.qb_subjects s on s.id=ch.subject_id join public.qb_classes c on c.id=s.class_id and c.name='নবম-দশম (SSC)' where not exists(select 1 from public.qb_topics t where t.chapter_id=ch.id)`))[0].n,0);
assert.equal((await q(`select count(*)::int n from public.qb_questions`))[0].n,0,'the bank starts empty');
await db.exec(readFileSync(join(ROOT,'supabase/migrations/20261226090400_qb_ssc_math_taxonomy.sql'),'utf8'));
assert.deepEqual(await count(),before,'re-running the seed changes nothing');

// 3. MCQ/CQ parts typed by the teacher: marks = MCQ + CQ, checks against the total.
const parts=(s,att,mcq,cq)=>as(db,T,`select public.coaching_record_exam_result_parts($1,$2,$3,$4,$5,'',$6) r`,[X,s,att,mcq,cq,id()]);
await parts(A,'attempted',30,45.5);
let [r]=await q(`select marks::float m,mcq_marks::float mcq,cq_marks::float cq,result_status from public.exam_results where exam_id=$1 and student_id=$2`,[X,A]);
assert.deepEqual([r.m,r.mcq,r.cq,r.result_status],[75.5,30,45.5,'draft']);
await assert.rejects(parts(A,'attempted',60,45),/MARKS_EXCEED_MAX/);
await assert.rejects(parts(C,'attempted',10,10),/STUDENT_NOT_ENROLLED|STUDENT_NOT_ACTIVE/);
await parts(Bs,'absent',null,null);
[r]=await q(`select marks,mcq_marks,cq_marks,attendance from public.exam_results where exam_id=$1 and student_id=$2`,[X,Bs]);
assert.deepEqual([r.marks,r.mcq_marks,r.cq_marks,r.attendance],[null,null,null,'absent']);

// 4. A scan writes only its own part; the other part stays; newer scans replace older ones; over-total is held.
const [{d:DEV}]=await server(`insert into public.omr_devices(name,token_hash,paired_by) values('Phone',$1,$2) returning id d`,['a'.repeat(64),T]);
await server(`insert into public.omr_exam_configs(exam_id,sheet_code,question_count,roll_digits,marks_per_question,answer_keys,scanning_open) values($1,'AB12CD',40,4,1,'[[0,1,2,3]]',true)`,[X]);
const scan=async(kind,cid)=>(await server(`insert into public.omr_scans(exam_id,device_id,client_scan_id,kind,roll,answers,status,scanned_at) values($1,$2,$3,$4,'1001','[]','UNMATCHED',now()) returning id s`,[X,DEV,cid,kind]))[0].s;
const write=(kind,sid,part,full=null)=>server(`select public.coaching_xs_write_scan_result($1,$2,$3,$4,$5,$6,$7) r`,[kind,X,sid,A,part,full,T]).then(x=>x[0].r);
const s1=await scan('MCQ','scan-0001');
assert.equal((await write('MCQ',s1,35)).ok,true);
[r]=await q(`select marks::float m,mcq_marks::float mcq,cq_marks::float cq from public.exam_results where exam_id=$1 and student_id=$2`,[X,A]);
assert.deepEqual([r.m,r.mcq,r.cq],[80.5,35,45.5],'MCQ scan keeps the typed CQ part');
const s2=await scan('MCQ','scan-0002');await write('MCQ',s2,38);
assert.deepEqual((await server(`select status,status_reason from public.omr_scans where id=$1`,[s1]))[0],{status:'HELD',status_reason:'REPLACED_BY_NEWER_SCAN'});
const s3=await scan('CQ','scan-0003');
assert.deepEqual(await write('CQ',s3,61,60),{ok:false,reason:'OVER_CQ_FULL'});
const s4=await scan('CQ','scan-0004');
assert.equal((await write('CQ',s4,60,62)).ok,true);
[r]=await q(`select marks::float m,mcq_marks::float mcq,cq_marks::float cq from public.exam_results where exam_id=$1 and student_id=$2`,[X,A]);
assert.deepEqual([r.m,r.mcq,r.cq],[98,38,60]);
const s5=await scan('MCQ','scan-0005');
assert.deepEqual(await write('MCQ',s5,45),{ok:false,reason:'OVER_TOTAL'},'45 + 60 is over the total of 100');
assert.equal((await q(`select mcq_marks::float v from public.exam_results where exam_id=$1 and student_id=$2`,[X,A]))[0].v,38,'a held scan changes nothing');
assert.ok((await q(`select count(*)::int n from public.audit_logs where action like '%scan%' or action like '%parts%'`))[0].n>=4,'writes are audited');

// 5. The portal's result sheet shows the split and which rows came from scans.
const sheet=(await as(db,T,`select public.coaching_teacher_exam_sheet($1) r`,[X]))[0].r;
assert.deepEqual(sheet.exam.partFull,{mcq:40,cq:60});
const rowA=sheet.rows.find(x=>x.studentId===A);
assert.deepEqual([rowA.mcqMarks,rowA.cqMarks,rowA.marks,rowA.omrMcq,rowA.omrCq],[38,60,98,true,true]);

// 6. Published results are never changed by a scan.
await q(`update public.exam_results set result_status='published',rank=case when attendance='attempted' then 1 end where exam_id=$1`,[X]);
const s6=await scan('MCQ','scan-0006');
assert.deepEqual(await write('MCQ',s6,20),{ok:false,reason:'RESULTS_PUBLISHED'});

// 7. The rollback file removes the exam stack and leaves results (with their totals) in place.
await db.exec(readFileSync(join(ROOT,'supabase/rollback/exam_stack_rollback.sql'),'utf8'));
assert.equal((await q(`select to_regclass('public.omr_scans') t`))[0].t,null);
assert.equal((await q(`select count(*)::int n from information_schema.columns where table_name='exam_results' and column_name in ('mcq_marks','cq_marks')`))[0].n,0);
assert.equal((await q(`select marks::float m from public.exam_results where exam_id=$1 and student_id=$2`,[X,A]))[0].m,98);
const back=(await as(db,T,`select public.coaching_teacher_exam_sheet($1) r`,[X]))[0].r;
assert.equal(back.exam.partFull,undefined,'the old result sheet is back');
console.log('ok exam stack');
