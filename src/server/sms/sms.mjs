// SMS + email delivery for the owner's flows (login details, guardian link, alerts). Provider keys come from env only.
//   SMS_PROVIDER=bulksmsbd  SMS_API_KEY=…  SMS_SENDER_ID=… (approved sender id / number from the provider)
//   SMS_PROVIDER=log        (development: nothing is sent, the attempt is logged as "skipped")
//   EMAIL: RESEND_API_KEY=…  MAIL_FROM="Basic Math <no-reply@your-domain>"  (optional)
// Nothing here ever logs or returns a key.

/** Bangladesh mobile → 8801XXXXXXXXX, or '' if it is not a valid BD mobile. Bangla digits are accepted. */
export function bdMobile(raw){
 const d=String(raw??'').replace(/[০-৯]/g,c=>String('০১২৩৪৫৬৭৮৯'.indexOf(c))).replace(/\D/g,'');
 if(/^01[3-9]\d{8}$/.test(d))return '88'+d;if(/^8801[3-9]\d{8}$/.test(d))return d;if(/^1[3-9]\d{8}$/.test(d))return '880'+d;return '';
}
/** GSM-7 text costs 1 SMS per 160 chars (153 when split); Bangla (UCS-2) 70 (67). */
export function smsParts(text){const unicode=/[^\x00-\x7F]/.test(text);const n=[...text].length;const one=unicode?70:160,multi=unicode?67:153;return n<=one?1:Math.ceil(n/multi);}
export function smsConfig(env){
 const provider=String(env.SMS_PROVIDER||'').trim().toLowerCase();
 if(provider==='log')return {provider:'log',ready:true};
 if(provider==='bulksmsbd'&&env.SMS_API_KEY&&env.SMS_SENDER_ID)return {provider,ready:true};
 return {provider:provider||'none',ready:false};
}
/** @returns {Promise<{status:'sent'|'failed'|'skipped',ref:string,error:string,provider:string}>} */
export async function sendSms(to,text,{env=process.env,fetchImpl=fetch}={}){
 const cfg=smsConfig(env);const number=bdMobile(to);
 if(!number)return {status:'failed',ref:'',error:'INVALID_NUMBER',provider:cfg.provider};
 if(!cfg.ready)return {status:'skipped',ref:'',error:'SMS_NOT_CONFIGURED',provider:cfg.provider};
 if(cfg.provider==='log')return {status:'skipped',ref:'',error:'LOG_ONLY',provider:'log'};
 try{
  // BulkSMSBD HTTP API (https://bulksmsbd.net): response_code 202 = accepted.
  const body=new URLSearchParams({api_key:env.SMS_API_KEY,type:/[^\x00-\x7F]/.test(text)?'unicode':'text',number,senderid:env.SMS_SENDER_ID,message:text});
  const r=await fetchImpl('https://bulksmsbd.net/api/smsapi',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body,cache:'no-store',redirect:'error',signal:AbortSignal.timeout(12000)});
  const j=await r.json().catch(()=>null);
  if(r.ok&&Number(j?.response_code)===202)return {status:'sent',ref:String(j?.message_id??j?.success_message??'').slice(0,200),error:'',provider:cfg.provider};
  return {status:'failed',ref:'',error:('PROVIDER_'+(j?.response_code??r.status)).slice(0,60),provider:cfg.provider};
 }catch{return {status:'failed',ref:'',error:'PROVIDER_UNREACHABLE',provider:cfg.provider};}
}
export function emailConfig(env){return {ready:Boolean(env.RESEND_API_KEY&&env.MAIL_FROM)};}
export async function sendEmail(to,subject,text,{env=process.env,fetchImpl=fetch}={}){
 if(!emailConfig(env).ready)return {status:'skipped',error:'EMAIL_NOT_CONFIGURED'};
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(to)))return {status:'failed',error:'INVALID_EMAIL'};
 try{const r=await fetchImpl('https://api.resend.com/emails',{method:'POST',headers:{Authorization:`Bearer ${env.RESEND_API_KEY}`,'Content-Type':'application/json'},body:JSON.stringify({from:env.MAIL_FROM,to:[to],subject,text}),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(12000)});
  return r.ok?{status:'sent',error:''}:{status:'failed',error:'EMAIL_'+r.status};}catch{return {status:'failed',error:'EMAIL_UNREACHABLE'};}
}
/** Message texts (English: one SMS part each; Bangla would cost 2–3 parts). */
export const smsText={
 login:({number,password,origin})=>`Basic Math: Welcome! Portal login ID: ${number}${password?`, password: ${password}`:''}. ${origin}/portal Change the password after first login.`,
 guardian:({name,origin,token})=>`Basic Math: ${name}'s progress (attendance, results, fees, alerts): ${origin}/share/student/${token}`,
 alert:({name,title})=>`Basic Math: ${name} - ${title}. Please contact the office.`,
};
/** Mask a password inside a body before it is logged. */
export const redact=(body,secret)=>secret?String(body).split(secret).join('••••'):String(body);
