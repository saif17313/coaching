'use client';
import {useCallback,useEffect,useState,type ReactNode} from 'react';
import {cmsFetch,validateCmsPage,CmsRequestError} from '@/client/cms-studio.mjs';
import {CMS_FORMS,type FieldSchema} from '@/client/cms-fields.mjs';
import {HOME_SECTIONS} from '@/client/website-composition.mjs';
import {CmsSchemaFields} from './StructuredCmsEditor';
import {CmsImageField} from './CmsImageField';
import './simple-page-editor.css';

type Item={id:string;order:number;title:string;description:string;url:string|null;mediaId:string|null;visible:boolean;metadata?:Record<string,unknown>};
type Section={id:string;kind:string;order:number;heading:string;body:string;visible:boolean;sectionKey?:string;content?:Record<string,unknown>;items:Item[]};
type Page={id:string;slug:string;title:string;draftRevision:number;publishedRevision:number|null;sections:Section[]};
type Media={id:string;alt:string;status:string;sizeBytes?:number;contentType?:string};
type Op=Parameters<typeof cmsFetch>[0];

const KIND_LABEL:Record<string,string>={hero:'Top banner',['rich-text']:'Text',cards:'Cards',gallery:'Photo gallery',results:'Results',courses:'Courses',contact:'Contact details',cta:'Call to action',
 faq:'Questions & answers',news:'News',reviews:'Reviews',['academic-calendar']:'Academic calendar',routine:'Class routine',materials:'Study materials',footer:'Footer'};
const CARD_WORDS:Record<string,[string,string,string]>={faq:['Question','Answer','question'],reviews:['Headline','Review','review'],results:['Student name','Details','student'],courses:['Course name','Short description','course'],
 news:['Headline','Summary','news item'],gallery:['Album name','Description','album'],cards:['Title','Description','card'],hero:['Button text','Description','button']};
// Settings a non-technical editor never needs here (they stay intact; only the form hides them).
const HIDDEN=new Set(['demo','approved','consent','appearance','interfaceLabels','sectionOrder','hiddenSections','enableMotion','autoplaySeconds','featuredId','selectedRightIds','icon']);
const ADDABLE:[string,string][]=[['rich-text','Text'],['cards','Cards'],['faq','Questions & answers'],['gallery','Photo gallery'],['cta','Call to action']];

function simpleSchema(schema:FieldSchema):FieldSchema{
 if(schema.type==='object'&&schema.properties)return {...schema,properties:Object.fromEntries(Object.entries(schema.properties).filter(([key,field])=>!HIDDEN.has(key)&&!(field as {relation?:boolean}).relation).map(([key,field])=>[key,simpleSchema(field)]))};
 if(schema.type==='array'&&schema.items)return {...schema,items:simpleSchema(schema.items)};
 return schema;
}
const hasFields=(schema?:FieldSchema)=>!!schema&&Object.keys(schema.properties??{}).length>0;
const message=(e:unknown)=>e instanceof CmsRequestError&&e.code==='REVISION_CONFLICT'?'Someone else changed this page at the same time. The page was reloaded — please try again.':(e as Error)?.message||'Could not save. Please try again.';
const sorted=<T extends {order:number}>(x:T[])=>x.slice().sort((a,b)=>a.order-b.order);

