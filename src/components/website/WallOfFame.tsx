'use client';
import {useMemo,useState,type CSSProperties} from 'react';
import Image from './SiteImage';
import type {SiteItem} from '@/server/website/public-site';
import {isLabelledDemo} from '@/client/public-content-policy.mjs';
import './wall-of-fame.css';

const MEDIA=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const text=(v:unknown)=>typeof v==='string'?v.trim():'';
const initials=(n:string)=>n.split(/\s+/).filter(Boolean).slice(0,2).map(p=>p[0]).join('').toUpperCase()||'★';
export type FamePeriod={title:string;description:string;items:SiteItem[]};

/** Headings end on a gold word, as on the reference ("Wall Of <gold>Fame</gold>"). */
function GoldLast({text}:{text:string}){const words=text.trim().split(/\s+/);if(words.length<2)return <span className="wof-gold">{text}</span>;
 return <>{words.slice(0,-1).join(' ')} <span className="wof-gold">{words[words.length-1]}</span></>;}
const Crown=()=><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 8l4.5 4L12 5l4.5 7L21 8l-2 11H5z" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"/></svg>;
const Medal=()=><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="9" r="6" fill="none" stroke="currentColor" strokeWidth="1.8"/><path d="M8.5 13.8 7 22l5-3 5 3-1.5-8.2" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"/></svg>;
const Trophy=()=><svg className="wof-trophy" viewBox="0 0 64 64" aria-hidden="true"><path d="M20 8h24v12a12 12 0 0 1-24 0zM20 12h-8v4a10 10 0 0 0 10 10M44 12h8v4a10 10 0 0 1-10 10M32 32v10M24 52h16l-2-10H26z" fill="none" stroke="currentColor" strokeWidth="3" strokeLinejoin="round"/></svg>;

/** Monthly "Wall of Fame" (reference: Shifat's Tales): choose a period, see its top achievers. Photo-first cards, short text, all from the CMS. */
export function WallOfFame({periods,heading,intro}:{periods:FamePeriod[];heading:string;intro?:string}){
 const usable=useMemo(()=>periods.filter(p=>p.items.length),[periods]);
 const [active,setActive]=useState(0);
 if(!usable.length)return null;
 const period=usable[Math.min(active,usable.length-1)];
 return <section className="wof" aria-labelledby="wof-h">
  <span className="wof-glow wof-glow-a" aria-hidden="true"/><span className="wof-glow wof-glow-b" aria-hidden="true"/>
  <div className="wof-head"><span className="wof-eyebrow"><Crown/>Champions of the month</span><h2 id="wof-h"><GoldLast text={heading||'Wall of Fame'}/></h2>{intro&&<p>{intro}</p>}
   {usable.length>1&&<label className="wof-select"><span className="sr-only">Choose period</span><select value={active} onChange={e=>setActive(Number(e.target.value))}>{usable.map((p,i)=><option key={p.title+i} value={i}>{p.title}</option>)}</select></label>}</div>
  <div className="wof-period"><span aria-hidden="true"/><h3>{period.title}</h3><span aria-hidden="true"/></div>
  {period.description&&<p className="wof-context">{period.description}</p>}
  <div className={'wof-grid'+(period.items.length===1?' is-single':'')} key={period.title+active}>{period.items.map((item,i)=>{const m=item.metadata??{},name=item.title.replace(/^\[SAMPLE\] /,''),photo=item.mediaId&&MEDIA.test(item.mediaId)?item.mediaId:null;
   const level=[text(m.examType),text(m.year)].filter(Boolean).join(' ');const feat=text(m.achievement)||item.description.split('\n')[0];const score=text(m.achievement)?item.description.split('\n')[0]:'';
   return <article key={item.id} className="wof-card" style={{'--i':i} as CSSProperties}>
    <span className="wof-corner" aria-hidden="true"/><Trophy/>
    <div className="wof-photo"><span className="wof-halo" aria-hidden="true"/><div className="wof-frame">{photo?<Image unoptimized src={`/api/v1/public/media/${photo}`} alt={name} width={320} height={320}/>:<span>{initials(name)}</span>}</div><b className="wof-badge"><span aria-hidden="true">★</span> Top Achiever</b></div>
    {(level||isLabelledDemo(item))&&<span className="wof-level">{level}{isLabelledDemo(item)&&<em className="wof-demo">Demo</em>}</span>}
    <h4>{name}</h4>{text(m.institution)&&<p className="wof-inst">{text(m.institution)}</p>}
    {feat&&<div className="wof-feat"><Medal/><strong>{feat}</strong>{score&&<small>{score}</small>}</div>}
   </article>;})}</div>
 </section>;
}
