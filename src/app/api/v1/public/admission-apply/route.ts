import {createHmac} from 'node:crypto';
import {allowedBrowserMutation,safeSupabaseAuthConfig} from '@/server/browser-session.mjs';
import {authAdminHeaders} from '@/server/auth-admin-headers.mjs';
import {parseApplication} from '@/server/admission-application.mjs';
import {rateLimited} from '@/server/public-verify';
import {WEBSITE_ADMISSION_FORM} from '@/shared/website-admission.mjs';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'};
const reply=(status:number,body:Record<string,unknown>)=>Response.json(body,{status,headers});
const deny=(status:number,code:string)=>reply(status,{success:false,error:{code}});
const KNOWN=new Set(['APPLICATIONS_CLOSED','TOO_MANY_APPLICATIONS','APPLICATION_QUEUE_FULL','INVALID_APPLICATION','BATCH_NOT_ACCEPTING','ALREADY_APPLIED']);

/** Website admission application. Nothing is admitted here: it waits in the office's Admission → Website applications list. */
export async function POST(request:Request){
 if(!WEBSITE_ADMISSION_FORM)return deny(404,'NOT_AVAILABLE');
 if(!allowedBrowserMutation({method:'POST',origin:request.headers.get('origin'),url:request.url,marker:request.headers.get('x-musa-ui'),fetchSite:request.headers.get('sec-fetch-site')}))return deny(403,'CSRF_CHECK_FAILED');
 if(!/^application\/json(?:;\s*charset=utf-8)?$/i.test(request.headers.get('content-type')||''))return deny(415,'INVALID_CONTENT_TYPE');
 if(process.env.COACHING_ENABLE_MUTATION_APIS!=='enabled-after-db-verification')return deny(503,'WRITE_SERVICE_UNAVAILABLE');
 const ip=(request.headers.get('x-forwarded-for')??'').split(',')[0].trim()||'local';
 if(rateLimited('admission-apply:'+ip,5,30*60000))return deny(429,'TOO_MANY_APPLICATIONS');
 const raw=await request.text();if(raw.length>4000)return deny(413,'BODY_TOO_LARGE');
 let input:unknown;try{input=JSON.parse(raw);}catch{return deny(400,'INVALID_APPLICATION');}
 const app=parseApplication(input);
 // A bot gets the same answer as a person, so it learns nothing; nothing is stored.
 if(app==='BOT')return reply(200,{success:true,data:{status:'pending'}});
 if(!app)return deny(400,'INVALID_APPLICATION');
 const key=process.env.SUPABASE_AUTH_ADMIN_KEY,admin=authAdminHeaders(key);if(!admin||!key)return deny(503,'APPLICATION_SERVICE_UNAVAILABLE');
 let root:URL|string;try{({root}=safeSupabaseAuthConfig(process.env));}catch{return deny(503,'APPLICATION_SERVICE_UNAVAILABLE');}
 // Only a keyed hash of the address is stored, for the 3-per-day limit.
 const source=createHmac('sha256',key).update('admission-source:'+ip).digest('hex');
 try{
  const r=await fetch(new URL('/rest/v1/rpc/coaching_admission_apply',root),{method:'POST',headers:admin,cache:'no-store',redirect:'error',signal:AbortSignal.timeout(10000),
   body:JSON.stringify({p_student_name:app.studentName,p_gender:app.gender,p_class_name:app.className,p_school_name:app.schoolName,p_student_phone:app.studentPhone,
    p_guardian_name:app.guardianName,p_relationship:app.relationship,p_guardian_mobile:app.guardianMobile,p_batch_id:app.batchId,p_note:app.note,p_source_hash:source})});
  if(!r.ok){const e=await r.json().catch(()=>null) as {message?:string}|null;const code=String(e?.message??'');
   return deny(code==='TOO_MANY_APPLICATIONS'?429:code==='APPLICATIONS_CLOSED'?403:code==='ALREADY_APPLIED'?409:400,KNOWN.has(code)?code:'APPLICATION_NOT_SAVED');}
  return reply(200,{success:true,data:{status:'pending'}});
 }catch{return deny(503,'APPLICATION_SERVICE_UNAVAILABLE');}
}
