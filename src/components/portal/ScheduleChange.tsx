'use client';
import {TimeSlotSelect} from './TimeSlotSelect';
import {hourAfter} from '@/client/time-slots.mjs';
import {useCallback,useEffect,useMemo,useState} from 'react';
import {DAY_LABELS,WEEK_ORDER,clock,friendlyError,managementCommand,managementRead,minuteOf} from '@/client/management-api';
import './batch-billing.css';

/**
 * Class time change for a date range (plan v3 phase 4). From one date to another the batch meets at another time,
 * and optionally on other days. The calendar shows the new time; dated classes in the range that have no attendance
 * yet are moved (or cancelled when their day is no longer a class day). Cancelling the change puts them back.
 */
type Override={id:string;from:string;to:string;days:number[]|null;startMinute:number;endMinute:number;reason:string;status:'active'|'cancelled';moved:number;cancelled:number};
type Data={default:{days:number[]|null;startMinute:number|null;endMinute:number|null}|null;overrides:Override[]};

const today=()=>new Date(Date.now()+6*3600000).toISOString().slice(0,10);
const monthRange=(offset:number)=>{const n=new Date(Date.now()+6*3600000);const y=n.getUTCFullYear(),m=n.getUTCMonth()+offset;
 const first=new Date(Date.UTC(y,m,1)),last=new Date(Date.UTC(y,m+1,0));const t=today();
 return {from:offset===0&&first.toISOString().slice(0,10)<t?t:first.toISOString().slice(0,10),to:last.toISOString().slice(0,10)};};
const dateLabel=(d:string)=>new Date(d+'T00:00:00Z').toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});
const daysText=(days:number[])=>WEEK_ORDER.filter(d=>days.includes(d)).map(d=>DAY_LABELS[d]).join(', ');
/** Class days between two dates (inclusive) on the given weekdays. */
export function classDays(from:string,to:string,days:number[]){
 if(!from||!to||to<from||!days.length)return 0;let n=0;
 for(let t=Date.parse(from+'T00:00:00Z'),end=Date.parse(to+'T00:00:00Z');t<=end;t+=86400000)if(days.includes(new Date(t).getUTCDay()))n++;
 return n;
}

