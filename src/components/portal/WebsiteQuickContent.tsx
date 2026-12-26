'use client';
import {shrinkImage} from '@/client/shrink-image';
import {useCallback,useEffect,useState,type FormEvent,type ReactNode} from 'react';
import {cmsFetch,validateCmsPage} from '@/client/cms-studio.mjs';
import {readApiJson,MAX_UPLOAD_BYTES} from '@/client/api-response.mjs';
import {friendlyError,managementCommand,managementRead} from '@/client/management-api';
import './website-quick.css';
import {headerSafe} from './website-tasks';

type Item={id:string;order:number;title:string;description:string;url:string|null;mediaId:string|null;visible:boolean;metadata?:Record<string,unknown>};
type Section={id:string;kind:string;order:number;sectionKey?:string;heading:string;items:Item[];content?:Record<string,unknown>};
type Page={id:string;slug:string;title:string;draftRevision:number;publishedRevision:number|null;sections:Section[]};
type Review={id:string;author:string;relationship:string;studentContext:string;rating:number;title:string;body:string;contact:string;status:string;featured:boolean;createdAt:string};
type Inbox={open:boolean;counts:Record<'pending'|'approved'|'rejected'|'hidden',number>;items:Review[]};
type Tool='inbox'|'review'|'student'|'news';
const dhakaToday=()=>new Date(Date.now()+6*3600000).toISOString().slice(0,10);

