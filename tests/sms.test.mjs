import test from 'node:test';
import assert from 'node:assert/strict';
import {bdMobile,smsParts,sendSms,smsConfig,smsText,redact,sendEmail} from '../src/server/sms/sms.mjs';
import {alertText} from '../src/shared/alert-text.mjs';

test('Bangladesh mobile numbers normalize to 8801XXXXXXXXX (Bangla digits too)',()=>{
 assert.equal(bdMobile('01711-000111'),'8801711000111');assert.equal(bdMobile('+8801911222333'),'8801911222333');assert.equal(bdMobile('০১৮১১০০০১১১'),'8801811000111');
 assert.equal(bdMobile('0121234567'),'');assert.equal(bdMobile(''),'');
});
test('login and guardian texts stay within one GSM SMS and never log the password',()=>{
 const login=smsText.login({number:'1000000014',password:'Ahmed1000000014',origin:'https://educentre-iota.vercel.app'});
 assert.equal(smsParts(login),1,login.length+' chars');assert.ok(!redact(login,'Ahmed1000000014').includes('Ahmed1000000014'));
 assert.equal(smsParts('বাংলা'.repeat(20)),2,'Bangla is UCS-2 (70 per part)');
});
test('gateway is off until configured; BulkSMSBD accepted response is "sent"',async()=>{
 assert.deepEqual(smsConfig({}),{provider:'none',ready:false});
 assert.equal((await sendSms('01711000111','x',{env:{}})).error,'SMS_NOT_CONFIGURED');
 assert.equal((await sendSms('123','x',{env:{SMS_PROVIDER:'log'}})).error,'INVALID_NUMBER');
 let seen;const env={SMS_PROVIDER:'bulksmsbd',SMS_API_KEY:'k',SMS_SENDER_ID:'880123'};
 const ok=await sendSms('01711000111','hello',{env,fetchImpl:async(url,init)=>{seen={url,body:String(init.body),redirect:init.redirect};return Response.json({response_code:202,success_message:'SMS Submitted Successfully'});}});
 assert.equal(ok.status,'sent');assert.match(seen.body,/number=8801711000111/);assert.equal(seen.redirect,'error');
 const bad=await sendSms('01711000111','hello',{env,fetchImpl:async()=>Response.json({response_code:1007,error_message:'Balance Insufficient'})});
 assert.deepEqual([bad.status,bad.error],['failed','PROVIDER_1007']);
 assert.equal((await sendEmail('a@b.co','s','t',{env:{}})).status,'skipped');
});
test('alert texts read naturally in English and Bangla',()=>{
 assert.equal(alertText({kind:'absence',count:3}).title,'Absent 3 classes in a row');
 assert.match(alertText({kind:'overdue_fees',overdueMinor:'150000'}).title,/৳1,500/);
 assert.equal(alertText({kind:'low_result',count:2,belowPercent:40}).tone,'warn');
});

test('payment SMS: one Bangla SMS (70 characters at most) with the ID, the month(s) and the amount',async()=>{
 const {paymentSmsText,feeMonths,takaText}=await import('../src/server/sms/sms.mjs');
 assert.equal(paymentSmsText({number:'28001',periods:['2026-12'],amountMinor:'100000'}),'Basic Math: ID 28001, ডিসেম্বর ফি ৳1000 জমা হয়েছে। ধন্যবাদ');
 assert.equal(paymentSmsText({number:'28001',periods:['2026-11','2026-12'],amountMinor:'200000'}),'Basic Math: ID 28001, নভেম্বর ও ডিসেম্বর ফি ৳2000 জমা হয়েছে। ধন্যবাদ');
 assert.equal(feeMonths(['2026-12','2026-10','2026-11']),'৩ মাসের');assert.equal(feeMonths([]),'');
 assert.equal(takaText('150050'),'1500.50');assert.equal(takaText(100000),'1000');
 for(const periods of [['2026-12'],['2026-11','2026-12'],['2026-01','2026-02','2026-03','2026-04']])
  for(const number of ['28001','2026000123','']){const t=paymentSmsText({number,periods,amountMinor:'12345678'});assert.ok(t.length<=70,t);assert.equal(smsParts(t),1,t);}
 assert.equal(paymentSmsText({number:'',periods:['2026-12'],amountMinor:'100000'}),'Basic Math: ডিসেম্বর ফি ৳1000 জমা হয়েছে। ধন্যবাদ');
});

test('SendMySMS: off without user and key; "OK" reply is sent; the key stays out of the address',async()=>{
 assert.deepEqual(smsConfig({SMS_PROVIDER:'sendmysms',SMS_API_KEY:'k'}),{provider:'sendmysms',ready:false});
 assert.deepEqual(smsConfig({SMS_PROVIDER:'SendMySMS',SMS_API_USER:'u',SMS_API_KEY:'k'}),{provider:'sendmysms',ready:true});
 const env={SMS_PROVIDER:'sendmysms',SMS_API_USER:'basicmath',SMS_API_KEY:'secret-key'};let seen;
 const ok=await sendSms('01711000111','বেতন জমা হয়েছে',{env,fetchImpl:async(url,init)=>{seen={url,method:init.method,body:new URLSearchParams(String(init.body)),redirect:init.redirect};return Response.json({status:'OK',response:'Message sent. ID 991'});}});
 assert.deepEqual([ok.status,ok.ref,ok.provider],['sent','Message sent. ID 991','sendmysms']);
 assert.equal(seen.url,'https://sendmysms.net/api.php');assert.equal(seen.method,'POST');assert.equal(seen.redirect,'error');
 assert.ok(!String(seen.url).includes('secret-key'));
 assert.deepEqual([seen.body.get('user'),seen.body.get('key'),seen.body.get('to'),seen.body.get('msg')],['basicmath','secret-key','01711000111','বেতন জমা হয়েছে']);
 const bad=await sendSms('01711000111','x',{env,fetchImpl:async()=>Response.json({status:'ERROR',response:'Something new'})});
 assert.deepEqual([bad.status,bad.error],['failed','PROVIDER_ERROR']);
 for(const [response,code] of [['Wrong username or API-Key','PROVIDER_AUTH'],['Incorrect phone number','PROVIDER_BAD_NUMBER'],['Message can not be blank','PROVIDER_EMPTY'],['You do not have enough SMS credit','PROVIDER_NO_CREDIT']])
  assert.equal((await sendSms('+8801911222333','x',{env,fetchImpl:async()=>Response.json({status:'ERROR',response})})).error,code,response);
 let to;await sendSms('+8801911222333','x',{env,fetchImpl:async(u,init)=>{to=new URLSearchParams(String(init.body)).get('to');return Response.json({status:'OK',response:'The SMS has been sent successfully.'});}});
 assert.equal(to,'01911222333');
 const html=await sendSms('01711000111','x',{env,fetchImpl:async()=>new Response('<html>oops</html>',{status:200})});
 assert.deepEqual([html.status,html.error],['failed','PROVIDER_BAD_REPLY']);
 const down=await sendSms('01711000111','x',{env,fetchImpl:async()=>{throw new Error('net');}});
 assert.deepEqual([down.status,down.error],['failed','PROVIDER_UNREACHABLE']);
 assert.ok(!JSON.stringify([ok,bad,html,down]).includes('secret-key'));
});
