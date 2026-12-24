'use client';
import {WEBSITE_ADMISSION_FORM} from '@/shared/website-admission.mjs';
import {useCallback,useEffect,useRef,useState,type CSSProperties,type KeyboardEvent} from 'react';
import Image from './SiteImage';
import {createPortal} from 'react-dom';
import type {SiteItem} from '@/server/website/public-site';
import './course-poster-fan.css';

const MEDIA=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SAMPLE=/^\[SAMPLE\]\s*/;
const text=(v:unknown)=>typeof v==='string'?v.trim():'';
const stepFor=(at:number,c:number,n:number)=>((at-c+n+Math.floor(n/2))%n)-Math.floor(n/2);

/** Course posters fanned in 3D: the centre poster faces you, the others turn and recede behind it. */
export function CoursePosterFan({items,motion=true}:{items:SiteItem[];motion?:boolean}){
 const n=items.length;const [cur,setCur]=useState(0),[paused,setPaused]=useState(false),[open,setOpen]=useState<SiteItem|null>(null),[reduce,setReduce]=useState(false);
 const drag=useRef<number|null>(null),dlg=useRef<HTMLDivElement>(null);
 // Up to three courses sit side by side in the middle (no fan), so two courses never lean to one side.
 const few=n<=3;
 const go=useCallback((d:number)=>setCur(c=>n?(c+d+n)%n:0),[n]);
 useEffect(()=>{const q=matchMedia('(prefers-reduced-motion: reduce)');const f=()=>setReduce(q.matches);f();q.addEventListener('change',f);return()=>q.removeEventListener('change',f);},[]);
 useEffect(()=>{if(!motion||reduce||paused||open||few)return;const t=setInterval(()=>{if(!document.hidden)go(1);},4500);return()=>clearInterval(t);},[motion,reduce,paused,open,few,go]);
 useEffect(()=>{if(!open)return;const back=document.activeElement instanceof HTMLElement?document.activeElement:null;dlg.current?.querySelector('button')?.focus();
  const k=(e:globalThis.KeyboardEvent)=>{if(e.key==='Escape')setOpen(null);};document.addEventListener('keydown',k);return()=>{document.removeEventListener('keydown',k);back?.focus();};},[open]);
 if(!n)return null;
 const key=(e:KeyboardEvent)=>{if(e.key==='ArrowRight'){e.preventDefault();go(1);}if(e.key==='ArrowLeft'){e.preventDefault();go(-1);}};
 const m=open?.metadata??{};const features=Array.isArray(m.features)?(m.features as unknown[]).map(text).filter(Boolean):[];
 return <div className={'cpf'+(reduce?' is-still':'')+(few?' is-few':'')} role="region" aria-roledescription={few?undefined:'carousel'} aria-label="Courses" tabIndex={0} onKeyDown={key}
  onMouseEnter={()=>setPaused(true)} onMouseLeave={()=>setPaused(false)} onFocus={()=>setPaused(true)} onBlur={()=>setPaused(false)}>
  <div className="cpf-stage" style={{touchAction:'pan-y'}} onPointerDown={e=>{drag.current=e.clientX;}} onPointerUp={e=>{const s=drag.current;drag.current=null;if(s!==null&&Math.abs(e.clientX-s)>40)go(e.clientX<s?1:-1);}} onPointerCancel={()=>{drag.current=null;}}>
   {items.map((it,i)=>{const step=few?0:stepFor(i,cur,n),abs=Math.abs(step);if(abs>3)return null;const title=it.title.replace(SAMPLE,'');const meta=it.metadata??{};const photo=it.mediaId&&MEDIA.test(it.mediaId)?it.mediaId:null;
    return <article key={it.id} className={'cpf-card'+(step===0?' is-front':'')} style={{'--s':step,'--a':abs} as CSSProperties} aria-hidden={step!==0} onClick={()=>step===0?setOpen(it):setCur(i)}>
     <div className="cpf-poster">{photo?<Image unoptimized src={`/api/v1/public/media/${photo}`} alt={step===0?title:''} width={600} height={760} sizes="(max-width:700px) 62vw,300px"/>
      :<div className="cpf-made"><span className="cpf-made-mark" aria-hidden="true">Σ</span><small>BASIC MATH</small><b>{title}</b>{text(meta.examType)&&<em>{text(meta.examType)}</em>}{text(meta.schedule)&&<i>{text(meta.schedule)}</i>}</div>}
      {SAMPLE.test(it.title)&&<span className="cpf-sample">Sample</span>}</div>
     <h3 className="cpf-label">{title}</h3>
    </article>;})}
  </div>
  {!few&&<div className="cpf-controls"><button type="button" aria-label="Previous course" onClick={()=>go(-1)}>‹</button>
   <div className="cpf-dots">{items.map((it,i)=><button key={it.id} type="button" aria-label={`Course ${i+1}: ${it.title.replace(SAMPLE,'')}`} aria-current={i===cur||undefined} className={i===cur?'is-on':''} onClick={()=>setCur(i)}/>)}</div>
   <button type="button" aria-label="Next course" onClick={()=>go(1)}>›</button></div>}
  <p className="sr-only" aria-live="polite">{items[cur]?.title.replace(SAMPLE,'')}</p>
  {open&&createPortal(<div className="cpf-backdrop" role="presentation" onClick={()=>setOpen(null)}><div ref={dlg} className="cpf-dialog" role="dialog" aria-modal="true" aria-label={open.title.replace(SAMPLE,'')} onClick={e=>e.stopPropagation()}>
   <button type="button" className="cpf-close" aria-label="Close" onClick={()=>setOpen(null)}>×</button>
   <span className="tale-eyebrow">COURSE</span><h2>{open.title.replace(SAMPLE,'')}</h2>{open.description&&<p>{open.description}</p>}
   <dl>{[['Class',text(m.target)],['Exam',text(m.examType)],['Schedule',text(m.schedule)],['Duration',text(m.duration)]].filter(([,v])=>v).map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
   {features.length>0&&<ul>{features.map(f=><li key={f}>✓ {f}</li>)}</ul>}
   <div className="cpf-dialog-actions">{WEBSITE_ADMISSION_FORM?<><a className="cpf-cta" href={/^[0-9a-f-]{36}$/i.test(open.id)?`/apply?batch=${open.id}`:'/apply'}>Apply for admission ↗</a><a href="/portal">Portal sign in ↗</a></>:<a className="cpf-cta" href="/portal">Admission / portal ↗</a>}{open.url?.startsWith('https://')&&<a href={open.url} target="_blank" rel="noopener noreferrer">More information ↗</a>}</div>
  </div></div>,document.querySelector('.tale-site')??document.body)}
 </div>;
}
