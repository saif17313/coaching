import {allowedBrowserMutation,safeSupabaseAuthConfig} from '@/server/browser-session.mjs';
import {authAdminHeaders} from '@/server/auth-admin-headers.mjs';
import {parseRecoveryBody,passwordProblem} from '@/server/account-recovery.mjs';
import {rateLimited} from '@/server/public-verify';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'};
const reply=(status:number,body:Record<string,unknown>)=>Response.json(body,{status,headers});
const deny=(status:number,code:string)=>reply(status,{success:false,error:{code}});

/**
 * U02: Student ID + one-time office code → the Student chooses a password. Activation code (no login yet, 7 days):
 * creates the login with the Student's permanent id. Recovery code (verified login, 2 hours): changes the password,
 * which also ends every existing session. The database checks the code (hashed, single use, 5 attempts).
 * Every failure looks the same to the caller.
 */
export async function POST(request:Request){
 if(!allowedBrowserMutation({method:'POST',origin:request.headers.get('origin'),url:request.url,marker:request.headers.get('x-musa-ui'),fetchSite:request.headers.get('sec-fetch-site')}))return deny(403,'CSRF_CHECK_FAILED');
 if(!/^application\/json(?:;\s*charset=utf-8)?$/i.test(request.headers.get('content-type')||''))return deny(415,'INVALID_CONTENT_TYPE');
 if(process.env.COACHING_ENABLE_MUTATION_APIS!=='enabled-after-db-verification')return deny(503,'WRITE_SERVICE_UNAVAILABLE');
 const ip=(request.headers.get('x-forwarded-for')??'').split(',')[0].trim()||'local';
 if(rateLimited('recover:'+ip,8,10*60000))return deny(429,'TOO_MANY_ATTEMPTS');
 const raw=await request.text();if(raw.length>600)return deny(413,'BODY_TOO_LARGE');
 let input:unknown;try{input=JSON.parse(raw);}catch{return deny(400,'INVALID_RECOVERY');}
 const body=parseRecoveryBody(input);if(!body)return deny(400,'INVALID_RECOVERY');
 if(rateLimited('recover-id:'+body.studentNumber,10,60*60000))return deny(429,'TOO_MANY_ATTEMPTS');
 const weak=passwordProblem(body.password,body.studentNumber);if(weak)return deny(400,weak);
 const admin=authAdminHeaders(process.env.SUPABASE_AUTH_ADMIN_KEY);if(!admin)return deny(503,'AUTH_UNAVAILABLE');
 let root:URL|string;try{({root}=safeSupabaseAuthConfig(process.env));}catch{return deny(503,'AUTH_UNAVAILABLE');}
 const rpc=async(name:string,args:Record<string,unknown>)=>{const r=await fetch(new URL(`/rest/v1/rpc/${name}`,root),{method:'POST',headers:admin,body:JSON.stringify(args),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(10000)});
  if(!r.ok)throw new Error('RPC_FAILED');return r.json() as Promise<unknown>;};
 try{
  const check=await rpc('coaching_access_code_redeem',{p_student_number:body.studentNumber,p_code:body.code}) as {ok?:boolean;studentId?:string;codeId?:string;purpose?:string;loginEmail?:string|null}|null;
  if(!check?.ok||typeof check.studentId!=='string'||typeof check.codeId!=='string'||!['recovery','activation'].includes(check.purpose??''))return deny(400,'CODE_NOT_ACCEPTED');
  const activation=check.purpose==='activation';
  // Activation: the internal address is <StudentID>@student-id.invalid (reserved domain, never mailed); the Auth user
  // gets the Student's permanent id, so every existing record already belongs to it.
  if(activation&&(typeof check.loginEmail!=='string'||check.loginEmail!==`${body.studentNumber}@student-id.invalid`)){await rpc('coaching_access_code_finish',{p_code_id:check.codeId,p_success:false}).catch(()=>null);return deny(503,'AUTH_UNAVAILABLE');}
  let changed=false;
  try{
   const r=activation
    ?await fetch(new URL('/auth/v1/admin/users',root),{method:'POST',headers:admin,body:JSON.stringify({id:check.studentId,email:check.loginEmail,email_confirm:true,password:body.password}),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(12000)})
    :await fetch(new URL(`/auth/v1/admin/users/${check.studentId}`,root),{method:'PUT',headers:admin,body:JSON.stringify({password:body.password}),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(12000)});
   if(activation&&r.ok){const u=await r.clone().json().catch(()=>null) as {id?:string}|null;if(u?.id!==check.studentId){changed=false;await rpc('coaching_access_code_finish',{p_code_id:check.codeId,p_success:false}).catch(()=>null);return deny(502,'AUTH_LINK_UNCONFIRMED');}}
   changed=r.ok;
   if(!changed){await rpc('coaching_access_code_finish',{p_code_id:check.codeId,p_success:false}).catch(()=>null);return deny(r.status===422?400:503,r.status===422?'PASSWORD_REJECTED':'AUTH_UNAVAILABLE');}
  }catch{if(!changed)await rpc('coaching_access_code_finish',{p_code_id:check.codeId,p_success:false}).catch(()=>null);return deny(503,'AUTH_UNAVAILABLE');}
  await rpc('coaching_access_code_finish',{p_code_id:check.codeId,p_success:true}).catch(()=>null);
  return reply(200,{success:true,data:{changed:true,activated:activation}});
 }catch{return deny(503,'AUTH_UNAVAILABLE');}
}
