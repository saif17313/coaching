import test from 'node:test';
import assert from 'node:assert/strict';
import {sslConfig,sslInit,sslValidate} from '../src/server/payments/sslcommerz.mjs';
const env={SSLCZ_STORE_ID:'teststore',SSLCZ_STORE_PASSWORD:'pw',SSLCZ_SANDBOX:'true'};
const args={tranId:'BM261210120000ABCDEF12',amountMinor:150000,name:'Tanvir',phone:'01711000111',email:'',address:'',product:'Tuition',origin:'https://site.test'};
test('gateway is off until store credentials exist; sandbox by default',()=>{
 assert.equal(sslConfig({}).ready,false);assert.equal(sslConfig(env).sandbox,true);assert.match(sslConfig({...env,SSLCZ_SANDBOX:'false'}).init,/securepay\.sslcommerz\.com/);
});
test('init posts the exact amount and our callback URLs; only an sslcommerz.com page is accepted',async()=>{
 let sent;const ok=await sslInit(args,{env,fetchImpl:async(u,i)=>{sent=new URLSearchParams(String(i.body));return Response.json({status:'SUCCESS',GatewayPageURL:'https://sandbox.sslcommerz.com/EasyCheckOut/abc'});}});
 assert.equal(ok.url,'https://sandbox.sslcommerz.com/EasyCheckOut/abc');assert.equal(sent.get('total_amount'),'1500.00');assert.equal(sent.get('ipn_url'),'https://site.test/api/payments/sslcommerz/ipn');
 const evil=await sslInit(args,{env,fetchImpl:async()=>Response.json({status:'SUCCESS',GatewayPageURL:'https://evil.example/pay'})});assert.equal(evil.error,'GATEWAY_REJECTED');
 assert.equal((await sslInit(args,{env:{}})).error,'GATEWAY_NOT_CONFIGURED');
});
test('validation trusts only VALID/VALIDATED BDT responses and converts to paisa',async()=>{
 const v=await sslValidate('VAL123',{env,fetchImpl:async()=>Response.json({status:'VALID',tran_id:args.tranId,currency_type:'BDT',currency:'BDT',currency_amount:'1500.00',bank_tran_id:'BT1',card_type:'BKASH-BKash'})});
 assert.deepEqual([v.valid,v.amountMinor,v.cardType],[true,150000,'BKASH-BKash']);
 const bad=await sslValidate('VAL123',{env,fetchImpl:async()=>Response.json({status:'INVALID_TRANSACTION',tran_id:args.tranId,currency_type:'BDT',currency:'BDT',currency_amount:'1500.00'})});assert.equal(bad.valid,false);
 assert.equal(await sslValidate('../x',{env}),null);assert.equal(await sslValidate('VAL1',{env,fetchImpl:async()=>Response.json({tran_id:'nope'})}),null);
});
