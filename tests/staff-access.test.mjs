import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {ADMIN_ONLY_PAGES,adminOnlyTeacherRequest,readTeacherAccess} from '../src/server/staff-access.mjs';

const B='/api/v1/teacher/batches/0b6a6b8e-2f4c-4a1a-9c1e-1d2f3a4b5c6d';
test('admin-only pages: money records, fee setup, settings writes and staff accounts',()=>{
 for(const [method,path] of [
  ['GET','/api/v1/teacher/audit-logs'],
  ['GET','/api/v1/teacher/sms'],['GET','/api/v1/teacher/staff'],['POST','/api/v1/teacher/staff/x/status'],['GET','/api/v1/teacher/management-summary'],
  ['GET',B+'/cashflow'],['GET',B+'/cashflow/export'],['GET',B+'/finance-report'],['GET',B+'/expenses'],['POST',B+'/expenses/create'],
  ['GET',B+'/fee-plans'],['POST','/api/v1/teacher/fee-plans/p/dues/generate'],['POST','/api/v1/teacher/expenses/e/reverse'],
  ['POST','/api/v1/teacher/payments/p/refund'],['POST','/api/v1/teacher/dues/d/waive'],['POST','/api/v1/teacher/dues/d/adjustments'],
  ['GET','/api/v1/teacher/management/payment-ledger'],['GET','/api/v1/teacher/management/online-payments'],['GET','/api/v1/teacher/management/claims-inbox'],
  ['GET','/api/v1/teacher/management/dashboard'],['GET','/api/v1/teacher/management/finance-trend'],
  ['POST','/api/v1/teacher/management/claim-review'],['POST','/api/v1/teacher/management/settings-write'],['POST','/api/v1/teacher/management/billing-month'],
  ['POST','/api/v1/teacher/management/month-fee-adjust'],
  ['GET','/api/v1/teacher/management/payment-sms-log'],['POST','/api/v1/teacher/management/payment-sms-switch'],
 ])assert.equal(adminOnlyTeacherRequest(method,path),true,`${method} ${path}`);
});
test('staff keep admission, students, fee collection, dues, cash close, batches, exams and the whole website',()=>{
 for(const [method,path] of [
  ['GET','/api/v1/teacher/overview'],['GET','/api/v1/teacher/students'],['POST','/api/v1/teacher/students/onboard'],['GET',B+'/dues'],
  ['POST','/api/v1/teacher/dues/d/payments/post'],['GET','/api/v1/teacher/payments/p/receipt'],['GET',B+'/routine'],['GET',B+'/exams'],
  ['GET','/api/v1/teacher/management/collection-search'],['POST','/api/v1/teacher/management/collect-payment'],['POST','/api/v1/teacher/management/admission-charge'],
  ['GET','/api/v1/teacher/management/cash-day'],['POST','/api/v1/teacher/management/cash-close'],['POST','/api/v1/teacher/management/notice-create'],
  ['GET','/api/v1/teacher/management/settings'],['GET','/api/v1/teacher/website/pages'],['POST','/api/v1/teacher/website/pages/create'],
  ['POST','/api/v1/teacher/website/settings/publish'],['POST','/api/v1/teacher/website/media/upload'],['POST','/api/v1/teacher/management/batch-website'],
  ['POST','/api/v1/teacher/management/review-decide'],['POST','/api/v1/teacher/management/review-intake'],['GET','/api/v1/teacher/management/review-inbox'],['GET','/api/v1/teacher/management/website-courses'],['POST','/api/v1/teacher/management/question-write'],['GET','/api/v1/student/dues'],['GET','/api/v1/teacher/account-profile'],
 ])assert.equal(adminOnlyTeacherRequest(method,path),false,`${method} ${path}`);
});
test('the portal menu hides the same pages the server refuses',()=>{
 const nav=readFileSync(new URL('../src/components/portal/portal-nav-groups.ts',import.meta.url),'utf8');
 const list=/ADMIN_ONLY_TEACHER_PAGES:readonly string\[\]=\[([^\]]*)\]/.exec(nav)?.[1];
 assert.deepEqual(list?.split(',').map(x=>x.trim().replace(/'/g,'')),[...ADMIN_ONLY_PAGES]);
});
test('access lookup: staff/admin from the database; a missing function means no staff exist yet',async()=>{
 const reply=(status,body)=>async()=>new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json'}});
 const opts=f=>({root:new URL('https://db.example'),key:'k',fetchImpl:f});
 assert.equal(await readTeacherAccess('t',opts(reply(200,'staff'))),'staff');
 assert.equal(await readTeacherAccess('t',opts(reply(200,'admin'))),'admin');
 assert.equal(await readTeacherAccess('t',opts(reply(200,null))),null);
 assert.equal(await readTeacherAccess('t',opts(reply(404,{code:'PGRST202'}))),'admin');
 await assert.rejects(readTeacherAccess('t',opts(reply(500,{}))),/ACCESS_CHECK_UNAVAILABLE/);
});
test('proxy refuses staff on admin-only requests before the route runs',()=>{
 const src=readFileSync(new URL('../src/proxy.ts',import.meta.url),'utf8');
 assert.match(src,/adminOnlyTeacherRequest\(req\.method,req\.nextUrl\.pathname\)/);assert.match(src,/ADMIN_ONLY/);
});
