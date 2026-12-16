import 'server-only';
import {safeSupabaseAuthConfig,allowedBrowserMutation} from '../browser-session.mjs';
import {authAdminHeaders} from '../auth-admin-headers.mjs';
import {verifyActiveActor} from '../http/production-read-adapter';
import {firstLoginPassword} from '../../shared/student-password.mjs';
import {alertText} from '../../shared/alert-text.mjs';
import {bdMobile,emailConfig,redact,sendEmail,sendSms,smsConfig,smsText} from './sms.mjs';
import {sendWhatsApp,whatsappConfig} from './whatsapp.mjs';

const send=(status:number,body:unknown)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
const deny=(status:number,code:string)=>send(status,{success:false,error:{code}});
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const origin=()=>(process.env.PUBLIC_SITE_ORIGIN||process.env.COACHING_PORTAL_ORIGIN||'').replace(/\/$/,'');
async function rpc<T>(name:string,token:string,args:Record<string,unknown>,service=false):Promise<T>{
 const {root,key}=safeSupabaseAuthConfig(process.env);const admin=authAdminHeaders(process.env.SUPABASE_AUTH_ADMIN_KEY);
 const headers=service?admin:{apikey:key,Authorization:'Bearer '+token,'Content-Type':'application/json'};if(!headers)throw Error('AUTH_ADMIN_NOT_CONFIGURED');
 const r=await fetch(new URL('/rest/v1/rpc/'+name,root),{method:'POST',headers,body:JSON.stringify(args),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(10000)});
 const body=await r.json().catch(()=>null);if(!r.ok)throw Error(typeof body?.message==='string'&&/^[A-Z_]+$/.test(body.message)?body.message:'RPC_FAILED');return body as T;
}
async function teacher(request:Request){
 const token=/^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/.exec(request.headers.get('authorization')??'')?.[1];
 if(!token)throw Object.assign(Error('UNAUTHORIZED'),{status:401});
 const actor=await verifyActiveActor(token);if(actor.role!=='teacher')throw Object.assign(Error('TEACHER_ONLY'),{status:403});return token;
}
const record=(token:string,o:{kind:string;studentId?:string|null;alertKind?:string;to:string;body:string;status:string;provider:string;ref?:string;error?:string},service=false)=>
 rpc('coaching_sms_record',token,{p_kind:o.kind,p_student_id:o.studentId??null,p_alert_kind:o.alertKind??'',p_to:o.to,p_body:o.body,p_status:o.status,p_provider:o.provider,p_ref:o.ref??'',p_error:o.error??''},service).catch(()=>null);

/** The same text also goes by WhatsApp (when WhatsApp is set up); each channel is logged as its own attempt. */
async function whatsappToo(token:string,o:{kind:string;studentId?:string|null;alertKind?:string;to:string;body:string;logBody:string},service=false){
 if(!whatsappConfig(process.env).ready)return null;
 const w=await sendWhatsApp(o.to,o.body);
 await record(token,{kind:o.kind,studentId:o.studentId,alertKind:o.alertKind,to:o.to,body:o.logBody,status:w.status,provider:w.provider,ref:w.ref,error:w.error},service);
 return {status:w.status,error:w.error};
}

/** Staff: send login details (Student, or guardian if no Student mobile) and the guardian profile link (guardian primary). */
export async function welcomeSmsRoute(request:Request,studentId:string){
 if(!allowedBrowserMutation({method:request.method,origin:request.headers.get('origin'),url:request.url,marker:request.headers.get('x-musa-ui'),fetchSite:request.headers.get('sec-fetch-site')}))return deny(403,'CSRF_CHECK_FAILED');
 if(!UUID.test(studentId))return deny(400,'INVALID_INPUT');
 let token:string;try{token=await teacher(request);}catch(e){return deny((e as {status?:number}).status??401,(e as Error).message);}
 if(process.env.COACHING_ENABLE_MUTATION_APIS!=='enabled-after-db-verification')return deny(503,'MUTATIONS_DISABLED');
 try{
  type Form={studentNumber:string;form:{fullName:string;phone:string;guardianMobile:string;email:string};login:{hasLogin:boolean}};
  const f=await rpc<Form>('coaching_student_form_read',token,{p_student_id:studentId});
  const number=f.studentNumber,name=f.form.fullName,site=origin()||new URL(request.url).origin;
  const studentTo=bdMobile(f.form.phone),guardianTo=bdMobile(f.form.guardianMobile);
  if(!studentTo&&!guardianTo)return deny(409,'NO_MOBILE');
  let password='';
  if(f.login.hasLogin){const admin=authAdminHeaders(process.env.SUPABASE_AUTH_ADMIN_KEY);const {root}=safeSupabaseAuthConfig(process.env);
   if(admin){const u=await fetch(new URL('/auth/v1/admin/users/'+studentId,root),{headers:admin,cache:'no-store',redirect:'error',signal:AbortSignal.timeout(10000)}).then(r=>r.ok?r.json():null).catch(()=>null);
    if(u?.app_metadata?.must_change_password===true)password=firstLoginPassword(name,number);}}
  const out:Record<string,unknown>={provider:smsConfig(process.env).provider,whatsapp:whatsappConfig(process.env).ready};
  if(f.login.hasLogin){const body=smsText.login({number,password,origin:site});const to=studentTo||guardianTo;const r=await sendSms(to,body);
   await record(token,{kind:'login',studentId,to,body:redact(body,password),status:r.status,provider:r.provider,ref:r.ref,error:r.error});out.login={to:to.slice(-4),status:r.status,error:r.error,toGuardian:!studentTo,whatsapp:await whatsappToo(token,{kind:'login',studentId,to,body,logBody:redact(body,password)})};
   if(f.form.email){const e=await sendEmail(f.form.email,'Your Basic Math portal login',body);out.email={status:e.status,error:e.error};}}
  if(guardianTo){const link=await rpc<{token:string}>('coaching_guardian_share_write',token,{p_action:'create',p_student_id:studentId,p_link_id:null,p_fields:['attendance','results','routine','fees'],p_hours:8760,p_note:'Sent by SMS at admission',p_operation_id:crypto.randomUUID()});
   const body=smsText.guardian({name,origin:site,token:link.token});const r=await sendSms(guardianTo,body);
   await record(token,{kind:'guardian_link',studentId,to:guardianTo,body:redact(body,link.token),status:r.status,provider:r.provider,ref:r.ref,error:r.error});out.guardian={to:guardianTo.slice(-4),status:r.status,error:r.error,whatsapp:await whatsappToo(token,{kind:'guardian_link',studentId,to:guardianTo,body,logBody:redact(body,link.token)})};}
  return send(200,{success:true,data:out});
 }catch(e){const m=(e as Error).message;return deny(['FORBIDDEN','STUDENT_NOT_FOUND'].includes(m)?403:503,['FORBIDDEN','STUDENT_NOT_FOUND'].includes(m)?m:'SMS_UNAVAILABLE');}
}

