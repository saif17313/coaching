'use client';
import {useEffect,useId,useMemo,useRef,useState,type CSSProperties,type PointerEvent,type ReactNode} from 'react';
import Link from '@/components/common/ProgressLink';
import Image from './SiteImage';
import {safeContentUrl} from '@/client/cms-fields.mjs';
import {ABOUT_PARTS,aboutEntries} from '@/client/about-sections.mjs';
import type {SiteSection} from '@/server/website/public-site';
import './bm-hero.css';
import './about-portfolio.css';

type Row=Record<string,unknown>;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const str=(row:Row|undefined,key:string)=>{const v=row?.[key];return typeof v==='string'?v.trim():'';};
const media=(row:Row|undefined,key:string)=>{const v=str(row,key);return UUID.test(v)?v:'';};
const link=(row:Row|undefined,key:string)=>{const v=str(row,key);return v&&safeContentUrl(v)?v:'';};
const list=(row:Row|undefined,key:string)=>Array.isArray(row?.[key])?(row[key] as unknown[]):[];
const words=(row:Row|undefined,key:string)=>list(row,key).filter((x):x is string=>typeof x==='string'&&x.trim()!=='');
const records=(row:Row|undefined,key:string)=>list(row,key).filter((x):x is Row=>Boolean(x)&&typeof x==='object'&&!Array.isArray(x));
const yearOf=(row:Row)=>{const all=str(row,'year').match(/\d{4}/g);return all?Number(all[all.length-1]):0;};
const GLYPHS=['∑','π','√','∞','∫','Δ'];

function Icon({name}:{name:string}){
 const d:Record<string,ReactNode>={
  cap:<path d="M2.5 9.5 12 5l9.5 4.5L12 14zM6.5 11.6V16c0 1.2 2.5 2.6 5.5 2.6s5.5-1.4 5.5-2.6v-4.4M21.5 9.5V15"/>,
  pin:<><path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/></>,
  phone:<path d="M6 3.5h3l1.5 4.2-2 1.4a12 12 0 0 0 6.4 6.4l1.4-2 4.2 1.5v3a2 2 0 0 1-2.2 2A17 17 0 0 1 4 5.7a2 2 0 0 1 2-2.2z"/>,
  mail:<><rect x="3" y="5.5" width="18" height="13" rx="2.5"/><path d="m4 7.5 8 6 8-6"/></>,
  calendar:<><rect x="3.5" y="5" width="17" height="15" rx="2.5"/><path d="M8 3v4M16 3v4M3.5 10h17"/></>,
  arrow:<path d="M5 12h14M13 6l6 6-6 6"/>,
  out:<path d="M7 17 17 7M9 7h8v8"/>,
  close:<path d="m6 6 12 12M18 6 6 18"/>,
  zoom:<><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5M11 8.5v5M8.5 11h5"/></>,
  paper:<><path d="M6 3.5h8l4 4V20.5H6z"/><path d="M14 3.5v4h4M9 12h6M9 15.5h6"/></>,
 };
 return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d[name]}</svg>;
}
/** Section heading in the site's own style. The Heading and Short text from Website Admin win over older typed titles. */
function Head({section}:{section:SiteSection}){
 const h=section.content?.header as Row|undefined,part=ABOUT_PARTS[section.sectionKey!];
 const gold=str(h,'title2'),title=section.heading.trim()||str(h,'title1')||(gold?'':part.heading),intro=section.body.trim()||str(h,'description');
 return <div className="tale-section-title abx-title"><span className="tale-eyebrow">{str(h,'badge')||part.label}</span><h2>{title}{gold&&<> <em>{gold}</em></>}</h2>{intro&&<p>{intro}</p>}</div>;
}
function Shell({section,name,children}:{section:SiteSection;name:string;children:ReactNode}){
 return <section id={`section-${section.id}`} className={`tale-block abx abx-${name}`}><Head section={section}/>{children}</section>;
}
/** A window over the page (native dialog: Escape closes it, focus stays inside and returns to the button). */
function Window({label,onClose,wide=false,children}:{label:string;onClose:()=>void;wide?:boolean;children:ReactNode}){
 const ref=useRef<HTMLDialogElement>(null);
 useEffect(()=>{const d=ref.current;if(d&&!d.open)d.showModal();const root=document.documentElement,before=root.style.overflow;root.style.overflow='hidden';return()=>{root.style.overflow=before;};},[]);
 return <dialog ref={ref} className={'abx-window'+(wide?' is-wide':'')} aria-label={label} data-lenis-prevent onClose={onClose} onClick={e=>{if(e.target===e.currentTarget)e.currentTarget.close();}}>
  <div className="abx-window-body"><button type="button" className="abx-window-close" aria-label="Close" onClick={()=>ref.current?.close()}><Icon name="close"/></button>{children}</div>
 </dialog>;
}
function Picture({id,alt,width=800,height=600,sizes}:{id:string;alt:string;width?:number;height?:number;sizes?:string}){
 return <Image unoptimized src={`/api/v1/public/media/${id}`} alt={alt} width={width} height={height} sizes={sizes}/>;
}
function Out({href,className,children}:{href:string;className?:string;children:ReactNode}){
 return href.startsWith('/')?<Link href={href} className={className}>{children} <Icon name="arrow"/></Link>:<a href={href} className={className} target="_blank" rel="noopener noreferrer">{children} <Icon name="out"/></a>;
}
function Filters({options,value,onChange,label}:{options:string[];value:string;onChange:(v:string)=>void;label:string}){
 return options.length<2?null:<div className="abx-filters" role="group" aria-label={label}>{['',...options].map(o=><button type="button" key={o||'all'} aria-pressed={value===o} onClick={()=>onChange(o)}>{o||'All'}</button>)}</div>;
}
function Sort({newest,onChange}:{newest:boolean;onChange:(v:boolean)=>void}){
 return <label className="abx-sort"><span className="abx-sr">Sort</span><select value={newest?'new':'old'} onChange={e=>onChange(e.target.value==='new')}><option value="new">Newest first</option><option value="old">Oldest first</option></select></label>;
}

