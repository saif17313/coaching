'use client';
import {useCallback,useEffect,useMemo,useState,type ReactNode} from 'react';
import {cmsFetch,validateCmsPage,CmsRequestError} from '@/client/cms-studio.mjs';
import {CMS_FORMS,type FieldSchema} from '@/client/cms-fields.mjs';
import {ABOUT_PARTS,aboutEditorSchema,isAboutPart} from '@/client/about-sections.mjs';
import {HOME_SECTIONS} from '@/client/website-composition.mjs';
import {CmsSchemaFields} from './StructuredCmsEditor';
import {CmsImageField} from './CmsImageField';
import {CmsLivePreview} from './CmsLivePreview';
import {WebsiteCoursesPanel} from './WebsiteCoursesPanel';
import type {SiteSettings} from '@/server/website/public-site';
import './simple-page-editor.css';

type Item={id:string;order:number;title:string;description:string;url:string|null;mediaId:string|null;visible:boolean;metadata?:Record<string,unknown>};
type Section={id:string;kind:string;order:number;heading:string;body:string;visible:boolean;sectionKey?:string;content?:Record<string,unknown>;items:Item[]};
type Page={id:string;slug:string;title:string;draftRevision:number;publishedRevision:number|null;sections:Section[]};
type Media={id:string;alt:string;status:string;sizeBytes?:number;contentType?:string};
type Op=Parameters<typeof cmsFetch>[0];
type SectionDraft={id:string;heading:string;body:string;content:Record<string,unknown>};
type ItemDraft={sectionId:string;item:Item};
/** The page as it would look with the unsaved edits in the form (used only for the live preview; nothing is saved). */
export function withDraft<P extends {sections:Section[]}>(page:P,section:SectionDraft|null,card:ItemDraft|null):P{
 if(!section&&!card)return page;
 return {...page,sections:page.sections.map(s=>{
  let next=s;
  if(section&&section.id===s.id)next={...next,heading:section.heading.slice(0,160),body:section.body.slice(0,6000),content:section.content};
  if(card&&card.sectionId===s.id){const known=next.items.some(i=>i.id===card.item.id),order=Math.max(-1,...next.items.map(i=>i.order))+1;
   next={...next,items:known?next.items.map(i=>i.id===card.item.id?{...i,...card.item,order:i.order}:i):[...next.items,{...card.item,order}]};}
  return next;})};
}
const SAFE_URL=/^\/(?!\/)\S*$|^https:\/\/\S+$/;

const KIND_LABEL:Record<string,string>={hero:'Top banner',['rich-text']:'Text',cards:'Cards',gallery:'Photo gallery',results:'Results',courses:'Courses',contact:'Contact details',cta:'Call to action',
 faq:'Questions & answers',news:'News',reviews:'Reviews',['academic-calendar']:'Academic calendar',routine:'Class routine',materials:'Study materials',footer:'Footer'};
const CARD_WORDS:Record<string,[string,string,string]>={faq:['Question','Answer','question'],reviews:['Headline','Review','review'],results:['Student name','Details','student'],courses:['Course name','Short description','course'],
 news:['Headline','Summary','news item'],gallery:['Album name','Description','album'],cards:['Title','Description','card'],hero:['Button text','Description','button']};
// Settings a non-technical editor never needs here (they stay intact; only the form hides them).
const HIDDEN=new Set(['demo','approved','consent','appearance','interfaceLabels','sectionOrder','hiddenSections','enableMotion','autoplaySeconds','featuredId','selectedRightIds','icon']);
// Homepage blocks with their own form that a site may not have yet (each is added once, then edited like any section).
const HOME_ADDABLE:[string,string,string][]=[['HOME_TEACHER','rich-text','Meet the mentor'],['HOME_WHY_CHOOSE','cards','Why learn with us'],['HOME_STATS','cards','Hero statistics'],['HOME_TOP_STUDENTS','results','Celebrating excellence']];
// The About page's own parts (education, projects, activities...), each added once.
const ABOUT_ADDABLE:[string,string,string][]=Object.entries(ABOUT_PARTS).map(([key,part])=>[key,CMS_FORMS[key].kind,part.label]);
const ADDABLE:[string,string][]=[['rich-text','Text'],['cards','Cards'],['faq','Questions & answers'],['gallery','Photo gallery'],['cta','Call to action']];

