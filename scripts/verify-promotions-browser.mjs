// Simulated browser API fixtures; no live promotion is saved or published.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {defaultPromotions} from '../src/client/promotions.mjs';
const {chromium}=await import(pathToFileURL(process.env.EDUCENTRE_PLAYWRIGHT_MODULE).href);
const browser=await chromium.launch({headless:true});
const base=process.env.EDUCENTRE_TEST_URL||'http://localhost:3000';
const image='22222222-2222-4222-8222-222222222222',image2='33333333-3333-4333-8333-333333333333';
const config={...defaultPromotions(),enabled:true,delaySeconds:0,slideSeconds:3,posters:[
 {id:'11111111-1111-4111-8111-111111111111',imageId:image,title:'Admission offer',alt:'First offer poster',buttonLabel:'Apply now',link:'/site/courses',startsAt:null,endsAt:null,enabled:true},
 {id:'44444444-4444-4444-8444-444444444444',imageId:image2,title:'New class offer',alt:'Second offer poster',buttonLabel:'View classes',link:'/site/courses',startsAt:null,endsAt:null,enabled:true},
]};
let published={revision:1,config};
const imageBytes=readFileSync('public/images/musa-education-hero.png');
const errors=[];
try{
 const page=await browser.newPage({viewport:{width:1440,height:1000}});page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/api/v1/public/promotions',route=>route.fulfill({json:{success:true,data:published}}));
 await page.route('**/api/v1/public/media/*',route=>route.fulfill({contentType:'image/png',body:imageBytes}));
 await page.goto(base+'/');
 const modal=page.getByRole('dialog',{name:'Promotional offers',exact:true});
 await modal.waitFor();await modal.getByAltText('First offer poster').waitFor();
 await page.mouse.move(0,0);
 await modal.getByAltText('Second offer poster').waitFor({timeout:7000});
 console.log('PASS: homepage opens the poster and changes to the next after the configured interval');
 await modal.getByRole('button',{name:'Pause',exact:true}).click();
 await modal.getByRole('button',{name:'Previous poster',exact:true}).click();await modal.getByAltText('First offer poster').waitFor();
 await page.keyboard.press('ArrowRight');await modal.getByAltText('Second offer poster').waitFor();
 await page.keyboard.press('Escape');await modal.waitFor({state:'hidden'});
 assert.notEqual(await page.evaluate(()=>document.body.style.overflow),'hidden');
 await page.reload();await page.waitForTimeout(500);assert.equal(await page.getByRole('dialog').count(),0);
 console.log('PASS: manual controls, Escape, scroll restoration and once-per-tab dismissal');
 published={revision:2,config:{...config,frequency:'visit'}};
 await page.setViewportSize({width:390,height:844});await page.reload();await modal.waitFor();
 const box=await modal.boundingBox();assert.ok(box.width<=390);assert.ok(box.height<=844);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 await modal.getByRole('button',{name:'Close promotional offers',exact:true}).click();
 console.log('PASS: new published version appears and mobile dialog fits without horizontal scrolling');
 published={revision:3,config:{...config,frequency:'visit',posters:[{...config.posters[0],endsAt:new Date(Date.now()+3000).toISOString()}]}};
 await page.reload();await modal.waitFor();await modal.waitFor({state:'hidden',timeout:6500});
 console.log('PASS: an open offer closes automatically at its expiry time');

 const admin=await browser.newPage({viewport:{width:1440,height:1000}});admin.on('pageerror',e=>errors.push(e.message));
 let state={revision:0,publishedRevision:null,publishedAt:null,draft:defaultPromotions(),published:null};
 await admin.route('**/api/**',async route=>{
  const request=route.request(),path=new URL(request.url()).pathname;
  const json=data=>route.fulfill({json:{success:true,data}});
  if(path==='/api/portal/auth/session')return json({role:'teacher',userId:'55555555-5555-4555-8555-555555555555'});
  if(path==='/api/v1/teacher/website/promotions'){
   if(request.method()==='POST'){const body=request.postDataJSON();assert.equal(body.expectedRevision,state.revision);if(body.action==='save')state={...state,revision:state.revision+1,draft:body.config};else state={...state,publishedRevision:state.revision,published:state.draft,publishedAt:new Date().toISOString()};}
   return json(state);
  }
  if(path==='/api/v1/teacher/website/media')return json({items:[{id:image,alt:'Test poster',status:'ready',sizeBytes:100,contentType:'image/png'}]});
  if(path.startsWith('/api/v1/teacher/website/media/')&&path.endsWith('/preview'))return route.fulfill({contentType:'image/png',body:imageBytes});
  if(path==='/api/v1/teacher/website/media/upload')return json({id:request.headers()['x-media-id']});
  return route.fulfill({status:503,json:{success:false,error:{code:'SERVICE_UNAVAILABLE'}}});
 });
 await admin.goto(base+'/portal');await admin.getByRole('button',{name:'Website Admin',exact:true}).click();
 await admin.getByRole('button',{name:'Promotional offers',exact:true}).last().click();
 await admin.getByRole('heading',{name:'Opening offer posters',exact:true}).waitFor();
 await admin.getByRole('button',{name:'Add poster',exact:true}).click();
 await admin.getByLabel('Offer title',{exact:true}).fill('New student admission offer');
 await admin.locator('input[type=file]').setInputFiles({name:'poster.png',mimeType:'image/png',buffer:imageBytes});
 await admin.getByLabel('Start showing from (optional)',{exact:true}).fill('2026-12-01T09:00');
 await admin.getByLabel('Stop showing after (optional)',{exact:true}).fill('2026-12-31T21:00');
 await admin.getByLabel('Show promotional offers on the homepage',{exact:true}).check();
 await admin.getByRole('button',{name:'Preview posters',exact:true}).click();
 const preview=admin.getByRole('dialog',{name:'Promotional poster preview',exact:true});await preview.waitFor();
 await preview.getByAltText('New student admission offer').waitFor();await admin.keyboard.press('Escape');
 await admin.getByRole('button',{name:'Save draft',exact:true}).first().click();
 await admin.getByRole('status').filter({hasText:'Draft saved'}).waitFor();
 assert.equal(state.draft.posters[0].startsAt,'2026-12-01T03:00:00.000Z');
 assert.equal(state.draft.posters[0].endsAt,'2026-12-31T15:00:00.000Z');assert.equal(state.published,null);
 await admin.getByRole('button',{name:'Publish offers',exact:true}).click();await admin.getByRole('status').filter({hasText:'Offers published'}).waitFor();
 assert.equal(state.publishedRevision,1);
 console.log('PASS: admin navigation, upload, Bangladesh schedules, private preview, save and publish');
 assert.deepEqual(errors,[]);
}finally{await browser.close();}
