import {NextRequest,NextResponse} from 'next/server';
import {verifyActiveActor} from '@/server/http/production-read-adapter';
import {COOKIE_NAME,allowedBrowserMutation,safeSupabaseAuthConfig,validAccessToken} from '@/server/browser-session.mjs';
import {authAdminHeaders} from '@/server/auth-admin-headers.mjs';
import {ownPasswordProblem,updateOwnPassword} from '@/server/own-password-change.mjs';
import {rateLimited} from '@/server/public-verify';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const deny=(status:number,code:string)=>Response.json({success:false,error:{code}},{status,headers:{'Cache-Control':'no-store'}});
/** First sign-in (temporary password, gate must be cleared) and, later, a teacher's or Student's own password change. */
export async function POST(request:NextRequest){
 if(!allowedBrowserMutation({method:'POST',origin:request.headers.get('origin'),url:request.url,marker:request.headers.get('x-musa-ui'),fetchSite:request.headers.get('sec-fetch-site')}))return deny(403,'CSRF_CHECK_FAILED');
 if(request.headers.get('content-type')!=='application/json')return deny(415,'INVALID_CONTENT_TYPE');
 const token=request.cookies.get(COOKIE_NAME)?.value;if(!validAccessToken(token))return deny(401,'UNAUTHORIZED');
 try{
  const actor=await verifyActiveActor(token,true);
  const firstSignIn=actor.mustChangePassword===true;
  if(firstSignIn&&actor.role!=='student')return deny(403,'ACCOUNT_NOT_ACTIVE');
  if(!firstSignIn&&rateLimited('own-password:'+actor.userId,10,15*60000))return deny(429,'TOO_MANY_ATTEMPTS');
  const raw=await request.text();if(raw.length>1024)return deny(413,'BODY_TOO_LARGE');
  let input;try{input=JSON.parse(raw);}catch{return deny(400,'INVALID_INPUT');}
  if(!input||Object.keys(input).join(',')!=='password'||typeof input.password!=='string')return deny(400,'INVALID_INPUT');
  const shape=ownPasswordProblem(actor.role,input.password);if(shape)return deny(400,shape);
  const {root,key}=safeSupabaseAuthConfig(process.env);
  const updateOwn=async()=>{const refused=await updateOwnPassword({root,key,token,userId:actor.userId,password:input.password});return refused?deny(refused.status,refused.code):Response.json({success:true},{headers:{'Cache-Control':'no-store'}});};
  if(actor.role==='teacher')return await updateOwn();
  const admin=authAdminHeaders(process.env.SUPABASE_AUTH_ADMIN_KEY);
  if(!admin)return deny(503,'AUTH_UNAVAILABLE');
  const userUrl=new URL('/auth/v1/admin/users/'+actor.userId,root);
  const current=await fetch(userUrl,{headers:admin,cache:'no-store',redirect:'error',signal:AbortSignal.timeout(10000)});
  if(!current.ok)return deny(503,'AUTH_UNAVAILABLE');
  const user=await current.json();if(user.id!==actor.userId||(user.app_metadata?.must_change_password===true)!==firstSignIn)return deny(409,'RESET_CHANGED');
  // Owner rule: the new password must not be the old one the Student knows (name + Student ID, or the plain ID).
  const read=async(path:string)=>{const r=await fetch(new URL(path,root),{headers:admin,cache:'no-store',redirect:'error',signal:AbortSignal.timeout(10000)});if(!r.ok)throw Error('LOOKUP_FAILED');const rows=await r.json();return Array.isArray(rows)?rows[0]:undefined;};
  const [profile,admission]=await Promise.all([read(`/rest/v1/profiles?select=full_name&id=eq.${actor.userId}&limit=1`),read(`/rest/v1/student_admission_details?select=admission_roll&student_id=eq.${actor.userId}&limit=1`)]);
  const idFromLogin=/^(\d{4,10})@student-id\.invalid$/.exec(String(user.email??''))?.[1];
  const studentNumbers=new Set([admission?.admission_roll,idFromLogin].filter((v):v is string=>typeof v==='string'&&v.length>0));
  if(ownPasswordProblem('student',input.password,studentNumbers,String(profile?.full_name??'')))return deny(400,'SAME_AS_OLD_PASSWORD');
  if(!firstSignIn)return await updateOwn();
  // Change the password and clear the gate in ONE Auth update: a partial failure
  // must never leave the temporary ID password active with the gate cleared.
  const changed=await fetch(userUrl,{method:'PUT',headers:admin,body:JSON.stringify({password:input.password,app_metadata:{...user.app_metadata,must_change_password:false}}),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(10000)});
  // 422 = the Supabase Auth password policy (dashboard setting) is stricter than the owner's 8-character rule.
  if(!changed.ok)return deny(changed.status===422?400:503,changed.status===422?'AUTH_POLICY_STRICTER':'AUTH_UNAVAILABLE');
  const saved=await changed.json();if(saved.id!==actor.userId||saved.app_metadata?.must_change_password!==false)return deny(503,'AUTH_UNAVAILABLE');
  // Auth revokes the old session after an admin password update. Issue a fresh,
  // verified cookie so the student does not enter the portal with a stale token.
  const signedIn=await fetch(new URL('/auth/v1/token?grant_type=password',root),{method:'POST',headers:{apikey:key,'Content-Type':'application/json'},body:JSON.stringify({email:user.email,password:input.password}),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(12000)});
  if(!signedIn.ok)return deny(503,'PASSWORD_SAVED_SIGN_IN_AGAIN');
  const session=await signedIn.json();if(!validAccessToken(session.access_token)||!Number.isSafeInteger(session.expires_in)||session.expires_in<30||session.expires_in>86400)return deny(503,'PASSWORD_SAVED_SIGN_IN_AGAIN');
  const verified=await verifyActiveActor(session.access_token);if(verified.userId!==actor.userId)return deny(503,'AUTH_UNAVAILABLE');
  const response=NextResponse.json({success:true},{headers:{'Cache-Control':'no-store'}});
  response.cookies.set(COOKIE_NAME,session.access_token,{httpOnly:true,secure:process.env.NODE_ENV==='production',sameSite:'strict',path:'/',maxAge:Math.min(session.expires_in,3600)});
  return response;
 }catch{return deny(503,'PASSWORD_CHANGE_UNAVAILABLE');}
}
