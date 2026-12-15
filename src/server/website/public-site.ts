import {validateCmsDesign} from '@/client/cms-design.mjs';
import type {CmsDesign} from '@/client/cms-design.mjs';
import 'server-only';
import {unstable_cache} from 'next/cache';
import {validateCmsFields} from '@/client/cms-fields.mjs';
export type SiteItem={id:string;order:number;title:string;description:string;mediaId:string|null;url:string|null;metadata?:Record<string,unknown>;design?:CmsDesign};
export type SiteSection={id:string;kind:string;order:number;heading:string;body:string;items:SiteItem[];sectionKey?:string;content?:Record<string,unknown>;design?:CmsDesign};
export type SitePage={schemaVersion:1;slug:string;revision:number;title:string;seoTitle:string;seoDescription:string;sections:SiteSection[]};
export type SiteSettings={revision:number;settings:{siteTitle:string;tagline:string;footerText:string;contactEmail:string;contactPhone:string|null;logoMediaId:string|null}};
export type NavItem={slug:string;title:string};
function config(){const raw=process.env.SUPABASE_URL,key=process.env.SUPABASE_ANON_KEY;
 if(!raw||!key||key.length>4096||/[\x00-\x20\x7f]/.test(key))return null;
 let root:URL;try{root=new URL(raw);}catch{return null;}
 const hosted=root.protocol==='https:'&&/^[a-z0-9-]+\.supabase\.co$/.test(root.hostname)&&!root.port;
 const local=process.env.NODE_ENV==='development'&&process.env.COACHING_LOCAL_SUPABASE_TESTING==='allow-loopback-54321'&&root.protocol==='http:'&&root.hostname==='127.0.0.1'&&root.port==='54321';
 if(!(hosted||local)||root.username||root.password||root.pathname!=='/'||root.search||root.hash)return null;return {root,key};}
async function rpc(name:string,args:Record<string,unknown>):Promise<unknown>{
 if(!['coaching_cms_public_fingerprint','coaching_cms_get_published_page','coaching_cms_get_published_settings','coaching_cms_public_navigation','coaching_public_reviews','coaching_public_courses'].includes(name))return null;
 const c=config();if(!c)return null;
 try{return await cachedRpc(name,JSON.stringify(args));}catch{return null;}
}
// Published data is cached for 60 s (and cleared on every publish, see public-cache.ts), so pages render without
// waiting on the database. Failures throw inside the cached function, so an error is never cached.
const cachedRpc=unstable_cache(async(name:string,body:string)=>{const c=config();if(!c)throw Error('NO_CONFIG');
 const res=await fetch(new URL(`/rest/v1/rpc/${name}`,c.root),{method:'POST',headers:{apikey:c.key,Authorization:`Bearer ${c.key}`,'Content-Type':'application/json'},body,cache:'no-store',redirect:'error',signal:AbortSignal.timeout(7000)});
 if(!res.ok)throw Error('RPC_'+res.status);return await res.json() as unknown;},['public-site-rpc'],{revalidate:60,tags:['public-site']});
export async function publicRevisionFingerprint():Promise<string|null>{
 const value=await rpc('coaching_cms_public_fingerprint',{});
 if(!value||typeof value!=='object')return null;
 const token=Reflect.get(value,'fingerprint');return typeof token==='string'&&/^[0-9a-f]{32}$/.test(token)?token:null;
}
export async function publicPage(slug:string):Promise<SitePage|null>{
 if(!/^[a-z][a-z0-9-]{1,62}$/.test(slug)||slug.includes('--')||slug.endsWith('-'))return null;
 const d=await rpc('coaching_cms_get_published_page',{p_slug:slug});
 if(!d||typeof d!=='object'||Array.isArray(d))return null;
 const p=d as Partial<SitePage>;
 if(p.schemaVersion!==1||p.slug!==slug||!Number.isSafeInteger(p.revision)||typeof p.title!=='string'||typeof p.seoTitle!=='string'||!Array.isArray(p.sections)||p.sections.length>60)return null;
 for(const s of p.sections){if(!s||typeof s!=='object'||s.design!==undefined&&!validateCmsDesign(s.design)||typeof s.kind!=='string'||typeof s.heading!=='string'||typeof s.body!=='string'||!Array.isArray(s.items)||s.items.length>100||s.sectionKey&&!validateCmsFields(s.sectionKey,s.content))return null;
  if(s.items.some(i=>i.design!==undefined&&!validateCmsDesign(i.design)||i.metadata&&(!s.sectionKey||!validateCmsFields(s.sectionKey,i.metadata,true))))return null;
 }
 return withBatchCourses(await withSubmittedReviews(p as SitePage));
}
export async function publicSettings():Promise<SiteSettings|null>{const d=await rpc('coaching_cms_get_published_settings',{});
 if(!d||typeof d!=='object'||Array.isArray(d))return null;const s=d as Partial<SiteSettings>;
 if(!s.settings||typeof s.settings.siteTitle!=='string'||typeof s.settings.footerText!=='string')return null;return s as SiteSettings;
}
export async function publicNavigation():Promise<NavItem[]>{const d=await rpc('coaching_cms_public_navigation',{});
 if(!d||typeof d!=='object'||!Array.isArray((d as {items?:unknown}).items))return [];
 const v=(d as {items:unknown[]}).items;
 if(v.length>50)return [];
 const seen=new Set<string>();const items:NavItem[]=[];
 for(const item of v){if(!item||typeof item!=='object'||Array.isArray(item))return [];const x=item as Partial<NavItem>;
  if(typeof x.slug!=='string'||!/^[a-z][a-z0-9-]{1,62}$/.test(x.slug)||x.slug.endsWith('-')||x.slug.includes('--')||seen.has(x.slug)||typeof x.title!=='string'||x.title.length>160)return [];
  seen.add(x.slug);items.push({slug:x.slug,title:x.title});}
 return items;
}

