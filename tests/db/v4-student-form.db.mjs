import {freshDb,as} from './pglite-harness.mjs';
import assert from 'node:assert/strict';
import {randomUUID as id} from 'node:crypto';
const {db}=await freshDb();
const q=async(sql,p=[])=>(await db.query(sql,p)).rows;
async function server(sql,params=[]){await db.exec('begin');
 try{await db.query(`select set_config('request.jwt.claim.role','service_role',true)`);await db.exec('set local role service_role');const r=await db.query(sql,params);await db.exec('commit');return r.rows;}catch(e){await db.exec('rollback');throw e;}}
const T=id(),S=id(),OTHER=id();
await q(`insert into auth.users(id,email,email_confirmed_at) values($1,'t@x.test',now()),($2,'s@x.test',now()),($3,'o@x.test',now())`,[T,S,OTHER]);
await q(`update public.profiles set role='teacher',account_status='active' where id=$1`,[T]);
await q(`update public.profiles set account_status='active',full_name='Rahim' where id in ($1,$2)`,[S,OTHER]);
const rev=async sid=>(await as(db,T,`select public.coaching_student_form_read($1) r`,[sid]))[0].r.revision;

// Owner rule (2026-12-10): the office fills the admission form; the Student reads it and may only add an email.
let f=(await as(db,S,`select public.coaching_student_form_read() r`))[0].r;
assert.equal(f.completion.filled,1);assert.equal(f.staffOnly,true);assert.equal(f.login.idLogin,false);
const form={fullName:'Rahim Uddin',guardianName:'Karim Uddin',guardianOccupation:'Teacher',presentAddress:'48/2 Ahsan Ahmed Road, Khulna',guardianMobile:'01711000000',phone:'01811000000',
 schoolName:'Khulna Zilla School',className:'Nine',schoolRoll:'12',shift:'Morning',section:'B',email:'rahim@example.com',guardianMobilesExtra:['01911000000','01611000000'],
 exams:[{exam:'JSC',institution:'Khulna Zilla School',board:'Jashore',passingYear:2024,gpa:'5.00'}]};
await assert.rejects(as(db,S,`select public.coaching_student_form_write(null,$1,$2,$3)`,[JSON.stringify({section:'C'}),f.revision,id()]),/STAFF_ONLY_FIELD/,'Students cannot edit admission details');
await as(db,T,`select public.coaching_student_form_write($1,$2,$3,$4)`,[S,JSON.stringify(form),await rev(S),id()]);
f=(await as(db,S,`select public.coaching_student_form_read() r`))[0].r;
assert.equal(f.form.guardianOccupation,'Teacher');assert.equal(f.form.section,'B');assert.equal(f.exams[0].gpa,'5.00');assert.equal(f.completion.filled,11,'all but photo');
assert.deepEqual(f.form.guardianMobilesExtra,['01911000000','01611000000']);assert.equal(f.form.guardianMobile,'01711000000','first number stays primary');
await as(db,S,`select public.coaching_student_form_write(null,$1,$2,$3)`,[JSON.stringify({email:'rahim.new@example.com'}),f.revision,id()]);
assert.equal((await as(db,T,`select public.coaching_student_form_read($1) r`,[S]))[0].r.form.email,'rahim.new@example.com');
await as(db,T,`select public.coaching_student_form_write($1,$2,$3,$4)`,[S,JSON.stringify({guardianMobile:'01900000000'}),await rev(S),id()]);
assert.equal((await q(`select mobile from public.student_guardians where student_id=$1`,[S]))[0].mobile,'01900000000');
// Validation and isolation.
await assert.rejects(as(db,S,`select public.coaching_student_form_write($1,$2,$3,$4)`,[OTHER,JSON.stringify({email:'a@b.cd'}),0,id()]),/FORBIDDEN/,'only own form');
await assert.rejects(as(db,S,`select public.coaching_student_form_write(null,$1,$2,$3)`,[JSON.stringify({email:'not-an-email'}),await rev(S),id()]),/INVALID_EMAIL/);
await assert.rejects(as(db,T,`select public.coaching_student_form_write($1,$2,$3,$4)`,[S,JSON.stringify({exams:[{exam:'SSC',institution:'',board:'',passingYear:2025,gpa:'5.5'}]}),await rev(S),id()]),/INVALID_EXAM/);
await assert.rejects(as(db,T,`select public.coaching_student_form_write($1,$2,$3,$4)`,[S,JSON.stringify({guardianMobilesExtra:['1','2','3','4']}),await rev(S),id()]),/INVALID_MOBILE/);
await assert.rejects(as(db,T,`select public.coaching_student_form_write($1,$2,$3,$4)`,[S,JSON.stringify({accountStatus:'active'}),await rev(S),id()]),/INVALID_INPUT/,'no privilege fields');
await assert.rejects(as(db,S,`select public.coaching_student_form_write(null,$1,0,$2)`,[JSON.stringify({email:'x@y.zz'}),id()]),/REVISION_CONFLICT/);
await as(db,T,`select public.coaching_student_form_write($1,$2,$3,$4)`,[S,JSON.stringify({exams:[]}),await rev(S),id()]);
assert.equal((await q(`select count(*)::int n from public.student_exam_records where student_id=$1 and removed_at is null`,[S]))[0].n,0,'exam rows hidden when cleared');
assert.equal((await as(db,S,`select public.coaching_student_form_read() r`))[0].r.exams.length,0);
await assert.rejects(as(db,T,`select * from public.student_form_profiles`),/permission denied/);

// Student-ID activation: office code for a Student with no login → purpose activation + internal address.
await as(db,T,`select public.coaching_create_offline_student('Nusrat Jahan',$1)`,[id()]);
const [{id:N}]=await q(`select id from public.profiles where full_name='Nusrat Jahan'`);
const num=(await q(`select admission_roll from public.student_admission_details where student_id=$1`,[N]))[0].admission_roll;
const code=(await as(db,T,`select public.coaching_access_code_write('issue',$1,'Guardian came with Student',$2) r`,[N,id()]))[0].r;
assert.equal(code.purpose,'activation');assert.equal(code.studentNumber,num);
const days=(await q(`select extract(day from expires_at-now())::int d from public.student_access_codes where student_id=$1 and status='active'`,[N]))[0].d;assert.ok(days>=6,'activation lasts 7 days');
const ok=(await server(`select public.coaching_access_code_redeem($1,$2) r`,[num,code.code]))[0].r;
assert.equal(ok.purpose,'activation');assert.equal(ok.loginEmail,`${num}@student-id.invalid`);
// The route then creates the Auth user with that id/address; simulate and finish.
await q(`insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())`,[N,ok.loginEmail]);
await server(`select public.coaching_access_code_finish($1,true)`,[ok.codeId]);
assert.equal((await q(`select full_name,account_status from public.profiles where id=$1`,[N]))[0].full_name,'Nusrat Jahan','existing record kept, not replaced');
const st=(await as(db,T,`select public.coaching_access_code_state($1) r`,[N]))[0].r;assert.equal(st.login.state,'linked');assert.equal(st.idLogin,true);
assert.equal((await as(db,N,`select public.coaching_student_form_read() r`))[0].r.login.idLogin,true,'the new login reads its own form');
// A recovery code now applies to this Student; a stale activation code is refused if a login appeared meanwhile.
assert.equal((await as(db,T,`select public.coaching_access_code_write('issue',$1,'In person',$2) r`,[N,id()]))[0].r.purpose,'recovery');
console.log('student form + ID login: all scenario assertions passed');