/* ---------- CMS helpers: one fresh read per step, so the optimistic revision is always current. ---------- */
async function freshPage(slug:string):Promise<Page>{
 const list=(await cmsFetch('pages') as {items?:{id:string;slug:string;status:string}[]}).items??[];
 const row=list.find(r=>r.slug===slug&&r.status!=='archived');
 if(!row)throw Error(`ওয়েবসাইটে “${slug}” পাতা এখনও নেই। admin-কে বলুন পুরো এডিটরে পাতাটা যোগ করতে।`);
 return validateCmsPage(await cmsFetch('page',{pageId:row.id})) as Page;
}
async function step(page:Page,kind:Parameters<typeof cmsFetch>[0],params:Record<string,unknown>&{payload:Record<string,unknown>}):Promise<Page>{
 await cmsFetch(kind,{...params,pageId:page.id,payload:{...params.payload,expectedRevision:page.draftRevision}});
 return validateCmsPage(await cmsFetch('page',{pageId:page.id})) as Page;
}
/** Publishes only when the page had no other unpublished draft edits, so nobody's half-finished work goes live by accident. */
// Pages a quick update saved as a draft only (they already had other unpublished edits). The form then offers "Publish now",
// so a quick update never silently stays off the website (owner, 2026-12-19: "content does not change").
const held=new Set<string>();
async function finish(page:Page,clean:boolean){if(clean)await cmsFetch('publish',{pageId:page.id,payload:{expectedRevision:page.draftRevision}});else held.add(page.slug);return clean;}
async function publishHeld(){for(const slug of [...held]){const page=await freshPage(slug);if(page.publishedRevision!==page.draftRevision)await cmsFetch('publish',{pageId:page.id,payload:{expectedRevision:page.draftRevision}});held.delete(slug);}}
async function addCard(slug:string,key:string,kind:string,card:{title:string;description:string},metadata:Record<string,unknown>,mediaId:string|null){
 let page=await freshPage(slug);const clean=page.publishedRevision===page.draftRevision;
 const section=page.sections.find(s=>s.sectionKey===key)??page.sections.find(s=>s.kind===kind);
 if(!section)throw Error(`“${page.title}” পাতায় এই অংশটা এখনও নেই। admin-কে বলুন পুরো এডিটরে যোগ করতে।`);
 const order=Math.max(-1,...section.items.map(i=>i.order))+1;if(order>1000||section.items.length>=100)throw Error('এই অংশে ১০০টা হয়ে গেছে। আগে পুরনো কিছু সরান।');
 // A classic (untyped) section gets its structured type first, so author, rating, year and so on are kept.
 if(!section.sectionKey){page=await step(page,'fields',{sectionId:section.id,payload:{sectionKey:key,content:{},itemId:null}});section.sectionKey=key;}
 const itemId=crypto.randomUUID();
 page=await step(page,'item',{sectionId:section.id,itemId,payload:{order,title:card.title,description:card.description,url:null,visible:true}});
 if(section.sectionKey)page=await step(page,'fields',{sectionId:section.id,payload:{sectionKey:section.sectionKey,content:metadata,itemId}});
 if(mediaId)page=await step(page,'attach',{itemId,mediaId,payload:{mediaId}});
 return {itemId,published:await finish(page,clean),pageTitle:page.title};
}
async function featureOnHome(itemId:string,period:string,carousel:boolean){
 let page=await freshPage('home');const clean=page.publishedRevision===page.draftRevision;let changed=false;
 let top=page.sections.find(s=>s.sectionKey==='HOME_TOP_STUDENTS');
 // First Wall of Fame entry: add the home section that shows it.
 if(period&&!top){const sid=crypto.randomUUID(),order=Math.max(-1,...page.sections.map(s=>s.order))+1;
  page=await step(page,'section',{sectionId:sid,payload:{kind:'results',order,heading:'Celebrating excellence',body:'',visible:true}});
  page=await step(page,'fields',{sectionId:sid,payload:{sectionKey:'HOME_TOP_STUDENTS',content:{months:[]},itemId:null}});top=page.sections.find(s=>s.id===sid);}
 if(period&&top){const months=Array.isArray(top.content?.months)?(top.content!.months as {title?:string;description?:string;selectedStudentIds?:string[]}[]).map(m=>({...m})):[];
  const at=months.findIndex(m=>(m.title??'').trim().toLowerCase()===period.trim().toLowerCase());
  if(at>=0){const ids=months[at].selectedStudentIds??[];if(ids.length>=30)throw Error(`“${period}” already shows 30 students.`);months[at]={...months[at],selectedStudentIds:[...ids,itemId]};}
  else{if(months.length>=30)throw Error('The Wall of Fame already has 30 periods. Remove an old one first.');months.unshift({title:period.trim(),description:'',selectedStudentIds:[itemId]});}
  page=await step(page,'fields',{sectionId:top.id,payload:{sectionKey:'HOME_TOP_STUDENTS',content:{...top.content,months},itemId:null}});changed=true;}
 const success=page.sections.find(s=>s.sectionKey==='HOME_STUDENT_SUCCESS');
 if(carousel&&success){const ids=Array.isArray(success.content?.selectedStudentIds)?success.content!.selectedStudentIds as string[]:[];
  page=await step(page,'fields',{sectionId:success.id,payload:{sectionKey:'HOME_STUDENT_SUCCESS',content:{...success.content,selectedStudentIds:[itemId,...ids].slice(0,30)},itemId:null}});changed=true;}
 return changed?finish(page,clean):true;
}
async function uploadPhoto(original:File,alt:string):Promise<string>{const file=await shrinkImage(original);
 if(!['image/jpeg','image/png','image/webp','image/avif'].includes(file.type)||!file.size||file.size>MAX_UPLOAD_BYTES)throw Error('৪ MB-র কম JPEG, PNG বা WebP ছবি দিন।');
 const r=await fetch('/api/v1/teacher/website/media/upload',{method:'POST',headers:{'Content-Type':file.type,'x-musa-ui':'1','Idempotency-Key':crypto.randomUUID(),'x-media-id':crypto.randomUUID(),'x-media-alt':headerSafe(alt)},body:file});
 const j=await readApiJson(r,{rejectHttpErrors:false}) as {success?:boolean;data?:{id?:string};error?:{code?:string}}|null;
 if(!r.ok||!j?.success||typeof j.data?.id!=='string')throw Error('ছবি তোলা যায়নি ('+(j?.error?.code??r.status)+')। আবার চেষ্টা করুন।');
 return j.data.id;
}
const done=(published:boolean,what:string,page:string)=>published?`${what} এখন ওয়েবসাইটে দেখাচ্ছে ✓`:`${what} “${page}” পাতার খসড়ায় রাখা হল। ওই পাতায় আরও কিছু বদল প্রকাশের অপেক্ষায় আছে, তাই নিচের “এখনই প্রকাশ করুন” চাপুন।`;

