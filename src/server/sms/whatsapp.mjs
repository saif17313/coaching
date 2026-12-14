// WhatsApp delivery (Meta WhatsApp Business Cloud API), sent next to every SMS: login details, guardian link,
// alerts and the Settings test. Business-initiated WhatsApp messages must use a template that Meta has approved,
// so the SMS text is passed as the template's single body variable {{1}}. Keys come from env only:
//   WHATSAPP_TOKEN=…            permanent System User access token (WhatsApp Business account)
//   WHATSAPP_PHONE_NUMBER_ID=…  the sending number's "Phone number ID" (not the phone number itself)
//   WHATSAPP_TEMPLATE=basic_math_notice   (optional; approved template name)
//   WHATSAPP_TEMPLATE_LANG=en             (optional; the template's language code)
// Nothing here ever logs or returns a key.
import {bdMobile} from './sms.mjs';

const API_VERSION=/^v\d{2}\.\d$/;
export function whatsappConfig(env){
 const token=String(env.WHATSAPP_TOKEN||'').trim(),phone=String(env.WHATSAPP_PHONE_NUMBER_ID||'').trim();
 const template=String(env.WHATSAPP_TEMPLATE||'basic_math_notice').trim(),lang=String(env.WHATSAPP_TEMPLATE_LANG||'en').trim();
 const ready=token.length>=20&&/^\d{6,20}$/.test(phone)&&/^[a-z0-9_]{1,512}$/.test(template)&&/^[a-z]{2,3}(?:_[A-Z]{2})?$/.test(lang);
 return {provider:'whatsapp',ready,template,lang};
}
/** Template variables may not contain new lines, tabs or more than 4 spaces in a row (Meta rule). */
export function whatsappParam(text){
 return String(text??'').replace(/^Basic Math:\s*/,'').replace(/[\r\n\t]+/g,' ').replace(/ {2,}/g,' ').trim().slice(0,1000);
}
/** @returns {Promise<{status:'sent'|'failed'|'skipped',ref:string,error:string,provider:string}>} */
export async function sendWhatsApp(to,text,{env=process.env,fetchImpl=fetch}={}){
 const cfg=whatsappConfig(env);const number=bdMobile(to);
 if(!number)return {status:'failed',ref:'',error:'INVALID_NUMBER',provider:'whatsapp'};
 if(!cfg.ready)return {status:'skipped',ref:'',error:'WHATSAPP_NOT_CONFIGURED',provider:'whatsapp'};
 const param=whatsappParam(text);if(!param)return {status:'failed',ref:'',error:'EMPTY_MESSAGE',provider:'whatsapp'};
 const version=API_VERSION.test(String(env.WHATSAPP_API_VERSION||''))?env.WHATSAPP_API_VERSION:'v23.0';
 try{
  const r=await fetchImpl(`https://graph.facebook.com/${version}/${env.WHATSAPP_PHONE_NUMBER_ID.trim()}/messages`,{method:'POST',
   headers:{Authorization:`Bearer ${env.WHATSAPP_TOKEN.trim()}`,'Content-Type':'application/json'},
   body:JSON.stringify({messaging_product:'whatsapp',recipient_type:'individual',to:number,type:'template',
    template:{name:cfg.template,language:{code:cfg.lang},components:[{type:'body',parameters:[{type:'text',text:param}]}]}}),
   cache:'no-store',redirect:'error',signal:AbortSignal.timeout(12000)});
  const j=await r.json().catch(()=>null);const id=j?.messages?.[0]?.id;
  // "Accepted" by Meta; delivery to the phone is reported later (the log never claims "delivered").
  if(r.ok&&typeof id==='string')return {status:'sent',ref:id.slice(0,200),error:'',provider:'whatsapp'};
  return {status:'failed',ref:'',error:('WA_'+(Number.isSafeInteger(j?.error?.code)?j.error.code:r.status)).slice(0,60),provider:'whatsapp'};
 }catch{return {status:'failed',ref:'',error:'WA_UNREACHABLE',provider:'whatsapp'};}
}