// Every interior page banner has its own header form; the heading and short text above already cover its title and description.
const PAGE_HERO_KEY:Record<string,string>={about:'ABOUT_HERO',courses:'COURSES_HERO',gallery:'GALLERY_HERO',results:'RESULTS_HERO',materials:'MATERIALS_HERO','academic-calendar':'CALENDAR_HERO','class-routine':'ROUTINE_HERO','news-events':'NEWS_EVENTS_HERO',reviews:'REVIEWS_HERO',contact:'CONTACT_HERO'};
const HERO_DUPLICATES=new Set(['title','description','headline','name','role','organization','summary','email','phone','location','imageUrl','greeting','quote','heroStats','socialLinks']);
// Typed fields that repeat the Heading / Short text inputs above. The website shows the Heading and Short text, so these are
// hidden to keep one place to edit each line (owner, 2026-12-19: home banner edits did not show because a hidden twin won).
const TEXT_DUPLICATES:Record<string,Set<string>>={HOME_HERO:new Set(['headline','description']),HOME_WHY_CHOOSE:new Set(['heading','description'])};
function simpleSchema(schema:FieldSchema,also?:Set<string>):FieldSchema{
 if(schema.type==='object'&&schema.properties)return {...schema,properties:Object.fromEntries(Object.entries(schema.properties).filter(([key,field])=>!HIDDEN.has(key)&&!also?.has(key)&&!(field as {relation?:boolean}).relation).map(([key,field])=>[key,simpleSchema(field)]))};
 if(schema.type==='array'&&schema.items)return {...schema,items:simpleSchema(schema.items)};
 return schema;
}
/** The name a non-technical editor sees for a section (sidebar, cards, headings). */
export function sectionLabel(section:{kind:string;heading:string;sectionKey?:string}){
 if(section.sectionKey==='ABOUT_HERO')return 'Teacher profile (top)';
 if(section.kind==='hero'&&section.sectionKey!=='HOME_HERO')return 'Top banner';
 const home=(HOME_SECTIONS as readonly {key:string;label:string}[]).find(x=>x.key===section.sectionKey);
 return home?.label??ABOUT_PARTS[section.sectionKey??'']?.label??(section.sectionKey&&CMS_FORMS[section.sectionKey]?.label)??(section.heading||KIND_LABEL[section.kind]||section.kind);
}
const hasFields=(schema?:FieldSchema)=>!!schema&&Object.keys(schema.properties??{}).length>0;
const message=(e:unknown)=>e instanceof CmsRequestError&&e.code==='REVISION_CONFLICT'?'Someone else changed this page at the same time. The page was reloaded — please try again.':(e as Error)?.message||'Could not save. Please try again.';
const sorted=<T extends {order:number}>(x:T[])=>x.slice().sort((a,b)=>a.order-b.order);

/**
 * Everyday page editing for non-technical staff, in three steps (owner, 2026-12-17):
 * 1. Edit: the preview beside the form follows every key press (nothing is saved yet).
 * 2. Save draft: the change is stored privately; visitors still see the published page.
 * 3. Review the whole page, then Publish (or keep editing and save the draft again).
 */