export type PublicReview={id:string;author:string;relationship:string;studentContext:string;rating:number;title:string;body:string;date:string;featured:boolean};
const UUID_RE=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const okText=(v:unknown,max:number)=>typeof v==='string'&&v.length<=max;
/** Reviews sent from the website form and approved by a Teacher (featured first). Never includes the contact number. */
export async function publicReviews():Promise<{open:boolean;items:PublicReview[]}>{
 const d=await rpc('coaching_public_reviews',{p_limit:60}) as {open?:unknown;items?:unknown}|null;
 if(!d||typeof d!=='object'||!Array.isArray(d.items))return {open:false,items:[]};
 const items=(d.items as Record<string,unknown>[]).filter(r=>r&&typeof r==='object'&&UUID_RE.test(String(r.id))&&okText(r.author,80)&&['Student','Father','Mother','Guardian','Parent'].includes(String(r.relationship))
  &&okText(r.studentContext,80)&&Number.isInteger(r.rating)&&Number(r.rating)>=1&&Number(r.rating)<=5&&okText(r.title,100)&&okText(r.body,800)&&/^\d{4}-\d{2}-\d{2}$/.test(String(r.date))&&typeof r.featured==='boolean') as unknown as PublicReview[];
 return {open:d.open===true,items};
}
/** Approved website reviews join the Reviews page catalogue; featured ones also join the home page selection. */
async function withSubmittedReviews(page:SitePage):Promise<SitePage>{
 // The Reviews page catalogue: the typed section, or the classic reviews section of older sites.
 const catalog=page.sections.find(s=>s.sectionKey==='REVIEWS_ITEMS')??(page.slug==='reviews'?page.sections.find(s=>s.kind==='reviews'):undefined),featured=page.sections.find(s=>s.sectionKey==='HOME_TESTIMONIALS');
 if(!catalog&&!featured)return page;
 const {items}=await publicReviews();if(!items.length)return page;
 const sections=page.sections.map(s=>{
  if(s===catalog){const start=s.items.reduce((m,i)=>Math.max(m,i.order),0)+1;
   const extra:SiteItem[]=items.filter(r=>!s.items.some(i=>i.id===r.id)).map((r,n)=>({id:r.id,order:r.featured?n-100:start+n,title:r.title,description:r.body,mediaId:null,url:null,
    metadata:{author:r.author,relationship:r.relationship,studentContext:r.studentContext,reviewDate:r.date,rating:r.rating,approved:true,consent:true}}));
   // Featured website reviews sort before the office's own cards (negative order), the rest after.
   return {...s,items:[...s.items,...extra]};}
  if(s===featured){const ids=Array.isArray(s.content?.selectedTestimonialIds)?(s.content!.selectedTestimonialIds as string[]):[];
   const add=items.filter(r=>r.featured&&!ids.includes(r.id)).map(r=>r.id);
   return add.length?{...s,content:{...s.content,selectedTestimonialIds:[...add,...ids]}}:s;}
  return s;});
 return {...page,sections};
}

