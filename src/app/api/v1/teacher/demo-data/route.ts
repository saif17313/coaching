import {verifyActiveActor} from '@/server/http/production-read-adapter';
import {allowedBrowserMutation} from '@/server/browser-session.mjs';
import {callRpc} from '@/server/http/management-route';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
const deny=(status:number,code:string)=>Response.json({success:false,error:{code}},{status,headers});
const bearer=(request:Request)=>{const auth=request.headers.get('authorization')??'';return /^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(auth)&&auth.length<=8200?auth:null;};
const failed=(e:unknown)=>{const status=e&&typeof e==='object'&&'status' in e?Reflect.get(e,'status'):null;return deny(status===401?401:status===403?403:503,status===401?'UNAUTHORIZED':status===403?'FORBIDDEN':'SERVICE_UNAVAILABLE');};

/** Settings > Demo data (owner 2026-12-24): what the sample set holds now. */
export async function GET(request:Request){
 const auth=bearer(request);if(!auth)return deny(401,'UNAUTHORIZED');
 try{
  const actor=await verifyActiveActor(auth.slice(7));if(actor.role!=='teacher')return deny(403,'TEACHER_ONLY');
  const result=await callRpc(auth,'coaching_demo_status',{});
  return result.ok?Response.json({success:true,data:result.body},{headers}):deny(result.status,result.code);
 }catch(e){return failed(e);}
}

/** Admin: {"action":"add"} fills the site with the sample set; {"action":"remove"} takes exactly that set away. */
export async function POST(request:Request){
 if(!allowedBrowserMutation({method:'POST',origin:request.headers.get('origin'),url:request.url,marker:request.headers.get('x-musa-ui'),fetchSite:request.headers.get('sec-fetch-site')}))return deny(403,'CSRF_CHECK_FAILED');
 const auth=bearer(request);if(!auth)return deny(401,'UNAUTHORIZED');
 if(request.headers.get('content-type')!=='application/json')return deny(415,'INVALID_CONTENT_TYPE');
 try{
  const actor=await verifyActiveActor(auth.slice(7));if(actor.role!=='teacher')return deny(403,'TEACHER_ONLY');
  if(process.env.COACHING_ENABLE_MUTATION_APIS!=='enabled-after-db-verification')return deny(503,'MUTATIONS_DISABLED');
  const raw=await request.text();if(raw.length>100)return deny(413,'BODY_TOO_LARGE');
  let input:unknown;try{input=JSON.parse(raw);}catch{return deny(400,'INVALID_DEMO_ACTION');}
  const action=input&&typeof input==='object'&&!Array.isArray(input)&&Object.keys(input).join(',')==='action'?Reflect.get(input,'action'):null;
  if(action!=='add'&&action!=='remove')return deny(400,'INVALID_DEMO_ACTION');
  const result=await callRpc(auth,action==='add'?'coaching_demo_seed':'coaching_demo_clear',{});
  return result.ok?Response.json({success:true,data:result.body},{headers}):deny(result.status,result.code);
 }catch(e){return failed(e);}
}
