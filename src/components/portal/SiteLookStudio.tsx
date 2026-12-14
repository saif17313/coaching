'use client';
import {useCallback,useEffect,useMemo,useRef,useState,type ReactNode} from 'react';
import {cmsFetch,validateCmsPage} from '@/client/cms-studio.mjs';
import {saveCmsDraft,type CmsDraftStep} from '@/client/cms-save-draft.mjs';
import {readApiJson} from '@/client/api-response.mjs';
import {APPEARANCE_DEFAULTS,siteAppearance,type SiteAppearance} from '@/client/site-appearance.mjs';
import {BrandMonogram} from '@/components/common/BrandMonogram';
import {BrandSymbol} from '@/components/common/BrandSymbol';
import {siteFontVariables} from '@/components/website/site-fonts';
import './site-look.css';

/**
 * Website Admin → Global → Look & effects. A picture-card editor for the public website's opening animation, logo,
 * heading font, scroll effects, hero 3D object and smooth scrolling. Values are stored in the homepage's
 * GLOBAL_FOOTER.appearance (draft → publish, the same secured CMS flow as every other section).
 */
type Section={id:string;kind:string;order:number;sectionKey?:string;content?:Record<string,unknown>};
type Page={id:string;slug:string;draftRevision:number;publishedRevision:number|null;sections:Section[]};
type Choice<T extends string>={value:T;title:string;bn:string;note:string;art:ReactNode};

const FONT_SAMPLE=<><b>Aa</b><span>Learn with <em>direction</em></span><small>শিখি সঠিক পথে</small></>;
const OPENING:Choice<SiteAppearance['introStyle']>[]=[
 {value:'monogram',title:'Monogram reveal',bn:'নতুন লোগো ওপেনিং',note:'The bm logo draws itself, fills with maths patterns and zooms into the homepage.',art:<span className="look-art look-art-mono"><BrandMonogram size={54}/></span>},
 {value:'classic',title:'Classic loader',bn:'আগের লোডার',note:'The previous book-and-cap loading screen with a progress bar.',art:<span className="look-art"><BrandSymbol size={54}/></span>},
 {value:'off',title:'No opening',bn:'ওপেনিং বন্ধ',note:'Visitors see the homepage immediately.',art:<span className="look-art look-art-off">⏭</span>},
];
const LOGO:Choice<SiteAppearance['logoStyle']>[]=[
 {value:'monogram',title:'bm monogram',bn:'নতুন মনোগ্রাম',note:'The new ribbon "bm" mark in the header and footer.',art:<span className="look-art"><BrandMonogram size={50} tile/></span>},
 {value:'classic',title:'Classic logo',bn:'আগের লোগো',note:'Your uploaded logo (Global Settings), or the book-and-cap symbol.',art:<span className="look-art"><BrandSymbol size={50}/></span>},
];
const FONTS:Choice<SiteAppearance['headingFont']>[]=[
 {value:'editorial',title:'Editorial serif',bn:'এডিটোরিয়াল',note:'Elegant high-contrast serif with italic accent words (like premium magazines).',art:<span className="look-font look-font-editorial">{FONT_SAMPLE}</span>},
 {value:'classic',title:'Soft serif',bn:'নরম সেরিফ',note:'The friendly rounded serif used until now.',art:<span className="look-font look-font-classic">{FONT_SAMPLE}</span>},
 {value:'modern',title:'Modern sans',bn:'মডার্ন',note:'Bold, clean sans-serif headings.',art:<span className="look-font look-font-modern">{FONT_SAMPLE}</span>},
];
const EFFECTS:Choice<SiteAppearance['effectLevel']>[]=[
 {value:'cinematic',title:'Cinematic',bn:'সিনেমাটিক',note:'Image wipes, rising headings, unfolding panels, a scroll progress line and drifting numerals.',art:<span className="look-art look-art-fx"><i/><i/><i/></span>},
 {value:'gentle',title:'Gentle',bn:'হালকা',note:'Only soft fade-in of cards while scrolling.',art:<span className="look-art look-art-gentle"><i/><i/></span>},
];
const HERO3D:Choice<SiteAppearance['hero3d']>[]=[
 {value:'geometry',title:'Maths geometry',bn:'জ্যামিতি ৩D',note:'A turning knot halo, Platonic solids, a unit circle and a sine wave of light.',art:<span className="look-art look-art-geo">◆<b>∿</b>⬡</span>},
 {value:'atom',title:'Atom orbits',bn:'অ্যাটম',note:'Electron orbits around the mentor photo (the previous scene).',art:<span className="look-art look-art-atom"><i/><i/></span>},
 {value:'off',title:'No 3D',bn:'৩D বন্ধ',note:'Only the photo and light decorations. Lightest option.',art:<span className="look-art look-art-off">◯</span>},
];

