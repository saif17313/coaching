import {verifyActiveActor} from '@/server/http/production-read-adapter';
import {allowedBrowserMutation} from '@/server/browser-session.mjs';
import {bearer,callRpc,deny} from '@/server/http/management-route';
import {STUDENT_COMMANDS,parseCommand} from '@/server/management-commands.mjs';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const headers={'Cache-Control':'private, no-store','Vary':'Authorization','X-Content-Type-Options':'nosniff'};
const failed=(e:unknown)=>{const status=e&&typeof e==='object'?Reflect.get(e,'status'):null,code=e&&typeof e==='object'?Reflect.get(e,'code'):null;
 if(typeof status==='number'&&typeof code==='string'&&[400,401,403,404].includes(status))return deny(status,code);return deny(status===401?401:status===403?403:503,status===401?'UNAUTHORIZED':status===403?'FORBIDDEN':'SERVICE_UNAVAILABLE');};

/** The signed-in Student's own admission form (read). The database binds it to auth.uid(). */
export async function GET(request:Request){
 const auth=bearer(request);if(!auth)return deny(401,'UNAUTHORIZED');
 if(new URL(request.url).search)return deny(400,'INVALID_FILTER');
 try{const actor=await verifyActiveActor(auth.slice(7));if(actor.role!=='student')return deny(403,'STUDENT_ONLY');
  const r=await callRpc(auth,'coaching_student_form_read',{p_student_id:null});return r.ok?Response.json({success:true,data:r.body},{headers}):deny(r.status,r.code);}
 catch(e){return failed(e);}
}

/** Saves the Student's own form: CSRF marker, idempotency key, write gate, exact fields; never another Student's record. */
export async function POST(request:Request){
 if(!allowedBrowserMutation({method:'POST',origin:request.headers.get('origin'),url:request.url,marker:request.headers.get('x-musa-ui'),fetchSite:request.headers.get('sec-fetch-site')}))return deny(403,'CSRF_CHECK_FAILED');
 const auth=bearer(request);if(!auth)return deny(401,'UNAUTHORIZED');
 if(!/^application\/json(?:;\s*charset=utf-8)?$/i.test(request.headers.get('content-type')||''))return deny(415,'INVALID_CONTENT_TYPE');
 if(process.env.COACHING_ENABLE_MUTATION_APIS!=='enabled-after-db-verification')return deny(503,'WRITE_SERVICE_UNAVAILABLE');
 try{
  const raw=await request.text();if(raw.length>12000)return deny(413,'BODY_TOO_LARGE');
  let body:unknown;try{body=JSON.parse(raw);}catch{return deny(400,'INVALID_INPUT');}
  const {rpc,args}=parseCommand('my-form',body,request.headers.get('idempotency-key')??'',STUDENT_COMMANDS);
  const actor=await verifyActiveActor(auth.slice(7));if(actor.role!=='student')return deny(403,'STUDENT_ONLY');
  const r=await callRpc(auth,rpc,args);return r.ok?Response.json({success:true,data:r.body},{headers}):deny(r.status,r.code);
 }catch(e){return failed(e);}
}