export function ScheduleChange({batchId}:{batchId:string}){
 const [data,setData]=useState<Data|null>(null),[loadError,setLoadError]=useState(''),[error,setError]=useState(''),[msg,setMsg]=useState(''),[busy,setBusy]=useState(''),[v,setV]=useState(0),[open,setOpen]=useState(false);
 const [form,setForm]=useState(()=>({...monthRange(0),days:[] as number[],start:'',end:'',reason:''}));
 const load=useCallback(async()=>{try{setData(await managementRead<Data>('schedule-overrides',{batchId}));setLoadError('');}catch(e){setLoadError((e as Error).message);}},[batchId]);
 useEffect(()=>{void Promise.resolve().then(load);},[load,v]);
 const normal=useMemo(()=>data?.default?.days??[],[data]);
 useEffect(()=>{if(!data?.default)return;const d=data.default;void Promise.resolve().then(()=>setForm(f=>f.days.length||f.start?f:{...f,days:[...(d.days??[])],start:clock(d.startMinute),end:clock(d.endMinute)}));},[data]);
 if(loadError)return <section className="mgmt-panel sc"><h4>Class time change</h4><p className="mgmt-hint">{/migration not applied/i.test(loadError)?'Changing the class time for a date range is being set up. It will appear here after the database update.':friendlyError(loadError)}</p></section>;
 if(!data)return <section className="mgmt-panel sc" aria-busy="true"><h4>Class time change · সময় পরিবর্তন</h4><div className="bm-skeleton"/></section>;
 const active=(data?.overrides??[]).filter(o=>o.status==='active');
 const count=classDays(form.from,form.to,form.days);
 async function save(){
  const st=minuteOf(form.start),en=minuteOf(form.end);
  if(!form.from||!form.to||form.to<form.from){setError('Choose the first and last date of the change.');return;}
  if(st===null||en===null||en<=st){setError('Set the new start and end time (the end must be after the start).');return;}
  if(!form.days.length){setError('Pick at least one class day.');return;}
  if(form.reason.trim().length<3){setError('Write a short reason (e.g. "Ramadan time").');return;}
  const same=normal.length===form.days.length&&normal.every(d=>form.days.includes(d));
  setBusy('save');setError('');setMsg('');
  try{
   const r=await managementCommand<{moved:number;cancelled:number;kept:number}>('schedule-override',{batchId,from:form.from,to:form.to,days:same?null:[...form.days].sort(),startMinute:st,endMinute:en,reason:form.reason.trim()});
   setMsg(`Saved. ${dateLabel(form.from)} – ${dateLabel(form.to)}: classes at ${form.start}–${form.end}.${r.moved||r.cancelled?` ${r.moved} planned class(es) moved, ${r.cancelled} cancelled.`:''}${r.kept?` ${r.kept} class(es) with attendance already taken were left as they were.`:''}`);
   setForm(f=>({...f,reason:''}));setOpen(false);setV(x=>x+1);
  }catch(e){const c=(e as Error).message;setError(/schedule overlap/i.test(c)?'Another time change already covers some of these dates. Cancel it first or pick other dates.':friendlyError(c));}finally{setBusy('');}
 }
 async function cancel(o:Override){
  if(!window.confirm(`Cancel the time change ${dateLabel(o.from)} – ${dateLabel(o.to)}?\n\nClasses go back to the usual days and time. Classes with attendance already taken stay as they were.`))return;
  setBusy(o.id);setError('');setMsg('');
  try{const r=await managementCommand<{restored:number}>('schedule-override-cancel',{id:o.id});setMsg(`Time change cancelled.${r.restored?` ${r.restored} class(es) put back.`:''}`);setV(x=>x+1);}
  catch(e){setError(friendlyError((e as Error).message));}finally{setBusy('');}
 }
 return <section className="mgmt-panel sc" aria-labelledby={`sc-${batchId}`}>
  <h4 id={`sc-${batchId}`}>Class time change · সময় পরিবর্তন</h4>
  <p className="mgmt-hint">Usual time: {normal.length&&data?.default?.startMinute!=null?`${daysText(normal)} · ${clock(data.default.startMinute)}–${clock(data.default.endMinute)}`:'not set on the batch'}. Change it for some dates only, e.g. Ramadan or exam weeks.</p>
  {active.length>0&&<ul className="sc-list">{active.map(o=><li key={o.id}>
   <div><strong>{dateLabel(o.from)} – {dateLabel(o.to)}</strong><span>{o.days?daysText(o.days):'Usual days'} · {clock(o.startMinute)}–{clock(o.endMinute)}</span><small>{o.reason}</small></div>
   <button type="button" className="portal-text-button" disabled={!!busy} onClick={()=>void cancel(o)}>{busy===o.id?'Cancelling…':'Cancel'}</button></li>)}</ul>}
  {!open?<button type="button" className="portal-secondary sc-open" onClick={()=>{setOpen(true);setMsg('');}}>Change class time for some dates</button>:<div className="sc-form">
   <div className="sc-quick" role="group" aria-label="Quick range"><button type="button" onClick={()=>setForm(f=>({...f,...monthRange(0)}))}>This month</button><button type="button" onClick={()=>setForm(f=>({...f,...monthRange(1)}))}>Next month</button></div>
   <div className="sc-dates"><label>From<input type="date" min={today()} value={form.from} onChange={e=>setForm(f=>({...f,from:e.target.value}))}/></label><label>To<input type="date" min={form.from||today()} value={form.to} onChange={e=>setForm(f=>({...f,to:e.target.value}))}/></label></div>
   <div className="sc-days" role="group" aria-label="Class days">{WEEK_ORDER.map(d=><button key={d} type="button" aria-pressed={form.days.includes(d)} className={form.days.includes(d)?'is-on':''} onClick={()=>setForm(f=>({...f,days:f.days.includes(d)?f.days.filter(x=>x!==d):[...f.days,d]}))}>{DAY_LABELS[d]}</button>)}</div>
   <div className="sc-dates"><label>Starts<TimeSlotSelect kind="start" value={form.start} saved={clock(data?.default?.startMinute)} onChange={v=>setForm(f=>({...f,start:v,end:v&&(!f.end||f.end<=v)?hourAfter(v):f.end}))}/></label><label>Ends<TimeSlotSelect kind="end" value={form.end} saved={clock(data?.default?.endMinute)} onChange={v=>setForm(f=>({...f,end:v}))}/></label></div>
   <label className="bc-reason">Reason<input maxLength={300} value={form.reason} onChange={e=>setForm(f=>({...f,reason:e.target.value}))} placeholder="e.g. Ramadan time"/></label>
   <p className="sc-preview" aria-live="polite">{count?`${count} class day(s) in this range at the new time.`:'No class days in this range yet.'}</p>
   <div className="bc-buttons"><button type="button" className="portal-primary" disabled={!!busy} onClick={()=>void save()}>{busy==='save'?'Saving…':'Save time change'}</button><button type="button" className="portal-secondary" onClick={()=>{setOpen(false);setError('');}}>Close</button></div>
  </div>}
  {msg&&<p className="mgmt-notice" role="status">{msg}</p>}{error&&<p className="portal-alert" role="alert">{error}</p>}
 </section>;
}
