import test from 'node:test';
import assert from 'node:assert/strict';
import {nameKey,firstLoginPassword,matchesFirstLogin,studentNewPasswordProblem} from '../src/shared/student-password.mjs';
import {createStudentInstantLogin,createStudentPasswordReset} from '../src/server/student-password-reset.mjs';
import {resolveTemporaryPassword,studentTemporaryPassword} from '../src/server/student-temporary-password.mjs';
import {createCalendarFeedRoute,validFeed} from '../src/server/http/calendar-feed.mjs';
import {dayAgenda,time12} from '../src/client/academic-calendar.mjs';

const id='44444444-4444-4444-8444-444444444444',op='55555555-5555-4555-8555-555555555555';
test('first-login password is the last word of the name plus the Student ID',()=>{
 assert.equal(firstLoginPassword('Abdullah Al Saif','1000001003'),'Saif1000001003');
 assert.equal(firstLoginPassword('  md. rahim  ','1000000001'),'Rahim1000000001');
 assert.equal(firstLoginPassword('','1000000001'),'Student1000000001');
 assert.equal(nameKey('Nusrat Jahan-Mim'),'Mim');
 assert.ok(matchesFirstLogin('saif1000001003','Abdullah Al Saif','1000001003'));
 assert.ok(matchesFirstLogin('1000001003','Abdullah Al Saif','1000001003'),'pre-rule resets keep working');
 assert.ok(!matchesFirstLogin('Rahim1000001003','Abdullah Al Saif','1000001003'));
});
test('typed first-login password unlocks the reset secret; anything else is passed through unchanged',async()=>{
 const key='sb_secret_abcdefghijklmnopqrstuvwxyz123456';
 const options={root:'https://school.supabase.co',adminKey:key,fetchImpl:async()=>Response.json({studentId:id,operationId:op,fullName:'Abdullah Al Saif'})};
 assert.equal(await resolveTemporaryPassword('1000001003',{...options,typed:'Saif1000001003'}),studentTemporaryPassword(key,id,op));
 assert.equal(await resolveTemporaryPassword('1000001003',{...options,typed:'Guess1000001003'}),'Guess1000001003');
});
const req=(h={})=>new Request('https://school.test/api/v1/teacher/students/'+id+'/instant-login',{method:'POST',headers:{origin:'https://school.test','x-musa-ui':'1','content-type':'application/json',authorization:'Bearer a.b.c','idempotency-key':op,...h},body:'{}'});
function ports(){const calls=[];return {calls,p:{verify:async()=>({role:'teacher'}),enabled:()=>true,
 prepare:async(t,s,o,done)=>{calls.push(['prepare',done]);return {studentId:id,studentNumber:'1000001003',fullName:'Abdullah Al Saif',loginEmail:'1000001003@student-id.invalid',completed:false};},
 readUser:async()=>null,createUser:async(body,o)=>{calls.push(['create',body,o]);return {id:body.id,app_metadata:body.app_metadata};}}};}
test('instant login creates the Student-ID login once and returns name + ID as the first password',async()=>{
 const {p,calls}=ports();const r=await createStudentInstantLogin(p)(req(),id);assert.equal(r.status,200);
 const body=await r.json();assert.equal(body.data.password,'Saif1000001003');assert.equal(body.data.studentNumber,'1000001003');
 const create=calls.find(c=>c[0]==='create');assert.equal(create[1].email,'1000001003@student-id.invalid');assert.equal(create[1].app_metadata.must_change_password,true);assert.equal(create[1].app_metadata.student_reset_operation,op);
 assert.ok(!('password' in create[1]),'the server secret is added by the route, never the name+ID text');assert.deepEqual(calls.at(-1),['prepare',true]);
});
test('instant login refuses Students who already have a login, Students as callers and cross-site requests',async()=>{
 let {p,calls}=ports();p.readUser=async()=>({id,app_metadata:{}});assert.equal((await createStudentInstantLogin(p)(req(),id)).status,409);assert.ok(!calls.some(c=>c[0]==='create'));
 ({p,calls}=ports());p.verify=async()=>({role:'student'});assert.equal((await createStudentInstantLogin(p)(req(),id)).status,403);assert.equal(calls.length,0);
 ({p,calls}=ports());assert.equal((await createStudentInstantLogin(p)(req({origin:'https://evil.test'}),id)).status,403);assert.equal(calls.length,0);
});
test('a retry after Auth created the login only finishes the audit',async()=>{const {p,calls}=ports();p.readUser=async()=>({id,app_metadata:{student_reset_operation:op}});assert.equal((await createStudentInstantLogin(p)(req(),id)).status,200);assert.ok(!calls.some(c=>c[0]==='create'));});
test('reset response carries the name + ID first password',async()=>{
 const r=await createStudentPasswordReset({verify:async()=>({role:'teacher'}),enabled:()=>true,prepare:async()=>({studentId:id,studentNumber:'1000001003',fullName:'Abdullah Al Saif',completed:true}),readUser:async()=>null,updateUser:async()=>null})(new Request('https://school.test/x',{method:'POST',headers:{origin:'https://school.test','x-musa-ui':'1','content-type':'application/json',authorization:'Bearer a.b.c','idempotency-key':op},body:'{}'}),id);
 assert.equal((await r.json()).data.password,'Saif1000001003');
});
const feed={from:'2026-12-01',to:'2026-12-31',scope:'public',batches:[{id,name:'HSC Math',code:'HM'}],
 classes:[{date:'2026-12-16',batchId:id,batchName:'HSC Math',subject:'Higher Math',start:'16:00',end:'17:30',room:'2',status:'scheduled',topic:'',mark:null},{date:'2026-12-17',batchId:id,batchName:'HSC Math',subject:'',start:'16:00',end:'17:30',room:'',status:'scheduled',topic:'',mark:null}],
 exams:[{id:op,date:'2026-12-20',start:'10:00',end:'11:30',batchId:id,batchName:'HSC Math',title:'Weekly test 3',subject:'',draft:false}]};
