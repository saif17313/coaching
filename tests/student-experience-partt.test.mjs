import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
import {studentRead,studentCommand,studentBillingCsv,studentModes} from '../src/client/student-experience.mjs';
const A='123e4567-e89b-42d3-a456-426614174000',B='123e4567-e89b-42d3-a456-426614174001',C='123e4567-e89b-42d3-a456-426614174002';
const ok=data=>new Response(JSON.stringify({success:true,data}),{headers:{'content-type':'application/json'}});
const uuid=()=>C;
test('Part T reads batch membership only through cookie session and bounded filters',async()=>{let calls=[];const rows=[{id:A,enrollment_id:B,is_archived:false,name:'CSE',code:'CSE1'}];const f=async(url,opts)=>{calls.push([url,opts]);return ok(rows)};assert.deepEqual(await studentRead('batches','',{limit:20,offset:0},f),rows);assert.equal(calls[0][0],'/api/v1/student/batches?limit=20&offset=0');assert.equal(calls[0][1].credentials,'same-origin');assert.equal(calls[0][1].headers,undefined);});
test('Part T academic read preserves exact batch path and rejects foreign records',async()=>{const data={items:[{id:B,batchId:A,title:'Lesson 1'}],pagination:{limit:20,offset:0}};const x=await studentRead('assignments',A,{},async()=>ok(data));assert.equal(x.items[0].title,'Lesson 1');await assert.rejects(studentRead('assignments',B,{},async()=>ok(data)),/another batch/);});
test('Part T rejects invalid ID, limit, offset and forged list shape before using results',async()=>{let called=0;const f=async()=>{called++;return ok({items:[]})};assert.throws(()=>studentRead('assignment','not-a-uuid',{},f));assert.throws(()=>studentRead('materials',A,{limit:200},f));assert.throws(()=>studentRead('notifications','',{offset:-1},f));assert.equal(called,0);await assert.rejects(studentRead('results','',{},f),/pagination/);});
test('Part T student submission requires validated answer, idempotency and CSRF without bearer',async()=>{let observed;const result=await studentCommand('submit',A,{answerText:'  My working  '},async(url,req)=>{observed={url,req};return ok({id:B,assignmentId:A,resubmitted:false})},uuid);assert.equal(result.id,B);assert.equal(observed.url,`/api/v1/student/assignments/${A}/submit`);assert.deepEqual(JSON.parse(observed.req.body),{answerText:'My working'});assert.equal(observed.req.headers['Idempotency-Key'],C);assert.equal(observed.req.headers['x-musa-ui'],'1');assert.ok(!Object.hasOwn(observed.req.headers,'Authorization'));});
test('Part T invalid submissions never fetch',async()=>{let touched=0;const f=async()=>{touched++;return ok({})};for(const x of ['', ' '.repeat(3),'x'.repeat(20001),'x\x00'])assert.throws(()=>studentCommand('submit',A,{answerText:x},f,uuid));assert.throws(()=>studentCommand('submit',A,{answerText:'X',studentId:B},f,uuid));assert.equal(touched,0);});
test('Part T mark-as-read has exact empty JSON shape and server confirmation target',async()=>{let req;await studentCommand('notificationRead',A,{},async(url,init)=>{req={url,init};return ok({id:A,readAt:'2026-10-19T00:00:00Z'})},uuid);assert.equal(req.url,`/api/v1/student/notifications/${A}/read`);assert.deepEqual(JSON.parse(req.init.body),{});await assert.rejects(studentCommand('notificationRead',A,{},async()=>ok({id:B}),uuid),/mismatch/);});
test('Part T profile PATCH edits only fullName and validates confirmed result',async()=>{let request;await studentCommand('profile','',{fullName:'  Learner Name  '},async(url,init)=>{request={url,init};return ok({id:A,fullName:'Learner Name'})},uuid);assert.equal(request.init.method,'PATCH');assert.deepEqual(JSON.parse(request.init.body),{fullName:'Learner Name'});assert.throws(()=>studentCommand('profile','',{role:'teacher'},async()=>{throw Error('must not fetch')},uuid));});
test('Part T billing and calendar use strict query bounds',async()=>{const requests=[];const f=async(url)=>{requests.push(url);return ok({items:[]})};await studentRead('calendar','',{from:'2026-10-19',to:'2026-10-29'},f);assert.equal(requests[0],'/api/v1/student/calendar?from=2026-10-19&to=2026-10-29');assert.throws(()=>studentRead('calendar','',{from:'2026-10-19',to:'2026-12-19'},f));assert.equal(studentBillingCsv('2026-10'),'/api/v1/student/billing/export?billPeriod=2026-10');assert.throws(()=>studentBillingCsv('2026-13'));});
test('Part T does not treat write-gate and denied access as success',async()=>{await assert.rejects(studentCommand('submit',A,{answerText:'Answer'},async()=>new Response(JSON.stringify({success:false,error:{code:'SERVICE_UNAVAILABLE'}}),{status:503,headers:{'content-type':'application/json'}}),uuid),/service is temporarily unavailable/i);await assert.rejects(studentRead('notifications','',{},async()=>new Response(JSON.stringify({success:false,error:{code:'FORBIDDEN'}}),{status:403,headers:{'content-type':'application/json'}})),/cannot access/i);});
test('Part T wraps student portal UI without breaking teacher/cms routes',()=>{const portal=readFileSync(new URL('../src/components/portal/PortalClient.tsx',import.meta.url),'utf8');const studio=readFileSync(new URL('../src/components/portal/StudentExperience.tsx',import.meta.url),'utf8');assert.match(portal,/isStudentExperience\?<StudentExperience/);assert.match(portal,/TeacherAcademicStudio/);assert.match(portal,/TeacherFinanceStudio/);assert.match(portal,/WebsiteAdminStudio/);for(const x of ['assignments','batches','notifications','billing','progress','results','profile','calendar','subjects'])assert.ok(studentModes.includes(x));assert.match(studio,/studentCommand\('submit'/);assert.match(studio,/studentCommand\('notificationRead'/);assert.match(studio,/StudentAdmissionProfile role="student"/);assert.match(readFileSync(new URL('../src/components/portal/StudentAdmissionProfile.tsx',import.meta.url),'utf8'),/studentCommand\('profile'/);assert.doesNotMatch(studio,/SUPABASE_ANON_KEY|service_role|localStorage|Authorization:/);});

// Part T v1.1 regression: route/batch transitions remount the student view,
// rather than synchronously mutating React state inside an effect.
test('Part T v1.1 resets Student UI on mode/batch remount without setState-in-effect',()=>{
 const portal=readFileSync(new URL('../src/components/portal/PortalClient.tsx',import.meta.url),'utf8');
 const student=readFileSync(new URL('../src/components/portal/StudentExperience.tsx',import.meta.url),'utf8');
 assert.match(portal,/StudentExperience key=\{\(active\?\.id\|\|'dashboard'\)\+':'\+batchSel\}/);
 assert.doesNotMatch(student,/useEffect\(\(\)=>\{setOffset\(0\)/);
 assert.match(student,/return\(\)=>\{cancelled=true;\}/);
});


test('My full profile uses the admission reader independent of legacy profile and visibly shows DB fields',()=>{
 const experience=readFileSync(new URL('../src/components/portal/StudentExperience.tsx',import.meta.url),'utf8');
 const detail=readFileSync(new URL('../src/components/portal/StudentAdmissionProfile.tsx',import.meta.url),'utf8');
 assert.match(experience,/\['profile','billing','dues','payments','routine'\]\.includes\(mode\)/);
 assert.match(experience,/setData\(\{\}\);setLoading\(false\)/);
 // My full profile is reached from the side menu (My account), the one way between Student pages.
 assert.match(readFileSync(new URL('../src/components/portal/portal-nav-groups.ts',import.meta.url),'utf8'),/\{id:'profile',hint:/);
 assert.ok(!experience.includes('student-quicknav'),'no second row of shortcuts beside the side menu');
 // Labels are in Bangla since 2026-12-26 (owner: everything in plain Bangla).
 for(const field of ['ছাত্রের ফোন','স্কুল','শ্রেণি / বিভাগ','সেশন','অভিভাবকের ফোন','দেওয়া হয়নি']) assert.ok(detail.includes(field),field);
 assert.match(detail,/api\/v1\/student\/admission-profile/);
});
