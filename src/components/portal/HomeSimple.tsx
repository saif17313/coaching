'use client';
import {useEffect,useState,type ReactNode} from 'react';
import {managementRead} from '@/client/management-api';
import {PortalIcon} from './PortalPrimitives';
import {HOME_ACTIONS,summaryLines,todayBangla,type Dash} from './home-summary';
import './v4-workspace.css';

/**
 * The teacher Overview for non-technical staff (owner, 2026-12-26: "Overview-এ ৪-৬টা বড় কাজের বোতাম আর ছোট সারাংশ"):
 * today's date, six big buttons for the daily jobs, and a few plain lines on where things stand. Everything the
 * Overview showed before (shortcuts, analytics, charts, activity) is still there, folded under "আরও".
 */
export function HomeSimple({counts,staff=false,onNavigate,more}:{counts:unknown;staff?:boolean;onNavigate:(tab:string)=>void;more:ReactNode}){
 const c=(counts&&typeof counts==='object'?counts:{}) as Record<string,unknown>;
 const num=(k:string)=>Number.isSafeInteger(c[k])?Number(c[k]):null;
 const [dash,setDash]=useState<Dash|null>(null);
 useEffect(()=>{if(staff)return;const a=new AbortController();managementRead<Dash>('dashboard',{period:new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Dhaka',year:'numeric',month:'2-digit'}).format(new Date())},'teacher',a.signal).then(d=>{if(!a.signal.aborted)setDash(d);}).catch(()=>{});return()=>a.abort();},[staff]);
 const lines=summaryLines({students:num('studentsTotal'),batches:num('batchesOpen'),dash});
 return <section className="v4 home-simple" aria-labelledby="home-title">
  <p className="home-date" id="home-title">আজ {todayBangla()}</p>
  <ul className="home-actions" aria-label="আজকের কাজ">
   {HOME_ACTIONS.map(a=><li key={a.id}><button type="button" className="home-action" onClick={()=>onNavigate(a.id)}><PortalIcon name={a.icon} size={26}/><strong>{a.label}</strong><small>{a.hint}</small></button></li>)}
  </ul>
  {lines.length>0&&<div className="home-summary"><h3>এক নজরে</h3><ul>{lines.map(l=><li key={l.text}><button type="button" className={l.warn?'is-warn':''} onClick={()=>l.go&&onNavigate(l.go)}>{l.text}<span aria-hidden="true">›</span></button></li>)}</ul></div>}
  <details className="home-more"><summary>আরও: অন্য শর্টকাট আর বিস্তারিত হিসাব</summary><div className="home-more-body">{more}</div></details>
 </section>;
}