/** Task-first Website Admin: the everyday updates in one place, each a short form. */
export function WebsiteQuickContent({blocked,onChanged}:{blocked:boolean;onChanged:()=>void}){
 const [tool,setTool]=useState<Tool|null>(null),[pending,setPending]=useState<number|null>(null);
 const refreshCount=useCallback(()=>{managementRead<Inbox>('review-inbox',{status:'pending',limit:1,offset:0}).then(i=>setPending(i.counts.pending)).catch(()=>setPending(null));},[]);
 useEffect(()=>{refreshCount();},[refreshCount]);
 const cards:[Tool,string,string,string][]=[['inbox','💬','রিভিউ অনুমোদন',pending===null?'ওয়েবসাইট থেকে আসা রিভিউ':pending?`${pending}টা অনুমোদনের অপেক্ষায়`:'নতুন রিভিউ নেই'],
  ['review','⭐','রিভিউ যোগ করুন','নিজে পাওয়া অভিভাবক বা ছাত্রের রিভিউ'],['student','🏆','ফল দেখান','ভালো ফল করা ছাত্রের কার্ড'],['news','📰','নোটিশ দিন','খবর, অনুষ্ঠান বা সাফল্য']];
 return <section className="wq" aria-labelledby="wq-title">
  <div className="wq-head"><span className="portal-kicker">সহজ কাজ</span><h2 id="wq-title">কী বদলাবেন?</h2><p>প্রতিটা ফর্ম ঠিক পাতায় কার্ড যোগ করে প্রকাশ করে। নকশা বদলাতে নিচের পাতার তালিকা।</p></div>
  <div className="wq-grid">{cards.map(([id,icon,title,hint])=><button key={id} type="button" className={'wq-card'+(tool===id?' is-on':'')} aria-expanded={tool===id} onClick={()=>setTool(tool===id?null:id)}>
   <span className="wq-icon" aria-hidden="true">{icon}</span><strong>{title}</strong><small>{hint}</small>{id==='inbox'&&!!pending&&<b className="wq-badge">{pending}</b>}</button>)}</div>
  {blocked&&tool&&tool!=='inbox'&&<p className="portal-alert" role="alert">নিচের এডিটরে যা বদলেছেন আগে রাখুন বা বাতিল করুন।</p>}
  {tool==='inbox'&&<ReviewInbox onCount={setPending}/>}
  {tool==='review'&&!blocked&&<ReviewForm onDone={onChanged}/>}
  {tool==='student'&&!blocked&&<StudentForm onDone={onChanged}/>}
  {tool==='news'&&!blocked&&<NewsForm onDone={onChanged}/>}
 </section>;
}

