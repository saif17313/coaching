import 'server-only';
import 'regenerator-runtime/runtime.js';
import {createHash,randomUUID} from 'node:crypto';
import {verifyActiveActor} from './production-read-adapter';
import {allowedBrowserMutation,safeSupabaseAuthConfig} from '../browser-session.mjs';
import {bearer,callRpc,deny} from './management-route';
import {isUuid} from '../management-commands.mjs';
import {renderPaperPdf} from '../pdf/paper-pdf.mjs';

const BUCKET='educentre-question-media';
const NO_STORE={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'};
const gate=()=>process.env.COACHING_ENABLE_MUTATION_APIS==='enabled-after-db-verification';
type Ctx<T>={params:Promise<T>};
async function teacher(request:Request){const auth=bearer(request);if(!auth)return {error:deny(401,'UNAUTHORIZED')};
 try{const actor=await verifyActiveActor(auth.slice(7));if(actor.role!=='teacher')return {error:deny(403,'TEACHER_ONLY')};return {auth,actor};}catch{return {error:deny(401,'UNAUTHORIZED')};}}

/** Detects the real image type from bytes; the declared type must agree. */
function sniff(b:Uint8Array):'image/jpeg'|'image/png'|null{
 if(b.length>3&&b[0]===0xff&&b[1]===0xd8&&b[2]===0xff)return 'image/jpeg';
 if(b.length>8&&b[0]===0x89&&b[1]===0x50&&b[2]===0x4e&&b[3]===0x47)return 'image/png';
 return null;
}
function dims(b:Uint8Array,type:string):{w:number;h:number}|null{
 if(type==='image/png'&&b.length>24){const v=new DataView(b.buffer,b.byteOffset);return {w:v.getUint32(16),h:v.getUint32(20)};}
 if(type==='image/jpeg'){let i=2;while(i+9<b.length){if(b[i]!==0xff){i++;continue;}const m=b[i+1],len=(b[i+2]<<8)|b[i+3];
  if(m>=0xc0&&m<=0xcf&&m!==0xc4&&m!==0xc8&&m!==0xcc)return {h:(b[i+5]<<8)|b[i+6],w:(b[i+7]<<8)|b[i+8]};i+=2+len;}}
 return null;
}

/** POST raw JPEG/PNG (already compressed and EXIF-free from the browser canvas). Stored privately, then registered. */
export async function uploadQuestionMedia(request:Request){
 if(!allowedBrowserMutation({method:'POST',origin:request.headers.get('origin'),url:request.url,marker:request.headers.get('x-musa-ui'),fetchSite:request.headers.get('sec-fetch-site')}))return deny(403,'CSRF_CHECK_FAILED');
 if(!gate())return deny(503,'WRITE_SERVICE_UNAVAILABLE');
 const t=await teacher(request);if(t.error)return t.error;
 const id=request.headers.get('x-media-id')??'',op=request.headers.get('idempotency-key')??'',alt=decodeURIComponent(request.headers.get('x-media-alt')??'').slice(0,200);
 if(!isUuid(id)||!isUuid(op))return deny(400,'INVALID_MEDIA');
 const declared=(request.headers.get('content-type')??'').split(';')[0];
 const length=Number(request.headers.get('content-length')??'0');if(length>2097152)return deny(413,'BODY_TOO_LARGE');
 const bytes=new Uint8Array(await request.arrayBuffer());if(!bytes.length||bytes.length>2097152)return deny(413,'BODY_TOO_LARGE');
 const type=sniff(bytes);if(!type||type!==declared)return deny(415,'INVALID_MEDIA');
 const d=dims(bytes,type);if(!d||d.w<1||d.h<1||d.w>8000||d.h>8000)return deny(400,'INVALID_MEDIA');
 const ext=type==='image/png'?'png':'jpg',key=`${t.actor.userId}/${id}.${ext}`;
 const {root,key:anon}=safeSupabaseAuthConfig(process.env);
 const up=await fetch(new URL(`/storage/v1/object/${BUCKET}/${key.split('/').map(encodeURIComponent).join('/')}`,root),{method:'POST',
  headers:{apikey:anon,Authorization:t.auth,'Content-Type':type,'x-upsert':'false'},body:bytes,cache:'no-store',redirect:'error',signal:AbortSignal.timeout(25000)});
 if(!up.ok&&up.status!==409){const body=await up.json().catch(()=>null);if(!(body&&(body.statusCode==='409'||body.error==='Duplicate')))return deny(503,'MEDIA_STORAGE_UNAVAILABLE');}
 const sha=createHash('sha256').update(bytes).digest('hex');
 const r=await callRpc(t.auth,'coaching_question_media_register',{p_id:id,p_ext:ext,p_size:bytes.length,p_sha256:sha,p_width:d.w,p_height:d.h,p_alt:alt,p_operation_id:op});
 return r.ok?Response.json({success:true,data:r.body},{headers:NO_STORE}):deny(r.status,r.code);
}

async function readMedia(auth:string,id:string):Promise<{bytes:Uint8Array;contentType:string}|null>{
 const meta=await callRpc(auth,'coaching_question_media_key',{p_id:id});if(!meta.ok)return null;
 const m=meta.body as {key:string;contentType:string};
 const {root,key:anon}=safeSupabaseAuthConfig(process.env);
 const r=await fetch(new URL(`/storage/v1/object/authenticated/${BUCKET}/${m.key.split('/').map(encodeURIComponent).join('/')}`,root),{headers:{apikey:anon,Authorization:auth},cache:'no-store',redirect:'error',signal:AbortSignal.timeout(20000)});
 if(!r.ok)return null;const bytes=new Uint8Array(await r.arrayBuffer());if(bytes.length>2097152)return null;
 return {bytes,contentType:m.contentType};
}

/** GET a private question image (Teacher only). */
export async function getQuestionMedia(request:Request,context:Ctx<{mediaId:string}>){
 const t=await teacher(request);if(t.error)return t.error;
 const {mediaId}=await context.params;if(!isUuid(mediaId))return deny(400,'INVALID_MEDIA');
 const m=await readMedia(t.auth,mediaId);if(!m)return deny(404,'MEDIA_NOT_FOUND');
 return new Response(m.bytes as BodyInit,{headers:{...NO_STORE,'Content-Type':m.contentType,'Content-Length':String(m.bytes.length)}});
}

/** GET /api/v1/teacher/papers/[paperId]/pdf?kind=paper|key&sets=<id,id>&download=1 */
export async function paperPdf(request:Request,context:Ctx<{paperId:string}>){
 const t=await teacher(request);if(t.error)return t.error;
 const {paperId}=await context.params;const q=new URL(request.url).searchParams;
 const kind=q.get('kind')??'paper';if(!isUuid(paperId)||!['paper','key'].includes(kind))return deny(400,'INVALID_FILTER');
 const setIds=(q.get('sets')??'').split(',').filter(Boolean);if(setIds.length>200||setIds.some(s=>!isUuid(s)))return deny(400,'INVALID_FILTER');
 const r=await callRpc(t.auth,'coaching_paper_get',{p_paper_id:paperId,p_set_ids:setIds.length?setIds:null});if(!r.ok)return deny(r.status,r.code);
 const paper=r.body as Parameters<typeof renderPaperPdf>[0]&{title:string;sets:unknown[]};
 if(!paper.sets.length)return deny(404,'SET_NOT_FOUND');
 const origin=(process.env.PUBLIC_SITE_ORIGIN||new URL(request.url).origin).replace(/\/$/,'');
 const cache=new Map<string,Promise<{bytes:Uint8Array;contentType:string}|null>>();
 const bytes=await renderPaperPdf(paper,{kind:kind as 'paper'|'key',origin,loadImage:(id:string)=>{if(!isUuid(id))return Promise.resolve(null);if(!cache.has(id))cache.set(id,readMedia(t.auth,id));return cache.get(id)!;}});
 const safe=paper.title.replace(/[^\p{L}\p{N}]+/gu,'-').replace(/^-|-$/g,'').slice(0,60)||'paper';
 const file=`${safe}-${kind==='key'?'answer-key':'question-paper'}${setIds.length===1?'':'-sets'}.pdf`;
 return new Response(bytes as BodyInit,{headers:{...NO_STORE,'Content-Type':'application/pdf','Content-Length':String(bytes.length),
  'Content-Disposition':`${q.get('download')==='1'?'attachment':'inline'}; filename="${encodeURIComponent(file).replace(/%/g,'_')}"; filename*=UTF-8''${encodeURIComponent(file)}`}});
}
export const newId=()=>randomUUID();
