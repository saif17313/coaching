import {NextRequest,NextResponse} from 'next/server';
import {COOKIE_NAME,allowedBrowserMutation,safeSupabaseAuthConfig,validAccessToken} from './server/browser-session.mjs';
import {adminOnlyTeacherRequest,readTeacherAccess} from './server/staff-access.mjs';

const refuse=(status:number,code:string)=>NextResponse.json({success:false,error:{code}},{status,headers:{'Cache-Control':'no-store'}});

/** Existing bearer clients retain their explicit header. Browser cookie is read only here. */
export async function proxy(req:NextRequest){
 const token=req.cookies.get(COOKIE_NAME)?.value;
 // Admin-only teacher requests: a staff account is refused here, before any route runs (cookie or bearer alike).
 const bearer=/^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/.exec(req.headers.get('authorization')??'')?.[1];
 const caller=bearer??(validAccessToken(token)?token:undefined);
 if(caller&&adminOnlyTeacherRequest(req.method,req.nextUrl.pathname)){
  try{if(await readTeacherAccess(caller,safeSupabaseAuthConfig(process.env))==='staff')return refuse(403,'ADMIN_ONLY');}
  catch{return refuse(503,'ACCESS_CHECK_UNAVAILABLE');}
 }
 if(!validAccessToken(token)||req.headers.has('authorization'))return NextResponse.next();
 if(!allowedBrowserMutation({method:req.method,origin:req.headers.get('origin'),url:req.url,marker:req.headers.get('x-musa-ui'),fetchSite:req.headers.get('sec-fetch-site')})){
  return refuse(403,'CSRF_CHECK_FAILED');
 }
 const headers=new Headers(req.headers);
 headers.set('authorization',`Bearer ${token}`);
 headers.delete('cookie'); // Downstream handlers only require verified bearer; do not forward cookie.
 return NextResponse.next({request:{headers}});
}
export const config={matcher:['/api/v1/teacher/:path*','/api/v1/student/:path*']};