export function SimplePageEditor({pageId,media,sectionId,previewSettings=null,onChanged,onOpenSection}:{pageId:string;media:Media[];sectionId?:string;previewSettings?:SiteSettings|null;onChanged:()=>void;onOpenSection:(sectionId:string|null)=>void}){
 const [page,setPage]=useState<Page|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[adding,setAdding]=useState(false);
 const load=useCallback(async()=>validateCmsPage(await cmsFetch('page',{pageId})) as Page,[pageId]);
 useEffect(()=>{let live=true;load().then(p=>{if(live){setPage(p);setError('');}}).catch(e=>{if(live)setError(message(e));});return()=>{live=false;};},[load]);
 const [sectionDraft,setSectionDraft]=useState<SectionDraft|null>(null),[itemDraft,setItemDraft]=useState<ItemDraft|null>(null),[previewOpen,setPreviewOpen]=useState(false),[coursesRevision,setCoursesRevision]=useState(0);
 const [wholePage,setWholePage]=useState(false),[reviewing,setReviewing]=useState(false),[dirty,setDirty]=useState(false);
 const coursesChanged=useCallback(()=>setCoursesRevision(n=>n+1),[]);
 const livePage=useMemo(()=>page?withDraft(page,sectionDraft,itemDraft):null,[page,sectionDraft,itemDraft]);
 // Typing updates the preview after a short pause (150 ms) instead of on every key press.
 const [shownPage,setShownPage]=useState<Page|null>(null);
 useEffect(()=>{const timer=setTimeout(()=>setShownPage(livePage),150);return()=>clearTimeout(timer);},[livePage]);
 const focusTarget=useMemo(()=>sectionId?{sectionId,itemId:itemDraft?.item.id,reveal:wholePage?'scroll' as const:undefined}:undefined,[sectionId,itemDraft?.item.id,wholePage]);
 useEffect(()=>{window.scrollTo({top:0});},[sectionId]);
 // Leaving the browser tab with unsaved edits asks first (saved drafts are safe).
 useEffect(()=>{document.body.dataset.cmsDirty=dirty?'1':'';return()=>{document.body.dataset.cmsDirty='';};},[dirty]);
 useEffect(()=>{if(!dirty)return;const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();};window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn);},[dirty]);
 /** One fresh read per step keeps the optimistic revision current. Saving never publishes: visitors see it only after Publish. */
 async function save(done:string,work:(p:Page,step:(p:Page,op:Op,params:Record<string,unknown>&{payload:Record<string,unknown>})=>Promise<Page>)=>Promise<Page>){
  setBusy(true);setError('');setNotice('');
  const step=async(p:Page,op:Op,params:Record<string,unknown>&{payload:Record<string,unknown>})=>{await cmsFetch(op,{...params,pageId,payload:{...params.payload,expectedRevision:p.draftRevision}});return load();};
  try{let p=await load();p=await work(p,step);
   setPage(await load());setNotice(done+' — saved as a draft. Check the preview, then press Publish to put it on the website.');onChanged();return true;
  }catch(e){setError(message(e));try{setPage(await load());}catch{}return false;}finally{setBusy(false);}
 }
 async function publish(){
  if(dirty&&!window.confirm('You have changes that are not saved as a draft yet. Publish the saved draft without them?'))return;
  setBusy(true);setError('');setNotice('');
  try{const p=await load();if(p.publishedRevision!==p.draftRevision)await cmsFetch('publish',{pageId,payload:{expectedRevision:p.draftRevision}});
   setPage(await load());setReviewing(false);setNotice('Published — the website now shows this page ✓');onChanged();
  }catch(e){setError(message(e));try{setPage(await load());}catch{}}finally{setBusy(false);}
 }
 if(!page)return <div className="sp">{error?<p className="portal-alert" role="alert">{error}</p>:<p role="status">Loading page…</p>}</div>;
 const sections=sorted(page.sections),isHome=page.slug==='home',hasDraft=page.publishedRevision!==page.draftRevision;
 const move=(s:Section,dir:number)=>{const ids=sections.map(x=>x.id),i=ids.indexOf(s.id),j=i+dir;if(j<0||j>=ids.length)return;[ids[i],ids[j]]=[ids[j],ids[i]];
  void save('Order changed',(p,step)=>step(p,'organize',{payload:{action:'sections.reorder',sectionId:null,itemId:null,orderIds:ids}}));};
 const focused=sectionId?sections.find(x=>x.id===sectionId):undefined;
 const bar=<PublishBar hasDraft={hasDraft} dirty={dirty} busy={busy} published={page.publishedRevision!==null} onReview={()=>setReviewing(true)} onPublish={()=>void publish()}/>;
 const review=reviewing&&<ReviewOverlay page={page} settings={previewSettings} busy={busy} hasDraft={hasDraft} refreshKey={coursesRevision} onClose={()=>setReviewing(false)} onPublish={()=>void publish()}/>;
 const back=()=>{if(dirty&&!window.confirm('Discard the changes you have not saved as a draft?'))return;setDirty(false);onOpenSection(null);};
 if(sectionId)return <div className="sp sp-live">
  <div className="sp-live-form">
  <div className="sp-head"><div><button type="button" className="sp-back" onClick={back}>← {page.title}</button><h2>{focused?sectionLabel(focused):'Section not found'}</h2><p>Edit the fields — the preview changes as you type. Press <b>Save draft</b>, review the whole page, then <b>Publish</b>.</p></div>
   <a className="portal-secondary" href={isHome?'/':`/site/${page.slug}`} target="_blank" rel="noopener noreferrer">View live page ↗</a></div>
  {bar}
  {error&&<p className="portal-alert" role="alert">{error}</p>}{notice&&<p className="portal-success sp-notice" role="status">{notice}</p>}
  {focused?<SimpleSection key={focused.id+':'+page.draftRevision} page={page} section={focused} media={media} busy={busy} save={save} isHome={isHome} focused onDraft={setSectionDraft} onItemDraft={setItemDraft} onDirty={setDirty} onCoursesChanged={coursesChanged}/>:<p className="sp-empty">This section was removed. Choose another one from the menu.</p>}
  </div>
  {focused&&<>
   <button type="button" className="sp-live-pill" aria-expanded={previewOpen} aria-controls="sp-live-preview" onClick={()=>setPreviewOpen(!previewOpen)}>{previewOpen?'✕ Close preview':'👁 Live preview'}</button>
   <aside id="sp-live-preview" className={'sp-live-preview'+(previewOpen?' is-open':'')} aria-label="Live preview while you edit">
    <div className="sp-preview-switch" role="group" aria-label="Preview shows"><button type="button" aria-pressed={!wholePage} onClick={()=>setWholePage(false)}>This section</button><button type="button" aria-pressed={wholePage} onClick={()=>setWholePage(true)}>Whole page</button>{dirty&&<span className="sp-preview-dirty">Not saved yet</span>}</div>
    <CmsLivePreview draft={shownPage??page} settings={previewSettings} focus={focusTarget} refreshKey={coursesRevision}/>
   </aside></>}
  {review}
 </div>;
 return <div className="sp sp-live sp-page-live">
  <div className="sp-live-form">
  <div className="sp-head"><div><span className="portal-kicker">EDIT PAGE</span><h2>{page.title}</h2><p>Open a section to edit it. Changes are saved as a <b>draft</b> first; visitors see them only after you <b>Publish</b>.</p></div>
   <a className="portal-secondary" href={isHome?'/':`/site/${page.slug}`} target="_blank" rel="noopener noreferrer">View live page ↗</a></div>
  {bar}
  {error&&<p className="portal-alert" role="alert">{error}</p>}{notice&&<p className="portal-success sp-notice" role="status">{notice}</p>}
  {sections.length===0&&<p className="sp-empty">This page has no parts yet. Add one below.</p>}
  <div className="sp-section-grid">{sections.filter(x=>x.sectionKey!=='HOME_LAYOUT').map((x,i)=><article key={x.id} className={'sp-section-card'+(x.visible?'':' is-hidden')}>
   <div><span className="sp-kind">{KIND_LABEL[x.kind]??x.kind}</span><h3>{sectionLabel(x)}</h3><p>{x.visible?'':'Hidden · '}{x.items.length?`${x.items.length} card${x.items.length>1?'s':''}`:(x.heading&&x.heading!==sectionLabel(x)?x.heading:'Text and settings')}</p></div>
   <div className="sp-card-tools">{!isHome&&i>0&&<button type="button" className="portal-secondary sp-icon" disabled={busy} aria-label={`Move ${sectionLabel(x)} up`} onClick={()=>move(x,-1)}>↑</button>}{!isHome&&i<sections.length-1&&<button type="button" className="portal-secondary sp-icon" disabled={busy} aria-label={`Move ${sectionLabel(x)} down`} onClick={()=>move(x,1)}>↓</button>}
    <button type="button" className="portal-primary" onClick={()=>onOpenSection(x.id)}>Manage Section →</button></div></article>)}</div>
  {(isHome||page.slug==='about')&&(()=>{const missing=(isHome?HOME_ADDABLE:ABOUT_ADDABLE).filter(([key])=>!page.sections.some(x=>x.sectionKey===key));return missing.length>0&&<div className="sp-add sp-add-home"><span>{isHome?'Add a homepage block:':'Add an About page part:'}</span>{missing.map(([key,kind,label])=><button key={key} type="button" className="portal-secondary" disabled={busy} onClick={()=>{
    const sectionId=crypto.randomUUID();void save(`${label} added`,async(p,step)=>{p=await step(p,'section',{sectionId,payload:{kind,order:Math.max(-1,...p.sections.map(x=>x.order))+1,heading:ABOUT_PARTS[key]?.heading??label,body:'',visible:true}});return step(p,'fields',{sectionId,payload:{sectionKey:key,content:{},itemId:null}});}).then(ok=>{if(ok)onOpenSection(sectionId);});}}>+ {label}</button>)}</div>;})()}
  {!isHome&&<div className="sp-add">{adding?<div className="sp-add-grid"><span>Add a new part:</span>{ADDABLE.map(([kind,label])=><button key={kind} type="button" className="portal-secondary" disabled={busy} onClick={()=>{setAdding(false);
    void save(`${label} added`,(p,step)=>step(p,'section',{sectionId:crypto.randomUUID(),payload:{kind,order:Math.max(-1,...p.sections.map(x=>x.order))+1,heading:label==='Text'?'New section':label,body:'',visible:true}}));}}>{label}</button>)}
    <button type="button" className="portal-secondary" onClick={()=>setAdding(false)}>Cancel</button></div>
   :<button type="button" className="portal-primary" disabled={busy} onClick={()=>setAdding(true)}>+ Add a new part to this page</button>}</div>}
  </div>
  <button type="button" className="sp-live-pill" aria-expanded={previewOpen} aria-controls="sp-page-preview" onClick={()=>setPreviewOpen(!previewOpen)}>{previewOpen?'✕ Close preview':'👁 Page preview'}</button>
  <aside id="sp-page-preview" className={'sp-live-preview'+(previewOpen?' is-open':'')} aria-label="Preview of this page's saved draft">
   <CmsLivePreview draft={page} settings={previewSettings} refreshKey={coursesRevision}/>
  </aside>
  {review}
 </div>;
}
/** Where the page stands: live, unsaved edits, or a saved draft waiting for review and Publish. */
function PublishBar({hasDraft,dirty,busy,published,onReview,onPublish}:{hasDraft:boolean;dirty:boolean;busy:boolean;published:boolean;onReview:()=>void;onPublish:()=>void}){
 const state=dirty?'dirty':hasDraft?'draft':'live';
 return <div className={'sp-publish-bar is-'+state} role="status">
  <span className="sp-publish-dot" aria-hidden="true"/>
  <div className="sp-publish-text"><strong>{state==='dirty'?'Editing — not saved yet':state==='draft'?'Draft saved — not on the website yet':published?'Live — visitors see this version':'Not published yet'}</strong>
   <small>{state==='dirty'?'Press Save draft to keep these changes. The preview already shows them.':state==='draft'?'Review the whole page. If it looks right, publish it; if not, keep editing and save again.':'Edit any section; your changes stay private until you publish.'}</small></div>
  <div className="sp-publish-actions"><button type="button" className="portal-secondary" disabled={busy} onClick={onReview}>👁 Review full page</button>
   <button type="button" className="portal-primary" disabled={busy||!hasDraft} onClick={onPublish}>{busy?'Working…':'🚀 Publish'}</button></div>
 </div>;
}
/** Full-size check of the saved draft before it goes live (desktop, tablet and phone widths). */
function ReviewOverlay({page,settings,busy,hasDraft,refreshKey,onClose,onPublish}:{page:Page;settings:SiteSettings|null;busy:boolean;hasDraft:boolean;refreshKey:number;onClose:()=>void;onPublish:()=>void}){
 useEffect(()=>{const key=(e:KeyboardEvent)=>{if(e.key==='Escape')onClose();};document.addEventListener('keydown',key);document.body.style.overflow='hidden';return()=>{document.removeEventListener('keydown',key);document.body.style.overflow='';};},[onClose]);
 return <div className="sp-review" role="dialog" aria-modal="true" aria-label={`Review ${page.title} before publishing`}>
  <header className="sp-review-head"><div><span className="portal-kicker">REVIEW BEFORE PUBLISHING</span><h2>{page.title}</h2><p>{hasDraft?'This is the saved draft. Visitors still see the published version until you press Publish.':'Nothing new to publish: this is what visitors see now.'}</p></div>
   <div className="sp-review-actions"><button type="button" className="portal-secondary" onClick={onClose}>✎ Keep editing</button><button type="button" className="portal-primary" disabled={busy||!hasDraft} onClick={onPublish}>{busy?'Publishing…':'🚀 Publish to website'}</button></div></header>
  <div className="sp-review-body"><CmsLivePreview draft={page} settings={settings} refreshKey={refreshKey}/></div>
 </div>;
}

