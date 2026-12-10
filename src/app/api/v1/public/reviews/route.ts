import {createHmac} from 'node:crypto';
import {allowedBrowserMutation,safeSupabaseAuthConfig} from '@/server/browser-session.mjs';
import {authAdminHeaders} from '@/server/auth-admin-headers.mjs';
import {parseReviewBody} from '@/server/review-submission.mjs';
import {rateLimited} from '@/server/public-verify';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'};
const reply=(status:number,body:Record<string,unknown>)=>Response.json(body,{status,headers});
const deny=(status:number,code:string)=>reply(status,{success:false,error:{code}});
const KNOWN=new Set(['REVIEWS_CLOSED','TOO_MANY_REVIEWS','REVIEW_QUEUE_FULL','INVALID_REVIEW']);

/** Website review form. Nothing is published here: the review waits for a Teacher's approval in Website Admin → Reviews. */
export async function POST(request:Request){
 if(!allowedBrowserMutation({method:'POST',origin:request.headers.get('origin'),url:request.url,marker:request.headers.get('x-musa-ui'),fetchSite:request.headers.get('sec-fetch-site')}))return deny(403,'CSRF_CHECK_FAILED');
 if(!/^application\/json(?:;\s*charset=utf-8)?$/i.test(request.headers.get('content-type')||''))return deny(415,'INVALID_CONTENT_TYPE');
 if(process.env.COACHING_ENABLE_MUTATION_APIS!=='enabled-after-db-verification')return deny(503,'WRITE_SERVICE_UNAVAILABLE');
 const ip=(request.headers.get('x-forwarded-for')??'').split(',')[0].trim()||'local';
 if(rateLimited('review:'+ip,4,30*60000))return deny(429,'TOO_MANY_REVIEWS');
 const raw=await request.text();if(raw.length>4000)return deny(413,'BODY_TOO_LARGE');
 let input:unknown;try{input=JSON.parse(raw);}catch{return deny(400,'INVALID_REVIEW');}
 const review=parseReviewBody(input);
 // A bot gets the same answer as a person, so it learns nothing; nothing is stored.
 if(review==='BOT')return reply(200,{success:true,data:{status:'pending'}});
 if(!review)return deny(400,'INVALID_REVIEW');
 const key=process.env.SUPABASE_AUTH_ADMIN_KEY,admin=authAdminHeaders(key);if(!admin||!key)return deny(503,'REVIEW_SERVICE_UNAVAILABLE');
 let root:URL|string;try{({root}=safeSupabaseAuthConfig(process.env));}catch{return deny(503,'REVIEW_SERVICE_UNAVAILABLE');}
 // Only a keyed hash of the address is stored, for the 3-per-day limit.
 const source=createHmac('sha256',key).update('review-source:'+ip).digest('hex');
 try{
  const r=await fetch(new URL('/rest/v1/rpc/coaching_review_submit',root),{method:'POST',headers:admin,cache:'no-store',redirect:'error',signal:AbortSignal.timeout(10000),
   body:JSON.stringify({p_author:review.author,p_relationship:review.relationship,p_student_context:review.studentContext,p_rating:review.rating,p_title:review.title,p_body:review.body,p_contact:review.contact,p_source_hash:source})});
  if(!r.ok){const e=await r.json().catch(()=>null) as {message?:string}|null;const code=String(e?.message??'');return deny(code==='TOO_MANY_REVIEWS'?429:code==='REVIEWS_CLOSED'?403:400,KNOWN.has(code)?code:'REVIEW_NOT_SAVED');}
  return reply(200,{success:true,data:{status:'pending'}});
 }catch{return deny(503,'REVIEW_SERVICE_UNAVAILABLE');}
}
