'use client';
import {useCallback,useEffect,useRef,useState,type CSSProperties,type KeyboardEvent,type PointerEvent} from 'react';
import Image from './SiteImage';
import {isPublishedSample} from '@/client/public-content-policy.mjs';
import type {SiteItem} from '@/server/website/public-site';
import './success-carousel.css';

const MEDIA_ID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const text=(v:unknown)=>typeof v==='string'?v.trim():'';
const stepFor=(at:number,active:number,total:number)=>((at-active+total+Math.floor(total/2))%total)-Math.floor(total/2);
const initials=(n:string)=>n.split(/\s+/).filter(Boolean).slice(0,2).map(p=>p[0]).join('').toUpperCase()||'★';
/** Published result record → card. The highlight is the achievement (e.g. "SSC GPA 5.00", "Board scholarship"). */
function storyOf(item:SiteItem){
 const m=item.metadata??{};
 return {id:item.id,name:item.title.replace(/^\[SAMPLE\] /,''),highlight:text(m.achievement)||item.description.split('\n')[0],detail:text(m.achievement)?item.description:'',
  institution:text(m.institution),exam:text(m.examType),year:text(m.year),verified:m.verified===true,sample:(isPublishedSample(item)?'sample':m.demo===true?'demo':false) as false|'sample'|'demo',
  photo:item.mediaId&&MEDIA_ID.test(item.mediaId)?item.mediaId:null};
}

/** Student success: a layered 3D coverflow. Centre card faces the viewer; neighbours turn away and recede. */
export function SuccessCarousel({items,intervalSeconds=5,motion=true}:{items:SiteItem[];intervalSeconds?:number;motion?:boolean}){
 const stories=items.map(storyOf).filter(s=>s.name),total=stories.length;
 const [active,setActive]=useState(0),[paused,setPaused]=useState(false),[reduce,setReduce]=useState(false);
 const drag=useRef<{x:number;id:number}|null>(null);
 useEffect(()=>{const q=window.matchMedia('(prefers-reduced-motion: reduce)');const f=()=>setReduce(q.matches);queueMicrotask(f);q.addEventListener('change',f);return()=>q.removeEventListener('change',f);},[]);
 const go=useCallback((n:number)=>setActive(a=>total?(a+n+total)%total:0),[total]);
 useEffect(()=>{if(!motion||reduce||paused||total<2)return;const t=setInterval(()=>go(1),Math.max(3,intervalSeconds)*1000);return()=>clearInterval(t);},[motion,reduce,paused,total,intervalSeconds,go]);
 if(!total)return null;
 const key=(e:KeyboardEvent)=>{if(e.key==='ArrowRight'){e.preventDefault();go(1);}if(e.key==='ArrowLeft'){e.preventDefault();go(-1);}};
 const down=(e:PointerEvent)=>{drag.current={x:e.clientX,id:e.pointerId};};
 const up=(e:PointerEvent)=>{const d=drag.current;drag.current=null;if(d&&Math.abs(e.clientX-d.x)>40)go(e.clientX<d.x?1:-1);};
 return <div className={'sc'+(reduce||!motion?' sc-still':'')} role="region" aria-roledescription="carousel" aria-label="Student success stories" tabIndex={0} onKeyDown={key}
  onMouseEnter={()=>setPaused(true)} onMouseLeave={()=>setPaused(false)} onFocus={()=>setPaused(true)} onBlur={()=>setPaused(false)}>
  <div className="sc-stage" onPointerDown={down} onPointerUp={up} onPointerCancel={()=>{drag.current=null;}}>
   {stories.map((s,i)=>{const step=stepFor(i,active,total),abs=Math.abs(step);if(abs>2)return null;
    return <article key={s.id} className={'sc-card'+(step===0?' is-active':'')} aria-hidden={step!==0} style={{'--step':step,'--abs':abs} as CSSProperties} onClick={()=>{if(step)go(step);}}>
     <div className="sc-card-top"><span className="sc-chip">{s.exam||'Achievement'}</span>{s.year&&<span className="sc-year">{s.year}</span>}</div>
     <div className="sc-photo"><div className="sc-photo-frame">{s.photo?<Image unoptimized src={`/api/v1/public/media/${s.photo}`} alt={step===0?`${s.name}`:''} width={360} height={440}/>:<span className="sc-initials" aria-hidden="true">{initials(s.name)}</span>}</div><span className="sc-medal" aria-hidden="true">★</span></div>
     <h3>{s.name}</h3>{s.institution&&<p className="sc-inst">{s.institution}</p>}
     <p className="sc-highlight"><span>{s.highlight}</span></p>
     {s.detail&&<p className="sc-detail">{s.detail}</p>}
     <div className="sc-foot">{s.verified&&<span className="sc-verified">✓ Verified result</span>}{s.sample&&<span className="sc-sample">{s.sample==='demo'?'Demo':'Sample · illustrative'}</span>}</div>
    </article>;})}
  </div>
  <div className="sc-controls"><button type="button" aria-label="Previous story" onClick={()=>go(-1)}>‹</button>
   <div className="sc-dots" role="tablist" aria-label="Choose a story">{stories.map((s,i)=><button key={s.id} type="button" role="tab" aria-selected={i===active} aria-label={`${s.name}: ${s.highlight}`} className={i===active?'is-on':''} onClick={()=>setActive(i)}/>)}</div>
   <button type="button" aria-label="Next story" onClick={()=>go(1)}>›</button></div>
  <p className="sr-only" aria-live="polite">{stories[active]?.name}: {stories[active]?.highlight}</p>
 </div>;
}