/** Everyday page editing for non-technical staff: every change is saved and published in one click. */
export function SimplePageEditor({pageId,media,focusSectionId,onChanged}:{pageId:string;media:Media[];focusSectionId?:string;onChanged:()=>void}){
 const [page,setPage]=useState<Page|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[adding,setAdding]=useState(false);
 const load=useCallback(async()=>validateCmsPage(await cmsFetch('page',{pageId})) as Page,[pageId]);
 useEffect(()=>{let live=true;load().then(p=>{if(live){setPage(p);setError('');}}).catch(e=>{if(live)setError(message(e));});return()=>{live=false;};},[load]);
 useEffect(()=>{if(!focusSectionId||!page)return;document.getElementById('sp-'+focusSectionId)?.scrollIntoView({behavior:'smooth',block:'start'});},[focusSectionId,page]);
 /** One fresh read per step keeps the optimistic revision current; the page is published at the end. */
 async function save(done:string,work:(p:Page,step:(p:Page,op:Op,params:Record<string,unknown>&{payload:Record<string,unknown>})=>Promise<Page>)=>Promise<Page>){
  setBusy(true);setError('');setNotice('');
  const step=async(p:Page,op:Op,params:Record<string,unknown>&{payload:Record<string,unknown>})=>{await cmsFetch(op,{...params,pageId,payload:{...params.payload,expectedRevision:p.draftRevision}});return load();};
  try{let p=await load();p=await work(p,step);
   if(p.publishedRevision!==p.draftRevision)await cmsFetch('publish',{pageId,payload:{expectedRevision:p.draftRevision}});
   setPage(await load());setNotice(done+' — live on the website ✓');onChanged();return true;
  }catch(e){setError(message(e));try{setPage(await load());}catch{}return false;}finally{setBusy(false);}
 }
 if(!page)return <div className="sp">{error?<p className="portal-alert" role="alert">{error}</p>:<p role="status">Loading page…</p>}</div>;
 const sections=sorted(page.sections),isHome=page.slug==='home';
 const move=(s:Section,dir:number)=>{const ids=sections.map(x=>x.id),i=ids.indexOf(s.id),j=i+dir;if(j<0||j>=ids.length)return;[ids[i],ids[j]]=[ids[j],ids[i]];
  void save('Order changed',(p,step)=>step(p,'organize',{payload:{action:'sections.reorder',sectionId:null,itemId:null,orderIds:ids}}));};
 return <div className="sp">
  <div className="sp-head"><div><span className="portal-kicker">EDIT PAGE</span><h2>{page.title}</h2><p>Change any text, photo or card below and press <b>Save</b> — it appears on the website right away.</p></div>
   <a className="portal-secondary" href={isHome?'/':`/site/${page.slug}`} target="_blank" rel="noopener noreferrer">View page ↗</a></div>
  {page.publishedRevision!==page.draftRevision&&<p className="sp-warn" role="status">This page has older unpublished edits. They will go live with your next save.</p>}
  {error&&<p className="portal-alert" role="alert">{error}</p>}{notice&&<p className="portal-success sp-notice" role="status">{notice}</p>}
  {sections.length===0&&<p className="sp-empty">This page has no parts yet. Add one below.</p>}
  {sections.map((s,i)=><SimpleSection key={s.id+':'+page.draftRevision} page={page} section={s} media={media} busy={busy} save={save} isHome={isHome}
   onUp={i>0&&!isHome?()=>move(s,-1):undefined} onDown={i<sections.length-1&&!isHome?()=>move(s,1):undefined}/>)}
  {!isHome&&<div className="sp-add">{adding?<div className="sp-add-grid"><span>Add a new part:</span>{ADDABLE.map(([kind,label])=><button key={kind} type="button" className="portal-secondary" disabled={busy} onClick={()=>{setAdding(false);
    void save(`${label} added`,(p,step)=>step(p,'section',{sectionId:crypto.randomUUID(),payload:{kind,order:Math.max(-1,...p.sections.map(x=>x.order))+1,heading:label==='Text'?'New section':label,body:'',visible:true}}));}}>{label}</button>)}
    <button type="button" className="portal-secondary" onClick={()=>setAdding(false)}>Cancel</button></div>
   :<button type="button" className="portal-primary" disabled={busy} onClick={()=>setAdding(true)}>+ Add a new part to this page</button>}</div>}
 </div>;
}

