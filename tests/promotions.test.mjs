import test from 'node:test';
import assert from 'node:assert/strict';
import {defaultPromotions,validatePromotions,activePosters,fromDhakaInput,toDhakaInput,safePromotionLink,posterSchedule} from '../src/client/promotions.mjs';
import {createPromotionsRoute} from '../src/server/http/promotions.mjs';
const id='11111111-1111-4111-8111-111111111111',image='22222222-2222-4222-8222-222222222222';
const poster=()=>({id,imageId:image,title:'Admission offer',alt:'Admission offer poster',link:'/site/courses',buttonLabel:'View offer',startsAt:null,endsAt:null,enabled:true});
const config=()=>({...defaultPromotions(),enabled:true,posters:[poster()]});
test('promotion config accepts an empty disabled workspace and a complete scheduled poster',()=>{
 assert.deepEqual(validatePromotions(defaultPromotions()),defaultPromotions());
 assert.equal(validatePromotions(config()).posters[0].imageId,image);
 assert.throws(()=>validatePromotions({...config(),posters:[]}));
 assert.equal(validatePromotions({...config(),posters:[]},{allowEmpty:true}).posters.length,0);
 for(const patch of [{slideSeconds:0},{slideSeconds:2},{transitionMs:2100},{delaySeconds:31},{frequency:'forever'},{privateKey:'no'},{posters:[poster(),poster()]},{posters:[{...poster(),imageId:'https://evil.test/a.png'}]},{posters:[{...poster(),endsAt:'yesterday'}]}])assert.throws(()=>validatePromotions({...config(),...patch}));
});
test('poster scheduling has inclusive starts and exclusive ends; hidden and expired posters stay out',()=>{
 const c=config(),now=Date.parse('2026-11-06T12:00:00Z');c.posters[0].startsAt='2026-11-06T12:00:00Z';c.posters[0].endsAt='2026-11-07T12:00:00Z';
 assert.equal(activePosters(c,now-1).length,0);assert.equal(activePosters(c,now).length,1);assert.equal(activePosters(c,now+86400000).length,0);
 assert.equal(posterSchedule(c.posters[0],now-1),'Scheduled');assert.equal(posterSchedule(c.posters[0],now+86400000),'Expired');
 assert.throws(()=>validatePromotions({...c,posters:[{...c.posters[0],endsAt:c.posters[0].startsAt}]}));
 assert.equal(activePosters({...c,enabled:false},now).length,0);assert.equal(activePosters({...c,posters:[{...c.posters[0],enabled:false}]},now).length,0);
});
test('Bangladesh datetime fields convert independently of the browser timezone',()=>{
 assert.equal(fromDhakaInput('2026-11-06T18:30'),'2026-11-06T12:30:00.000Z');
 assert.equal(toDhakaInput('2026-11-06T20:00:00.000Z'),'2026-11-07T02:00');
 assert.equal(fromDhakaInput(''),null);
});
test('offer links cannot execute script or use protocol-relative or credentialed URLs',()=>{
 for(const value of ['','/','/site/courses?offer=1','https://example.com/apply'])assert.equal(safePromotionLink(value),true);
 for(const value of ['javascript:alert(1)','//evil.test','/\\evil.test','https://user:pass@evil.test','data:text/html,bad','https://example.com/\n'])assert.equal(safePromotionLink(value),false);
});
const request=(body,headers={})=>new Request('http://localhost/api/v1/teacher/website/promotions',{method:body?'POST':'GET',headers:{Authorization:'Bearer abc.def.ghi','Content-Type':'application/json','Idempotency-Key':id,...headers},...(body?{body:JSON.stringify(body)}:{})});
const state=()=>({revision:1,publishedRevision:null,publishedAt:null,draft:config(),published:null});
test('only active teachers can read or change offer drafts',async()=>{
 for(const actor of [{verified:true,role:'student',accountStatus:'active'},{verified:true,role:'teacher',accountStatus:'disabled'}]){
  let called=false;const route=createPromotionsRoute({verify:async()=>actor,call:async()=>{called=true;},mutationsEnabled:()=>true});assert.equal((await route(request())).status,403);assert.equal(called,false);
 }
});
test('saving forwards validated config, revision and idempotency key; publication accepts no client snapshot',async()=>{
 const calls=[],route=createPromotionsRoute({verify:async()=>({verified:true,role:'teacher',accountStatus:'active'}),call:async(...args)=>{calls.push(args);return state();},mutationsEnabled:()=>true});
 assert.equal((await route(request({action:'save',config:config(),expectedRevision:0}))).status,200);
 assert.equal(calls[0][0],'coaching_promotions_write');assert.equal(calls[0][2].p_operation_id,id);
 assert.equal((await route(request({action:'publish',config:config(),expectedRevision:1}))).status,400);
 assert.equal((await route(request({action:'publish',config:null,expectedRevision:1}))).status,200);
 const blocked=createPromotionsRoute({verify:async()=>({verified:true,role:'teacher',accountStatus:'active'}),call:async()=>{throw Error('must not call');},mutationsEnabled:()=>false});assert.equal((await blocked(request({action:'save',config:config(),expectedRevision:0}))).status,503);
});
