import 'server-only';
import {safeSupabaseAuthConfig,allowedBrowserMutation} from '../browser-session.mjs';
import {authAdminHeaders} from '../auth-admin-headers.mjs';
import {verifyActiveActor} from '../http/production-read-adapter';
import {firstLoginPassword} from '../../shared/student-password.mjs';
import {alertText} from '../../shared/alert-text.mjs';
import {bdMobile,emailConfig,redact,sendEmail,sendSms,smsConfig,smsText} from './sms.mjs';
import {sendWhatsApp,walandConfig,whatsappConfig,WA_GAP_MS} from './whatsapp.mjs';
import {waText} from '../../client/wa-notice.mjs';
import {dispatchPaymentSms} from './payment-sms';

const send=(status:number,body:unknown)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
const deny=(status:number,code:string)=>send(status,{success:false,error:{code}});
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const sleep=(ms:number)=>new Promise(r=>setTimeout(r,ms));
/** waland sends from the centre's own number: one message at a time with a gap, never a burst (anti-ban). */
const waland=()=>whatsappConfig(process.env).provider==='waland';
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
  // Options: alsoStudent = the guardian link also goes to the Student's own number; linkOnly = send the guardian link only.
  const opt=await request.json().catch(()=>null) as {alsoStudent?:unknown;linkOnly?:unknown}|null;
  const alsoStudent=opt?.alsoStudent===true,linkOnly=opt?.linkOnly===true;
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
  if(f.login.hasLogin&&!linkOnly){const body=smsText.login({number,password,origin:site});const to=studentTo||guardianTo;const r=await sendSms(to,body);
   await record(token,{kind:'login',studentId,to,body:redact(body,password),status:r.status,provider:r.provider,ref:r.ref,error:r.error});out.login={to:to.slice(-4),status:r.status,error:r.error,toGuardian:!studentTo,whatsapp:await whatsappToo(token,{kind:'login',studentId,to,body,logBody:redact(body,password)})};
   if(f.form.email){const e=await sendEmail(f.form.email,'Your Basic Math portal login',body);out.email={status:e.status,error:e.error};}}
  if(guardianTo){const link=await rpc<{token:string}>('coaching_guardian_share_write',token,{p_action:'create',p_student_id:studentId,p_link_id:null,p_fields:['attendance','results','routine','fees'],p_hours:8760,p_note:'Sent by SMS at admission',p_operation_id:crypto.randomUUID()});
   const body=smsText.guardian({name,origin:site,token:link.token});const r=await sendSms(guardianTo,body);
   await record(token,{kind:'guardian_link',studentId,to:guardianTo,body:redact(body,link.token),status:r.status,provider:r.provider,ref:r.ref,error:r.error});out.guardian={to:guardianTo.slice(-4),status:r.status,error:r.error,whatsapp:await whatsappToo(token,{kind:'guardian_link',studentId,to:guardianTo,body,logBody:redact(body,link.token)})};
   // The same link to the Student's own number too (when ticked and it is another number).
   if(alsoStudent&&studentTo&&studentTo!==guardianTo){const rs=await sendSms(studentTo,body);
    await record(token,{kind:'guardian_link',studentId,to:studentTo,body:redact(body,link.token),status:rs.status,provider:rs.provider,ref:rs.ref,error:rs.error});
    out.guardianToStudent={to:studentTo.slice(-4),status:rs.status,error:rs.error,whatsapp:await whatsappToo(token,{kind:'guardian_link',studentId,to:studentTo,body,logBody:redact(body,link.token)})};}}
  else if(linkOnly)return deny(409,'NO_GUARDIAN_MOBILE');
  return send(200,{success:true,data:out});
 }catch(e){const m=(e as Error).message;return deny(['FORBIDDEN','STUDENT_NOT_FOUND'].includes(m)?403:503,['FORBIDDEN','STUDENT_NOT_FOUND'].includes(m)?m:'SMS_UNAVAILABLE');}
}

/** Staff: SMS status + log (GET) and a test message (POST {to}). */
export async function smsAdminRoute(request:Request){
 let token:string;try{token=await teacher(request);}catch(e){return deny((e as {status?:number}).status??401,(e as Error).message);}
 if(request.method==='GET'){
  const log=await rpc('coaching_sms_log',token,{p_limit:50}).catch(()=>null);
  return send(200,{success:true,data:{...smsConfig(process.env),email:emailConfig(process.env).ready,whatsapp:whatsappConfig(process.env).ready,whatsappProvider:whatsappConfig(process.env).provider,log}});
 }
 if(!allowedBrowserMutation({method:request.method,origin:request.headers.get('origin'),url:request.url,marker:request.headers.get('x-musa-ui'),fetchSite:request.headers.get('sec-fetch-site')}))return deny(403,'CSRF_CHECK_FAILED');
 const body=await request.json().catch(()=>null) as {to?:string}|null;const to=bdMobile(body?.to);if(!to)return deny(400,'INVALID_NUMBER');
 const text='Basic Math: test message from the coaching portal.';const r=await sendSms(to,text);
 await record(token,{kind:'test',to,body:text,status:r.status,provider:r.provider,ref:r.ref,error:r.error});
 const whatsapp=await whatsappToo(token,{kind:'test',to,body:text,logBody:text});
 return send(200,{success:true,data:{...r,whatsapp}});
}