type SaveFn=(done:string,work:(p:Page,step:(p:Page,op:Op,params:Record<string,unknown>&{payload:Record<string,unknown>})=>Promise<Page>)=>Promise<Page>)=>Promise<boolean>;
function SimpleSection({page,section,media,busy,save,isHome,onUp,onDown}:{page:Page;section:Section;media:Media[];busy:boolean;save:SaveFn;isHome:boolean;onUp?:()=>void;onDown?:()=>void}){
 const form=section.sectionKey?CMS_FORMS[section.sectionKey]:undefined;
 const shared=HOME_SECTIONS.find((x:{key:string;selection?:string})=>x.key===section.sectionKey&&x.selection) as {source:string;label:string}|undefined;
 const fields=form?simpleSchema(form.section as FieldSchema):undefined,itemFields=form?simpleSchema(form.item as FieldSchema):undefined;
 const label=form?.label??KIND_LABEL[section.kind]??section.kind;
 const [open,setOpen]=useState(false),[heading,setHeading]=useState(section.heading),[body,setBody]=useState(section.body),[content,setContent]=useState<Record<string,unknown>>(section.content??{});
 const [editing,setEditing]=useState<string|null>(null),[shown,setShown]=useState(section.visible);
 const words=CARD_WORDS[section.kind]??['Title','Description','card'];
 const items=sorted(section.items),technical=['footer'].includes(section.kind)&&section.sectionKey==='HOME_LAYOUT';
 if(technical)return null;
 const sectionPayload=(over:Partial<Section>={})=>({kind:section.kind,order:section.order,heading,body,visible:section.visible,...over});
 const toggle=()=>{setShown(!section.visible);void save(section.visible?`“${section.heading||label}” hidden`:`“${section.heading||label}” shown`,(p,step)=>step(p,'section',{sectionId:section.id,payload:sectionPayload({heading:section.heading,body:section.body,visible:!section.visible})})).then(ok=>{if(!ok)setShown(section.visible);});};
 const saveText=()=>save('Saved',async(p,step)=>{
  if(heading!==section.heading||body!==section.body)p=await step(p,'section',{sectionId:section.id,payload:sectionPayload()});
  if(section.sectionKey&&hasFields(fields)&&JSON.stringify(content)!==JSON.stringify(section.content??{}))p=await step(p,'fields',{sectionId:section.id,payload:{sectionKey:section.sectionKey,content,itemId:null}});
  return p;}).then(ok=>{if(ok)setOpen(false);});
 const remove=()=>{if(window.confirm(`Delete the whole “${section.heading||label}” part and its ${items.length} card(s) from this page? This cannot be undone.`))
  void save('Part deleted',(p,step)=>step(p,'organize',{sectionId:section.id,payload:{action:'section.delete',sectionId:section.id,itemId:null,orderIds:null}}));};
 const moveItem=(it:Item,dir:number)=>{const ids=items.map(x=>x.id),i=ids.indexOf(it.id),j=i+dir;if(j<0||j>=ids.length)return;[ids[i],ids[j]]=[ids[j],ids[i]];
  void save('Order changed',(p,step)=>step(p,'organize',{sectionId:section.id,payload:{action:'items.reorder',sectionId:section.id,itemId:null,orderIds:ids}}));};
 const removeItem=(it:Item)=>{if(window.confirm(`Delete “${it.title||words[2]}”? This cannot be undone.`))
  void save(`${words[2][0].toUpperCase()+words[2].slice(1)} deleted`,(p,step)=>step(p,'organize',{sectionId:section.id,payload:{action:'item.delete',sectionId:section.id,itemId:it.id,orderIds:null}}));};
 const cardsAllowed=!shared&&!['academic-calendar','routine','footer'].includes(section.kind)&&section.sectionKey!=='HOME_TOP_STUDENTS';
 return <article className={'sp-section'+(section.visible?'':' is-hidden')} id={'sp-'+section.id}>
  <header className="sp-section-head"><div><span className="sp-kind">{label}</span><h3>{section.heading||label}</h3>{!section.visible&&<span className="sp-chip">Hidden from visitors</span>}</div>
   <div className="sp-tools">{onUp&&<button type="button" className="portal-secondary sp-icon" disabled={busy} aria-label={`Move ${label} up`} onClick={onUp}>↑</button>}{onDown&&<button type="button" className="portal-secondary sp-icon" disabled={busy} aria-label={`Move ${label} down`} onClick={onDown}>↓</button>}
    <label className="sp-switch"><input type="checkbox" checked={shown} disabled={busy} onChange={toggle}/><span>{shown?'Shown':'Hidden'}</span></label>
    <button type="button" className="portal-secondary" aria-expanded={open} onClick={()=>setOpen(!open)}>{open?'Close':'✎ Edit text'}</button>
    {!isHome&&section.kind!=='hero'&&<button type="button" className="portal-secondary mgmt-btn-danger sp-icon" disabled={busy} aria-label={`Delete ${label}`} onClick={remove}>🗑</button>}</div></header>
  {open&&<div className="sp-form">
   <label className="sp-field">Heading<input value={heading} maxLength={160} onChange={e=>setHeading(e.target.value)}/></label>
   <label className="sp-field">Short text under the heading<textarea rows={3} maxLength={6000} value={body} onChange={e=>setBody(e.target.value)}/></label>
   {section.sectionKey&&hasFields(fields)&&<div className="sp-typed"><CmsSchemaFields schema={fields!} value={content} onChange={v=>setContent(v as Record<string,unknown>)} path={label} media={media} choices={[]}/></div>}
   <div className="sp-actions"><button type="button" className="portal-secondary" onClick={()=>{setOpen(false);setHeading(section.heading);setBody(section.body);setContent(section.content??{});}}>Cancel</button>
    <button type="button" className="portal-primary" disabled={busy||heading.length>160} onClick={()=>void saveText()}>{busy?'Saving…':'Save'}</button></div></div>}
  {shared&&<p className="sp-note">This part shows items from the <b>{shared.source.replace('-',' & ')}</b> page automatically. Add or edit them on that page (left menu) or with Quick updates.</p>}
  {section.sectionKey==='HOME_TOP_STUDENTS'&&<p className="sp-note">Add students here with <b>Website overview → Quick updates → Add a top student</b>.</p>}
  {(section.kind==='academic-calendar'||section.kind==='routine')&&<p className="sp-note">Dates and classes come from the Teacher Portal (Routine and Academic calendar).</p>}
  {cardsAllowed&&<div className="sp-cards">
   {items.map((it,i)=>editing===it.id?<CardEditor key={it.id} section={section} item={it} words={words} itemFields={itemFields} media={media} busy={busy} save={save} onClose={()=>setEditing(null)}/>
    :<div key={it.id} className={'sp-card'+(it.visible?'':' is-hidden')}>
     {it.mediaId?<img src={`/api/v1/teacher/website/media/${it.mediaId}/preview`} alt="" className="sp-thumb"/>:<span className="sp-thumb sp-thumb-empty" aria-hidden="true">{(it.title||'?').slice(0,1)}</span>}
     <div className="sp-card-text"><strong>{it.title||`(no ${words[0].toLowerCase()})`}</strong><small>{it.description.slice(0,110)}{it.description.length>110?'…':''}</small>{!it.visible&&<span className="sp-chip">Hidden</span>}</div>
     <div className="sp-card-tools">{i>0&&<button type="button" className="portal-secondary sp-icon" disabled={busy} aria-label={`Move ${it.title} up`} onClick={()=>moveItem(it,-1)}>↑</button>}
      {i<items.length-1&&<button type="button" className="portal-secondary sp-icon" disabled={busy} aria-label={`Move ${it.title} down`} onClick={()=>moveItem(it,1)}>↓</button>}
      <button type="button" className="portal-secondary" disabled={busy} onClick={()=>setEditing(it.id)}>✎ Edit</button>
      <button type="button" className="portal-secondary mgmt-btn-danger sp-icon" disabled={busy} aria-label={`Delete ${it.title}`} onClick={()=>removeItem(it)}>🗑</button></div></div>)}
   {editing==='new'?<CardEditor section={section} item={null} words={words} itemFields={itemFields} media={media} busy={busy} save={save} onClose={()=>setEditing(null)}/>
    :<button type="button" className="portal-secondary sp-add-card" disabled={busy||items.length>=100} onClick={()=>setEditing('new')}>+ Add {words[2]}</button>}
  </div>}
 </article>;
}

