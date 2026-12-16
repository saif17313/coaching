'use client';
import {useEffect,useMemo,useState} from 'react';
import {friendlyError,managementRead} from '@/client/management-api';
import {compareClasses} from '@/client/batch-classes.mjs';
import {openNoticeDraft} from '@/client/notice-draft';
import './v4-workspace.css';
import './batch-timetable.css';

/**
 * Batch timetable (plan v3 phase 6): every running batch for one week, Saturday to Friday.
 * Shows time changes, cancelled classes, batches on a break, Students on a break, and two batches at the same time.
 * Phone: day tabs with the classes of that day. Wider screens: the whole week side by side.
 */
type Item={date:string;batchId:string;batchName:string;batchCode:string;className:string;subject:string;start:string;end:string;room:string;
 status:string;changed:boolean;topic:string;batchBreak:boolean;enrolled:number;onBreak:number;clash:boolean};
type Exam={id:string;date:string;start:string;batchId:string;batchName:string;title:string;draft:boolean};
type Data={from:string;to:string;today:string;batches:{id:string;name:string;className:string}[];classes:Item[];exams:Exam[]};

const dhakaToday=()=>new Date(Date.now()+6*3600000).toISOString().slice(0,10);
const shift=(d:string,n:number)=>{const x=new Date(d+'T00:00:00Z');x.setUTCDate(x.getUTCDate()+n);return x.toISOString().slice(0,10);};
/** Saturday on or before the day (the Bangladesh week starts on Saturday). */
const weekStart=(d:string)=>shift(d,-((new Date(d+'T00:00:00Z').getUTCDay()+1)%7));
const fmt=(d:string,o:Intl.DateTimeFormatOptions)=>new Date(d+'T00:00:00Z').toLocaleDateString('en-GB',{...o,timeZone:'UTC'});
const range=(a:string,b:string)=>fmt(a,{day:'numeric',month:'short'})+' – '+fmt(b,{day:'numeric',month:'short',year:'numeric'});

