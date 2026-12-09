// End-to-end V4 checks against the ISOLATED local Supabase (fictional fixtures only).
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
// Local-only E2E for V4 (isolated local Supabase + next dev on :3200 with COACHING_LOCAL_SUPABASE_TESTING). See docs/v4/qa-performance-report.md.
const require=createRequire(process.env.EDUCENTRE_PLAYWRIGHT_PACKAGE??import.meta.url);
const {chromium}=require('playwright');
const S=''+(process.env.V4_E2E_DIR??'.tmp-v4-e2e')+'';const OUT=S+'/shots';mkdirSync(OUT,{recursive:true});
const login=JSON.parse(readFileSync(S+'/local-login.json','utf8'));
const db=sql=>execFileSync('docker',['exec','supabase_db_coaching','psql','-X','-U','postgres','-d','postgres','-A','-t','-c',sql],{encoding:'utf8'}).trim().split(/\r?\n/)[0].trim();
const BASE='http://localhost:3200',R=[];const step=async(name,fn)=>{try{const v=await fn();R.push({step:name,ok:true,...(v&&typeof v==='object'?v:{info:v})});}catch(e){let shot='';try{if(current){shot=OUT+'/FAIL-'+name.replace(/[^a-z0-9]+/gi,'-').slice(0,40)+'.png';await current.screenshot({path:shot});await current.keyboard.press('Escape');}}catch{}R.push({step:name,ok:false,error:e.message.split('\n')[0].slice(0,220),shot});}};let current=null;
const browser=await chromium.launch({...(process.env.PLAYWRIGHT_CHROMIUM?{executablePath:process.env.PLAYWRIGHT_CHROMIUM}:{})});
async function signIn(ctx,email){const page=await ctx.newPage();const errs=[];page.on('pageerror',e=>errs.push(e.message.slice(0,160)));page.on('console',m=>{if(m.type()==='error')errs.push(m.text().slice(0,160));});
 await page.goto(BASE+'/portal',{waitUntil:'domcontentloaded',timeout:120000});await page.waitForSelector('form input',{timeout:120000});await page.locator('form input').first().fill(email);await page.locator('input[type=password]').fill(login.password);
 await page.locator('form button[type=submit], form button').last().click();await page.waitForSelector('.portal-shell',{timeout:30000});await page.waitForTimeout(1500);return {page,errs};}
async function nav(page,mobile,name){for(let i=0;i<3&&await page.locator('.portal-screen').count();i++){await page.goBack();await page.waitForTimeout(600);}if(mobile){const t=page.locator('.portal-menu-trigger');if(await t.isVisible())await t.click();await page.waitForTimeout(250);}
 await page.locator('.portal-sidebar').getByRole('button',{name,exact:true}).click();await page.waitForTimeout(2500);}
const overflow=page=>page.evaluate(()=>document.documentElement.scrollWidth>window.innerWidth+1);

// ---------- Teacher, mobile 390px
const tctx=await browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:2,acceptDownloads:true});
const {page:t,errs:terrs}=await signIn(tctx,login.email);current=t;
await step('attendance day view',async()=>{await nav(t,true,'Attendance');await t.screenshot({path:OUT+'/m-attendance-day.png'});return {sessions:await t.locator('.v4-session').count(),overflow:await overflow(t)};});
await step('roster: mark all present, one absent, save, finalize',async()=>{
 await t.locator('.v4-session').filter({hasText:'Physics'}).getByRole('button',{name:'Roster'}).click();await t.waitForTimeout(2500);
 await t.getByRole('button',{name:'Mark all unmarked present'}).click();
 await t.locator('.v4-row').nth(1).getByRole('radio',{name:/^Absent/}).click();
 await t.screenshot({path:OUT+'/m-roster.png'});
 await t.getByRole('button',{name:/^Save \d+ change/}).click();await t.waitForTimeout(2000);
 const saved=await t.locator('.portal-success').innerText();
 await t.getByRole('button',{name:'Finalize class'}).click();await t.getByRole('button',{name:'Finalize',exact:true}).click();await t.waitForTimeout(2000);
 const db1=db(`select string_agg(r.status,',' order by r.status) from public.attendance_records r join public.class_sessions c on c.id=r.class_session_id join public.batches b on b.id=c.batch_id where b.code='V4PHY'`);
 return {saved:saved.slice(0,80),dbStatuses:db1,finalized:db(`select count(*) from public.attendance_session_states s join public.class_sessions c on c.id=s.class_session_id join public.batches b on b.id=c.batch_id where b.code='V4PHY'`),overflow:await overflow(t)};});
