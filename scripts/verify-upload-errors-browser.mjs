// Browser regression checks use simulated API responses and never change real records.
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
const {chromium}=await import(pathToFileURL(process.env.EDUCENTRE_PLAYWRIGHT_MODULE).href);
const browser=await chromium.launch({headless:true});
const page=await browser.newPage({viewport:{width:1440,height:1000}});
const batch='22222222-2222-4222-8222-222222222222';
let uploads=0,mode='reject',row=null;
const json=(route,data,status=200)=>route.fulfill({status,json:{success:true,data}});
try {
 await page.route('**/api/**',async route=>{
  const request=route.request(),url=new URL(request.url()),path=url.pathname;
  if(path==='/api/portal/auth/session')return json(route,{role:'teacher',userId:'11111111-1111-4111-8111-111111111111'});
  if(path==='/api/v1/teacher/batches')return json(route,{items:[{id:batch,name:'Class 10',code:'CLASS10',capacity:30,isArchived:false}]});
  if(path.endsWith('/materials/upload')){
   uploads++;
   if(mode==='reject')return route.fulfill({status:413,contentType:'text/plain',body:'Request Entity Too Large'});
   return json(route,{id:request.headers()['x-upload-id']},201);
  }
  if(path.endsWith('/materials/write')){
   const body=request.postDataJSON();
   row={id:body.materialId,uploadId:body.uploadId,title:body.title,description:body.description,releaseAt:null,status:'draft',updatedAt:new Date().toISOString()};
   return json(route,{id:row.id,status:row.status},201);
  }
  if(path.endsWith('/materials'))return json(route,{items:row?[row]:[]});
  return route.fulfill({status:503,json:{success:false,error:{code:'SERVICE_UNAVAILABLE'}}});
 });
 await page.goto((process.env.EDUCENTRE_TEST_URL||'http://localhost:3000')+'/portal');
 await page.locator('.portal-sidebar').getByRole('button',{name:'Study materials',exact:true}).click();
 await page.locator('.portal-toolbar select').selectOption(batch);
 await page.getByRole('button',{name:'Add material',exact:true}).click();
 await page.getByLabel('Material title',{exact:true}).fill('Biology notes');
 const input=page.locator('input[type=file]');
 await input.setInputFiles({name:'large.pdf',mimeType:'application/pdf',buffer:Buffer.alloc(4_000_001)});
 await page.getByRole('alert').filter({hasText:'4 MB'}).waitFor();
 assert.equal(await input.evaluate(el=>el.validity.valid),false);
 assert.equal(uploads,0,'oversized PDF is rejected before any upload');
 console.log('PASS: oversized PDF blocked before upload');
 await input.setInputFiles({name:'notes.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.4\nExample\n%%EOF\n')});
 assert.equal(await input.evaluate(el=>el.validity.valid),true);
 await page.getByRole('button',{name:'Save material draft',exact:true}).click();
 await page.getByRole('alert').filter({hasText:'4 MB'}).waitFor();
 assert.equal(uploads,1);
 assert.doesNotMatch(await page.getByRole('alert').filter({hasText:'4 MB'}).innerText(),/Unexpected token|JSON/);
 assert.equal(await page.getByLabel('Material title',{exact:true}).inputValue(),'Biology notes');
 console.log('PASS: plain-text 413 shows readable guidance and preserves form');
 mode='save';
 await page.getByRole('button',{name:'Save material draft',exact:true}).click();
 await page.getByRole('status').filter({hasText:'Study material saved as a draft'}).waitFor();
 await page.getByRole('heading',{name:'Biology notes',exact:true}).waitFor();
 console.log('PASS: retry uploads and saves the draft');
 await page.setViewportSize({width:390,height:844});
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'mobile layout has no horizontal overflow');
 console.log('PASS: mobile layout fits the viewport');
} finally {await browser.close();}
