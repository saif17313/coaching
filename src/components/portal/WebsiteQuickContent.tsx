'use client';
import {shrinkImage} from '@/client/shrink-image';
import {useCallback,useEffect,useState,type FormEvent,type ReactNode} from 'react';
import {cmsFetch,validateCmsPage} from '@/client/cms-studio.mjs';
import {readApiJson,MAX_UPLOAD_BYTES} from '@/client/api-response.mjs';
import {friendlyError,managementCommand,managementRead} from '@/client/management-api';
import './website-quick.css';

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
 if(!row)throw Error(`The website has no “${slug}” page yet. Add it in Website Admin → Website overview → Add a page.`);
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
 if(!section)throw Error(`The “${page.title}” page has no ${kind} section yet. Add one in Website Admin first.`);
 const order=Math.max(-1,...section.items.map(i=>i.order))+1;if(order>1000||section.items.length>=100)throw Error('This section is full (100 cards). Remove old cards first.');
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
 if(!['image/jpeg','image/png','image/webp','image/avif'].includes(file.type)||!file.size||file.size>MAX_UPLOAD_BYTES)throw Error('Choose a JPEG, PNG or WebP photo up to 4 MB.');
 const r=await fetch('/api/v1/teacher/website/media/upload',{method:'POST',headers:{'Content-Type':file.type,'x-musa-ui':'1','Idempotency-Key':crypto.randomUUID(),'x-media-id':crypto.randomUUID(),'x-media-alt':alt.slice(0,200)},body:file});
 const j=await readApiJson(r,{rejectHttpErrors:false}) as {success?:boolean;data?:{id?:string};error?:{code?:string}}|null;
 if(!r.ok||!j?.success||typeof j.data?.id!=='string')throw Error('The photo could not be uploaded ('+(j?.error?.code??r.status)+').');
 return j.data.id;
}
const done=(published:boolean,what:string,page:string)=>published?`${what} is live on the website.`:`${what} was saved to the “${page}” page draft. That page has other unpublished edits, so publish it from Website overview when ready.`;

/** Task-first Website Admin: the everyday updates in one place, each a short form. */
export function WebsiteQuickContent({blocked,onChanged}:{blocked:boolean;onChanged:()=>void}){
 const [tool,setTool]=useState<Tool|null>(null),[pending,setPending]=useState<number|null>(null);
 const refreshCount=useCallback(()=>{managementRead<Inbox>('review-inbox',{status:'pending',limit:1,offset:0}).then(i=>setPending(i.counts.pending)).catch(()=>setPending(null));},[]);
 useEffect(()=>{refreshCount();},[refreshCount]);
 const cards:[Tool,string,string,string][]=[['inbox','💬','Reviews inbox',pending===null?'Approve reviews sent from the website':pending?`${pending} waiting for approval`:'No new reviews'],
  ['review','⭐','Add a review','A guardian or Student review you received'],['student','🏆','Add a top student','Result card + Wall of Fame on the home page'],['news','📰','Add news','Notice, event or achievement news']];
 return <section className="wq" aria-labelledby="wq-title">
  <div className="wq-head"><span className="portal-kicker">QUICK UPDATES</span><h2 id="wq-title">What would you like to update?</h2><p>Each form adds the card to the right page and publishes it. Use the page list below for layout and detailed editing.</p></div>
  <div className="wq-grid">{cards.map(([id,icon,title,hint])=><button key={id} type="button" className={'wq-card'+(tool===id?' is-on':'')} aria-expanded={tool===id} onClick={()=>setTool(tool===id?null:id)}>
   <span className="wq-icon" aria-hidden="true">{icon}</span><strong>{title}</strong><small>{hint}</small>{id==='inbox'&&!!pending&&<b className="wq-badge">{pending}</b>}</button>)}</div>
  {blocked&&tool&&tool!=='inbox'&&<p className="portal-alert" role="alert">Save or reset the edits in the editor below first.</p>}
  {tool==='inbox'&&<ReviewInbox onCount={setPending}/>}
  {tool==='review'&&!blocked&&<ReviewForm onDone={onChanged}/>}
  {tool==='student'&&!blocked&&<StudentForm onDone={onChanged}/>}
  {tool==='news'&&!blocked&&<NewsForm onDone={onChanged}/>}
 </section>;
}