await step('quick scan (pasted card link): overlapping classes ask for a choice',async()=>{
 await nav(t,true,'Attendance');
 const tok=db(`select t.token from public.student_id_tokens t join auth.users u on u.id=t.student_id where u.email='v4.student1@local.test' and t.status='active'`);
 await t.getByRole('button',{name:/Quick scan/}).click();await t.waitForTimeout(800);
 await t.locator('.v4-manual input').fill(`${BASE}/verify/student/${tok}`);await t.locator('.v4-manual button').click();await t.waitForTimeout(2000);
 const sheet=await t.locator('.v4-sheet').innerText();await t.screenshot({path:OUT+'/m-quickscan-choose.png'});
 await t.locator('.v4-choices button').filter({hasText:'Math'}).click();await t.waitForTimeout(2000);
 const result=await t.locator('.v4-result').first().innerText();
 return {sheetMentionsChoice:/more than one class/i.test(sheet),result:result.replace(/\s+/g,' ').slice(0,120),
  mathRecorded:db(`select r.status||'/'||r.source from public.attendance_records r join public.class_sessions c on c.id=r.class_session_id join public.batches b on b.id=c.batch_id join auth.users u on u.id=r.student_id where b.code='V4MATH' and u.email='v4.student1@local.test'`)};});
await step('ID card page',async()=>{await t.getByRole('button',{name:'Back'}).first().click().catch(()=>{});await nav(t,true,'ID cards & QR');await t.locator('.v4-row-button').first().click();await t.waitForTimeout(2000);
 await t.screenshot({path:OUT+'/m-idcard.png',fullPage:true});return {qrSvg:await t.locator('.v4-idcard-qr svg').count(),overflow:await overflow(t)};});
await step('feature settings save (grace 15)',async()=>{await nav(t,true,'Settings');await t.getByText('Attendance',{exact:false}).locator('xpath=ancestor::summary').first().click().catch(async()=>{await t.locator('summary').filter({hasText:'Attendance'}).first().click();});
 const g=t.locator('#set-attendance-graceMinutes');await g.fill(String(10+Math.floor(Math.random()*20)));await t.locator('details[open]').getByRole('button',{name:'Save'}).click();await t.waitForTimeout(1500);
 await t.screenshot({path:OUT+'/m-settings.png'});return {db:db(`select value->>'graceMinutes'||' rev'||revision from public.coaching_settings where key='attendance'`)};});
await step('write MCQ with formula via editor',async()=>{await nav(t,true,'Question bank & papers');await t.locator('.qb-scope select').first().selectOption({label:'V4 Physics A (Test)'});await t.waitForTimeout(1500);await t.getByRole('button',{name:'＋ Add manually'}).click();await t.waitForTimeout(1200);
 const stem=t.locator('.rt-editable').first();await stem.click();await t.keyboard.type('একটি বস্তুর বেগ ');
 await t.locator('.rt').first().getByRole('button',{name:'Insert formula'}).click();await t.locator('.qb-math-src textarea').fill(String.raw`v=u+at`);await t.getByRole('button',{name:'Insert',exact:true}).click();
 await stem.focus();await t.keyboard.press('Control+End');await t.keyboard.type(' হলে ত্বরণ কত?');
 const opts=[String.raw`\frac{v-u}{t}`,String.raw`\frac{v+u}{t}`,'vt^{2}',String.raw`\sqrt{2as}`];
 const editors=t.locator('.qb-option .rt-editable');
 for(let i=0;i<4;i++){await editors.nth(i).focus();await t.keyboard.press('Control+m');await t.locator('.qb-math-src textarea').fill(opts[i]);await t.getByRole('button',{name:'Insert',exact:true}).click();}
 await t.locator('.qb-correct').first().click();
 await t.getByRole('tab',{name:'Student paper preview'}).click();await t.waitForTimeout(500);await t.screenshot({path:OUT+'/m-editor-preview.png',fullPage:true});
 await t.getByRole('button',{name:'Save & make active'}).click();await t.waitForTimeout(2500);
 return {db:db(`select status||' ready='||ready from public.question_items order by created_at desc limit 1`),stem:db(`select (content->'stem')::text from public.question_versions order by created_at desc limit 1`).slice(0,220)};});