function CardEditor({section,item,words,itemFields,media,busy,save,onClose}:{section:Section;item:Item|null;words:[string,string,string];itemFields?:FieldSchema;media:Media[];busy:boolean;save:SaveFn;onClose:()=>void}){
 const [title,setTitle]=useState(item?.title??''),[description,setDescription]=useState(item?.description??''),[url,setUrl]=useState(item?.url??''),[visible,setVisible]=useState(item?.visible??true);
 const [mediaId,setMediaId]=useState(item?.mediaId??''),[meta,setMeta]=useState<Record<string,unknown>>(item?.metadata??(section.sectionKey==='REVIEWS_ITEMS'?{approved:true,consent:true}:{})),[local,setLocal]=useState('');
 const valid=title.trim().length>0&&title.length<=160&&description.length<=2000&&(!url||/^\/(?!\/)\S*$|^https:\/\/\S+$/.test(url));
 function submit(){
  if(!valid){setLocal(url&&!/^\/(?!\/)\S*$|^https:\/\/\S+$/.test(url)?'The link must start with https:// or /':'Write the '+words[0].toLowerCase()+'.');return;}setLocal('');
  const id=item?.id??crypto.randomUUID();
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
  <label className="sp-check"><input type="checkbox" checked={visible} onChange={e=>setVisible(e.target.checked)}/>Show on the website</label>
  {local&&<p className="portal-alert" role="alert">{local}</p>}
  <div className="sp-actions"><button type="button" className="portal-secondary" onClick={onClose}>Cancel</button><button type="button" className="portal-primary" disabled={busy} onClick={submit}>{busy?'Saving…':'Save'}</button></div>
 </div>;
}
