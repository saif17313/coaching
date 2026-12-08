// Real-browser Smart Scan benchmark against the isolated local stack (see scripts/v4/e2e-local.mjs for setup).
// Env: V4_E2E_DIR (local-login.json), V4_OCR_DIR (benchmark pages + truth.json), EDUCENTRE_PLAYWRIGHT_PACKAGE, PLAYWRIGHT_CHROMIUM.
import {readFileSync,writeFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
const require=createRequire(process.env.EDUCENTRE_PLAYWRIGHT_PACKAGE??import.meta.url);
const {chromium}=require('playwright');
const E=process.env.V4_E2E_DIR??'.tmp-v4-e2e',O=process.env.V4_OCR_DIR??'.tmp-ocr-bench',BASE='http://localhost:3200';
const login=JSON.parse(readFileSync(E+'/local-login.json','utf8')),truth=JSON.parse(readFileSync(O+'/truth.json','utf8'));
const db=sql=>execFileSync('docker',['exec','supabase_db_coaching','psql','-X','-U','postgres','-d','postgres','-A','-t','-c',sql],{encoding:'utf8'}).trim();
const norm=s=>String(s??'').normalize('NFC').replace(/\s+/g,' ').trim();
const lev=(a,b)=>{a=[...a];b=[...b];const d=Array.from({length:a.length+1},(_,i)=>[i]);for(let j=1;j<=b.length;j++)d[0][j]=j;for(let i=1;i<=a.length;i++)for(let j=1;j<=b.length;j++)d[i][j]=Math.min(d[i-1][j]+1,d[i][j-1]+1,d[i-1][j-1]+(a[i-1]===b[j-1]?0:1));return d[a.length][b.length];};
const plain=doc=>(doc?.blocks??[]).flatMap(b=>b.c??[]).map(n=>n.v??'').join('');
const browser=await chromium.launch(process.env.PLAYWRIGHT_CHROMIUM?{executablePath:process.env.PLAYWRIGHT_CHROMIUM}:{});
const files=[O+'/page-01-photo.jpg',O+'/page-02-photo.jpg'];
async function run(label,ctx,{cpu=1,net=null,mobile=false}={}){
 const page=await ctx.newPage();const cdp=await ctx.newCDPSession(page);
 if(cpu>1)await cdp.send('Emulation.setCPUThrottlingRate',{rate:cpu});
 if(net)await cdp.send('Network.emulateNetworkConditions',{offline:false,latency:net.latency,downloadThroughput:net.down,uploadThroughput:net.up});
 let ocrBytes=0;page.on('response',async r=>{if(r.url().includes('/ocr/')){const b=await r.body().catch(()=>null);if(b)ocrBytes+=b.length;}});
 await page.goto(BASE+'/portal',{waitUntil:'domcontentloaded',timeout:180000});
 await page.waitForSelector('.portal-shell, input[type=password]',{timeout:180000});
 if(!(await page.locator('.portal-shell').count())){await page.locator('form input').first().fill(login.email);await page.locator('input[type=password]').fill(login.password);await page.locator('form button').last().click();}
 await page.waitForSelector('.portal-shell',{timeout:180000});
 if(mobile)await page.locator('.portal-menu-trigger').click();
 await page.locator('.portal-sidebar').getByRole('button',{name:'Question bank & papers',exact:true}).click();await page.waitForTimeout(2500);
 await page.locator('.qb-scope select').first().selectOption({label:'V4 Physics A (Test)'});await page.waitForTimeout(1500);
 await page.getByRole('button',{name:'Scan & Import',exact:true}).click();await page.waitForSelector('.ss-drop',{timeout:120000});
 await page.locator('.ss-drop input[type=file][multiple]').setInputFiles(files);await page.waitForSelector('.ss-page:nth-of-type(2), .ss-page >> nth=1',{timeout:60000});
 const skews=await page.locator('.ss-controls label').filter({hasText:'Straighten'}).allInnerTexts();
 const stages=new Set();const t0=Date.now();
 await page.getByRole('button',{name:/^Read 2 photos/}).click();
 const poll=setInterval(async()=>{try{const h=await page.locator('.ss-progress h4').innerText({timeout:500});stages.add(h);}catch{}},400);
 await page.waitForSelector('.ss-summary',{timeout:900000});clearInterval(poll);const readMs=Date.now()-t0;
 const summary=(await page.locator('.ss-summary').innerText()).replace(/\s+/g,' ');
 await page.screenshot({path:`${E}/shots/ocr-${label}-review.png`});
 await page.locator('.ss-card .v4-switch input').evaluateAll(els=>els.forEach(e=>{if(!e.checked)e.click();}));
 await page.getByRole('button',{name:/Review & import/}).click();await page.waitForSelector('.ss-progress h4',{timeout:120000});
 const imp=db(`select id from public.question_imports order by created_at desc limit 1`);
 const rows=JSON.parse(db(`select coalesce(json_agg(v.content order by q.created_at),'[]') from public.question_items q join public.question_versions v on v.question_id=q.id where q.import_id='${imp}'`));
 let stemExact=0,optExact=0,optTotal=0,cn=0,cd=0,answers=0;
 truth.forEach((t,i)=>{const c=rows[i];if(!c)return;if(norm(plain(c.stem))===norm(t.stem))stemExact++;cn+=lev(norm(plain(c.stem)),norm(t.stem));cd+=norm(t.stem).length;
  t.opts.forEach((o,k)=>{if(o===null)return;optTotal++;const got=norm(plain(c.options[k]?.body));if(got===norm(o))optExact++;cn+=lev(got,norm(o));cd+=norm(o).length;});if(c.answer)answers++;});
 const res={run:label,cpuSlowdown:cpu,network:net?`${Math.round(net.down*8/1000)} kbps, ${net.latency} ms`:'none',readMs,ocrDownloadKB:Math.round(ocrBytes/1024),stages:[...stages],autoStraighten:skews,
  summary,imported:rows.length,truthQuestions:truth.length,stemExactPct:Math.round(stemExact/truth.length*100),optionExactPct:Math.round(optExact/optTotal*100),charErrorRatePct:+(cn/cd*100).toFixed(1),answersSetWithoutTeacher:answers};
 await page.close();return res;
}
const results=[];
const desk=await browser.newContext({viewport:{width:1440,height:900}});
results.push(await run('desktop-cold',desk));results.push(await run('desktop-warm',desk));await desk.close();
const phone=await browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:2,isMobile:true,hasTouch:true});
results.push(await run('phone-4xCPU-slow4G-cold',phone,{cpu:4,net:{latency:150,down:1.6e6/8,up:750e3/8},mobile:true}));
await phone.close();await browser.close();
writeFileSync(E+'/ocr-browser-report.json',JSON.stringify({date:new Date().toISOString(),results},null,1));console.log(JSON.stringify(results,null,1));
