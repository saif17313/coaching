'use client';
import {useEffect,useState} from 'react';
import {clock,managementRead} from '@/client/management-api';
import {PortalIcon} from './PortalPrimitives';
import './v4-workspace.css';

type S={id:string;batch:string;subject:string;startMinute:number;endMinute:number;status:string;finalized:boolean;counts?:Record<string,number>;eligible?:number};
const dhakaToday=()=>new Date(Date.now()+6*3600000).toISOString().slice(0,10);

/** Action-first "Today" block on the Teacher overview: today's classes with attendance progress and quick actions. */
export function TodayPanel({onNavigate}:{onNavigate:(tab:string)=>void}){
 const [sessions,setSessions]=useState<S[]|null>(null),[failed,setFailed]=useState(false);
 useEffect(()=>{const c=new AbortController();managementRead<{sessions:S[]}>('attendance-day',{date:dhakaToday()},'teacher',c.signal).then(d=>{if(!c.signal.aborted)setSessions(d.sessions);}).catch(()=>{if(!c.signal.aborted)setFailed(true);});return()=>c.abort();},[]);
 const [nowMin]=useState(()=>{const d=new Date(Date.now()+6*3600000);return d.getUTCHours()*60+d.getUTCMinutes();});
 const live=(sessions??[]).filter(s=>s.status!=='cancelled');
 const pending=live.filter(s=>!s.finalized&&s.startMinute<=nowMin+30);
 const ACTIONS:[string,string,string][]=[['attendance','Take attendance','routine'],['questions','Question bank','subjects'],['admission','New admission','students'],['students','Find Student','students'],['collect','Collect fees','finance'],['verify-payments','Verify payments','finance'],['cashclose','Cash close','finance'],['alerts','Alerts','notifications'],['announcements','Notice','notifications']];
 return <section className="v4 today" aria-labelledby="today-title">
  <header className="v4-head"><div><span className="portal-kicker">TODAY · আজ</span><h3 id="today-title">{new Date().toLocaleDateString('en-GB',{weekday:'long',day:'numeric',month:'long',timeZone:'Asia/Dhaka'})}</h3></div></header>
  <div className="today-actions" role="list">{ACTIONS.map(([tab,label,icon])=><button key={tab} type="button" role="listitem" className="today-action" onClick={()=>onNavigate(tab)}><PortalIcon name={icon} size={20}/><span>{label}</span></button>)}</div>
  {failed?null:sessions===null?<div className="v4-skeleton" aria-busy="true"><span/></div>
   :live.length===0?<p className="studio-hint">No dated classes today. Add them in Routine → Dated classes.</p>
   :<ul className="today-classes">{live.map(s=>{const c=s.counts??{};const marked=(c.present??0)+(c.late??0)+(c.absent??0)+(c.excused??0);
    return <li key={s.id}><button type="button" onClick={()=>onNavigate('attendance')}><b>{clock(s.startMinute)}</b><span>{s.batch}{s.subject?' · '+s.subject:''}</span>
     <small className={s.finalized?'is-done':marked?'is-part':'is-todo'}>{s.finalized?'Attendance done':marked?`${marked}/${s.eligible??0} marked`:'Attendance not taken'}</small></button></li>;})}</ul>}
  {pending.length>0&&<p className="today-alert" role="status">{pending.length===1?"1 class still needs attendance.":`${pending.length} classes still need attendance.`}</p>}
 </section>;
}
