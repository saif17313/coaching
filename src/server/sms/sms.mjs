// SMS + email delivery for the owner's flows (login details, guardian link, alerts). Provider keys come from env only.
//   SMS_PROVIDER=sendmysms  SMS_API_USER=… (SendMySMS username)  SMS_API_KEY=… (SendMySMS API key); non-masking, no sender id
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
 if(provider==='sendmysms'&&env.SMS_API_USER&&env.SMS_API_KEY)return {provider,ready:true};
 return {provider:provider||'none',ready:false};
}
/** @returns {Promise<{status:'sent'|'failed'|'skipped',ref:string,error:string,provider:string}>} */
export async function sendSms(to,text,{env=process.env,fetchImpl=fetch}={}){
 const cfg=smsConfig(env);const number=bdMobile(to);
 if(!number)return {status:'failed',ref:'',error:'INVALID_NUMBER',provider:cfg.provider};
 if(!cfg.ready)return {status:'skipped',ref:'',error:'SMS_NOT_CONFIGURED',provider:cfg.provider};
 if(cfg.provider==='log')return {status:'skipped',ref:'',error:'LOG_ONLY',provider:'log'};
 if(cfg.provider==='sendmysms')return sendViaSendMySms(number,text,env,fetchImpl);
 try{
  // BulkSMSBD HTTP API (https://bulksmsbd.net): response_code 202 = accepted.
  const body=new URLSearchParams({api_key:env.SMS_API_KEY,type:/[^\x00-\x7F]/.test(text)?'unicode':'text',number,senderid:env.SMS_SENDER_ID,message:text});
  const r=await fetchImpl('https://bulksmsbd.net/api/smsapi',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body,cache:'no-store',redirect:'error',signal:AbortSignal.timeout(12000)});
  const j=await r.json().catch(()=>null);
  if(r.ok&&Number(j?.response_code)===202)return {status:'sent',ref:String(j?.message_id??j?.success_message??'').slice(0,200),error:'',provider:cfg.provider};
  return {status:'failed',ref:'',error:('PROVIDER_'+(j?.response_code??r.status)).slice(0,60),provider:cfg.provider};
 }catch{return {status:'failed',ref:'',error:'PROVIDER_UNREACHABLE',provider:cfg.provider};}
}
/**
 * SendMySMS (https://sendmysms.net, Bangladesh, non-masking), as its API Documentation page (in the account) says:
 * GET or POST https://sendmysms.net/api.php with user, key, to (local 11 digits, 01XXXXXXXXX) and msg; the reply is JSON
 * {"status":"OK","response":"The SMS has been sent successfully."}, or status "ERROR" with the reason in response.
 * The key goes in the form body, never in the address.
 */
const SENDMYSMS_ERRORS=[[/username|api-?key/i,'PROVIDER_AUTH'],[/phone number/i,'PROVIDER_BAD_NUMBER'],[/blank/i,'PROVIDER_EMPTY'],[/credit/i,'PROVIDER_NO_CREDIT']];
async function sendViaSendMySms(number,text,env,fetchImpl){
 try{
  const local='0'+number.slice(3);// 8801XXXXXXXXX → 01XXXXXXXXX
  const body=new URLSearchParams({user:String(env.SMS_API_USER),key:String(env.SMS_API_KEY),to:local,msg:text});
  const r=await fetchImpl('https://sendmysms.net/api.php',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body,cache:'no-store',redirect:'error',signal:AbortSignal.timeout(12000)});
  const raw=await r.text().catch(()=>'');let j=null;try{j=JSON.parse(raw);}catch{}
  const status=String(j?.status??'').toUpperCase();
  if(r.ok&&status==='OK')return {status:'sent',ref:String(j?.response??'').slice(0,200),error:'',provider:'sendmysms'};
  const known=status==='ERROR'&&SENDMYSMS_ERRORS.find(([re])=>re.test(String(j?.response??'')));
  if(known)return {status:'failed',ref:'',error:known[1],provider:'sendmysms'};
  const code=status||(r.ok?'BAD_REPLY':String(r.status));
  return {status:'failed',ref:'',error:('PROVIDER_'+code.replace(/[^A-Z0-9_]/g,'_')).slice(0,60),provider:'sendmysms'};
 }catch{return {status:'failed',ref:'',error:'PROVIDER_UNREACHABLE',provider:'sendmysms'};}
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
const BN_MONTHS=['জানুয়ারি','ফেব্রুয়ারি','মার্চ','এপ্রিল','মে','জুন','জুলাই','আগস্ট','সেপ্টেম্বর','অক্টোবর','নভেম্বর','ডিসেম্বর'];
const bnDigits=n=>String(n).replace(/[0-9]/g,d=>'০১২৩৪৫৬৭৮৯'[Number(d)]);
/** Taka from paisa: 100000 → "1000", 150050 → "1500.50". */
export const takaText=minor=>{const m=BigInt(String(minor??'0').replace(/\D/g,'')||'0');const t=m/100n,p=m%100n;return p?`${t}.${String(p).padStart(2,'0')}`:String(t);};
/** "2026-12" → "ডিসেম্বর"; two months "নভেম্বর ও ডিসেম্বর"; three or more "৩ মাসের". */
export function feeMonths(periods){
 const list=[...new Set((Array.isArray(periods)?periods:[]).filter(p=>/^\d{4}-(0[1-9]|1[0-2])$/.test(String(p))))].sort();
 const name=p=>BN_MONTHS[Number(p.slice(5,7))-1];
 if(!list.length)return '';if(list.length===1)return name(list[0]);if(list.length===2)return `${name(list[0])} ও ${name(list[1])}`;
 return `${bnDigits(list.length)} মাসের`;
}
/**
 * Payment SMS for the guardian, one Bangla SMS (70 characters at most), e.g.
 * "Basic Math: ID 28001, ডিসেম্বর ফি ৳1000 জমা হয়েছে। ধন্যবাদ". Shorter forms are used when a longer one does not fit.
 */
export function paymentSmsText({number,periods,amountMinor}){
 const id=String(number??'').replace(/[^0-9A-Za-z-]/g,'').slice(0,20),taka=takaText(amountMinor),months=feeMonths(periods);
 const head=id?`Basic Math: ID ${id}, `:'Basic Math: ',fee=months?`${months} ফি`:'ফি';
 const many=Array.isArray(periods)&&periods.length>1?`${bnDigits(new Set(periods).size)} মাসের ফি`:fee;
 const options=[`${head}${fee} ৳${taka} জমা হয়েছে। ধন্যবাদ`,`${head}${fee} ৳${taka} জমা হয়েছে।`,`${head}${many} ৳${taka} জমা হয়েছে।`,`${head}৳${taka} জমা হয়েছে।`];
 return options.find(t=>t.length<=70)??options.at(-1).slice(0,70);
}
/** Mask a password inside a body before it is logged. */
export const redact=(body,secret)=>secret?String(body).split(secret).join('••••'):String(body);
