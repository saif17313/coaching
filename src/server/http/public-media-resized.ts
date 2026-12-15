import 'server-only';
import sharp from 'sharp';
import {readObject} from './production-cms-media';

/**
 * Published CMS image at a fixed width (WebP). Same published-media check as /api/v1/public/media/<id>
 * (coaching_media_resolve returns null for drafts, archived or unpublished media). Short shared caching only,
 * so unpublishing takes effect within minutes. Widths are a fixed allowlist to keep the cache small.
 */
export const WIDTHS=[320,480,640,800,960,1280,1920] as const;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const deny=(status:number)=>new Response(null,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
async function resolve(mediaId:string):Promise<{key:string;contentType:string}|null>{
 const raw=process.env.SUPABASE_URL,anon=process.env.SUPABASE_ANON_KEY;if(!raw||!anon)return null;
 const res=await fetch(new URL('/rest/v1/rpc/coaching_media_resolve',raw),{method:'POST',headers:{apikey:anon,Authorization:`Bearer ${anon}`,'Content-Type':'application/json'},
  body:JSON.stringify({p_media_id:mediaId}),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(8000)});
 if(!res.ok)return null;const body=await res.json().catch(()=>null) as {key?:string;contentType?:string}|null;
 return body&&typeof body.key==='string'&&typeof body.contentType==='string'?{key:body.key,contentType:body.contentType}:null;
}
export async function resizedPublicMedia(request:Request,{params}:{params:Promise<{mediaId:string;width:string}>}){
 const {mediaId,width}=await params;const w=Number(width);
 if(request.method!=='GET'||!UUID.test(mediaId)||!WIDTHS.includes(w as typeof WIDTHS[number])||new URL(request.url).search)return deny(400);
 try{
  const meta=await resolve(mediaId);if(!meta)return deny(404);
  const original=await readObject({key:meta.key});
  const out=await sharp(original,{limitInputPixels:40_000_000}).rotate().resize({width:w,withoutEnlargement:true}).webp({quality:76,effort:4}).toBuffer();
  return new Response(new Uint8Array(out),{status:200,headers:{'Content-Type':'image/webp','Content-Length':String(out.length),
   'Cache-Control':'public, max-age=600, s-maxage=3600, stale-while-revalidate=86400','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; sandbox",'Content-Disposition':'inline'}});
 }catch{return deny(404);}
}