type SaveFn=(done:string,work:(p:Page,step:(p:Page,op:Op,params:Record<string,unknown>&{payload:Record<string,unknown>})=>Promise<Page>)=>Promise<Page>)=>Promise<boolean>;
function SimpleSection({page,section,media,busy,save,isHome,onUp,onDown,focused=false,onDraft,onItemDraft,onDirty,onCoursesChanged}:{page:Page;section:Section;media:Media[];busy:boolean;save:SaveFn;isHome:boolean;onUp?:()=>void;onDown?:()=>void;focused?:boolean;onDraft?:(draft:SectionDraft|null)=>void;onItemDraft?:(draft:ItemDraft|null)=>void;onDirty?:(dirty:boolean)=>void;onCoursesChanged?:()=>void}){
 // A page banner saved before typed headers existed gets its page's header form (eyebrow, highlight, photo) on first save.
 const formKey=section.sectionKey??(section.kind==='hero'?PAGE_HERO_KEY[page.slug]:undefined);
 const form=formKey?CMS_FORMS[formKey]:undefined;
 const shared=HOME_SECTIONS.find((x:{key:string;selection?:string})=>x.key===section.sectionKey&&x.selection) as {source:string;label:string}|undefined;
 const about=formKey?aboutEditorSchema(formKey,section.content):null;
 const fields=about??(form?simpleSchema(form.section as FieldSchema,section.kind==='hero'&&formKey!=='HOME_HERO'?HERO_DUPLICATES:formKey?TEXT_DUPLICATES[formKey]:undefined):undefined),itemFields=form?simpleSchema(form.item as FieldSchema):undefined;
 const label=ABOUT_PARTS[formKey??'']?.label??(formKey==='ABOUT_HERO'?'Teacher profile':form?.label)??KIND_LABEL[section.kind]??section.kind;
 const [open,setOpen]=useState(focused),[heading,setHeading]=useState(section.heading),[body,setBody]=useState(section.body),[content,setContent]=useState<Record<string,unknown>>(section.content??{});
 const [editing,setEditing]=useState<string|null>(null),[shown,setShown]=useState(section.visible);
 useEffect(()=>{onDraft?.({id:section.id,heading,body,content});},[onDraft,section.id,heading,body,content]);
 useEffect(()=>()=>onDraft?.(null),[onDraft]);
 const changed=heading!==section.heading||body!==section.body||JSON.stringify(content)!==JSON.stringify(section.content??{});
 useEffect(()=>{onDirty?.(changed);},[onDirty,changed]);
 useEffect(()=>()=>onDirty?.(false),[onDirty]);
 const words=CARD_WORDS[section.kind]??['Title','Description','card'];
 const items=sorted(section.items),technical=['footer'].includes(section.kind)&&section.sectionKey==='HOME_LAYOUT';
 if(technical)return null;
 const sectionPayload=(over:Partial<Section>={})=>({kind:section.kind,order:section.order,heading,body,visible:section.visible,...over});
 const toggle=()=>{setShown(!section.visible);void save(section.visible?`“${section.heading||label}” hidden`:`“${section.heading||label}” shown`,(p,step)=>step(p,'section',{sectionId:section.id,payload:sectionPayload({heading:section.heading,body:section.body,visible:!section.visible})})).then(ok=>{if(!ok)setShown(section.visible);});};
 const saveText=()=>save('Saved',async(p,step)=>{
  if(heading!==section.heading||body!==section.body)p=await step(p,'section',{sectionId:section.id,payload:sectionPayload()});
  if(formKey&&hasFields(fields)&&JSON.stringify(content)!==JSON.stringify(section.content??{}))p=await step(p,'fields',{sectionId:section.id,payload:{sectionKey:formKey,content,itemId:null}});
  return p;}).then(ok=>{if(ok&&!focused)setOpen(false);});
 const remove=()=>{if(window.confirm(`Delete the whole “${section.heading||label}” part and its ${items.length} card(s) from this page? This cannot be undone.`))
  void save('Part deleted',(p,step)=>step(p,'organize',{sectionId:section.id,payload:{action:'section.delete',sectionId:section.id,itemId:null,orderIds:null}}));};
 const moveItem=(it:Item,dir:number)=>{const ids=items.map(x=>x.id),i=ids.indexOf(it.id),j=i+dir;if(j<0||j>=ids.length)return;[ids[i],ids[j]]=[ids[j],ids[i]];
  void save('Order changed',(p,step)=>step(p,'organize',{sectionId:section.id,payload:{action:'items.reorder',sectionId:section.id,itemId:null,orderIds:ids}}));};
 const removeItem=(it:Item)=>{if(window.confirm(`Delete “${it.title||words[2]}”? This cannot be undone.`))
  void save(`${words[2][0].toUpperCase()+words[2].slice(1)} deleted`,(p,step)=>step(p,'organize',{sectionId:section.id,payload:{action:'item.delete',sectionId:section.id,itemId:it.id,orderIds:null}}));};
 // Courses on the website come only from Teacher portal batches (owner, 2026-12-16): no typed course cards here.
 const batchCourses=section.kind==='courses'||section.sectionKey==='HOME_FEATURED_COURSES';
 const cardsAllowed=!batchCourses&&!shared&&!['academic-calendar','routine','footer'].includes(section.kind)&&section.sectionKey!=='HOME_TOP_STUDENTS'&&formKey!=='ABOUT_HERO'&&!isAboutPart(formKey);
 return <article className={'sp-section'+(section.visible?'':' is-hidden')} id={'sp-'+section.id}>
  <header className="sp-section-head"><div><span className="sp-kind">{label}</span><h3>{section.heading||label}</h3>{!section.visible&&<span className="sp-chip">Hidden from visitors</span>}</div>
   <div className="sp-tools">{onUp&&<button type="button" className="portal-secondary sp-icon" disabled={busy} aria-label={`Move ${label} up`} onClick={onUp}>↑</button>}{onDown&&<button type="button" className="portal-secondary sp-icon" disabled={busy} aria-label={`Move ${label} down`} onClick={onDown}>↓</button>}
    <label className="sp-switch"><input type="checkbox" checked={shown} disabled={busy} onChange={toggle}/><span>{shown?'Shown':'Hidden'}</span></label>
    {focused?changed&&<button type="button" className="portal-primary sp-save-top" disabled={busy||heading.length>160} onClick={()=>void saveText()}>{busy?'Saving…':'💾 Save draft'}</button>:<button type="button" className="portal-secondary" aria-expanded={open} onClick={()=>setOpen(!open)}>{open?'Close':'✎ Edit text'}</button>}
    {!isHome&&section.kind!=='hero'&&<button type="button" className="portal-secondary mgmt-btn-danger sp-icon" disabled={busy} aria-label={`Delete ${label}`} onClick={remove}>🗑</button>}</div></header>
  {open&&<div className="sp-form">
   <label className="sp-field">{formKey==='ABOUT_HERO'?'Small label above the name':'Heading'}<input value={heading} maxLength={160} onChange={e=>setHeading(e.target.value)}/></label>
   <label className="sp-field">{formKey==='ABOUT_HERO'?'Opening line (bold, above the biography)':'Short text under the heading'}<textarea rows={3} maxLength={6000} value={body} onChange={e=>setBody(e.target.value)}/></label>
   {isAboutPart(formKey)&&<p className="sp-note">Visitors see this part only when it has at least one entry. Leave any field empty and it is simply not shown.</p>}
   {formKey&&hasFields(fields)&&<div className="sp-typed"><CmsSchemaFields schema={fields!} value={content} onChange={v=>setContent(v as Record<string,unknown>)} path={label} media={media} choices={[]}/></div>}
   <div className={'sp-actions'+(focused&&changed?' sp-actions-sticky':'')}>{focused&&!changed?<span className="sp-saved-hint">No unsaved changes.</span>:<><button type="button" className="portal-secondary" onClick={()=>{if(!focused)setOpen(false);setHeading(section.heading);setBody(section.body);setContent(section.content??{});}}>{focused?'Undo changes':'Cancel'}</button>
    <button type="button" className="portal-primary" disabled={busy||heading.length>160} onClick={()=>void saveText()}>{busy?'Saving…':'💾 Save draft'}</button></>}</div></div>}
  {batchCourses&&<div className="sp-batch-courses"><p className="sp-note">Courses here come only from your batches in <b>Teacher portal → Batches</b>. Switch a batch on below to show it{section.sectionKey==='HOME_FEATURED_COURSES'||isHome?'; ★ Home puts it in this homepage carousel':''}. To add a course, create a batch first.{items.length>0?` The ${items.length} older card${items.length>1?'s':''} typed here earlier ${items.length>1?'are':'is'} hidden from visitors and kept, not deleted.`:''}</p>
   <WebsiteCoursesPanel compact onChanged={onCoursesChanged}/></div>}
  {shared&&!batchCourses&&<p className="sp-note">This part shows items from the <b>{shared.source.replace('-',' & ')}</b> page automatically. Add or edit them on that page (left menu) or with Quick updates.</p>}
  {section.sectionKey==='HOME_TOP_STUDENTS'&&<p className="sp-note">Add students here with <b>Website overview → Quick updates → Add a top student</b>.</p>}
  {(section.kind==='academic-calendar'||section.kind==='routine')&&<p className="sp-note">Dates and classes come from the Teacher Portal (Routine and Academic calendar).</p>}
  {cardsAllowed&&<div className={'sp-cards'+(focused?' is-grid':'')}>{focused&&<div className="sp-cards-head"><h4>{items.length?`${items.length} ${words[2]}${items.length>1?'s':''}`:`No ${words[2]}s yet`}</h4></div>}
   {items.map((it,i)=>editing===it.id?<CardEditor key={it.id} section={section} item={it} words={words} itemFields={itemFields} media={media} busy={busy} save={save} onClose={()=>setEditing(null)} onDraft={onItemDraft}/>
    :<div key={it.id} className={'sp-card'+(it.visible?'':' is-hidden')}>
     {it.mediaId?<img src={`/api/v1/teacher/website/media/${it.mediaId}/preview`} alt="" className="sp-thumb"/>:<span className="sp-thumb sp-thumb-empty" aria-hidden="true">{(it.title||'?').slice(0,1)}</span>}
     <div className="sp-card-text"><strong>{it.title||`(no ${words[0].toLowerCase()})`}</strong><small>{it.description.slice(0,110)}{it.description.length>110?'…':''}</small>{!it.visible&&<span className="sp-chip">Hidden</span>}</div>
     <div className="sp-card-tools">{i>0&&<button type="button" className="portal-secondary sp-icon" disabled={busy} aria-label={`Move ${it.title} up`} onClick={()=>moveItem(it,-1)}>↑</button>}
      {i<items.length-1&&<button type="button" className="portal-secondary sp-icon" disabled={busy} aria-label={`Move ${it.title} down`} onClick={()=>moveItem(it,1)}>↓</button>}
      <button type="button" className="portal-secondary" disabled={busy} onClick={()=>setEditing(it.id)}>✎ Edit</button>
      <button type="button" className="portal-secondary mgmt-btn-danger sp-icon" disabled={busy} aria-label={`Delete ${it.title}`} onClick={()=>removeItem(it)}>🗑</button></div></div>)}
   {editing==='new'?<CardEditor section={section} item={null} words={words} itemFields={itemFields} media={media} busy={busy} save={save} onClose={()=>setEditing(null)} onDraft={onItemDraft}/>
    :<button type="button" className="portal-secondary sp-add-card" disabled={busy||items.length>=100} onClick={()=>setEditing('new')}>+ Add {words[2]}</button>}
  </div>}
 </article>;
}

