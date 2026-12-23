import {resolveTemporaryPassword} from '@/server/student-temporary-password.mjs';
import {NextRequest,NextResponse} from 'next/server';
import {verifyActiveActor} from '@/server/http/production-read-adapter';
import {readTeacherAccess} from '@/server/staff-access.mjs';
import {COOKIE_NAME,allowedBrowserMutation,safeSupabaseAuthConfig,validAccessToken,verifyLoginBody} from '@/server/browser-session.mjs';
import {isStudentNumber,resolveStudentLoginEmail} from '@/server/student-number-login.mjs';
import {rateLimited} from '@/server/public-verify';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const deny=(status:number,code:string)=>NextResponse.json({success:false,error:{code}},{status,headers:{'Cache-Control':'no-store'}});
export async function POST(request:NextRequest){
 if(!allowedBrowserMutation({method:'POST',origin:request.headers.get('origin'),url:request.url,marker:request.headers.get('x-musa-ui'),fetchSite:request.headers.get('sec-fetch-site')}))return deny(403,'CSRF_CHECK_FAILED');
 if(!/^application\/json(?:;\s*charset=utf-8)?$/i.test(request.headers.get('content-type')||''))return deny(415,'INVALID_CONTENT_TYPE');
 let input:unknown;
 try{const text=await request.text();if(text.length>1024)return deny(413,'BODY_TOO_LARGE');input=JSON.parse(text);}catch{return deny(400,'INVALID_CREDENTIALS');}
 if(!verifyLoginBody(input))return deny(400,'INVALID_CREDENTIALS');
 // Password guessing: Supabase sees this server's address, not the visitor's, so limit here per visitor and per account.
 const ip=(request.headers.get('x-forwarded-for')??'').split(',')[0].trim()||'local';
 if(rateLimited('login-ip:'+ip,30,10*60000)||rateLimited('login-id:'+input.email.trim().toLowerCase(),10,15*60000))return deny(429,'TOO_MANY_ATTEMPTS');
 try{
  const {root,key}=safeSupabaseAuthConfig(process.env);
  const byStudentNumber=isStudentNumber(input.email);
  const email=byStudentNumber?await resolveStudentLoginEmail(input.email,{root,adminKey:process.env.SUPABASE_AUTH_ADMIN_KEY}):input.email;
  // First-login password (name + Student ID) or a pre-rule reset (Student ID alone) resolves to the reset secret.
  const password=byStudentNumber&&(input.password===input.email||input.password.trim().endsWith(input.email))?await resolveTemporaryPassword(input.email,{root,adminKey:process.env.SUPABASE_AUTH_ADMIN_KEY,typed:input.password}):input.password;
  const res=await fetch(new URL('/auth/v1/token?grant_type=password',root),{method:'POST',headers:{apikey:key,'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify({email,password}),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(12000)});
  if(!res.ok)return deny(res.status===400||res.status===401?401:503,res.status===400||res.status===401?'INVALID_CREDENTIALS':'AUTH_UNAVAILABLE');
  const payload:unknown=await res.json();
  if(!payload||typeof payload!=='object'||Array.isArray(payload))return deny(503,'AUTH_UNAVAILABLE');
  const token=Reflect.get(payload,'access_token');const expires=Reflect.get(payload,'expires_in');
  if(!validAccessToken(token)||!Number.isSafeInteger(expires)||expires<30||expires>86400)return deny(503,'AUTH_UNAVAILABLE');
  const actor=await verifyActiveActor(token,true); // Signed Auth identity + active DB role (not role from /token response).
  if(byStudentNumber&&actor.role!=='student')return deny(401,'INVALID_CREDENTIALS');
  const result=NextResponse.json({success:true,data:{role:actor.role,userId:actor.userId,...(actor.role==='teacher'?{access:await readTeacherAccess(token,safeSupabaseAuthConfig(process.env)).catch(()=>null)}:{}),expiresIn:Math.min(expires,3600),...(actor.mustChangePassword?{mustChangePassword:true}:{})}},{headers:{'Cache-Control':'no-store'}});
  result.cookies.set(COOKIE_NAME,token,{httpOnly:true,secure:process.env.NODE_ENV==='production',sameSite:'strict',path:'/',maxAge:Math.min(expires,3600)});
  return result;
 }catch(e){const status=e&&typeof e==='object'&&'status' in e?Reflect.get(e,'status'):null;return e instanceof Error&&e.message==='INVALID_CREDENTIALS'?deny(401,'INVALID_CREDENTIALS'):status===403?deny(403,'ACCOUNT_NOT_ACTIVE'):status===401?deny(401,'INVALID_CREDENTIALS'):deny(503,'AUTH_UNAVAILABLE');}
}