function Choices<T extends string>({label,bn,hint,options,value,onChange}:{label:string;bn:string;hint?:string;options:Choice<T>[];value:T;onChange:(value:T)=>void}){
 return <fieldset className="look-group"><legend><span>{label}</span><small>{bn}</small></legend>{hint&&<p className="look-hint">{hint}</p>}
  <div className="look-choices" data-count={options.length}>{options.map(o=><label key={o.value} className={'look-choice'+(o.value===value?' is-on':'')}>
   <input type="radio" name={label} value={o.value} checked={o.value===value} onChange={()=>onChange(o.value)}/>
   {o.art}<span className="look-choice-text"><strong>{o.title}<em>{o.bn}</em></strong><span>{o.note}</span></span><span className="look-check" aria-hidden="true">✓</span>
  </label>)}</div></fieldset>;
}
function Toggle({label,bn,note,checked,onChange}:{label:string;bn:string;note:string;checked:boolean;onChange:(value:boolean)=>void}){
 return <label className={'look-toggle'+(checked?' is-on':'')}><span><strong>{label} <em>{bn}</em></strong><small>{note}</small></span><input type="checkbox" role="switch" checked={checked} onChange={e=>onChange(e.target.checked)}/><i aria-hidden="true"/></label>;
}

export function SiteLookStudio(){
 const [page,setPage]=useState<Page|null>(null),[look,setLook]=useState<SiteAppearance>({...APPEARANCE_DEFAULTS,introWords:[...APPEARANCE_DEFAULTS.introWords]}),[saved,setSaved]=useState('');
 const [loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[word,setWord]=useState('');
 const guard=useRef(false);
 const footer=useMemo(()=>page?.sections.find(s=>s.sectionKey==='GLOBAL_FOOTER')??null,[page]);
 const dirty=JSON.stringify(look)!==saved;
 const load=useCallback(async()=>{
  setLoading(true);setError('');
  try{
   const listing=(await cmsFetch('pages') as {items?:{id:string;slug:string}[]})?.items;
   const home=Array.isArray(listing)?listing.find(p=>p?.slug==='home'):null;
   if(!home)throw Error('The homepage was not found in the Website Admin.');
   const next=validateCmsPage(await cmsFetch('page',{pageId:home.id})) as Page;
   const current=siteAppearance(next.sections.find(s=>s.sectionKey==='GLOBAL_FOOTER')?.content?.appearance);
   setPage(next);setLook(current);setSaved(JSON.stringify(current));
  }catch(e){setError(e instanceof Error?e.message:'Could not load the website settings.');}
  finally{setLoading(false);}
 },[]);
 useEffect(()=>{void Promise.resolve().then(load);},[load]);
 useEffect(()=>{if(!dirty)return;const leave=(event:BeforeUnloadEvent)=>event.preventDefault();window.addEventListener('beforeunload',leave);return()=>window.removeEventListener('beforeunload',leave);},[dirty]);
 const set=<K extends keyof SiteAppearance>(key:K,value:SiteAppearance[K])=>{setLook(l=>({...l,[key]:value}));setNotice('');};
 function addWord(){const w=word.replace(/[\u0000-\u001f\u007f]/g,'').trim().slice(0,40);if(!w||look.introWords.length>=6||look.introWords.includes(w))return;set('introWords',[...look.introWords,w]);setWord('');}
 async function save(publish:boolean){
  if(!page||guard.current)return;
  const otherDraft=page.publishedRevision!==null&&page.draftRevision!==page.publishedRevision;
  if(publish&&!window.confirm('Publish the new look to the public website now?'+(otherDraft?'\n\nNote: the homepage also has other saved draft changes. Publishing makes those public too.':'')))return;
  guard.current=true;setBusy(true);setError('');setNotice('');
  try{
   let current=page;
   if(dirty||!footer){
    const steps:CmsDraftStep[]=[];let sectionId=footer?.id;
    if(!sectionId){sectionId=crypto.randomUUID();steps.push({kind:'section',params:{sectionId,payload:{kind:'footer',heading:'Website appearance & interface',body:'',visible:true,order:page.sections.length?Math.max(...page.sections.map(s=>s.order))+1:0}}});}
    steps.push({kind:'fields',params:{sectionId,payload:{sectionKey:'GLOBAL_FOOTER',content:{...(footer?.content??{}),appearance:{...look}},itemId:null}}});
    current=await saveCmsDraft(page.id,page.draftRevision,steps) as Page;
   }
   if(publish){
    await cmsFetch('publish',{pageId:current.id,payload:{expectedRevision:current.draftRevision}});
    const response=await fetch('/api/v1/public/site-pages/home',{cache:'no-store'});const result=await readApiJson(response);
    if(!response.ok||result?.success!==true||result.data?.revision!==current.draftRevision)throw Error('Publishing was accepted, but the public website did not confirm it yet. Reload this page and check.');
   }
   await load();
   setNotice(publish?'Published. Open the website in a new tab to see the new look (the opening plays once per visit).':'Saved as a draft. Publish when you are ready.');
  }catch(e){setError(e instanceof Error?e.message:'Saving failed. Nothing was published.');}
  finally{guard.current=false;setBusy(false);}
 }
 const unpublished=Boolean(page&&page.publishedRevision!==page.draftRevision);
 return <section className={'look-studio '+siteFontVariables} aria-label="Website look and effects">
  <header className="look-hero">
   <span className="look-hero-mark"><BrandMonogram size={64} tone="light"/></span>
   <div><p className="look-eyebrow">WEBSITE ADMIN · GLOBAL</p><h2>Look &amp; effects <span>চেহারা ও ইফেক্ট</span></h2><p>Choose how the public website opens, moves and looks. Every option works on phones; visitors who prefer less motion automatically get a calm version.</p></div>
   <a className="look-hero-link" href="/" target="_blank" rel="noopener">Open website ↗</a>
  </header>
  {error&&<p className="look-alert" role="alert">{error}</p>}
  {notice&&<p className="look-ok" role="status">{notice}</p>}
  {loading?<div className="look-loading" role="status"><span/>Loading the current look…</div>:<fieldset className="look-body" disabled={busy}>
   <Choices label="Opening animation" bn="ওপেনিং অ্যানিমেশন" hint="Plays once per visit, can always be skipped, and never shows inside the Student or Teacher portal." options={OPENING} value={look.introStyle} onChange={v=>set('introStyle',v)}/>
   {look.introStyle==='monogram'&&<div className="look-group look-words"><div className="look-legend"><span>Opening words</span><small>ওপেনিং-এর শব্দ (সর্বোচ্চ ৬টি)</small></div><p className="look-hint">Shown under the counter while the logo fills, and in the moving band below the homepage hero. Bangla is welcome.</p>
    <div className="look-chips">{look.introWords.map(w=><span key={w} className="look-chip">{w}<button type="button" aria-label={`Remove ${w}`} onClick={()=>set('introWords',look.introWords.filter(x=>x!==w))}>×</button></span>)}
     {look.introWords.length<6&&<span className="look-chip-add"><input value={word} maxLength={40} placeholder="Add a word, e.g. বীজগণিত" aria-label="New opening word" onChange={e=>setWord(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();addWord();}}}/><button type="button" onClick={addWord} disabled={!word.trim()}>Add</button></span>}</div></div>}
   <Choices label="Logo style" bn="লোগো" options={LOGO} value={look.logoStyle} onChange={v=>set('logoStyle',v)}/>
   <Choices label="Heading font" bn="শিরোনামের ফন্ট" hint="Bangla headings automatically use a matching Bangla font." options={FONTS} value={look.headingFont} onChange={v=>set('headingFont',v)}/>
   <Choices label="Scroll effects" bn="স্ক্রল ইফেক্ট" options={EFFECTS} value={look.effectLevel} onChange={v=>set('effectLevel',v)}/>
   <Choices label="Hero 3D object" bn="হিরো ৩D" hint="Loads only on computers with a capable graphics card, after the visitor first moves or scrolls. Phones always see the light photo version." options={HERO3D} value={look.hero3d} onChange={v=>set('hero3d',v)}/>
   <div className="look-group"><div className="look-legend"><span>Motion switches</span><small>মোশন সুইচ</small></div>
    <Toggle label="Website motion" bn="মোশন চালু" note="Master switch. Off = no animation at all on the public website." checked={look.enableMotion} onChange={v=>set('enableMotion',v)}/>
    <Toggle label="Smooth scrolling" bn="স্মুথ স্ক্রল" note="Buttery momentum scrolling on computers (cinematic effects only). Phones keep their normal scrolling." checked={look.smoothScroll} onChange={v=>set('smoothScroll',v)}/>
    <Toggle label="Premium visual style" bn="প্রিমিয়াম স্টাইল" note="Off = the plain classic style." checked={look.visualStyle==='premium'} onChange={v=>set('visualStyle',v?'premium':'classic')}/>
   </div>
  </fieldset>}
  <footer className="look-bar">
   <span className={'look-state'+(dirty?' is-dirty':unpublished?' is-draft':'')}>{dirty?'Unsaved changes':unpublished?'Draft not yet published':'Live on the website'}</span>
   <button type="button" className="look-ghost" disabled={busy||loading} onClick={()=>{const d={...APPEARANCE_DEFAULTS,introWords:[...APPEARANCE_DEFAULTS.introWords]};setLook(d);setNotice('');}}>Recommended</button>
   <button type="button" className="look-ghost" disabled={busy||loading||!dirty} onClick={()=>void save(false)}>Save draft</button>
   <button type="button" className="look-primary" disabled={busy||loading||(!dirty&&!unpublished&&Boolean(footer))} onClick={()=>void save(true)}>{busy?'Saving…':'Save & publish'}</button>
  </footer>
 </section>;
}