function Shell({title,children,onSubmit,busy,error,notice,submit}:{title:string;children:ReactNode;onSubmit:()=>Promise<void>;busy:boolean;error:string;notice:string;submit:string}){
 // Both remember which notice they belong to, so a new quick update starts clean.
 const [publishing,setPublishing]=useState(false),[publishedFor,setPublishedFor]=useState(''),[failure,setFailure]=useState({notice:'',text:''});
 const published=Boolean(notice)&&publishedFor===notice?'Published — the website now shows it ✓':'',publishError=failure.notice===notice?failure.text:'';
 const waiting=Boolean(notice)&&!published&&held.size>0;
 const publishNow=async()=>{setPublishing(true);setFailure({notice:'',text:''});try{await publishHeld();setPublishedFor(notice);}catch(e){setFailure({notice,text:friendlyError((e as Error).message)});}finally{setPublishing(false);}};
 return <form className="wq-form" onSubmit={(e:FormEvent)=>{e.preventDefault();void onSubmit();}}><h3>{title}</h3><fieldset disabled={busy}>{children}</fieldset>
  {error&&<p className="portal-alert" role="alert">{error}</p>}{notice&&<p className="portal-success" role="status">{published||notice}</p>}
  {waiting&&<div className="wq-held"><p>This page also has earlier saved edits. Publish it now to show everything on the website.</p><button type="button" className="portal-primary" disabled={publishing} onClick={()=>void publishNow()}>{publishing?'Publishing…':'🚀 Publish now'}</button></div>}
  {publishError&&<p className="portal-alert" role="alert">{publishError}</p>}
  <div className="wq-actions"><button className="portal-primary" disabled={busy}>{busy?'Publishing…':submit}</button></div></form>;
}
const Photo=({onFile}:{onFile:(f:File|null)=>void})=><label className="wq-field">Photo (optional)<input type="file" accept="image/jpeg,image/png,image/webp,image/avif" onChange={e=>onFile(e.target.files?.[0]??null)}/><small>Only with the person’s (or guardian’s) permission.</small></label>;
function useRun(){const [busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const run=async(fn:()=>Promise<string>)=>{setBusy(true);setError('');setNotice('');try{setNotice(await fn());return true;}catch(e){setError(friendlyError((e as Error).message));return false;}finally{setBusy(false);}};
 return {busy,error,notice,run};}

function ReviewForm({onDone}:{onDone:()=>void}){
 const empty={author:'',relationship:'Father',studentContext:'',rating:5,title:'',body:''};const [f,setF]=useState(empty),[photo,setPhoto]=useState<File|null>(null);const {busy,error,notice,run}=useRun();
 return <Shell title="Add a review" busy={busy} error={error} notice={notice} submit="Publish review" onSubmit={async()=>{if(await run(async()=>{
   if(f.author.trim().length<2||f.body.trim().length<10)throw Error('Write the name and the review text.');
   const mediaId=photo?await uploadPhoto(photo,`${f.author.trim()} photo`):null;
   const r=await addCard('reviews','REVIEWS_ITEMS','reviews',{title:f.title.trim(),description:f.body.trim()},{author:f.author.trim(),relationship:f.relationship,studentContext:f.studentContext.trim(),reviewDate:dhakaToday(),rating:f.rating,approved:true,consent:true},mediaId);
   return done(r.published,'The review',r.pageTitle);})){setF(empty);setPhoto(null);onDone();}}}>
  <div className="wq-two"><label className="wq-field">Name *<input required maxLength={80} value={f.author} onChange={e=>setF({...f,author:e.target.value})}/></label>
   <label className="wq-field">Who is it<select value={f.relationship} onChange={e=>setF({...f,relationship:e.target.value})}>{['Father','Mother','Guardian','Parent','Student'].map(r=><option key={r}>{r}</option>)}</select></label></div>
  <div className="wq-two"><label className="wq-field">Class / batch (with consent)<input maxLength={160} value={f.studentContext} placeholder="e.g. SSC 2026" onChange={e=>setF({...f,studentContext:e.target.value})}/></label>
   <div className="wq-field">Rating<div className="wq-stars" role="radiogroup" aria-label="Rating">{[1,2,3,4,5].map(n=><button key={n} type="button" role="radio" aria-checked={f.rating===n} aria-label={`${n} stars`} className={n<=f.rating?'is-on':''} onClick={()=>setF({...f,rating:n})}>★</button>)}</div></div></div>
  <label className="wq-field">Headline<input maxLength={160} value={f.title} placeholder="e.g. My son now loves math" onChange={e=>setF({...f,title:e.target.value})}/></label>
  <label className="wq-field">Review *<textarea required rows={4} maxLength={2000} value={f.body} onChange={e=>setF({...f,body:e.target.value})}/></label>
  <Photo onFile={setPhoto}/>
 </Shell>;
}

function StudentForm({onDone}:{onDone:()=>void}){
 const blank=()=>({name:'',achievement:'',examType:'SSC',year:dhakaToday().slice(0,4),institution:'',period:'',carousel:true});const [f,setF]=useState(blank),[photo,setPhoto]=useState<File|null>(null);const {busy,error,notice,run}=useRun();
 const [periods,setPeriods]=useState<string[]>([]);
 useEffect(()=>{freshPage('home').then(p=>{const top=p.sections.find(s=>s.sectionKey==='HOME_TOP_STUDENTS');const m=Array.isArray(top?.content?.months)?(top!.content!.months as {title?:string}[]).map(x=>x.title??'').filter(Boolean):[];setPeriods(m);}).catch(()=>{});},[]);
 return <Shell title="Add a top student" busy={busy} error={error} notice={notice} submit="Publish student" onSubmit={async()=>{if(await run(async()=>{
   if(f.name.trim().length<2||f.achievement.trim().length<2)throw Error('Write the Student’s name and result.');
   const mediaId=photo?await uploadPhoto(photo,`${f.name.trim()} photo`):null;
   const r=await addCard('results','RESULTS_STUDENTS','results',{title:f.name.trim(),description:''},{achievement:f.achievement.trim(),examType:f.examType.trim(),year:f.year.trim(),institution:f.institution.trim(),verified:true,demo:false},mediaId);
   const home=f.period.trim()||f.carousel?await featureOnHome(r.itemId,f.period,f.carousel):true;
   return done(r.published&&home,'The student',r.published?'Home':r.pageTitle);})){setF(blank());setPhoto(null);onDone();}}}>
  <div className="wq-two"><label className="wq-field">Student name *<input required maxLength={160} value={f.name} onChange={e=>setF({...f,name:e.target.value})}/></label>
   <label className="wq-field">Result / achievement *<input required maxLength={1000} value={f.achievement} placeholder="e.g. GPA 5.00, Higher Math A+" onChange={e=>setF({...f,achievement:e.target.value})}/></label></div>
  <div className="wq-three"><label className="wq-field">Exam<input maxLength={160} list="wq-exams" value={f.examType} onChange={e=>setF({...f,examType:e.target.value})}/><datalist id="wq-exams">{['SSC','HSC','JSC','Admission','Olympiad','Board scholarship'].map(x=><option key={x} value={x}/>)}</datalist></label>
   <label className="wq-field">Year<input maxLength={160} inputMode="numeric" value={f.year} onChange={e=>setF({...f,year:e.target.value})}/></label>
   <label className="wq-field">School / college<input maxLength={160} value={f.institution} onChange={e=>setF({...f,institution:e.target.value})}/></label></div>
  <label className="wq-field">Wall of Fame period (home page)<input maxLength={160} list="wq-periods" value={f.period} placeholder={periods[0]?`e.g. ${periods[0]} — leave empty to skip`:'e.g. SSC 2026 — leave empty to skip'} onChange={e=>setF({...f,period:e.target.value})}/><datalist id="wq-periods">{periods.map(x=><option key={x} value={x}/>)}</datalist><small>Pick an existing period or type a new one.</small></label>
  <label className="wq-check"><input type="checkbox" checked={f.carousel} onChange={e=>setF({...f,carousel:e.target.checked})}/>Also show in the home page success carousel</label>
  <Photo onFile={setPhoto}/>
 </Shell>;
}

function NewsForm({onDone}:{onDone:()=>void}){
 const blank=()=>({title:'',excerpt:'',body:'',category:'Notice',date:dhakaToday(),location:'',featured:false});const [f,setF]=useState(blank),[photo,setPhoto]=useState<File|null>(null);const {busy,error,notice,run}=useRun();
 return <Shell title="Add news" busy={busy} error={error} notice={notice} submit="Publish news" onSubmit={async()=>{if(await run(async()=>{
   if(f.title.trim().length<3||f.excerpt.trim().length<5)throw Error('Write a title and a short summary.');
   const mediaId=photo?await uploadPhoto(photo,f.title.trim()):null;const d=new Date(f.date+'T00:00:00Z');
   const r=await addCard('news-events','NEWS_EVENTS_ITEMS','news',{title:f.title.trim(),description:f.excerpt.trim()},{category:f.category.trim(),date:f.date,month:Number.isNaN(d.getTime())?'':d.toLocaleDateString('en-GB',{month:'short',timeZone:'UTC'}),time:'',location:f.location.trim(),excerpt:f.excerpt.trim(),fullContent:f.body.trim(),isFeatured:f.featured},mediaId);
   return done(r.published,'The news',r.pageTitle);})){setF(blank());setPhoto(null);onDone();}}}>
  <label className="wq-field">Title *<input required maxLength={160} value={f.title} onChange={e=>setF({...f,title:e.target.value})}/></label>
  <div className="wq-three"><label className="wq-field">Category<input maxLength={160} list="wq-cats" value={f.category} onChange={e=>setF({...f,category:e.target.value})}/><datalist id="wq-cats">{['Notice','Event','Result','Admission','Holiday'].map(x=><option key={x} value={x}/>)}</datalist></label>
   <label className="wq-field">Date<input type="date" value={f.date} onChange={e=>setF({...f,date:e.target.value})}/></label>
   <label className="wq-field">Place (optional)<input maxLength={160} value={f.location} onChange={e=>setF({...f,location:e.target.value})}/></label></div>
  <label className="wq-field">Short summary *<textarea required rows={2} maxLength={1000} value={f.excerpt} onChange={e=>setF({...f,excerpt:e.target.value})}/></label>
  <label className="wq-field">Full article (optional)<textarea rows={5} maxLength={12000} value={f.body} onChange={e=>setF({...f,body:e.target.value})}/></label>
  <label className="wq-check"><input type="checkbox" checked={f.featured} onChange={e=>setF({...f,featured:e.target.checked})}/>Feature this article</label>
  <Photo onFile={setPhoto}/>
 </Shell>;
}

const TABS:[keyof Inbox['counts'],string][]=[['pending','Waiting'],['approved','On website'],['hidden','Hidden'],['rejected','Rejected']];
function ReviewInbox({onCount}:{onCount:(n:number)=>void}){
 const [status,setStatus]=useState<keyof Inbox['counts']>('pending'),[data,setData]=useState<Inbox|null>(null),[busy,setBusy]=useState(''),[error,setError]=useState(''),[version,setVersion]=useState(0);
 useEffect(()=>{let live=true;managementRead<Inbox>('review-inbox',{status,limit:30,offset:0}).then(d=>{if(live){setData(d);onCount(d.counts.pending);setError('');}}).catch(e=>{if(live)setError(friendlyError((e as Error).message));});return()=>{live=false;};},[status,version,onCount]);
 async function act(id:string,action:string){setBusy(id+action);setError('');try{await managementCommand('review-decide',{reviewId:id,action});setVersion(v=>v+1);}catch(e){setError(friendlyError((e as Error).message));}finally{setBusy('');}}
 async function intake(open:boolean){setBusy('intake');try{await managementCommand('review-intake',{open});setVersion(v=>v+1);}catch(e){setError(friendlyError((e as Error).message));}finally{setBusy('');}}
 return <div className="wq-inbox">
  <div className="wq-inbox-head"><div className="wq-tabs" role="tablist">{TABS.map(([id,label])=><button key={id} type="button" role="tab" aria-selected={status===id} className={status===id?'is-on':''} onClick={()=>setStatus(id)}>{label}<b>{data?.counts[id]??'·'}</b></button>)}</div>
   {data&&<label className="v4-switch"><input type="checkbox" checked={data.open} disabled={busy==='intake'} onChange={e=>void intake(e.target.checked)}/><span>Website review form {data.open?'open':'closed'}</span></label>}</div>
  {error&&<p className="portal-alert" role="alert">{error}</p>}
  {!data&&!error&&<p role="status">Loading reviews…</p>}
  {data&&data.items.length===0&&<p className="wq-empty">{status==='pending'?'No reviews waiting. New reviews from the website’s “Write a review” form appear here.':'Nothing here.'}</p>}
  <ul className="wq-reviews">{data?.items.map(r=><li key={r.id} className="wq-review">
   <div className="wq-review-top"><strong>{r.author}</strong><span className="wq-review-stars" aria-label={`${r.rating} of 5 stars`}>{'★'.repeat(r.rating)}<i>{'★'.repeat(5-r.rating)}</i></span>{r.featured&&<span className="wq-pill">Featured on home</span>}</div>
   <small>{r.relationship}{r.studentContext?` · ${r.studentContext}`:''} · {new Date(r.createdAt).toLocaleDateString('en-GB',{timeZone:'Asia/Dhaka'})}{r.contact?` · 📞 ${r.contact} (private)`:''}</small>
   {r.title&&<p className="wq-review-title">{r.title}</p>}<p>{r.body}</p>
   <div className="wq-review-actions">
    {r.status!=='approved'&&<button type="button" className="portal-primary" disabled={!!busy} onClick={()=>void act(r.id,'approve')}>✓ Approve</button>}
    {r.status==='approved'&&<button type="button" className="portal-secondary" disabled={!!busy} onClick={()=>void act(r.id,r.featured?'unfeature':'feature')}>{r.featured?'Remove from home':'★ Feature on home'}</button>}
    {r.status==='approved'&&<button type="button" className="portal-secondary" disabled={!!busy} onClick={()=>void act(r.id,'hide')}>Hide</button>}
    {r.status==='pending'&&<button type="button" className="portal-secondary mgmt-btn-danger" disabled={!!busy} onClick={()=>void act(r.id,'reject')}>Reject</button>}
   </div></li>)}</ul>
 </div>;
}
