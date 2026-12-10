'use client';
import {useMemo,useState,type CSSProperties,type PointerEvent} from 'react';
import Image from './SiteImage';
import type {SiteItem} from '@/server/website/public-site';
import './wall-of-fame.css';

const MEDIA=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const text=(v:unknown)=>typeof v==='string'?v.trim():'';
const initials=(n:string)=>n.split(/\s+/).filter(Boolean).slice(0,2).map(p=>p[0]).join('').toUpperCase()||'★';
export type FamePeriod={title:string;description:string;items:SiteItem[]};

function tilt(e:PointerEvent<HTMLElement>){if(e.pointerType!=='mouse')return;const r=e.currentTarget.getBoundingClientRect();
 e.currentTarget.style.setProperty('--rx',`${((e.clientY-r.top)/r.height-.5)*-8}deg`);e.currentTarget.style.setProperty('--ry',`${((e.clientX-r.left)/r.width-.5)*10}deg`);}
function reset(e:PointerEvent<HTMLElement>){e.currentTarget.style.setProperty('--rx','0deg');e.currentTarget.style.setProperty('--ry','0deg');}

/** Monthly "Wall of Fame": choose a period, see its top achievers as 3D-tilting cards (all content from the CMS). */
export function WallOfFame({periods,heading,intro}:{periods:FamePeriod[];heading:string;intro?:string}){
 const usable=useMemo(()=>periods.filter(p=>p.items.length),[periods]);
 const [active,setActive]=useState(0);
 if(!usable.length)return null;
 const period=usable[Math.min(active,usable.length-1)];
 return <section className="wof" aria-labelledby="wof-h">
  <div className="wof-head"><span className="tale-eyebrow">CHAMPIONS OF THE MONTH</span><h2 id="wof-h">{heading||'Wall of Fame'}</h2>{intro&&<p>{intro}</p>}
   {usable.length>1&&<label className="wof-select"><span className="sr-only">Choose period</span><select value={active} onChange={e=>setActive(Number(e.target.value))}>{usable.map((p,i)=><option key={p.title+i} value={i}>{p.title}</option>)}</select></label>}</div>
  <div className="wof-period"><span aria-hidden="true"/><h3>{period.title}</h3><span aria-hidden="true"/></div>
  {period.description&&<p className="wof-context">{period.description}</p>}
  <div className="wof-grid" key={period.title}>{period.items.map((item,i)=>{const m=item.metadata??{},name=item.title.replace(/^\[SAMPLE\] /,''),photo=item.mediaId&&MEDIA.test(item.mediaId)?item.mediaId:null;
   const level=[text(m.examType),text(m.year)].filter(Boolean).join(' ');const feat=text(m.achievement)||item.description.split('\n')[0];const score=text(m.achievement)?item.description.split('\n')[0]:'';
   return <article key={item.id} className="wof-card" style={{'--i':i} as CSSProperties} onPointerMove={tilt} onPointerLeave={reset}>
    <svg className="wof-trophy" viewBox="0 0 64 64" aria-hidden="true"><path d="M20 8h24v12a12 12 0 0 1-24 0zM20 12h-8v4a10 10 0 0 0 10 10M44 12h8v4a10 10 0 0 1-10 10M32 32v10M24 52h16l-2-10H26z" fill="none" stroke="currentColor" strokeWidth="3" strokeLinejoin="round"/></svg>
    <div className="wof-photo">{photo?<Image unoptimized src={`/api/v1/public/media/${photo}`} alt="" width={240} height={240}/>:<span>{initials(name)}</span>}<b className="wof-badge">★ Top Achiever</b></div>
    {level&&<span className="wof-level">{level}</span>}
    <h4>{name}</h4>{text(m.institution)&&<p className="wof-inst">{text(m.institution)}</p>}
    {feat&&<div className="wof-feat"><span aria-hidden="true">🏆</span><strong>{feat}</strong>{score&&<small>{score}</small>}</div>}
   </article>;})}</div>
 </section>;
}
