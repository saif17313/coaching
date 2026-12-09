import {allowedBrowserMutation,safeSupabaseAuthConfig} from '@/server/browser-session.mjs';
import {rateLimited} from '@/server/public-verify';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'};
const deny=(status:number,code:string)=>Response.json({success:false,error:{code}},{status,headers});
// The same reply whether or not the address has an account (no account discovery).
const sent=()=>Response.json({success:true,data:{sent:true}},{headers});

/**
 * Email reset link for accounts that sign in with a real email (staff/admin, or Students who linked an email).
 * Supabase Auth sends the link; it returns to /portal/accept-invite, which recognises a recovery link.
 * Internal Student-ID logins (*.invalid) never receive mail — those Students use an office code instead.
 */
export async function POST(request:Request){
 if(!allowedBrowserMutation({method:'POST',origin:request.headers.get('origin'),url:request.url,marker:request.headers.get('x-musa-ui'),fetchSite:request.headers.get('sec-fetch-site')}))return deny(403,'CSRF_CHECK_FAILED');
 if(!/^application\/json(?:;\s*charset=utf-8)?$/i.test(request.headers.get('content-type')||''))return deny(415,'INVALID_CONTENT_TYPE');
 const ip=(request.headers.get('x-forwarded-for')??'').split(',')[0].trim()||'local';
 if(rateLimited('reset-ip:'+ip,5,15*60000))return deny(429,'TOO_MANY_ATTEMPTS');
 const raw=await request.text();if(raw.length>400)return deny(413,'BODY_TOO_LARGE');
 let input:unknown;try{input=JSON.parse(raw);}catch{return deny(400,'INVALID_EMAIL');}
 const email=input&&typeof input==='object'&&!Array.isArray(input)&&Object.keys(input).join(',')==='email'?String(Reflect.get(input,'email')).trim().toLowerCase():'';
 if(!/^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,63}$/.test(email)||email.length>254)return deny(400,'INVALID_EMAIL');
 if(email.endsWith('.invalid'))return sent();
 if(rateLimited('reset-email:'+email,3,60*60000))return sent();
 const origin=process.env.NODE_ENV==='development'?new URL(request.url).origin:process.env.COACHING_PORTAL_ORIGIN;
 if(!origin||!/^https?:\/\/[^/]+$/.test(origin)||(process.env.NODE_ENV!=='development'&&!origin.startsWith('https://')))return deny(503,'PORTAL_ORIGIN_NOT_CONFIGURED');
 try{
  const {root,key}=safeSupabaseAuthConfig(process.env);
  const url=new URL('/auth/v1/recover',root);url.searchParams.set('redirect_to',origin+'/portal/accept-invite');
  const r=await fetch(url,{method:'POST',headers:{apikey:key,'Content-Type':'application/json'},body:JSON.stringify({email}),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(12000)});
  if(r.status===429)return deny(429,'TOO_MANY_ATTEMPTS');
  return sent();
 }catch{return deny(503,'AUTH_UNAVAILABLE');}
}
