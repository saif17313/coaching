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
