import 'server-only';
import {safeSupabaseAuthConfig} from '../browser-session.mjs';
import {authAdminHeaders} from '../auth-admin-headers.mjs';
import {paymentSmsText,sendSms,smsConfig} from './sms.mjs';
import {sendWhatsApp,whatsappConfig,WA_GAP_MS} from './whatsapp.mjs';

/**
 * Payment SMS (owner, 2026-12-24): sends the SMS that the database queued for new fee payments (payment_sms).
 * Runs right after a payment (the office's collection, a verified payment report, an online payment) and in the
 * daily job. With no SMS key on the server it does nothing at all: the payment SMS stays waiting and, after 2 days,
 * is never sent. Uses the service role; never logs a key or a number.
 * With waland WhatsApp set up (owner, 2026-12-26), the message goes by WhatsApp first; when WhatsApp cannot take it
 * (the number is not on WhatsApp, the phone is not linked, …) it goes by SMS instead, when SMS is set up.
 */
const sleep=(ms:number)=>new Promise(r=>setTimeout(r,ms));
type Item={id:string;to:string;studentNumber:string;periods:string[];amountMinor:string};
async function serviceRpc<T>(name:string,args:Record<string,unknown>):Promise<T>{
 const {root}=safeSupabaseAuthConfig(process.env);const headers=authAdminHeaders(process.env.SUPABASE_AUTH_ADMIN_KEY);
 if(!headers)throw Error('AUTH_ADMIN_NOT_CONFIGURED');
 const r=await fetch(new URL('/rest/v1/rpc/'+name,root),{method:'POST',headers,body:JSON.stringify(args),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(10000)});
 const b=await r.json().catch(()=>null);if(!r.ok)throw Error('RPC_FAILED');return b as T;
}

export async function dispatchPaymentSms(env:Record<string,string|undefined>=process.env):Promise<{sent:number;failed:number;skipped?:string}>{
 const smsOn=smsConfig(env).ready,wa=whatsappConfig(env),waOn=wa.provider==='waland'&&wa.ready;
 if(!smsOn&&!waOn)return {sent:0,failed:0,skipped:'SMS_NOT_CONFIGURED'};
 let sent=0,failed=0,waTries=0;
 // Up to 3 rounds of 20, enough for any day's payments; the daily job picks up anything left. With WhatsApp's gap
 // between messages, one round of 6 (under half a minute); the rest go on the next payment or in the daily job.
 const rounds=waOn?1:3,size=waOn?6:20;
 for(let round=0;round<rounds;round++){
  const claim=await serviceRpc<{items:Item[]}>('coaching_payment_sms_claim',{p_limit:size}).catch(()=>null);
  const items=Array.isArray(claim?.items)?claim.items:[];if(!items.length)break;
  const results=[];
  for(const item of items){
   const body=paymentSmsText({number:item.studentNumber,periods:item.periods,amountMinor:item.amountMinor});
   let r:{status:string;provider:string;ref:string;error:string}={status:'skipped',provider:'',ref:'',error:'SMS_NOT_CONFIGURED'};
   if(waOn){if(waTries++>0)await sleep(WA_GAP_MS);r=await sendWhatsApp(item.to,body,{env});}
   if(r.status!=='sent'&&smsOn)r=await sendSms(item.to,body,{env});
   if(r.status==='sent')sent++;else failed++;
   results.push({id:item.id,status:r.status,provider:r.provider,ref:r.ref,error:r.error,body});
  }
  await serviceRpc('coaching_payment_sms_record',{p_results:results}).catch(()=>null);
  if(items.length<size)break;
 }
 return {sent,failed};
}

/** For after(): never throws, never holds up the response that recorded the payment. */
export const dispatchPaymentSmsQuietly=()=>dispatchPaymentSms().then(()=>undefined,()=>undefined);
