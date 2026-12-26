import test from 'node:test';
import assert from 'node:assert/strict';
import {sendWhatsApp,whatsappConfig,whatsappParam} from '../src/server/sms/whatsapp.mjs';

const env={WHATSAPP_TOKEN:'EAAG'+'x'.repeat(40),WHATSAPP_PHONE_NUMBER_ID:'123456789012345'};
test('WhatsApp is off until the token and phone number ID are set',()=>{
 assert.equal(whatsappConfig({}).ready,false);
 assert.equal(whatsappConfig({...env,WHATSAPP_PHONE_NUMBER_ID:'+8801711'}).ready,false,'the phone number itself is not the ID');
 assert.deepEqual(whatsappConfig(env),{provider:'whatsapp',ready:true,template:'basic_math_notice',lang:'en'});
});
test('template variable follows the Meta rules (no new lines, tabs or long space runs) and drops the SMS prefix',()=>{
 assert.equal(whatsappParam('Basic Math: Rahim - Absent 3 classes.\nPlease\tcontact     the office.'),'Rahim - Absent 3 classes. Please contact the office.');
});
test('sends the approved template to the Bangladesh number and reports Meta errors without the key',async()=>{
 let call;const ok=async(url,init)=>{call={url,init};return Response.json({messages:[{id:'wamid.ABC'}]});};
 const r=await sendWhatsApp('01711-000000','Basic Math: Rahim - fee overdue. Please contact the office.',{env,fetchImpl:ok});
 assert.deepEqual(r,{status:'sent',ref:'wamid.ABC',error:'',provider:'whatsapp'});
 assert.equal(call.url,'https://graph.facebook.com/v23.0/123456789012345/messages');
 const body=JSON.parse(call.init.body);assert.equal(body.to,'8801711000000');assert.equal(body.template.name,'basic_math_notice');
 assert.equal(body.template.components[0].parameters[0].text,'Rahim - fee overdue. Please contact the office.');
 const bad=await sendWhatsApp('01711000000','hi',{env,fetchImpl:async()=>Response.json({error:{code:132001,message:'Template name does not exist '+env.WHATSAPP_TOKEN}},{status:404})});
 assert.deepEqual(bad,{status:'failed',ref:'',error:'WA_132001',provider:'whatsapp'});
 assert.equal((await sendWhatsApp('01711000000','hi',{env:{}})).status,'skipped');
 assert.equal((await sendWhatsApp('12345','hi',{env,fetchImpl:ok})).error,'INVALID_NUMBER');
 assert.equal((await sendWhatsApp('01711000000','hi',{env,fetchImpl:async()=>{throw Error('down');}})).error,'WA_UNREACHABLE');
});

test('waland: plain text from the centre\'s own number; clear reasons; the key never leaks',async()=>{
 const {walandConfig}=await import('../src/server/sms/whatsapp.mjs');
 const env={WHATSAPP_PROVIDER:'waland',WALAND_API_KEY:'waland_secret_key_123',WALAND_SESSION_ID:'665a1b2c3d4e5f6789012346'};
 assert.deepEqual(whatsappConfig(env),{provider:'waland',ready:true,template:'',lang:''});
 assert.equal(whatsappConfig({...env,WALAND_SESSION_ID:''}).ready,false);
 assert.equal(walandConfig({...env,WHATSAPP_PROVIDER:''}).ready,false,'Meta stays the default');
 let seen;
 const ok=await sendWhatsApp('01712-345678','প্রিয় অভিভাবক,\n\nশুক্রবার পরীক্ষা।\n\nBasic Math',{env,fetchImpl:async(url,init)=>{seen={url,init};
  return Response.json({id:'665a',status:'sent',messageId:'3EB0C767D26A8F4A5C9A',error:null});}});
 assert.deepEqual([ok.status,ok.ref,ok.provider],['sent','3EB0C767D26A8F4A5C9A','waland']);
 assert.equal(seen.url,'https://api.waland.dev/v1/sessions/665a1b2c3d4e5f6789012346/send');
 assert.equal(seen.init.headers.Authorization,'Bearer waland_secret_key_123');assert.equal(seen.init.redirect,'error');
 assert.deepEqual(JSON.parse(seen.init.body),{chatId:'8801712345678@s.whatsapp.net',text:'প্রিয় অভিভাবক,\n\nশুক্রবার পরীক্ষা।\n\nBasic Math'});
 const fail=async(status,body={error:'x'})=>(await sendWhatsApp('01712345678','hi',{env,fetchImpl:async()=>Response.json(body,{status})})).error;
 assert.equal(await fail(400),'WA_NOT_ON_WHATSAPP');assert.equal(await fail(401),'WA_BAD_KEY');assert.equal(await fail(404),'WA_NO_SESSION');
 assert.equal(await fail(500),'WA_500');assert.equal(await fail(200,{status:'failed'}),'WA_NOT_SENT');
 const down=await sendWhatsApp('01712345678','hi',{env,fetchImpl:async()=>{throw Error('down');}});
 assert.equal(down.error,'WA_UNREACHABLE');assert.ok(!JSON.stringify([ok,down]).includes('secret'));
 assert.equal((await sendWhatsApp('01712345678','  ',{env,fetchImpl:async()=>Response.json({status:'sent'})})).error,'EMPTY_MESSAGE');
});