const WA_CRON_MAX=5;
/** Daily job (Vercel Cron, Authorization: Bearer CRON_SECRET): one SMS + one WhatsApp per Student and alert type per 7 days. */
export async function alertSmsCronRoute(request:Request){
 const secret=process.env.CRON_SECRET;
 if(!secret||request.headers.get('authorization')!==`Bearer ${secret}`)return deny(401,'UNAUTHORIZED');
 // Daily housekeeping: batches past the last day of their term become Completed (a no-op until the migration is applied).
 const term=await rpc<{completed:number}>('coaching_complete_ended_batches','',{},true).catch(()=>null);
 const batchesCompleted=typeof term?.completed==='number'?term.completed:null;
 // Payment SMS that could not go right after the payment (a no-op without an SMS key or before the migration).
 const payments=await dispatchPaymentSms().catch(()=>null);
 const smsOn=smsConfig(process.env).ready,waOn=whatsappConfig(process.env).ready;
 if(!smsOn&&!waOn)return send(200,{success:true,data:{sent:0,skipped:'SMS_NOT_CONFIGURED',batchesCompleted,payments}});
 type Cand={studentId:string;name:string;alert:Record<string,unknown>&{kind:string};guardianMobile:string;studentMobile:string;sms?:boolean;whatsapp?:boolean};
 const list=await rpc<Cand[]>('coaching_alert_sms_candidates','',{},true).catch(()=>null);if(!Array.isArray(list))return deny(503,'ALERTS_UNAVAILABLE');
 let sent=0,whatsapp=0,failed=0,waAlerts=0;
 for(const c of list.slice(0,200)){const text=smsText.alert({name:c.name,title:alertText(c.alert).title});
  for(const to of [bdMobile(c.guardianMobile),bdMobile(c.studentMobile)].filter((v,i,a)=>v&&a.indexOf(v)===i)){
   // A batch month can switch either channel off (break month, or the staff's choice). Missing = on.
   if(smsOn&&c.sms!==false){const r=await sendSms(to,text);if(r.status==='sent')sent++;else failed++;
    await record('',{kind:'alert',studentId:c.studentId,alertKind:c.alert.kind,to,body:text,status:r.status,provider:r.provider,ref:r.ref,error:r.error},true);}
   // With waland: at most WA_CRON_MAX WhatsApp alerts a run, a gap between them; the rest still get the SMS.
   const waTurn=c.whatsapp!==false&&(!waland()||waAlerts<WA_CRON_MAX);
   if(waTurn&&waland()){if(waAlerts>0)await sleep(WA_GAP_MS);waAlerts++;}
   const w=waTurn?await whatsappToo('',{kind:'alert',studentId:c.studentId,alertKind:c.alert.kind,to,body:text,logBody:text},true):null;
   if(w?.status==='sent')whatsapp++;else if(w)failed++;}}
 return send(200,{success:true,data:{candidates:list.length,sent,whatsapp,failed,batchesCompleted,payments}});
}

/** Staff: send a notice's WhatsApp/SMS messages (POST {retry?:boolean}). Each call sends up to 40 and returns how many
 * are still waiting, so the page calls again until nothing is left. With retry, failed and skipped ones go again. */