/** Teacher profile banner: photo in a gilded arch, crossed by a plotted curve, beside the introduction. */
export function AboutProfile({section,pageTitle,pages=[]}:{section:SiteSection;pageTitle?:string;pages?:string[]}){
 const c=section.content??{},name=str(c,'name'),photo=media(c,'imageUrl'),bio=str(c,'summary'),lead=section.body.trim();
 const [open,setOpen]=useState(false),bioId=useId(),long=bio.length>460;
 const split=name.lastIndexOf(' '),first=split>0?name.slice(0,split):'',last=split>0?name.slice(split+1):name;
 const role=[str(c,'role'),str(c,'organization')].filter(Boolean),facts=records(c,'heroStats').filter(f=>str(f,'value')).slice(0,4);
 const social=records(c,'socialLinks').filter(s=>link(s,'url')),phone=str(c,'phone'),email=str(c,'email'),place=str(c,'location');
 const focal=(key:string,fallback:number)=>typeof c[key]==='number'?c[key]:fallback;
 // The portrait leans a little towards the pointer (mouse only; CSS switches it off for reduced motion).
 const lean=(e:PointerEvent<HTMLDivElement>)=>{if(e.pointerType!=='mouse')return;const r=e.currentTarget.getBoundingClientRect();e.currentTarget.style.setProperty('--lx',((e.clientX-r.left)/r.width-.5).toFixed(3));e.currentTarget.style.setProperty('--ly',((e.clientY-r.top)/r.height-.5).toFixed(3));};
 const rest=(e:PointerEvent<HTMLDivElement>)=>{e.currentTarget.style.setProperty('--lx','0');e.currentTarget.style.setProperty('--ly','0');};
 return <section id={`section-${section.id}`} className="bm-hero abx-hero">
  <span className="bm-hero-grid" aria-hidden="true"/>
  <div className="abx-hero-inner">
   <div className="bm-hero-copy abx-hero-copy">
    <nav className="bm-hero-crumbs" aria-label="Breadcrumb"><Link href="/">Home</Link><span aria-hidden="true">›</span><span aria-current="page">{pageTitle||'About'}</span></nav>
    {(section.heading.trim()||str(c,'eyebrow'))&&<span className="bm-hero-eyebrow"><i aria-hidden="true"/>{section.heading.trim()||str(c,'eyebrow')}</span>}
    <h1>{str(c,'greeting')&&<small>{str(c,'greeting')} </small>}{name?<>{first&&first+' '}<em>{last}</em></>:pageTitle||'About'}</h1>
    {role.length>0&&<p className="abx-role">{role.map(r=><span key={r}>{r}</span>)}</p>}
    {lead&&<p className="abx-lead">{lead}</p>}
    {bio&&<><p id={bioId} className={'abx-bio'+(long&&!open?' is-short':'')}>{bio}</p>{long&&<button type="button" className="abx-more" aria-expanded={open} aria-controls={bioId} onClick={()=>setOpen(!open)}>{open?'Show less':'Read the full story'}</button>}</>}
    {str(c,'quote')&&<blockquote className="abx-quote">{str(c,'quote')}</blockquote>}
    <div className="abx-actions">{pages.includes('courses')&&<Link className="abx-btn is-gold" href="/site/courses">Explore courses <Icon name="arrow"/></Link>}{pages.includes('contact')&&<Link className="abx-btn" href="/site/contact">Get in touch</Link>}</div>
    {(phone||email||place)&&<ul className="abx-contact">{phone&&<li><a href={`tel:${phone.replace(/[^\d+]/g,'')}`}><Icon name="phone"/>{phone}</a></li>}{email&&<li><a href={`mailto:${email}`}><Icon name="mail"/>{email}</a></li>}{place&&<li><Icon name="pin"/>{place}</li>}</ul>}
    {social.length>0&&<ul className="abx-social" aria-label="Social links">{social.map((s,i)=><li key={i}><Out href={link(s,'url')}>{str(s,'platform')||'Profile'}</Out></li>)}</ul>}
   </div>
   <div className="abx-portrait" onPointerMove={lean} onPointerLeave={rest}>
    <svg className="abx-plot" viewBox="0 0 520 560" fill="none" preserveAspectRatio="none" aria-hidden="true"><path className="abx-axis" d="M40 20v500h460M40 520l-6-12m6 12 6-12"/><path className="abx-curve" pathLength="1" d="M20 470C120 470 130 330 210 300S330 330 380 210 440 60 510 44"/>{[[96,436],[210,300],[380,210],[474,60]].map(([x,y],i)=><circle key={x} cx={x} cy={y} r="6" style={{'--i':i} as CSSProperties}/>)}</svg>
    <span className="abx-arch-line" aria-hidden="true"/>
    <div className="abx-arch">{photo?<Image unoptimized preload fetchPriority="high" src={`/api/v1/public/media/${photo}`} alt={name?`Portrait of ${name}`:'Portrait of the teacher'} width={760} height={920} sizes="(max-width: 860px) 70vw, 400px" style={{objectPosition:`${focal('headerFocalX',50)}% ${focal('headerFocalY',30)}%`}}/>:<span className="abx-arch-empty" aria-hidden="true">{(last||'M').slice(0,1)}</span>}</div>
    {GLYPHS.slice(0,4).map((g,i)=><span key={g} className={`abx-glyph abx-glyph-${i}`} aria-hidden="true">{g}</span>)}
   </div>
   {facts.length>0&&<ul className="abx-facts" aria-label="At a glance">{facts.map((f,i)=><li key={i}><span aria-hidden="true">{GLYPHS[i]}</span><div>{str(f,'label')&&<small>{str(f,'label')}</small>}<strong>{str(f,'value')}</strong>{str(f,'subValue')&&<p>{str(f,'subValue')}</p>}</div></li>)}</ul>}
  </div>
 </section>;
}

