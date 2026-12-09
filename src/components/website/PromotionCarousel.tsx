'use client';
import Image from 'next/image';
import {useEffect,useRef,useState} from 'react';
import type {PromotionPoster,PromotionsConfig} from '@/client/promotions.mjs';
import './promotions.css';

export function PromotionCarousel({config,posters,onClose,preview=false}:{config:PromotionsConfig;posters:PromotionPoster[];onClose:()=>void;preview?:boolean}){
 const dialog=useRef<HTMLDialogElement>(null),[index,setIndex]=useState(0),[paused,setPaused]=useState(false),[hover,setHover]=useState(false),[hidden,setHidden]=useState(false);
 const [reduceMotion,setReduceMotion]=useState(false);
 const active=posters[index%Math.max(1,posters.length)];
 useEffect(()=>{const media=matchMedia('(prefers-reduced-motion: reduce)'),update=()=>setReduceMotion(media.matches);update();media.addEventListener('change',update);return()=>media.removeEventListener('change',update);},[]);
 useEffect(()=>{
  const el=dialog.current,opener=document.activeElement,overflow=document.body.style.overflow;
  if(el&&!el.open)el.showModal();document.body.style.overflow='hidden';
  return()=>{el?.close();document.body.style.overflow=overflow;if(opener instanceof HTMLElement&&opener.isConnected)opener.focus();};
 },[]);
 useEffect(()=>{const update=()=>setHidden(document.hidden);document.addEventListener('visibilitychange',update);return()=>document.removeEventListener('visibilitychange',update);},[]);
 useEffect(()=>{if(posters.length<2||paused||hover||hidden||reduceMotion)return;const timer=setInterval(()=>setIndex(i=>(i+1)%posters.length),config.slideSeconds*1000);return()=>clearInterval(timer);},[posters.length,config.slideSeconds,paused,hover,hidden,reduceMotion]);
 const move=(delta:number)=>setIndex(i=>(i+delta+posters.length)%posters.length);
 if(!active)return null;
 return <dialog ref={dialog} className="promotion-dialog" aria-label={preview?'Promotional poster preview':'Promotional offers'} onCancel={event=>{event.preventDefault();onClose();}} onClick={event=>{if(event.target===event.currentTarget)onClose();}} onKeyDown={event=>{if(event.key==='ArrowLeft'){event.preventDefault();move(-1);}if(event.key==='ArrowRight'){event.preventDefault();move(1);}}}>
  <div className="promotion-panel" onMouseEnter={()=>setHover(true)} onMouseLeave={()=>setHover(false)}>
   <div className="promotion-top"><span>{preview?'Preview · not published':'Latest offers'}</span><button autoFocus type="button" className="promotion-close" aria-label="Close promotional offers" onClick={onClose}>×</button></div>
   <div key={active.id} className={'promotion-frame promotion-'+config.transition} style={{animationDuration:config.transitionMs+'ms'}}>
    <h2 className="sr-only">{active.title}</h2>
    <div className="promotion-image"><Image src={preview?`/api/v1/teacher/website/media/${active.imageId}/preview`:`/api/v1/public/media/${active.imageId}`} alt={active.alt} fill unoptimized sizes="(max-width: 760px) 94vw, 760px" style={{objectFit:'contain'}}/></div>
    {active.link&&<a className="promotion-cta" href={active.link} onFocus={()=>setPaused(true)} onClick={preview?event=>event.preventDefault():undefined}>{active.buttonLabel||'View offer'} <span aria-hidden="true">↗</span></a>}
   </div>
   {posters.length>1&&<div className="promotion-controls"><button type="button" aria-label="Previous poster" onClick={()=>move(-1)}>‹</button><div className="promotion-dots" aria-label="Choose a poster">{posters.map((p,i)=><button type="button" key={p.id} aria-label={`Show poster ${i+1}: ${p.title}`} aria-current={i===index%posters.length?'true':undefined} onClick={()=>setIndex(i)}/>)}</div><span aria-live="polite">{index%posters.length+1} / {posters.length}</span><button type="button" aria-label="Next poster" onClick={()=>move(1)}>›</button><button type="button" aria-pressed={paused||reduceMotion} onClick={()=>setPaused(p=>!p)} disabled={reduceMotion}>{paused||reduceMotion?'Play':'Pause'}</button></div>}
  </div>
 </dialog>;
}