function Shell({title,children,onSubmit,busy,error,notice,submit}:{title:string;children:ReactNode;onSubmit:()=>Promise<void>;busy:boolean;error:string;notice:string;submit:string}){
 // Both remember which notice they belong to, so a new quick update starts clean.
 const [publishing,setPublishing]=useState(false),[publishedFor,setPublishedFor]=useState(''),[failure,setFailure]=useState({notice:'',text:''});
 const published=Boolean(notice)&&publishedFor===notice?'প্রকাশ হল, ওয়েবসাইটে দেখাচ্ছে ✓':'',publishError=failure.notice===notice?failure.text:'';
 const waiting=Boolean(notice)&&!published&&held.size>0;
 const publishNow=async()=>{setPublishing(true);setFailure({notice:'',text:''});try{await publishHeld();setPublishedFor(notice);}catch(e){setFailure({notice,text:friendlyError((e as Error).message)});}finally{setPublishing(false);}};
 return <form className="wq-form" onSubmit={(e:FormEvent)=>{e.preventDefault();void onSubmit();}}><h3>{title}</h3><fieldset disabled={busy}>{children}</fieldset>
  {error&&<p className="portal-alert" role="alert">{error}</p>}{notice&&<p className="portal-success" role="status">{published||notice}</p>}
  {waiting&&<div className="wq-held"><p>এই পাতায় আগের কিছু বদলও রাখা আছে। এখন প্রকাশ করলে সব একসাথে ওয়েবসাইটে যাবে।</p><button type="button" className="portal-primary" disabled={publishing} onClick={()=>void publishNow()}>{publishing?'প্রকাশ হচ্ছে…':'🚀 এখনই প্রকাশ করুন'}</button></div>}
  {publishError&&<p className="portal-alert" role="alert">{publishError}</p>}
  <div className="wq-actions"><button className="portal-primary" disabled={busy}>{busy?'প্রকাশ হচ্ছে…':submit}</button></div></form>;
}
const Photo=({onFile}:{onFile:(f:File|null)=>void})=><label className="wq-field">ছবি (না দিলেও চলে)<input type="file" accept="image/jpeg,image/png,image/webp,image/avif" onChange={e=>onFile(e.target.files?.[0]??null)}/><small>যার ছবি তার (বা অভিভাবকের) অনুমতি নিয়ে দিন।</small></label>;
function useRun(){const [busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const run=async(fn:()=>Promise<string>)=>{setBusy(true);setError('');setNotice('');try{setNotice(await fn());return true;}catch(e){setError(friendlyError((e as Error).message));return false;}finally{setBusy(false);}};
 return {busy,error,notice,run};}

export function ReviewForm({onDone}:{onDone:()=>void}){
 const empty={author:'',relationship:'Father',studentContext:'',rating:5,title:'',body:''};const [f,setF]=useState(empty),[photo,setPhoto]=useState<File|null>(null);const {busy,error,notice,run}=useRun();
 return <Shell title="নিজে পাওয়া রিভিউ যোগ করুন" busy={busy} error={error} notice={notice} submit="রিভিউ প্রকাশ করুন" onSubmit={async()=>{if(await run(async()=>{
   if(f.author.trim().length<2||f.body.trim().length<10)throw Error('নাম আর রিভিউ লিখুন।');
   const mediaId=photo?await uploadPhoto(photo,`${f.author.trim()} photo`):null;
   const r=await addCard('reviews','REVIEWS_ITEMS','reviews',{title:f.title.trim(),description:f.body.trim()},{author:f.author.trim(),relationship:f.relationship,studentContext:f.studentContext.trim(),reviewDate:dhakaToday(),rating:f.rating,approved:true,consent:true},mediaId);
   return done(r.published,'রিভিউটা',r.pageTitle);})){setF(empty);setPhoto(null);onDone();}}}>
  <div className="wq-two"><label className="wq-field">নাম *<input required maxLength={80} value={f.author} onChange={e=>setF({...f,author:e.target.value})}/></label>
   <label className="wq-field">কে লিখেছেন<select value={f.relationship} onChange={e=>setF({...f,relationship:e.target.value})}>{([['Father','বাবা'],['Mother','মা'],['Guardian','অভিভাবক'],['Parent','মা-বাবা'],['Student','ছাত্র']] as const).map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label></div>
  <div className="wq-two"><label className="wq-field">শ্রেণি / ব্যাচ (অনুমতি নিয়ে)<input maxLength={160} value={f.studentContext} placeholder="e.g. SSC 2026" onChange={e=>setF({...f,studentContext:e.target.value})}/></label>
   <div className="wq-field">কত তারা<div className="wq-stars" role="radiogroup" aria-label="Rating">{[1,2,3,4,5].map(n=><button key={n} type="button" role="radio" aria-checked={f.rating===n} aria-label={`${n} stars`} className={n<=f.rating?'is-on':''} onClick={()=>setF({...f,rating:n})}>★</button>)}</div></div></div>
  <label className="wq-field">শিরোনাম<input maxLength={160} value={f.title} placeholder="যেমন: ছেলে এখন অঙ্ক ভালোবাসে" onChange={e=>setF({...f,title:e.target.value})}/></label>
  <label className="wq-field">রিভিউ *<textarea required rows={4} maxLength={2000} value={f.body} onChange={e=>setF({...f,body:e.target.value})}/></label>
  <Photo onFile={setPhoto}/>
 </Shell>;
}

export function StudentForm({onDone}:{onDone:()=>void}){
 const blank=()=>({name:'',achievement:'',examType:'SSC',year:dhakaToday().slice(0,4),institution:'',period:'',carousel:true});const [f,setF]=useState(blank),[photo,setPhoto]=useState<File|null>(null);const {busy,error,notice,run}=useRun();
 const [periods,setPeriods]=useState<string[]>([]);
 useEffect(()=>{freshPage('home').then(p=>{const top=p.sections.find(s=>s.sectionKey==='HOME_TOP_STUDENTS');const m=Array.isArray(top?.content?.months)?(top!.content!.months as {title?:string}[]).map(x=>x.title??'').filter(Boolean):[];setPeriods(m);}).catch(()=>{});},[]);
 return <Shell title="ভালো ফল করা ছাত্র যোগ করুন" busy={busy} error={error} notice={notice} submit="ওয়েবসাইটে দেখান" onSubmit={async()=>{if(await run(async()=>{
   if(f.name.trim().length<2||f.achievement.trim().length<2)throw Error('ছাত্রের নাম আর ফল লিখুন।');
   const mediaId=photo?await uploadPhoto(photo,`${f.name.trim()} photo`):null;
   const r=await addCard('results','RESULTS_STUDENTS','results',{title:f.name.trim(),description:''},{achievement:f.achievement.trim(),examType:f.examType.trim(),year:f.year.trim(),institution:f.institution.trim(),verified:true,demo:false},mediaId);
   const home=f.period.trim()||f.carousel?await featureOnHome(r.itemId,f.period,f.carousel):true;
   return done(r.published&&home,'ছাত্রের কার্ড',r.published?'Home':r.pageTitle);})){setF(blank());setPhoto(null);onDone();}}}>
  <div className="wq-two"><label className="wq-field">ছাত্রের নাম *<input required maxLength={160} value={f.name} onChange={e=>setF({...f,name:e.target.value})}/></label>
   <label className="wq-field">ফল *<input required maxLength={1000} value={f.achievement} placeholder="যেমন GPA 5.00, উচ্চতর গণিতে A+" onChange={e=>setF({...f,achievement:e.target.value})}/></label></div>
  <div className="wq-three"><label className="wq-field">পরীক্ষা<input maxLength={160} list="wq-exams" value={f.examType} onChange={e=>setF({...f,examType:e.target.value})}/><datalist id="wq-exams">{['SSC','JSC','Olympiad','Board scholarship'].map(x=><option key={x} value={x}/>)}</datalist></label>
   <label className="wq-field">সাল<input maxLength={160} inputMode="numeric" value={f.year} onChange={e=>setF({...f,year:e.target.value})}/></label>
   <label className="wq-field">স্কুল<input maxLength={160} value={f.institution} onChange={e=>setF({...f,institution:e.target.value})}/></label></div>
  <label className="wq-field">হোম পাতার সেরাদের তালিকা (না দিলে বাদ)<input maxLength={160} list="wq-periods" value={f.period} placeholder={periods[0]?`যেমন ${periods[0]}`:'যেমন SSC 2026'} onChange={e=>setF({...f,period:e.target.value})}/><datalist id="wq-periods">{periods.map(x=><option key={x} value={x}/>)}</datalist><small>আগের একটা বাছুন বা নতুন লিখুন।</small></label>
  <label className="wq-check"><input type="checkbox" checked={f.carousel} onChange={e=>setF({...f,carousel:e.target.checked})}/>হোম পাতার চলমান সাফল্যের সারিতেও দেখান</label>
  <Photo onFile={setPhoto}/>
 </Shell>;
}

export function NewsForm({onDone}:{onDone:()=>void}){
 const blank=()=>({title:'',excerpt:'',body:'',category:'Notice',date:dhakaToday(),location:'',featured:false});const [f,setF]=useState(blank),[photo,setPhoto]=useState<File|null>(null);const {busy,error,notice,run}=useRun();
 return <Shell title="ওয়েবসাইটে নোটিশ দিন" busy={busy} error={error} notice={notice} submit="নোটিশ প্রকাশ করুন" onSubmit={async()=>{if(await run(async()=>{
   if(f.title.trim().length<3||f.excerpt.trim().length<5)throw Error('শিরোনাম আর ছোট করে কী হয়েছে লিখুন।');
   const mediaId=photo?await uploadPhoto(photo,f.title.trim()):null;const d=new Date(f.date+'T00:00:00Z');
   const r=await addCard('news-events','NEWS_EVENTS_ITEMS','news',{title:f.title.trim(),description:f.excerpt.trim()},{category:f.category.trim(),date:f.date,month:Number.isNaN(d.getTime())?'':d.toLocaleDateString('en-GB',{month:'short',timeZone:'UTC'}),time:'',location:f.location.trim(),excerpt:f.excerpt.trim(),fullContent:f.body.trim(),isFeatured:f.featured},mediaId);
   return done(r.published,'নোটিশটা',r.pageTitle);})){setF(blank());setPhoto(null);onDone();}}}>
  <label className="wq-field">শিরোনাম *<input required maxLength={160} value={f.title} onChange={e=>setF({...f,title:e.target.value})}/></label>
  <div className="wq-three"><label className="wq-field">ধরন<input maxLength={160} list="wq-cats" value={f.category} onChange={e=>setF({...f,category:e.target.value})}/><datalist id="wq-cats">{['Notice','Event','Result','Admission','Holiday'].map(x=><option key={x} value={x}/>)}</datalist></label>
   <label className="wq-field">তারিখ<input type="date" value={f.date} onChange={e=>setF({...f,date:e.target.value})}/></label>
   <label className="wq-field">জায়গা (না দিলেও চলে)<input maxLength={160} value={f.location} onChange={e=>setF({...f,location:e.target.value})}/></label></div>
  <label className="wq-field">ছোট করে *<textarea required rows={2} maxLength={1000} value={f.excerpt} onChange={e=>setF({...f,excerpt:e.target.value})}/></label>
  <label className="wq-field">পুরো লেখা (না দিলেও চলে)<textarea rows={5} maxLength={12000} value={f.body} onChange={e=>setF({...f,body:e.target.value})}/></label>
  <label className="wq-check"><input type="checkbox" checked={f.featured} onChange={e=>setF({...f,featured:e.target.checked})}/>উপরে আলাদা করে দেখান</label>
  <Photo onFile={setPhoto}/>
 </Shell>;
}

const TABS:[keyof Inbox['counts'],string][]=[['pending','অপেক্ষায়'],['approved','ওয়েবসাইটে'],['hidden','লুকানো'],['rejected','বাদ']];
export function ReviewInbox({onCount}:{onCount:(n:number)=>void}){
 const [status,setStatus]=useState<keyof Inbox['counts']>('pending'),[data,setData]=useState<Inbox|null>(null),[busy,setBusy]=useState(''),[error,setError]=useState(''),[version,setVersion]=useState(0);
 useEffect(()=>{let live=true;managementRead<Inbox>('review-inbox',{status,limit:30,offset:0}).then(d=>{if(live){setData(d);onCount(d.counts.pending);setError('');}}).catch(e=>{if(live)setError(friendlyError((e as Error).message));});return()=>{live=false;};},[status,version,onCount]);
 async function act(id:string,action:string){setBusy(id+action);setError('');try{await managementCommand('review-decide',{reviewId:id,action});setVersion(v=>v+1);}catch(e){setError(friendlyError((e as Error).message));}finally{setBusy('');}}
 async function intake(open:boolean){setBusy('intake');try{await managementCommand('review-intake',{open});setVersion(v=>v+1);}catch(e){setError(friendlyError((e as Error).message));}finally{setBusy('');}}
 return <div className="wq-inbox">
  <div className="wq-inbox-head"><div className="wq-tabs" role="tablist">{TABS.map(([id,label])=><button key={id} type="button" role="tab" aria-selected={status===id} className={status===id?'is-on':''} onClick={()=>setStatus(id)}>{label}<b>{data?.counts[id]??'·'}</b></button>)}</div>
   {data&&<label className="v4-switch"><input type="checkbox" checked={data.open} disabled={busy==='intake'} onChange={e=>void intake(e.target.checked)}/><span>ওয়েবসাইটে রিভিউ লেখার ফর্ম {data.open?'খোলা':'বন্ধ'}</span></label>}</div>
  {error&&<p className="portal-alert" role="alert">{error}</p>}
  {!data&&!error&&<p role="status">রিভিউ আসছে…</p>}
  {data&&data.items.length===0&&<p className="wq-empty">{status==='pending'?'অপেক্ষায় কোনো রিভিউ নেই। ওয়েবসাইটের “রিভিউ লিখুন” ফর্ম থেকে নতুন রিভিউ এলে এখানে দেখাবে।':'এখানে কিছু নেই।'}</p>}
  <ul className="wq-reviews">{data?.items.map(r=><li key={r.id} className="wq-review">
   <div className="wq-review-top"><strong>{r.author}</strong><span className="wq-review-stars" aria-label={`${r.rating} of 5 stars`}>{'★'.repeat(r.rating)}<i>{'★'.repeat(5-r.rating)}</i></span>{r.featured&&<span className="wq-pill">হোম পাতায় দেখাচ্ছে</span>}</div>
   <small>{r.relationship}{r.studentContext?` · ${r.studentContext}`:''} · {new Date(r.createdAt).toLocaleDateString('en-GB',{timeZone:'Asia/Dhaka'})}{r.contact?` · 📞 ${r.contact} (গোপন)`:''}</small>
   {r.title&&<p className="wq-review-title">{r.title}</p>}<p>{r.body}</p>
   <div className="wq-review-actions">
    {r.status!=='approved'&&<button type="button" className="portal-primary" disabled={!!busy} onClick={()=>void act(r.id,'approve')}>✓ অনুমোদন দিন</button>}
    {r.status==='approved'&&<button type="button" className="portal-secondary" disabled={!!busy} onClick={()=>void act(r.id,r.featured?'unfeature':'feature')}>{r.featured?'হোম থেকে সরান':'★ হোম পাতায় দেখান'}</button>}
    {r.status==='approved'&&<button type="button" className="portal-secondary" disabled={!!busy} onClick={()=>void act(r.id,'hide')}>লুকান</button>}
    {r.status==='pending'&&<button type="button" className="portal-secondary mgmt-btn-danger" disabled={!!busy} onClick={()=>void act(r.id,'reject')}>বাদ দিন</button>}
   </div></li>)}</ul>
 </div>;
}

/** Owner's brief (পর্ব ৫): "ছবি দিন". A new photo album on the Gallery page, with one or more photos. */
export function PhotoForm({onDone}:{onDone:()=>void}){
 const blank=()=>({title:'',category:'',date:dhakaToday(),caption:''});const [f,setF]=useState(blank),[files,setFiles]=useState<File[]>([]);const {busy,error,notice,run}=useRun();
 return <Shell title="গ্যালারিতে ছবি দিন" busy={busy} error={error} notice={notice} submit="ছবি প্রকাশ করুন" onSubmit={async()=>{if(await run(async()=>{
   if(f.title.trim().length<2)throw Error('অ্যালবামের নাম লিখুন, যেমন “বার্ষিক পুরস্কার ২০২৬”।');
   if(!files.length)throw Error('অন্তত একটা ছবি বাছুন।');
   if(files.length>20)throw Error('একবারে ২০টার বেশি ছবি না।');
   const images:{mediaId:string;alt:string;caption:string}[]=[];
   for(const [i,file] of files.entries())images.push({mediaId:await uploadPhoto(file,`${f.title.trim()} ${i+1}`),alt:`${f.title.trim()} ${i+1}`,caption:i===0?f.caption.trim():''});
   const r=await addCard('gallery','GALLERY_ALBUMS','gallery',{title:f.title.trim(),description:f.caption.trim()},{category:f.category.trim(),date:f.date,images,videoUrl:''},images[0].mediaId);
   return done(r.published,'ছবিগুলো',r.pageTitle);})){setF(blank());setFiles([]);onDone();}}}>
  <label className="wq-field">অ্যালবামের নাম *<input required maxLength={160} value={f.title} placeholder="যেমন বার্ষিক পুরস্কার ২০২৬" onChange={e=>setF({...f,title:e.target.value})}/></label>
  <div className="wq-two"><label className="wq-field">ধরন (না দিলেও চলে)<input maxLength={160} list="wq-gal" value={f.category} onChange={e=>setF({...f,category:e.target.value})}/><datalist id="wq-gal">{['Classroom','Event','Result','Prize'].map(x=><option key={x} value={x}/>)}</datalist></label>
   <label className="wq-field">তারিখ<input type="date" value={f.date} onChange={e=>setF({...f,date:e.target.value})}/></label></div>
  <label className="wq-field">ছবির নিচে লেখা (না দিলেও চলে)<input maxLength={500} value={f.caption} onChange={e=>setF({...f,caption:e.target.value})}/></label>
  <label className="wq-field">ছবি * (একসাথে কয়েকটা বাছা যায়)<input type="file" multiple accept="image/jpeg,image/png,image/webp,image/avif" onChange={e=>setFiles([...(e.target.files??[])])}/><small>{files.length?`${files.length}টা ছবি বাছা হয়েছে। `:''}ছাত্রের ছবি দিলে অভিভাবকের অনুমতি নিয়ে দিন।</small></label>
 </Shell>;
}