function CardEditor({section,item,words,itemFields,media,busy,save,onClose,onDraft}:{section:Section;item:Item|null;words:[string,string,string];itemFields?:FieldSchema;media:Media[];busy:boolean;save:SaveFn;onClose:()=>void;onDraft?:(draft:ItemDraft|null)=>void}){
 const [title,setTitle]=useState(item?.title??''),[description,setDescription]=useState(item?.description??''),[url,setUrl]=useState(item?.url??''),[visible,setVisible]=useState(item?.visible??true);
 const [mediaId,setMediaId]=useState(item?.mediaId??''),[meta,setMeta]=useState<Record<string,unknown>>(item?.metadata??(section.sectionKey==='REVIEWS_ITEMS'?{approved:true,consent:true}:{})),[local,setLocal]=useState('');
 const [newId]=useState(()=>crypto.randomUUID());
 const valid=title.trim().length>0&&title.length<=160&&description.length<=2000&&(!url||SAFE_URL.test(url));
 useEffect(()=>{onDraft?.({sectionId:section.id,item:{id:item?.id??newId,order:item?.order??0,title:title.slice(0,160),description:description.slice(0,2000),url:url&&SAFE_URL.test(url)?url:null,mediaId:mediaId||null,visible,metadata:meta}});},[onDraft,section.id,item?.id,item?.order,newId,title,description,url,mediaId,visible,meta]);
 useEffect(()=>()=>onDraft?.(null),[onDraft]);
 function submit(){
  if(!valid){setLocal(url&&!/^\/(?!\/)\S*$|^https:\/\/\S+$/.test(url)?'The link must start with https:// or /':'Write the '+words[0].toLowerCase()+'.');return;}setLocal('');
  const id=item?.id??newId;
  void save(item?'Saved':`${words[2][0].toUpperCase()+words[2].slice(1)} added`,async(p,step)=>{
   const current=p.sections.find(s=>s.id===section.id);if(!current)throw Error('This part no longer exists. Reload the page.');
   const order=item?.order??Math.max(-1,...current.items.map(x=>x.order))+1;
   p=await step(p,'item',{sectionId:section.id,itemId:id,payload:{order,title:title.trim(),description,url:url||null,visible}});
   if(section.sectionKey&&hasFields(itemFields)&&JSON.stringify(meta)!==JSON.stringify(item?.metadata??null))p=await step(p,'fields',{sectionId:section.id,payload:{sectionKey:section.sectionKey,content:meta,itemId:id}});
   if(mediaId&&mediaId!==(item?.mediaId??''))p=await step(p,'attach',{itemId:id,mediaId,payload:{mediaId}});
   if(!mediaId&&item?.mediaId)p=await step(p,'organize',{payload:{action:'media.detach',sectionId:null,itemId:id,orderIds:null}});
   return p;}).then(ok=>{if(ok)onClose();});
 }
 const field=(l:string,c:ReactNode)=><label className="sp-field">{l}{c}</label>;
 return <div className="sp-card-editor">
  <h4>{item?`Edit ${words[2]}`:`New ${words[2]}`}</h4>
  {field(words[0]+' *',<input value={title} maxLength={160} onChange={e=>setTitle(e.target.value)}/>)}
  {field(words[1],<textarea rows={3} maxLength={2000} value={description} onChange={e=>setDescription(e.target.value)}/>)}
  <CmsImageField label="Photo (optional)" value={mediaId} onChange={v=>setMediaId(v)} media={media} path={words[2]+' photo'}/>
  {mediaId&&<button type="button" className="portal-secondary sp-remove-photo" onClick={()=>setMediaId('')}>Remove photo</button>}
  {field('Link (optional)',<input value={url} maxLength={2048} placeholder="https://… or /site/courses" onChange={e=>setUrl(e.target.value.trim())}/>)}
  {section.sectionKey&&hasFields(itemFields)&&<div className="sp-typed"><CmsSchemaFields schema={itemFields!} value={meta} onChange={v=>setMeta(v as Record<string,unknown>)} path={words[2]} media={media} choices={[]}/></div>}
  <label className="sp-check"><input type="checkbox" checked={visible} onChange={e=>setVisible(e.target.checked)}/>Show on the website (after publishing)</label>
  {local&&<p className="portal-alert" role="alert">{local}</p>}
  <div className="sp-actions"><button type="button" className="portal-secondary" onClick={onClose}>Cancel</button><button type="button" className="portal-primary" disabled={busy} onClick={submit}>{busy?'Saving…':'💾 Save draft'}</button></div>
 </div>;
}