await step('add 7 more questions via the same API (fast)',async()=>{
 const BID=db(`select id from public.batches where code='V4PHY'`);const r=await t.evaluate(async(BID)=>{const syl=await (await fetch('/api/v1/teacher/management/syllabus?batchId='+BID)).json();const sub=syl.data.subjects[0];const ch=sub.chapters;let ok=0;
  for(let i=1;i<=7;i++){const d=(v)=>({v:1,blocks:[{t:'p',c:[{t:'text',v}]}]});const body={action:'create',data:{batchId:BID,subjectId:sub.id,unitId:ch[i%2].id,marks:1,status:'active',answerConfirmed:true,
   content:{stem:d(`প্রশ্ন ${i}: ${i} + ${i} = ?`),options:['a','b','c','d'].map((id,k)=>({id,body:d(String(2*i+k-1))})),answer:'b'}}};
   const res=await fetch('/api/v1/teacher/management/question-write',{method:'POST',headers:{'Content-Type':'application/json','x-musa-ui':'1','Idempotency-Key':crypto.randomUUID()},body:JSON.stringify(body)});if(res.ok)ok++;}
  return ok;},BID);return {created:r};});
await step('scan & import (paste text): structure, confirm one answer, import drafts',async()=>{
 await nav(t,true,'Question bank & papers');await t.getByRole('button',{name:'Scan & Import',exact:true}).click();await t.waitForTimeout(2500);
 await t.getByRole('tab',{name:'Paste text'}).click();
 await t.locator('.ss-paste textarea').fill('১। বাংলাদেশের রাজধানী কোনটি?\nক. চট্টগ্রাম\nখ. ঢাকা\nগ. খুলনা\nঘ. সিলেট\n২। ২ + ২ = ?\n(ক) ৩ (খ) ৪ (গ) ৫ (ঘ) ৬\nউত্তর: ১-খ, ২-খ');
 await t.getByRole('button',{name:'Structure questions'}).click();await t.waitForTimeout(1500);
 const summary=await t.locator('.ss-summary').innerText();
 await t.locator('.ss-card').first().getByRole('button',{name:'Edit & confirm answer'}).click();await t.waitForTimeout(500);
 await t.locator('.qb-candidate button').first().click();await t.screenshot({path:OUT+'/m-import-review.png',fullPage:true});
 await t.getByRole('button',{name:/Review & import/}).click();await t.waitForTimeout(2500);
 return {summary:summary.replace(/\s+/g,' ').slice(0,100),db:db(`select count(*)||' scan drafts, ready='||count(*) filter(where ready) from public.question_items where origin='scan'`)};});
await step('make 3 shuffled sets of 6 and download PDFs',async()=>{
 await t.getByRole('button',{name:'Make sets',exact:true}).click().catch(async()=>{await nav(t,true,'Question bank & papers');await t.getByRole('button',{name:'Make sets',exact:true}).click();});await t.waitForTimeout(2500);
 await t.locator('.qb-gen input[maxlength="160"]').fill('V4 test — পদার্থবিজ্ঞান');await t.locator('.qb-gen input[type=number]').nth(0).fill('6');
 const counts=t.locator('.qb-gen-grid input[type=number]');await counts.nth(0).fill('6');await counts.nth(1).fill('3');
 await t.locator('.qb-gen-grid .v4-switch input').check();await t.screenshot({path:OUT+'/m-make-sets.png',fullPage:true});
 await t.getByRole('button',{name:/^Create \d+ set/}).click();await t.waitForTimeout(4000);
 await t.locator('.qb-card-open').first().click();await t.waitForTimeout(2000);await t.screenshot({path:OUT+'/m-paper.png',fullPage:true});
 const [dl]=await Promise.all([t.waitForEvent('download'),t.getByRole('link',{name:'Download question papers (PDF)'}).click()]);await dl.saveAs(S+'/e2e-paper.pdf');
 const [dk]=await Promise.all([t.waitForEvent('download'),t.getByRole('link',{name:'Answer keys (PDF)'}).click()]);await dk.saveAs(S+'/e2e-key.pdf');
 return {sets:await t.locator('.qb-sets li').count(),codes:db(`select string_agg(label||':'||code,' ' order by ordinal) from public.paper_sets`)};});