export function BatchTimetable({onOpenBatch}:{onOpenBatch?:(batchId:string)=>void}){
 const [start,setStart]=useState(()=>weekStart(dhakaToday())),[data,setData]=useState<Data|null>(null),[error,setError]=useState(''),[version,setVersion]=useState(0);
 const [cls,setCls]=useState(''),[day,setDay]=useState(dhakaToday()),[open,setOpen]=useState('');
 const end=shift(start,6),days=useMemo(()=>Array.from({length:7},(_,i)=>shift(start,i)),[start]);
 useEffect(()=>{const c=new AbortController();void Promise.resolve().then(()=>{if(!c.signal.aborted){setData(null);setError('');}});
  managementRead<Data>('batch-timetable',{from:start,to:end},'teacher',c.signal).then(d=>{if(!c.signal.aborted)setData(d);}).catch(e=>{if(!c.signal.aborted)setError((e as Error).message);});
  return()=>c.abort();},[start,end,version]);
 const classes=useMemo(()=>[...new Set((data?.batches??[]).map(b=>b.className).filter(Boolean))].sort(compareClasses),[data]);
 const items=useMemo(()=>(data?.classes??[]).filter(c=>!cls||c.className===cls),[data,cls]);
 const exams=useMemo(()=>{const ids=new Set((data?.batches??[]).filter(b=>!cls||b.className===cls).map(b=>b.id));return (data?.exams??[]).filter(x=>ids.has(x.batchId));},[data,cls]);
 const clashes=items.filter(c=>c.clash).length,changed=items.filter(c=>c.changed&&c.status!=='cancelled').length,off=items.filter(c=>c.status==='cancelled').length;
 const picked=days.includes(day)?day:days[0];
 const move=(n:number)=>{setStart(s=>shift(s,n*7));setDay(d=>shift(d,n*7));setOpen('');};
 const thisWeek=weekStart(dhakaToday())===start;

 const card=(c:Item)=>{const key=c.date+c.batchId+c.start;const cancelled=c.status==='cancelled';
  return <li key={key} className="tt-card" data-state={cancelled?'cancelled':c.batchBreak?'break':c.clash?'clash':c.changed?'changed':'normal'}>
   <button type="button" aria-expanded={open===key} onClick={()=>setOpen(o=>o===key?'':key)}>
    <span className="tt-time">{c.start}–{c.end}</span>
    <strong className="tt-name">{c.batchName}</strong>
    <small>{[c.className,c.subject,c.room&&`Room ${c.room}`].filter(Boolean).join(' · ')}</small>
    <span className="tt-tags">
     {cancelled&&<span className="tt-tag" data-tone="off">Class off</span>}
     {c.batchBreak&&<span className="tt-tag" data-tone="off">Batch break</span>}
     {c.clash&&<span className="tt-tag" data-tone="clash">Same time as another batch</span>}
     {c.changed&&!cancelled&&<span className="tt-tag" data-tone="changed">Time changed</span>}
     {c.onBreak>0&&<span className="tt-tag">{c.onBreak} on break</span>}
    </span>
   </button>
   {open===key&&<div className="tt-more">
    <p>{c.enrolled} active Student{c.enrolled===1?'':'s'}{c.onBreak?`, ${c.onBreak} of them on a break this month`:''}.{c.topic?` Topic: ${c.topic}.`:''}</p>
    {c.clash&&<p>Another batch has a class at an overlapping time on this day. Check the room and the teacher.</p>}
    <div className="tt-more-actions">{!cancelled&&c.date>=dhakaToday()&&<button type="button" className="portal-secondary" onClick={()=>openNoticeDraft({batchIds:[c.batchId],kind:'class_off',from:c.date,to:c.date})}>Class off notice</button>}
    {onOpenBatch&&<button type="button" className="portal-secondary" onClick={()=>onOpenBatch(c.batchId)}>Open batch →</button>}</div>
   </div>}
  </li>;};
 const dayList=(d:string)=>{const list=items.filter(c=>c.date===d),ex=exams.filter(x=>x.date===d);
  return list.length||ex.length?<ul className="tt-list">{list.map(card)}{ex.map(x=><li key={x.id} className="tt-card" data-state="exam"><div className="tt-exam"><span className="tt-time">{x.start}</span><strong className="tt-name">{x.title}</strong><small>Exam · {x.batchName}{x.draft?' · draft':''}</small></div></li>)}</ul>
   :<p className="tt-empty">No classes</p>;};

 return <section className="v4 tt" aria-labelledby="tt-title">
  <header className="v4-head"><div><span className="portal-kicker">TIMETABLE · সময়সূচি</span><h3 id="tt-title">Batch timetable</h3>
   <p>All running batches for the week, with time changes, breaks and classes at the same time.</p></div>
   <div className="v4-toolbar tt-week" role="group" aria-label="Week">
    <button type="button" className="portal-secondary" aria-label="Previous week" onClick={()=>move(-1)}>‹</button>
    <span className="tt-range">{range(start,end)}</span>
    <button type="button" className="portal-secondary" aria-label="Next week" onClick={()=>move(1)}>›</button>
    {!thisWeek&&<button type="button" className="portal-text-button" onClick={()=>{setStart(weekStart(dhakaToday()));setDay(dhakaToday());setOpen('');}}>This week</button>}
   </div>
  </header>
  {error?<div className="portal-alert" role="alert">{/migration not applied/i.test(error)?'The timetable is being set up. It will appear here after the database update.':friendlyError(error)}
   {!/migration not applied/i.test(error)&&<button type="button" className="portal-secondary" onClick={()=>setVersion(v=>v+1)}>Retry</button>}</div>
  :!data?<div className="tt-skeleton" aria-busy="true"><span/><span/><span/></div>:<>
   {classes.length>1&&<div className="tt-chips" role="group" aria-label="Class">{['',...classes].map(k=><button key={k||'all'} type="button" aria-pressed={cls===k} onClick={()=>setCls(k)}>{k||'All classes'}</button>)}</div>}
   <p className="tt-summary" role="status">{items.length} class{items.length===1?'':'es'} this week
    {clashes>0&&<> · <b data-tone="clash">{clashes} at the same time</b></>}{changed>0&&<> · {changed} time changed</>}{off>0&&<> · {off} off</>}</p>
   {!data.batches.length?<p className="tt-empty">No running batch has a class time yet. Set days and time in Batches → Edit details, or add a routine.</p>:<>
    <div className="tt-tabs" role="tablist" aria-label="Day">{days.map(d=>{const n=items.filter(c=>c.date===d&&c.status!=='cancelled').length;
     return <button key={d} type="button" role="tab" aria-selected={picked===d} data-today={d===data.today||undefined} onClick={()=>setDay(d)}>
      <span>{fmt(d,{weekday:'short'})}</span><b>{fmt(d,{day:'numeric'})}</b><small>{n||'–'}</small></button>;})}</div>
    <div className="tt-day" role="tabpanel" aria-label={fmt(picked,{weekday:'long',day:'numeric',month:'long'})}>{dayList(picked)}</div>
    <div className="tt-grid" aria-label="Whole week">{days.map(d=><div key={d} className="tt-col" data-today={d===data.today||undefined}>
     <h4>{fmt(d,{weekday:'short'})} <small>{fmt(d,{day:'numeric',month:'short'})}</small></h4>{dayList(d)}</div>)}</div>
   </>}
  </>}
 </section>;
}