test('calendar feed route validates the window and caches only the public scope',async()=>{
 const call=async()=>feed;const route=createCalendarFeedRoute({scope:'public',call});
 const ok=await route(new Request('https://s.test/api?from=2026-12-01&to=2026-12-31'));assert.equal(ok.status,200);assert.match(ok.headers.get('cache-control'),/s-maxage/);
 assert.equal((await route(new Request('https://s.test/api?from=2026-12-01&to=2027-03-31'))).status,400);
 assert.equal((await route(new Request('https://s.test/api?from=2026-12-01&to=2026-12-31&x=1'))).status,400);
 const student=createCalendarFeedRoute({scope:'student',verify:async()=>({role:'teacher'}),call});
 assert.equal((await student(new Request('https://s.test/api?from=2026-12-01&to=2026-12-31'))).status,401);
 assert.equal((await student(new Request('https://s.test/api?from=2026-12-01&to=2026-12-31',{headers:{authorization:'Bearer a.b.c'}}))).status,403);
 assert.ok(validFeed(feed,'2026-12-01','2026-12-31'));assert.ok(!validFeed({...feed,classes:[{...feed.classes[0],mark:'maybe'}]},'2026-12-01','2026-12-31'));
});
test('day agenda marks class days, holidays (classes off) and exam days',()=>{
 const holiday={id:'h',title:'Victory Day',description:'',startDate:'2026-12-16',endDate:'2026-12-16',kind:'holiday',batchId:'',batchName:'',startTime:'',endTime:''};
 assert.equal(dayAgenda(feed,[holiday],'2026-12-16').state,'holiday');assert.equal(dayAgenda(feed,[holiday],'2026-12-16').classes[0].off,true);
 assert.equal(dayAgenda(feed,[holiday],'2026-12-17').state,'class');assert.equal(dayAgenda(feed,[],'2026-12-20').state,'exam');assert.equal(dayAgenda(feed,[],'2026-12-21').state,'empty');
 assert.equal(time12('16:05'),'4:05 PM');assert.equal(time12('00:30'),'12:30 AM');
});
test('own password: 8+ characters of any kind, never the old name + ID or plain ID password',()=>{
 const who={fullName:'Abdullah Al Saif',studentNumber:'1000001003'};
 for(const ok of ['abcdefgh','12345678','ab cd ef','আমারপাসওয়ার্ড','Saif2026!'])assert.equal(studentNewPasswordProblem(ok,who),null,ok);
 assert.equal(studentNewPasswordProblem('abc1234',who),'PASSWORD_TOO_SHORT');
 assert.equal(studentNewPasswordProblem('        ',who),'PASSWORD_TOO_SHORT','spaces alone do not count');
 assert.equal(studentNewPasswordProblem('x'.repeat(129),who),'PASSWORD_TOO_LONG');
 assert.equal(studentNewPasswordProblem('Saif1000001003',who),'SAME_AS_OLD_PASSWORD');
 assert.equal(studentNewPasswordProblem('saif1000001003',who),'SAME_AS_OLD_PASSWORD','case does not make it new');
 assert.equal(studentNewPasswordProblem('1000001003',who),'SAME_AS_OLD_PASSWORD','the plain Student ID is an old password too');
 assert.equal(studentNewPasswordProblem('Saif1000001003x',who),null);
 assert.equal(studentNewPasswordProblem('Saif1000001003'),null,'without a Student the shape alone is checked');
 assert.equal(studentNewPasswordProblem(12345678),'INVALID_INPUT');
});
