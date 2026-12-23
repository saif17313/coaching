import {verifyActiveActor} from '@/server/http/production-read-adapter';
import {allowedBrowserMutation} from '@/server/browser-session.mjs';
import {callRpc} from '@/server/http/management-route';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
const deny=(status:number,code:string)=>Response.json({success:false,error:{code}},{status,headers});
type Context={params:Promise<{staffId:string}>};

/** Admin: turn a staff login off ({active:false}) or back on ({active:true}). */
export async function POST(request:Request,context:Context){
 if(!allowedBrowserMutation({method:'POST',origin:request.headers.get('origin'),url:request.url,marker:request.headers.get('x-musa-ui'),fetchSite:request.headers.get('sec-fetch-site')}))return deny(403,'CSRF_CHECK_FAILED');
 const auth=request.headers.get('authorization')??'';
 if(!/^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(auth)||auth.length>8200)return deny(401,'UNAUTHORIZED');
 if(request.headers.get('content-type')!=='application/json')return deny(415,'INVALID_CONTENT_TYPE');
 try{
  const {staffId}=await context.params;if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(staffId))return deny(400,'INVALID_INPUT');
  const actor=await verifyActiveActor(auth.slice(7));if(actor.role!=='teacher')return deny(403,'TEACHER_ONLY');
  if(process.env.COACHING_ENABLE_MUTATION_APIS!=='enabled-after-db-verification')return deny(503,'MUTATIONS_DISABLED');
  const raw=await request.text();if(raw.length>100)return deny(413,'BODY_TOO_LARGE');
  let body:unknown;try{body=JSON.parse(raw);}catch{return deny(400,'INVALID_INPUT');}
  const active=body&&typeof body==='object'&&!Array.isArray(body)&&Object.keys(body).join()==='active'?Reflect.get(body,'active'):undefined;
  if(typeof active!=='boolean')return deny(400,'INVALID_INPUT');
  if(staffId===actor.userId)return deny(409,'CANNOT_CHANGE_OWN_ACCOUNT');
  const result=await callRpc(auth,'coaching_staff_set_active',{p_user_id:staffId,p_active:active});
  return result.ok?Response.json({success:true,data:result.body},{headers}):deny(result.status,result.code);
 }catch(e){const status=e&&typeof e==='object'&&'status' in e?Reflect.get(e,'status'):null;return deny(status===401?401:status===403?403:503,status===401?'UNAUTHORIZED':status===403?'FORBIDDEN':'SERVICE_UNAVAILABLE');}
}