export async function noticeSendRoute(request:Request,noticeId:string){
 if(!allowedBrowserMutation({method:request.method,origin:request.headers.get('origin'),url:request.url,marker:request.headers.get('x-musa-ui'),fetchSite:request.headers.get('sec-fetch-site')}))return deny(403,'CSRF_CHECK_FAILED');
 if(!UUID.test(noticeId))return deny(400,'INVALID_INPUT');
 let token:string;try{token=await teacher(request);}catch(e){return deny((e as {status?:number}).status??401,(e as Error).message);}
 if(process.env.COACHING_ENABLE_MUTATION_APIS!=='enabled-after-db-verification')return deny(503,'MUTATIONS_DISABLED');
 const body=await request.json().catch(()=>null) as {retry?:unknown}|null;
 type Claim={body:string;items:{id:string;channel:'whatsapp'|'sms';to:string}[];remaining:number;requeued:number};
 let claim:Claim;
 const slow=waland();
 try{claim=await rpc<Claim>('coaching_notice_claim',token,{p_notice_id:noticeId,p_retry:body?.retry===true,p_limit:slow?8:40});}
 catch(e){const m=(e as Error).message;const known:Record<string,number>={NOTICE_NOT_FOUND:404,NOTICE_NOT_ACTIVE:409,FORBIDDEN:403};return deny(known[m]??503,known[m]?m:'NOTICES_UNAVAILABLE');}
 const text='Basic Math: '+String(claim.body??'').replace(/\s+/g,' ').trim();
 const results:{id:string;status:string;provider:string;ref:string;error:string}[]=[];
 const queue=[...claim.items];
 let waSent=0;
 await Promise.all(Array.from({length:Math.min(slow?1:5,queue.length)},async()=>{
  for(let item=queue.shift();item;item=queue.shift()){
   if(slow&&item.channel==='whatsapp'){if(waSent>0)await sleep(WA_GAP_MS);waSent++;}
   const r=item.channel==='whatsapp'?await sendWhatsApp(item.to,text):await sendSms(item.to,text);
   results.push({id:item.id,status:r.status,provider:r.provider,ref:r.ref,error:r.error});
  }
 }));
 let delivery:unknown=null;
 if(results.length){const saved=await rpc<{delivery:unknown}>('coaching_notice_record',token,{p_notice_id:noticeId,p_results:results}).catch(()=>null);delivery=saved?.delivery??null;}
 const count=(s:string)=>results.filter(r=>r.status===s).length;
 return send(200,{success:true,data:{tried:results.length,sent:count('sent'),failed:count('failed'),skipped:count('skipped'),remaining:claim.remaining,
  smsReady:smsConfig(process.env).ready,whatsappReady:whatsappConfig(process.env).ready,delivery}});
}

/**
 * Staff: a notice's WhatsApp send list, sent automatically through waland (owner, 2026-12-26).
 * GET: {ready} (is waland set up on the server). POST: sends the next waiting number only; the page calls again after
 * a pause. The database allows one message every 4 seconds for the whole centre (WA_TOO_FAST otherwise).
 */
export async function noticeWaAutoRoute(request:Request,noticeId:string){
 if(!UUID.test(noticeId))return deny(400,'INVALID_INPUT');
 if(request.method!=='GET'&&!allowedBrowserMutation({method:request.method,origin:request.headers.get('origin'),url:request.url,marker:request.headers.get('x-musa-ui'),fetchSite:request.headers.get('sec-fetch-site')}))return deny(403,'CSRF_CHECK_FAILED');
 let token:string;try{token=await teacher(request);}catch(e){return deny((e as {status?:number}).status??401,(e as Error).message);}
 const ready=walandConfig(process.env).ready;
 if(request.method==='GET')return send(200,{success:true,data:{ready,gapMs:WA_GAP_MS}});
 if(process.env.COACHING_ENABLE_MUTATION_APIS!=='enabled-after-db-verification')return deny(503,'MUTATIONS_DISABLED');
 if(!ready)return deny(409,'WHATSAPP_NOT_CONFIGURED');
 type Counts={total:number;opened:number;skipped:number;waiting:number;noNumber:number};
 type Next={sendId?:string;body?:string;counts:Counts;item:null|{id:string;batchId:string;position:number;to:string;names:string[]}};
 let next:Next;
 try{next=await rpc<Next>('coaching_notice_wa_auto_next',token,{p_notice_id:noticeId});}
 catch(e){const m=(e as Error).message;const known:Record<string,number>={WA_TOO_FAST:429,NOTICE_NOT_FOUND:404,NOTICE_NOT_ACTIVE:409,FORBIDDEN:403};return deny(known[m]??503,known[m]?m:'NOTICES_UNAVAILABLE');}
 if(!next.item||!next.sendId)return send(200,{success:true,data:{done:true,counts:next.counts}});
 const w=await sendWhatsApp(next.item.to,waText(next.body??'',next.item.names));
 const status=w.status==='sent'?'sent':'failed';
 const saved=await rpc<{counts:Counts}>('coaching_notice_wa_auto_record',token,{p_send_id:next.sendId,p_status:status,p_provider:w.provider,p_ref:w.ref,p_error:w.error}).catch(()=>null);
 return send(200,{success:true,data:{done:false,item:{id:next.item.id,batchId:next.item.batchId,names:next.item.names},status,error:status==='sent'?'':w.error,counts:saved?.counts??next.counts}});
}