await step('answer key by set code',async()=>{const code=db(`select code from public.paper_sets order by ordinal desc limit 1`);
 await t.getByRole('button',{name:'Answer key & grading',exact:true}).click();await t.waitForTimeout(1500);await t.locator('.qb-key .v4-manual input').fill(code);await t.locator('.qb-key .v4-manual button').click();await t.waitForTimeout(2000);
 await t.screenshot({path:OUT+'/m-answer-key.png',fullPage:true});return {items:await t.locator('.qb-key-grid li').count(),title:(await t.locator('.qb-keyview h4').innerText()).slice(0,80)};});
R.push({teacherConsoleErrors:[...new Set(terrs)].slice(0,8)});
await tctx.close();

// ---------- Teacher desktop screenshots
const dctx=await browser.newContext({viewport:{width:1440,height:900}});const {page:d}=await signIn(dctx,login.email);
for(const [n,f] of [['Attendance','attendance'],['Question bank & papers','questions'],['ID cards & QR','idcards']])await step('desktop '+f,async()=>{await nav(d,false,n);await d.screenshot({path:OUT+`/d-${f}.png`});return {overflow:await overflow(d)};});
await dctx.close();

// ---------- Student (own data only)
const sctx=await browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:2});const {page:s,errs:serrs}=await signIn(sctx,'v4.student1@local.test');
await step('student My attendance',async()=>{await nav(s,true,'My attendance');await s.screenshot({path:OUT+'/m-student-attendance.png',fullPage:true});return {text:(await s.locator('.v4-session').first().innerText()).replace(/\s+/g,' ').slice(0,100)};});
await step('student My ID card',async()=>{await nav(s,true,'My ID card');await s.screenshot({path:OUT+'/m-student-idcard.png'});return {qr:await s.locator('.v4-idcard-qr svg').count()};});
await step('student cannot read question bank or keys (API)',async()=>s.evaluate(async()=>{const a=await fetch('/api/v1/teacher/management/questions?batchId=00000000-0000-4000-8000-000000000000');const b=await fetch('/api/v1/teacher/management/settings');return {questions:a.status,settings:b.status};}));
R.push({studentConsoleErrors:[...new Set(serrs)].slice(0,8)});
await sctx.close();

// ---------- Public verification
const pctx=await browser.newContext({viewport:{width:390,height:844}});const p=await pctx.newPage();
await step('public student verify (valid token)',async()=>{const tok=db(`select t.token from public.student_id_tokens t join auth.users u on u.id=t.student_id where u.email='v4.student2@local.test' and t.status='active'`);
 await p.goto(BASE+'/verify/student/'+tok);await p.screenshot({path:OUT+'/m-verify-valid.png'});const body=await p.locator('main').innerText();
 return {h1:(await p.locator('h1').innerText()).replace(/\s+/g,' '),leaksEmail:/@local\.test/.test(body)};});
await step('public set verify shows no answers',async()=>{const tok=db(`select token from public.paper_sets order by ordinal limit 1`);await p.goto(BASE+'/exams/sets/verify/'+tok);
 const body=await p.locator('main').innerText();return {h1:(await p.locator('h1').innerText()).replace(/\s+/g,' '),mentionsAnswerKeyLink:/open answer key/i.test(body)};});
await browser.close();
writeFileSync(S+'/e2e-report.json',JSON.stringify(R,null,1));console.log(JSON.stringify(R,null,1));