/** Staff: SMS status + log (GET) and a test message (POST {to}). */
export async function smsAdminRoute(request:Request){
 let token:string;try{token=await teacher(request);}catch(e){return deny((e as {status?:number}).status??401,(e as Error).message);}
 if(request.method==='GET'){
  const log=await rpc('coaching_sms_log',token,{p_limit:50}).catch(()=>null);
  return send(200,{success:true,data:{...smsConfig(process.env),email:emailConfig(process.env).ready,whatsapp:whatsappConfig(process.env).ready,log}});
 }
 if(!allowedBrowserMutation({method:request.method,origin:request.headers.get('origin'),url:request.url,marker:request.headers.get('x-musa-ui'),fetchSite:request.headers.get('sec-fetch-site')}))return deny(403,'CSRF_CHECK_FAILED');
 const body=await request.json().catch(()=>null) as {to?:string}|null;const to=bdMobile(body?.to);if(!to)return deny(400,'INVALID_NUMBER');
 const text='Basic Math: test message from the coaching portal.';const r=await sendSms(to,text);
 await record(token,{kind:'test',to,body:text,status:r.status,provider:r.provider,ref:r.ref,error:r.error});
 const whatsapp=await whatsappToo(token,{kind:'test',to,body:text,logBody:text});
 return send(200,{success:true,data:{...r,whatsapp}});
}

/** Daily job (Vercel Cron, Authorization: Bearer CRON_SECRET): one SMS + one WhatsApp per Student and alert type per 7 days. */
export async function alertSmsCronRoute(request:Request){
 const secret=process.env.CRON_SECRET;
 if(!secret||request.headers.get('authorization')!==`Bearer ${secret}`)return deny(401,'UNAUTHORIZED');
 // Daily housekeeping: batches past the last day of their term become Completed (a no-op until the migration is applied).
 const term=await rpc<{completed:number}>('coaching_complete_ended_batches','',{},true).catch(()=>null);
 const batchesCompleted=typeof term?.completed==='number'?term.completed:null;
 const smsOn=smsConfig(process.env).ready,waOn=whatsappConfig(process.env).ready;
 if(!smsOn&&!waOn)return send(200,{success:true,data:{sent:0,skipped:'SMS_NOT_CONFIGURED',batchesCompleted}});
 type Cand={studentId:string;name:string;alert:Record<string,unknown>&{kind:string};guardianMobile:string;studentMobile:string;sms?:boolean;whatsapp?:boolean};
 const list=await rpc<Cand[]>('coaching_alert_sms_candidates','',{},true).catch(()=>null);if(!Array.isArray(list))return deny(503,'ALERTS_UNAVAILABLE');
 let sent=0,whatsapp=0,failed=0;
 for(const c of list.slice(0,200)){const text=smsText.alert({name:c.name,title:alertText(c.alert).title});
  for(const to of [bdMobile(c.guardianMobile),bdMobile(c.studentMobile)].filter((v,i,a)=>v&&a.indexOf(v)===i)){
   // A batch month can switch either channel off (break month, or the staff's choice). Missing = on.
   if(smsOn&&c.sms!==false){const r=await sendSms(to,text);if(r.status==='sent')sent++;else failed++;
    await record('',{kind:'alert',studentId:c.studentId,alertKind:c.alert.kind,to,body:text,status:r.status,provider:r.provider,ref:r.ref,error:r.error},true);}
   const w=c.whatsapp===false?null:await whatsappToo('',{kind:'alert',studentId:c.studentId,alertKind:c.alert.kind,to,body:text,logBody:text},true);
   if(w?.status==='sent')whatsapp++;else if(w)failed++;}}
 return send(200,{success:true,data:{candidates:list.length,sent,whatsapp,failed,batchesCompleted}});
}