/** Batches the Website Admin chose to show ("Courses on website"), as course cards. Presentation fields only. */
export type PublicCourse={id:string;name:string;subject:string;level:string;session:string;description:string;coverMediaId:string|null;scheduleDays:number[];classStartMinute:number|null;classEndMinute:number|null;startsOn:string|null;endsOn:string|null;admissionOpen:boolean;status:string;featured:boolean;order:number;monthlyFeeMinor:number|null;admissionFeeMinor:number|null};
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const str=(v:unknown,max:number)=>typeof v==='string'?v.slice(0,max):'';
const num=(v:unknown)=>typeof v==='number'&&Number.isFinite(v)?v:null;
export async function publicCourses():Promise<PublicCourse[]>{
 const d=await rpc('coaching_public_courses',{});
 if(!Array.isArray(d))return [];
 return d.slice(0,60).flatMap(raw=>{if(!raw||typeof raw!=='object')return [];const r=raw as Record<string,unknown>;
  if(typeof r.id!=='string'||!UUID.test(r.id)||typeof r.name!=='string'||!r.name.trim())return [];
  return [{id:r.id,name:str(r.name,160),subject:str(r.subject,120),level:str(r.level,80),session:str(r.session,80),description:str(r.description,2000),
   coverMediaId:typeof r.coverMediaId==='string'&&UUID.test(r.coverMediaId)?r.coverMediaId:null,scheduleDays:Array.isArray(r.scheduleDays)?r.scheduleDays.filter((x):x is number=>Number.isInteger(x)&&x>=0&&x<=6):[],
   classStartMinute:num(r.classStartMinute),classEndMinute:num(r.classEndMinute),startsOn:typeof r.startsOn==='string'?r.startsOn:null,endsOn:typeof r.endsOn==='string'?r.endsOn:null,
   admissionOpen:r.admissionOpen===true,status:str(r.status,20),featured:r.featured===true,order:num(r.order)??0,monthlyFeeMinor:num(r.monthlyFeeMinor),admissionFeeMinor:num(r.admissionFeeMinor)}];});
}
const DAYS=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
const clockText=(m:number)=>{const h=Math.floor(m/60),mm=m%60,ap=h>=12?'PM':'AM';return `${((h+11)%12)+1}:${String(mm).padStart(2,'0')} ${ap}`;};
const monthText=(iso:string|null)=>{if(!iso||!/^\d{4}-\d{2}/.test(iso))return '';const [y,m]=iso.split('-').map(Number);return new Date(Date.UTC(y,m-1,1)).toLocaleString('en-GB',{month:'short',year:'numeric',timeZone:'UTC'});};
const taka=(minor:number|null)=>minor===null?'':'৳'+Math.round(minor/100).toLocaleString('en-IN');
export function courseItem(c:PublicCourse,order:number):SiteItem{
 const days=[...c.scheduleDays].sort((a,b)=>((a+1)%7)-((b+1)%7)).map(d=>DAYS[d]).join(', ');
 const time=c.classStartMinute!==null&&c.classEndMinute!==null?`${clockText(c.classStartMinute)}–${clockText(c.classEndMinute)}`:'';
 const span=[monthText(c.startsOn),monthText(c.endsOn)].filter(Boolean).join(' – ');
 const features=[c.monthlyFeeMinor!==null?`Monthly fee ${taka(c.monthlyFeeMinor)}`:'',c.admissionFeeMinor?`Admission fee ${taka(c.admissionFeeMinor)}`:'',c.session?`Session ${c.session}`:'',c.admissionOpen?'Admission open':'Admission closed'].filter(Boolean);
 const description=c.description.trim()||[c.subject,c.level].filter(Boolean).join(' · ');
 return {id:c.id,order,title:c.name,description,mediaId:c.coverMediaId,url:null,metadata:{target:c.level,examType:c.subject,schedule:[days,time].filter(Boolean).join(' · '),duration:span,features}};
}
/** Course sections on the Courses page and the homepage show the chosen batches when any are chosen. */
async function withBatchCourses(page:SitePage):Promise<SitePage>{
 if(page.slug!=='courses'&&page.slug!=='home')return page;
 const courses=await publicCourses();if(!courses.length)return page;
 const all=courses.map((c,i)=>courseItem(c,i));
 const featured=courses.some(c=>c.featured)?courses.filter(c=>c.featured).map(c=>c.id):all.map(c=>c.id);
 const homeItems=all.filter(c=>featured.includes(c.id));
 return {...page,sections:page.sections.map(s=>{
  if(s.sectionKey==='HOME_FEATURED_COURSES')return {...s,content:{...(s.content??{}),selectedCourseIds:featured}};
  if(s.kind!=='courses')return s;
  return {...s,items:page.slug==='home'?homeItems:all};
 })};
}
