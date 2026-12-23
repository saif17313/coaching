import {verifyActiveActor} from '@/server/http/production-read-adapter';
import {allowedBrowserMutation,safeSupabaseAuthConfig} from '@/server/browser-session.mjs';
import {readSupabaseRows} from '@/server/supabase/rest';
import {authAdminHeaders} from '@/server/auth-admin-headers.mjs';
import {callRpc} from '@/server/http/management-route';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
const deny=(status:number,code:string)=>Response.json({success:false,error:{code}},{status,headers});
const bearer=(request:Request)=>{const auth=request.headers.get('authorization')??'';return /^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(auth)&&auth.length<=8200?auth:null;};
const failed=(e:unknown)=>{const status=e&&typeof e==='object'&&'status' in e?Reflect.get(e,'status'):null;return deny(status===401?401:status===403?403:503,status===401?'UNAUTHORIZED':status===403?'FORBIDDEN':'SERVICE_UNAVAILABLE');};

/** Admin: staff accounts with a login. The database refuses anyone but an admin teacher. */
export async function GET(request:Request){
 const auth=bearer(request);if(!auth)return deny(401,'UNAUTHORIZED');
 try{
  const actor=await verifyActiveActor(auth.slice(7));if(actor.role!=='teacher')return deny(403,'TEACHER_ONLY');
  const result=await callRpc(auth,'coaching_staff_list',{});
  return result.ok?Response.json({success:true,data:{staff:result.body}},{headers}):deny(result.status,result.code);
 }catch(e){return failed(e);}
}

/**
 * Admin: create a staff login (name, email, password the admin chooses). The database first records the email as
 * staff (admin only), then the Auth admin API creates a confirmed login, which the database turns into an active
 * staff teacher. The password only passes through to Supabase Auth; it is never stored or logged here.
 */
export async function POST(request:Request){
 if(!allowedBrowserMutation({method:'POST',origin:request.headers.get('origin'),url:request.url,marker:request.headers.get('x-musa-ui'),fetchSite:request.headers.get('sec-fetch-site')}))return deny(403,'CSRF_CHECK_FAILED');
 const auth=bearer(request);if(!auth)return deny(401,'UNAUTHORIZED');
 if(request.headers.get('content-type')!=='application/json')return deny(415,'INVALID_CONTENT_TYPE');
 try{
  const actor=await verifyActiveActor(auth.slice(7));if(actor.role!=='teacher')return deny(403,'TEACHER_ONLY');
  if(process.env.COACHING_ENABLE_MUTATION_APIS!=='enabled-after-db-verification')return deny(503,'MUTATIONS_DISABLED');
  const admin=authAdminHeaders(process.env.SUPABASE_AUTH_ADMIN_KEY);if(!admin)return deny(503,'AUTH_ADMIN_NOT_CONFIGURED');
  const raw=await request.text();if(raw.length>800)return deny(413,'BODY_TOO_LARGE');
  let input:unknown;try{input=JSON.parse(raw);}catch{return deny(400,'INVALID_STAFF_INPUT');}
  if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).sort().join(',')!=='email,fullName,password')return deny(400,'INVALID_STAFF_INPUT');
  const email=Reflect.get(input,'email'),fullName=Reflect.get(input,'fullName'),password=Reflect.get(input,'password');
  if(typeof email!=='string'||email.length>254||!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())||typeof fullName!=='string'||fullName.trim().length<2||fullName.length>160||/[\x00-\x1f\x7f]/.test(fullName))return deny(400,'INVALID_STAFF_INPUT');
  if(typeof password!=='string'||password.length<8)return deny(400,'STAFF_PASSWORD_TOO_SHORT');
  if(new TextEncoder().encode(password).length>72||/[\x00-\x1f\x7f]/.test(password))return deny(400,'PASSWORD_INVALID');
  const cleanEmail=email.trim().toLowerCase(),name=fullName.trim();
  const prepared=await callRpc(auth,'coaching_staff_prepare',{p_email:cleanEmail,p_full_name:name});
  if(!prepared.ok)return deny(prepared.status,prepared.code);
  const preparedId=prepared.body&&typeof prepared.body==='object'?Reflect.get(prepared.body,'id'):null;
  const {root}=safeSupabaseAuthConfig(process.env);
  const created=await fetch(new URL('/auth/v1/admin/users',root),{method:'POST',headers:admin,body:JSON.stringify({email:cleanEmail,password,email_confirm:true,user_metadata:{full_name:name}}),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(12000)});
  if(!created.ok){
   if(typeof preparedId==='string')await callRpc(auth,'coaching_staff_cancel',{p_id:preparedId}).catch(()=>null);
   const refusal=await created.json().catch(()=>null);
   const reason=refusal&&typeof refusal==='object'?String(Reflect.get(refusal,'error_code')??Reflect.get(refusal,'code')??''):'';
   // Supabase Auth's own password rules (dashboard: Authentication → Password requirements) can be stricter than the app.
   if(reason==='weak_password')return deny(400,'AUTH_PASSWORD_POLICY');
   if(reason==='email_exists'||reason==='user_already_exists')return deny(409,'EMAIL_ALREADY_REGISTERED');
   return deny(created.status===422||created.status===400?409:created.status===429?429:503,created.status===422||created.status===400?'AUTH_REJECTED_STAFF':created.status===429?'AUTH_RATE_LIMIT':'AUTH_UNAVAILABLE');
  }
  const user=await created.json().catch(()=>null);
  const userId=user&&typeof user==='object'?Reflect.get(user,'id'):null;
  if(typeof userId!=='string'||!/^[0-9a-f-]{36}$/i.test(userId))return deny(502,'STAFF_LOGIN_UNCONFIRMED');
  const rows=await readSupabaseRows<{id:string;role:string;account_status:string}>('profiles',auth.slice(7),{select:'id,role,account_status',id:`eq.${userId}`,limit:'1'});
  if(rows.length!==1||rows[0]?.role!=='teacher'||rows[0]?.account_status!=='active')return deny(502,'STAFF_PROFILE_REQUIRES_REVIEW');
  return Response.json({success:true,data:{userId,email:cleanEmail,fullName:name,accountStatus:'active'}},{status:201,headers});
 }catch(e){return failed(e);}
}
