import {freshDb,as} from './pglite-harness.mjs';
import assert from 'node:assert/strict';
import {randomUUID as id} from 'node:crypto';

// Chapter materials: window (until) + excluded Students; exam publish → notifications.
const {db}=await freshDb();
const q=async(sql,p=[])=>(await db.query(sql,p)).rows;
const T=id(),S1=id(),S2=id();
for(const [u,e] of [[T,'t@x.test'],[S1,'s1@x.test'],[S2,'s2@x.test']])await q(`insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())`,[u,e]);
await q(`update public.profiles set role='teacher',account_status='active',full_name='Teacher' where id=$1`,[T]);
for(const [u,n] of [[S1,'Rahim'],[S2,'Karim']])await q(`update public.profiles set account_status='active',full_name=$2 where id=$1`,[u,n]);
const [{b:B}]=await q(`insert into public.batches(code,name,capacity) values('HM','HSC Math',30) returning id b`);
await q(`insert into public.enrollments(student_id,batch_id,status,decided_at) values($1,$3,'active',now()),($2,$3,'active',now())`,[S1,S2,B]);
const [{s:SUB}]=await q(`insert into public.academic_subjects(batch_id,code,title,created_by) values($1,'HM','Higher Math',$2) returning id s`,[B,T]);
const [{u:U}]=await q(`insert into public.syllabus_units(subject_id,title,position) values($1,'Chapter 1',1) returning id u`,[SUB]);
const up=id();await q(`insert into public.learning_material_uploads(id,batch_id,storage_key,filename,content_type,size_bytes,sha256,created_by) values($1,$2,$3,'notes.pdf','application/pdf',100,$4,$5)`,[up,B,T+'/'+up+'.pdf','a'.repeat(64),T]);
const [{c:C}]=await q(`insert into public.batch_contents(batch_id,upload_id,title,status,created_by) values($1,$2,'Chapter 1 notes','published',$3) returning id c`,[B,up,T]);
const sees=async s=>(await as(db,s,`select count(*)::int n from public.batch_contents where id=$1`,[C]))[0].n===1;
assert.ok(await sees(S1)&&await sees(S2));
await as(db,T,`select public.coaching_material_scope_write($1,$2,now()+interval '7 days',$3,$4)`,[C,U,[S2],id()]);
assert.ok(await sees(S1),'others still see it');assert.ok(!(await sees(S2)),'excluded Student does not');
assert.equal((await as(db,S2,`select public.coaching_learning_material_download($1) r`,[C]))[0].r,null,'no download either');
const scope=(await as(db,T,`select public.coaching_material_scope_read($1) r`,[B]))[0].r;
assert.equal(scope.materials[0].unitId,U);assert.deepEqual(scope.materials[0].excluded,[S2]);assert.equal(scope.units[0].title,'Chapter 1');assert.equal(scope.students.length,2);
await q(`update public.batch_contents set available_until=now()-interval '1 hour',release_at=now()-interval '2 days' where id=$1`,[C]);
assert.ok(!(await sees(S1)),'expired material hidden');
await assert.rejects(as(db,T,`select public.coaching_material_scope_write($1,null,null,$2,$3)`,[C,[id()],id()]),/STUDENT_NOT_ENROLLED/);
await assert.rejects(as(db,S1,`select public.coaching_material_scope_read($1)`,[B]),/FORBIDDEN/);
// Exam notifications.
const [{x:X}]=await q(`insert into public.exams(batch_id,subject_id,title,scheduled_at,max_marks,status,created_by,duration_minutes) values($1,$2,'Weekly test',now()+interval '3 days',50,'draft',$3,60) returning id x`,[B,SUB,T]);
assert.equal((await q(`select count(*)::int n from public.notifications`))[0].n,0,'drafts notify nobody');
await q(`update public.exams set status='published' where id=$1`,[X]);
const n=await q(`select recipient_id,title,body from public.notifications order by recipient_id`);
assert.equal(n.length,2);assert.equal(n[0].title,'Exam: Weekly test');assert.match(n[0].body,/60 min · Higher Math · HSC Math/);
await q(`update public.exams set scheduled_at=scheduled_at+interval '1 day' where id=$1`,[X]);
assert.equal((await q(`select count(*)::int n from public.notifications where title like 'Exam time changed%'`))[0].n,2);
console.log('v4 material scope + exam notice: ok');
