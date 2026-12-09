import {NextRequest,NextResponse} from 'next/server';
import {verifyActiveActor} from '@/server/http/production-read-adapter';
import {COOKIE_NAME,allowedBrowserMutation,safeSupabaseAuthConfig,validAccessToken} from '@/server/browser-session.mjs';
import {authAdminHeaders} from '@/server/auth-admin-headers.mjs';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const deny=(status:number,code:string)=>Response.json({success:false,error:{code}},{status,headers:{'Cache-Control':'no-store'}});
export async function POST(request:NextRequest){
 if(!allowedBrowserMutation({method:'POST',origin:request.headers.get('origin'),url:request.url,marker:request.headers.get('x-musa-ui'),fetchSite:request.headers.get('sec-fetch-site')}))return deny(403,'CSRF_CHECK_FAILED');
 if(request.headers.get('content-type')!=='application/json')return deny(415,'INVALID_CONTENT_TYPE');
 const token=request.cookies.get(COOKIE_NAME)?.value;if(!validAccessToken(token))return deny(401,'UNAUTHORIZED');
 try{
  const actor=await verifyActiveActor(token,true);
  if(actor.role!=='student'||!actor.mustChangePassword)return deny(403,'PASSWORD_CHANGE_NOT_REQUIRED');
  const raw=await request.text();if(raw.length>1024)return deny(413,'BODY_TOO_LARGE');
  let input;try{input=JSON.parse(raw);}catch{return deny(400,'INVALID_INPUT');}
  if(!input||Object.keys(input).join(',')!=='password'||typeof input.password!=='string'||input.password.length<12||input.password.length>128||!/[a-z]/.test(input.password)||!/[A-Z]/.test(input.password)||!/[0-9]/.test(input.password)||!/[!@#$%^&*()_+={}\[\]:;<>?,.\/~`|\\-]/.test(input.password))return deny(400,'WEAK_PASSWORD');
  const {root,key}=safeSupabaseAuthConfig(process.env),admin=authAdminHeaders(process.env.SUPABASE_AUTH_ADMIN_KEY);
  if(!admin)return deny(503,'AUTH_UNAVAILABLE');
  const userUrl=new URL('/auth/v1/admin/users/'+actor.userId,root);
  const current=await fetch(userUrl,{headers:admin,cache:'no-store',redirect:'error',signal:AbortSignal.timeout(10000)});
  if(!current.ok)return deny(503,'AUTH_UNAVAILABLE');
  const user=await current.json();if(user.id!==actor.userId||user.app_metadata?.must_change_password!==true)return deny(409,'RESET_CHANGED');
  // Change the password and clear the gate in ONE Auth update: a partial failure
  // must never leave the temporary ID password active with the gate cleared.
  const changed=await fetch(userUrl,{method:'PUT',headers:admin,body:JSON.stringify({password:input.password,app_metadata:{...user.app_metadata,must_change_password:false}}),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(10000)});
  if(!changed.ok)return deny(changed.status===422?400:503,changed.status===422?'WEAK_PASSWORD':'AUTH_UNAVAILABLE');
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