/** Counts up to the published number once it scrolls into view; the server always renders the final value. */
function CountUp({value}:{value:string}){
 const ref=useRef<HTMLElement>(null),[shown,setShown]=useState<string|null>(null);
 useEffect(()=>{
  const el=ref.current,m=/^(\D*)(\d[\d,]*(?:\.\d+)?)(.*)$/.exec(value);
  if(!el||!m||matchMedia('(prefers-reduced-motion: reduce)').matches||el.closest('[data-motion=off]'))return;
  const target=Number(m[2].replaceAll(',','')),decimals=m[2].split('.')[1]?.length??0,commas=m[2].includes(',');let frame=0;
  const io=new IntersectionObserver(([e])=>{if(!e.isIntersecting)return;io.disconnect();const start=performance.now();
   const step=(t:number)=>{const k=Math.min(1,(t-start)/1300),n=target*(1-(1-k)**3);
    setShown(k<1?m[1]+n.toLocaleString('en-US',{minimumFractionDigits:decimals,maximumFractionDigits:decimals,useGrouping:commas})+m[3]:null);if(k<1)frame=requestAnimationFrame(step);};
   frame=requestAnimationFrame(step);},{threshold:.4});
  io.observe(el);return()=>{io.disconnect();cancelAnimationFrame(frame);};
 },[value]);
 return <strong ref={ref}><span aria-hidden={shown!==null||undefined}>{shown??value}</span>{shown!==null&&<span className="abx-sr">{value}</span>}</strong>;
}
function Metrics({section,rows}:{section:SiteSection;rows:Row[]}){
 return <section id={`section-${section.id}`} className="tale-block abx abx-metrics" aria-label={section.heading||'Highlights'}>
  <ul data-count={rows.length}>{rows.map((r,i)=><li key={i} data-rise=""><span aria-hidden="true">{GLYPHS[i%GLYPHS.length]}</span><div><CountUp value={str(r,'value')}/><b>{str(r,'label')}</b>{str(r,'description')&&<small>{str(r,'description')}</small>}</div></li>)}</ul></section>;
}
function Education({section,rows}:{section:SiteSection;rows:Row[]}){
 return <Shell section={section} name="education"><ol className="abx-path">{rows.map((r,i)=><li key={i}>
   <span className="abx-node" aria-hidden="true">x<sub>{i+1}</sub></span>
   <article className="abx-card" data-rise="">{str(r,'year')&&<span className="abx-year">{str(r,'year')}</span>}{media(r,'mediaId')&&<div className="abx-edu-img"><Picture id={media(r,'mediaId')} alt={str(r,'institution')||str(r,'degree')} width={120} height={120}/></div>}
    <h3>{str(r,'degree')||str(r,'title')||str(r,'institution')}</h3>{(str(r,'degree')||str(r,'title'))&&str(r,'institution')&&<p className="abx-sub">{str(r,'institution')}</p>}{(str(r,'description')||str(r,'subtitle'))&&<p>{str(r,'description')||str(r,'subtitle')}</p>}
    {(str(r,'gpa')||str(r,'status'))&&<div className="abx-chips">{str(r,'gpa')&&<span className="is-gold"><small>GPA / class</small>{str(r,'gpa')}</span>}{str(r,'status')&&<span>{str(r,'status')}</span>}</div>}{link(r,'url')&&<Out className="abx-link" href={link(r,'url')}>Visit</Out>}</article></li>)}</ol></Shell>;
}
function Research({section,rows}:{section:SiteSection;rows:Row[]}){
 const [at,setAt]=useState(0),i=Math.min(at,rows.length-1),r=rows[i],id=useId();
 const facts=[['Focus area','focusArea'],['Techniques','techniques'],['Outcome','outcome']].filter(([,k])=>str(r,k));
 return <Shell section={section} name="research"><div className={'abx-research'+(rows.length>1?'':' is-single')}>
  {rows.length>1&&<div className="abx-tabs" role="group" aria-label="Choose a research work">{rows.map((x,n)=><button type="button" key={n} aria-pressed={n===i} aria-controls={id} onClick={()=>setAt(n)}><Icon name="paper"/><span><b>{str(x,'type')||str(x,'title')||`Research ${n+1}`}</b><small>{str(x,'year')}</small></span></button>)}</div>}
  <article id={id} className="abx-paper" key={i}><header><Icon name="paper"/><span>{[str(r,'type'),str(r,'year')].filter(Boolean).join(' · ')||'Research'}</span></header><div>
   <h3>{str(r,'title')||str(r,'type')}</h3>
   {(str(r,'supervisor')||str(r,'coSupervisors'))&&<dl>{str(r,'supervisor')&&<div><dt>Supervisor</dt><dd>{str(r,'supervisor')}</dd></div>}{str(r,'coSupervisors')&&<div><dt>Co-supervisors</dt><dd>{str(r,'coSupervisors')}</dd></div>}</dl>}
   {(str(r,'summary')||str(r,'description'))&&<p>{str(r,'summary')||str(r,'description')}</p>}
   {facts.length>0&&<dl className="abx-paper-facts">{facts.map(([label,k])=><div key={k}><dt>{label}</dt><dd>{str(r,k)}</dd></div>)}</dl>}{link(r,'url')&&<Out className="abx-link" href={link(r,'url')}>Read more</Out>}</div></article></div></Shell>;
}
function Publications({section,rows}:{section:SiteSection;rows:Row[]}){
 const [type,setType]=useState(''),[newest,setNewest]=useState(true);
 const types=useMemo(()=>[...new Set(rows.map(r=>str(r,'type')).filter(Boolean))],[rows]),active=types.includes(type)?type:'';
 const shown=rows.filter(r=>!active||str(r,'type')===active).sort((a,b)=>newest?yearOf(b)-yearOf(a):yearOf(a)-yearOf(b));
 return <Shell section={section} name="publications">{rows.length>1&&<div className="abx-bar"><Filters options={types} value={active} onChange={setType} label="Publication type"/><Sort newest={newest} onChange={setNewest}/></div>}
  <div className="abx-pubs">{shown.map((r,i)=><article className="abx-card" key={str(r,'title')+i} data-rise=""><aside>{str(r,'year')&&<strong>{str(r,'year')}</strong>}{str(r,'type')&&<span>{str(r,'type')}</span>}{str(r,'status')&&<span className="is-teal">{str(r,'status')}</span>}</aside>
   <div><h3>{str(r,'title')}</h3>{(str(r,'venue')||str(r,'location'))&&<p className="abx-sub">{[str(r,'venue'),str(r,'location')].filter(Boolean).join(' · ')}</p>}{(str(r,'summary')||str(r,'description'))&&<p>{str(r,'summary')||str(r,'description')}</p>}
    {['link','doiLink','certificateLink'].some(k=>link(r,k))&&<div className="abx-links">{link(r,'link')&&<Out href={link(r,'link')}>Read paper</Out>}{link(r,'doiLink')&&<Out href={link(r,'doiLink')}>View DOI</Out>}{link(r,'certificateLink')&&<Out href={link(r,'certificateLink')}>Certificate</Out>}</div>}</div></article>)}</div></Shell>;
}
function Training({section,rows}:{section:SiteSection;rows:Row[]}){
 const [zoom,setZoom]=useState<Row|null>(null),image=(r:Row)=>media(r,'certificateUrl')||media(r,'mediaId');
 return <Shell section={section} name="training"><div className="abx-trainings">{rows.map((r,i)=>{const id=image(r),topics=records(r,'features').map(f=>str(f,'label')).filter(Boolean).concat(str(r,'subtitle').split(',').map(x=>x.trim()).filter(Boolean));
   const meta=[str(r,'duration')||str(r,'year'),str(r,'organizationType'),str(r,'status')].filter(Boolean);
   return <article className={'abx-card abx-course'+(id?'':' no-image')} key={i} data-rise=""><div><h3>{str(r,'title')||str(r,'organization')||str(r,'institution')}</h3>{(str(r,'organization')||str(r,'institution'))&&<p className="abx-sub">{str(r,'organization')||str(r,'institution')}</p>}
    {meta.length>0&&<div className="abx-chips">{meta.map(m=><span key={m}>{m}</span>)}</div>}{str(r,'description')&&<p>{str(r,'description')}</p>}{topics.length>0&&<ul className="abx-ticks">{topics.map((t,n)=><li key={n}>{t}</li>)}</ul>}{link(r,'url')&&<Out className="abx-link" href={link(r,'url')}>Learn more</Out>}</div>
    {id&&<button type="button" className="abx-cert" aria-label={`Enlarge the image of ${str(r,'title')||'this training'}`} onClick={()=>setZoom(r)}><Picture id={id} alt="" width={640} height={460}/><i><Icon name="zoom"/></i></button>}</article>;})}</div>
  {zoom&&<Window wide label={str(zoom,'title')||'Training image'} onClose={()=>setZoom(null)}><div className="abx-zoom"><Picture id={image(zoom)} alt={str(zoom,'title')||'Certificate'} width={1200} height={850} sizes="92vw"/></div></Window>}</Shell>;
}
function Stats({r}:{r:Row}){const m=records(r,'metrics').filter(x=>str(x,'value'));return m.length?<dl className="abx-nums">{m.map((x,i)=><div key={i}><dt>{str(x,'label')}</dt><dd>{str(x,'value')}</dd></div>)}</dl>:null;}
function Projects({section,rows}:{section:SiteSection;rows:Row[]}){
 const [category,setCategory]=useState(''),[newest,setNewest]=useState(true),[open,setOpen]=useState<Row|null>(null);
 const categories=useMemo(()=>[...new Set(rows.map(r=>str(r,'category')).filter(Boolean))],[rows]),active=categories.includes(category)?category:'';
 const shown=rows.filter(r=>!active||str(r,'category')===active).sort((a,b)=>Number(b.isFeatured===true)-Number(a.isFeatured===true)||(newest?yearOf(b)-yearOf(a):yearOf(a)-yearOf(b)));
 return <Shell section={section} name="projects">{rows.length>1&&<div className="abx-bar"><Filters options={categories} value={active} onChange={setCategory} label="Project category"/><Sort newest={newest} onChange={setNewest}/></div>}
  <div className="abx-projects">{shown.map((r,i)=>{const id=media(r,'imageUrl')||media(r,'mediaId'),big=r.isFeatured===true;return <article className={'abx-card abx-project'+(big?' is-featured':'')} key={str(r,'title')+i} data-rise="">
    <div className="abx-project-img">{id?<Picture id={id} alt={str(r,'title')}/>:<span aria-hidden="true">{GLYPHS[i%GLYPHS.length]}</span>}{big&&<b>Featured</b>}</div>
    <div className="abx-project-copy">{(str(r,'category')||str(r,'year'))&&<small>{[str(r,'category'),str(r,'year')].filter(Boolean).join(' · ')}</small>}<h3>{str(r,'title')}</h3><p>{str(r,'shortDescription')||str(r,'description')||str(r,'fullDescription')}</p>{big&&<Stats r={r}/>}{words(r,'technologies').length>0&&<div className="abx-chips">{words(r,'technologies').slice(0,5).map((t,n)=><span key={n}>{t}</span>)}</div>}
     <button type="button" className="abx-open" onClick={()=>setOpen(r)}>View details <Icon name="arrow"/><span className="abx-sr">: {str(r,'title')}</span></button></div></article>;})}</div>
  {open&&<Window label={str(open,'title')||'Project details'} onClose={()=>setOpen(null)}>{(media(open,'imageUrl')||media(open,'mediaId'))&&<div className="abx-window-img"><Picture id={media(open,'imageUrl')||media(open,'mediaId')} alt={str(open,'title')} width={1000} height={600} sizes="(max-width: 800px) 96vw, 780px"/></div>}
   <div className="abx-window-copy">{(str(open,'category')||str(open,'year'))&&<small>{[str(open,'category'),str(open,'year')].filter(Boolean).join(' · ')}</small>}<h3>{str(open,'title')}</h3><p>{str(open,'fullDescription')||str(open,'shortDescription')||str(open,'description')}</p><Stats r={open}/>
    {words(open,'technologies').length>0&&<div className="abx-chips">{words(open,'technologies').map((t,n)=><span key={n}>{t}</span>)}</div>}<div className="abx-links">{records(open,'actionLinks').filter(a=>link(a,'url')).map((a,n)=><Out key={n} href={link(a,'url')}>{str(a,'label')||'Open'}</Out>)}</div></div></Window>}</Shell>;
}
function Skills({section,rows}:{section:SiteSection;rows:Row[]}){
 return <Shell section={section} name="skills"><div className="abx-skills">{rows.map((r,i)=>{const p=str(r,'progress'),n=/^\d{1,3}\s*%?$/.test(p)?Math.min(100,parseInt(p,10)):null;
  return <article className="abx-card abx-skill" key={i} data-rise="" data-tone={i%4}><span className="abx-skill-num" aria-hidden="true">{String(i+1).padStart(2,'0')}</span><span className="abx-skill-icon" aria-hidden="true">{['x²','△','sin','∫','∑','∞'][i%6]}</span><h3>{str(r,'title')}</h3>{(str(r,'description')||str(r,'subtitle'))&&<p>{str(r,'description')||str(r,'subtitle')}</p>}
   {words(r,'skills').length>0&&<div className="abx-chips">{words(r,'skills').map((t,k)=><span key={k}>{t}</span>)}</div>}
   {n!==null?<div className="abx-level" role="img" aria-label={`${n}%`}><i style={{'--w':n/100} as CSSProperties}/><b>{n}%</b></div>:p&&<p className="abx-level-text">{p}</p>}</article>;})}</div></Shell>;
}
const PER_PAGE=4;
function Activities({section,rows}:{section:SiteSection;rows:Row[]}){
 const [page,setPage]=useState(0),pages=Math.ceil(rows.length/PER_PAGE),at=Math.min(page,pages-1);
 return <Shell section={section} name="activities"><div className="abx-acts" key={at}>{rows.slice(at*PER_PAGE,at*PER_PAGE+PER_PAGE).map((r,i)=>{const a=r.attachment as Row|undefined,cover=media(r,'coverImage')||media(r,'mediaId')||media(a,'imageUrl'),when=[str(r,'startDate')||str(r,'year'),str(r,'endDate')].filter(Boolean).join(' – ');
   return <article className={'abx-card abx-act'+(cover?'':' no-image')} key={i}><div className="abx-act-logo">{media(r,'logoUrl')?<Picture id={media(r,'logoUrl')} alt="" width={96} height={96}/>:<span aria-hidden="true">{GLYPHS[(at*PER_PAGE+i)%GLYPHS.length]}</span>}</div>
    <div className="abx-act-copy">{str(r,'tag')&&<small>{str(r,'tag')}</small>}<h3>{str(r,'role')||str(r,'title')||str(r,'organization')}</h3>{(str(r,'role')||str(r,'title'))&&(str(r,'organization')||str(r,'institution'))&&<p className="abx-sub">{str(r,'organization')||str(r,'institution')}</p>}
     {(when||str(r,'duration')||str(r,'location')||str(r,'type'))&&<ul className="abx-meta">{when&&<li><Icon name="calendar"/>{when}</li>}{str(r,'duration')&&<li>{str(r,'duration')}</li>}{str(r,'type')&&<li>{str(r,'type')}</li>}{str(r,'location')&&<li><Icon name="pin"/>{str(r,'location')}</li>}</ul>}
     {(str(r,'description')||str(a,'description'))&&<p>{str(r,'description')||str(a,'description')}</p>}{link(r,'url')&&<Out className="abx-link" href={link(r,'url')}>Learn more</Out>}</div>
    {cover&&<div className="abx-act-img"><Picture id={cover} alt={str(a,'caption')||str(r,'role')||str(r,'title')}/></div>}</article>;})}</div>
  {pages>1&&<nav className="abx-pager" aria-label="Activity pages"><button type="button" aria-label="Previous page" disabled={at===0} onClick={()=>setPage(at-1)}>‹</button>{Array.from({length:pages},(_,n)=><button type="button" key={n} aria-label={`Page ${n+1}`} aria-current={n===at?'page':undefined} onClick={()=>setPage(n)}>{n+1}</button>)}<button type="button" aria-label="Next page" disabled={at===pages-1} onClick={()=>setPage(at+1)}>›</button></nav>}</Shell>;
}
const PARTS:Record<string,(props:{section:SiteSection;rows:Row[]})=>ReactNode>={ABOUT_METRICS:Metrics,ABOUT_EDUCATION:Education,ABOUT_RESEARCH_EXP:Research,ABOUT_PUBLICATIONS:Publications,ABOUT_TRAINING:Training,ABOUT_PROJECTS:Projects,ABOUT_SKILLS:Skills,ABOUT_ECA:Activities};
/** One About part. Visitors never see an empty one; the Website Admin preview shows where its entries will appear. */
export function AboutPart({section}:{section:SiteSection}){
 const Part=PARTS[section.sectionKey!],rows=useMemo(()=>aboutEntries(section),[section]);
 if(!Part)return null;
 if(!rows.length)return <Shell section={section} name="empty"><p className="abx-hint">Nothing added yet, so visitors do not see this part. Add the first entry in the form and it appears here.</p></Shell>;
 return <Part section={section} rows={rows}/>;
}
