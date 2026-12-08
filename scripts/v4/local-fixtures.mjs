// LOCAL-ONLY fixtures (fictional). Uses the standard public Supabase local demo service key; never a hosted project.
// LOCAL-ONLY fixtures for V4 browser testing. Targets 127.0.0.1:54321 and the local Docker container only.
import {execFileSync} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {writeFileSync} from 'node:fs';
const LOCAL='http://127.0.0.1:54321';
const SERVICE='eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU';
const db=sql=>execFileSync('docker',['exec','supabase_db_coaching','psql','-X','-U','postgres','-d','postgres','-v','ON_ERROR_STOP=1','-A','-t','-c',sql],{encoding:'utf8'}).trim().split(/\r?\n/)[0].trim();
async function createUser(email,password,name){
 const r=await fetch(LOCAL+'/auth/v1/admin/users',{method:'POST',headers:{apikey:SERVICE,Authorization:'Bearer '+SERVICE,'Content-Type':'application/json'},
  body:JSON.stringify({email,password,email_confirm:true,user_metadata:{full_name:name}})});
 const d=await r.json();if(!r.ok&&!/already/i.test(JSON.stringify(d)))throw new Error('createUser '+JSON.stringify(d));
 const id=db(`select id from auth.users where email='${email}'`);
 const u=await fetch(LOCAL+'/auth/v1/admin/users/'+id,{method:'PUT',headers:{apikey:SERVICE,Authorization:'Bearer '+SERVICE,'Content-Type':'application/json'},body:JSON.stringify({password})});
 if(!u.ok)throw new Error('password reset failed '+u.status);
 return id;
}
const password='Loc-'+randomBytes(12).toString('base64url')+'9!';
const T=await createUser('v4.teacher@local.test',password,'V4 Local Teacher');
db(`update public.profiles set role='teacher',account_status='active',full_name='V4 Local Teacher' where id='${T}'`);
const students=[];
for(const [i,n] of [[1,'রহিম উদ্দিন (Test)'],[2,'Karim Ali (Test)'],[3,'Nusrat Jahan (Test)']]){
 const id=await createUser(`v4.student${i}@local.test`,password,n);db(`update public.profiles set account_status='active',full_name='${n}' where id='${id}'`);students.push(id);
}
const B=db(`insert into public.batches(code,name,capacity) values('V4PHY','V4 Physics A (Test)',40) on conflict(code) do update set name=excluded.name returning id`);
const B2=db(`insert into public.batches(code,name,capacity) values('V4MATH','V4 Math B (Test)',40) on conflict(code) do update set name=excluded.name returning id`);
for(const s of students)db(`insert into public.enrollments(student_id,batch_id,status,decided_at) values('${s}','${B}','active',now()-interval '20 days') on conflict(student_id,batch_id) do nothing`);
db(`insert into public.enrollments(student_id,batch_id,status,decided_at) values('${students[0]}','${B2}','active',now()-interval '20 days') on conflict(student_id,batch_id) do nothing`);
const SUB=db(`insert into public.academic_subjects(batch_id,code,title,created_by) values('${B}','PHY','Physics','${T}') on conflict(batch_id,code) do update set title=excluded.title returning id`);
db(`insert into public.academic_subjects(batch_id,code,title,created_by) values('${B2}','MATH','Math','${T}') on conflict(batch_id,code) do nothing`);
for(const [p,t] of [[1,'ভেক্টর (Vectors)'],[2,'গতি (Motion)']])db(`insert into public.syllabus_units(subject_id,title,position) values('${SUB}','${t}',${p}) on conflict(subject_id,position) do nothing`);
const nowMin=Number(db(`select (extract(hour from now() at time zone 'Asia/Dhaka')*60+extract(minute from now() at time zone 'Asia/Dhaka'))::int`));
const today=db(`select to_char(now() at time zone 'Asia/Dhaka','YYYY-MM-DD')`);
const s=Math.max(0,nowMin-10),e=Math.min(1440,s+80);
if(db(`select count(*) from public.class_sessions where batch_id='${B}' and session_date='${today}'`)==='0'){
 db(`insert into public.class_sessions(batch_id,subject_id,session_date,start_minute,end_minute,topic,location,created_by) values('${B}','${SUB}','${today}',${s},${e},'ভেক্টরের যোগ','Room 2','${T}')`);
 db(`insert into public.class_sessions(batch_id,session_date,start_minute,end_minute,topic,location,created_by) values('${B2}','${today}',${s},${e},'Algebra','Room 3','${T}')`);
}
writeFileSync(''+(process.env.V4_E2E_DIR??'.tmp-v4-e2e')+'/local-login.json',JSON.stringify({email:'v4.teacher@local.test',password,student:'v4.student1@local.test'}));
console.log('fixtures ok', {batch:B,students:students.length,today,start:s,end:e});
