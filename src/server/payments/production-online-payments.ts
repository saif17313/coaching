import 'server-only';
import {safeSupabaseAuthConfig,allowedBrowserMutation} from '../browser-session.mjs';
import {authAdminHeaders} from '../auth-admin-headers.mjs';
import {verifyActiveActor} from '../http/production-read-adapter';
import {after} from 'next/server';
import {sslConfig,sslInit,sslValidate} from './sslcommerz.mjs';
import {dispatchPaymentSmsQuietly} from '../sms/payment-sms';

const json=(status:number,body:unknown)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
const deny=(status:number,code:string)=>json(status,{success:false,error:{code}});
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const origin=(request:Request)=>(process.env.PUBLIC_SITE_ORIGIN||process.env.COACHING_PORTAL_ORIGIN||new URL(request.url).origin).replace(/\/$/,'');
async function rpc<T>(name:string,args:Record<string,unknown>,token?:string):Promise<T>{
 const {root,key}=safeSupabaseAuthConfig(process.env);const headers=token?{apikey:key,Authorization:'Bearer '+token,'Content-Type':'application/json'}:authAdminHeaders(process.env.SUPABASE_AUTH_ADMIN_KEY);
 if(!headers)throw Error('AUTH_ADMIN_NOT_CONFIGURED');
 const r=await fetch(new URL('/rest/v1/rpc/'+name,root),{method:'POST',headers,body:JSON.stringify(args),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(10000)});
 const b=await r.json().catch(()=>null);if(!r.ok)throw Error(typeof b?.message==='string'&&/^[A-Z_]+$/.test(b.message)?b.message:'RPC_FAILED');return b as T;
}
async function student(request:Request){
 const token=/^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/.exec(request.headers.get('authorization')??'')?.[1];
 if(!token)throw Object.assign(Error('UNAUTHORIZED'),{status:401});const a=await verifyActiveActor(token);if(a.role!=='student')throw Object.assign(Error('STUDENT_ONLY'),{status:403});return token;
}
/** Student: payable dues (GET) and start an online payment (POST {dueId, amountMinor}). */
export async function studentOnlinePayRoute(request:Request){
 let token:string;try{token=await student(request);}catch(e){return deny((e as {status?:number}).status??401,(e as Error).message);}
 if(request.method==='GET'){try{const d=await rpc<Record<string,unknown>>('coaching_my_payable_dues',{},token);return json(200,{success:true,data:{...d,enabled:sslConfig(process.env).ready}});}catch{return deny(503,'PAYMENTS_UNAVAILABLE');}}
 if(!allowedBrowserMutation({method:request.method,origin:request.headers.get('origin'),url:request.url,marker:request.headers.get('x-musa-ui'),fetchSite:request.headers.get('sec-fetch-site')}))return deny(403,'CSRF_CHECK_FAILED');
 if(!sslConfig(process.env).ready)return deny(503,'GATEWAY_NOT_CONFIGURED');
 const b=await request.json().catch(()=>null) as {dueId?:string;amountMinor?:number}|null;
 if(!b||!UUID.test(String(b.dueId))||!Number.isSafeInteger(b.amountMinor))return deny(400,'INVALID_INPUT');
 try{
  const s=await rpc<{tranId:string;amountMinor:string;name:string;phone:string;email:string;address:string;product:string}>('coaching_online_payment_start',{p_due_id:b.dueId,p_amount_minor:b.amountMinor},token);
  const r=await sslInit({...s,origin:origin(request)});
  if('error' in r){await rpc('coaching_online_payment_complete',{p_tran_id:s.tranId,p_valid:false,p_amount_minor:null,p_val_id:'',p_bank_tran_id:'',p_card_type:''}).catch(()=>null);return deny(502,r.error);}
  return json(200,{success:true,data:{url:r.url,tranId:s.tranId}});
 }catch(e){const m=(e as Error).message;const known=['DUE_NOT_FOUND','PAYMENT_EXCEEDS_BALANCE','TOO_MANY_ATTEMPTS','BATCH_UNAVAILABLE','FORBIDDEN'];return deny(known.includes(m)?409:503,known.includes(m)?m:'PAYMENTS_UNAVAILABLE');}
}
async function settle(valId:unknown){const v=await sslValidate(valId);if(!v)return null;
 const r=await rpc<{status:string}>('coaching_online_payment_complete',{p_tran_id:v.tranId,p_valid:v.valid,p_amount_minor:v.amountMinor,p_val_id:v.valId,p_bank_tran_id:v.bankTranId,p_card_type:v.cardType}).catch(()=>null);
 // A paid online payment: the guardian's payment SMS goes after the answer.
 if(r?.status==='paid')after(dispatchPaymentSmsQuietly);
 return r;}
async function form(request:Request){if(request.method!=='POST')return new URLSearchParams(new URL(request.url).search);const t=await request.text().catch(()=>'');return new URLSearchParams(t.length<20000?t:'');}
/** SSLCommerz IPN (server to server). Always re-validates; responds 200 so the gateway does not retry forever. */
export async function sslIpnRoute(request:Request){const f=await form(request);const r=await settle(f.get('val_id'));return new Response(r?.status??'ignored',{status:200,headers:{'Cache-Control':'no-store'}});}
/** Browser return from the gateway page: settle (same validation) and go back to the portal. */
export async function sslReturnRoute(request:Request){
 const f=await form(request);const result=new URL(request.url).searchParams.get('result');let state='failed';
 if(result==='success'){const r=await settle(f.get('val_id'));state=r?.status==='paid'?'paid':r?.status==='review'?'review':'pending';}
 else if(result==='cancel')state='cancelled';
 else {const tran=f.get('tran_id');if(tran&&/^BM[0-9A-Z]{10,30}$/.test(tran))await rpc('coaching_online_payment_complete',{p_tran_id:tran,p_valid:false,p_amount_minor:null,p_val_id:'',p_bank_tran_id:'',p_card_type:''}).catch(()=>null);}
 return Response.redirect(`${origin(request)}/portal?payment=${state}`,303);
}
