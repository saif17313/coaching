'use client';
import {useEffect,useState} from 'react';
import {friendlyError,managementCommand,managementRead} from '@/client/management-api';
import type {AdmissionPrefill} from './OneStepAdmission';
import './website-applications.css';

export type Application={id:string;studentName:string;gender:string;className:string;schoolName:string;studentPhone:string;guardianName:string;relationship:string;
 guardianMobile:string;batchId:string;batchName:string|null;note:string;status:'pending'|'admitted'|'rejected';studentId:string|null;reason:string;createdAt:string};
type List={open:boolean;counts:Record<'pending'|'admitted'|'rejected',number>;items:Application[]};
const day=(iso:string)=>new Date(iso).toLocaleString('en-GB',{timeZone:'Asia/Dhaka',day:'numeric',month:'short',hour:'numeric',minute:'2-digit'});
/** The admission form's starting details for an application. */
export const prefillOf=(a:Application):AdmissionPrefill=>({fullName:a.studentName,gender:a.gender,className:a.className,phone:a.studentPhone,schoolName:a.schoolName,
 guardianName:a.guardianName,relationship:a.relationship,guardianMobile:a.guardianMobile,batchId:a.batchId});

/** Applications sent from the website form. "Admit" fills the admission form; the application is marked admitted when that admission finishes. */
export function WebsiteApplications({onAdmit,version=0}:{onAdmit:(a:Application)=>void;version?:number}){
 const [status,setStatus]=useState<'pending'|'admitted'|'rejected'>('pending'),[data,setData]=useState<List|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(''),[tick,setTick]=useState(0);
 useEffect(()=>{let live=true;managementRead<List>('admission-applications',{status,limit:30,offset:0}).then(d=>{if(live){setData(d);setError('');}})
  .catch(e=>{if(live)setError(friendlyError((e as Error).message));});return()=>{live=false;};},[status,tick,version]);
 async function act(key:string,body:Record<string,unknown>,cmd='admission-application-decide'){setBusy(key);setError('');
  try{await managementCommand(cmd,body);setTick(t=>t+1);}catch(e){setError(friendlyError((e as Error).message));}finally{setBusy('');}}
 function reject(a:Application){const reason=window.prompt(`Why is the application for ${a.studentName} rejected? (the office sees this)`,'');if(reason===null)return;
  if(reason.trim().length<3){setError('Write a short reason (3 letters or more).');return;}void act(a.id,{applicationId:a.id,action:'rejected',reason:reason.trim()});}
 if(error&&!data)return <p className="wa-note" role="status">{/^(function|rpc)|not found|unavailable/i.test(error)?'Website applications are not set up yet.':error}</p>;
 if(!data)return null;
 const pending=data.counts.pending;
 return <section className="wa" aria-labelledby="wa-title">
  <header className="wa-head"><div><h4 id="wa-title">Website applications{pending>0&&<span className="wa-badge">{pending}</span>}</h4>
   <p>Guardians apply on the website (no login). Call them, then press <b>Admit</b> to fill the form below.</p></div>
   <label className="wa-open"><input type="checkbox" checked={data.open} disabled={busy==='open'} onChange={e=>void act('open',{open:e.target.checked},'admission-intake')}/>Taking applications</label></header>
  <div className="wa-tabs" role="tablist">{(['pending','admitted','rejected'] as const).map(s=><button key={s} type="button" role="tab" aria-selected={status===s} className={status===s?'is-on':''} onClick={()=>setStatus(s)}>{s==='pending'?'Waiting':s==='admitted'?'Admitted':'Rejected'} ({data.counts[s]})</button>)}</div>
  {error&&<div className="portal-alert" role="alert">{error}</div>}
  {data.items.length===0?<p className="wa-note">{status==='pending'?'No applications waiting.':'None yet.'}</p>:
  <ul className="wa-list">{data.items.map(a=><li key={a.id}>
   <div className="wa-who"><strong>{a.studentName}</strong><small>{a.className} · {a.batchName??'Batch'} · {day(a.createdAt)}</small>
    <small>{a.guardianName} ({a.relationship}) · <a href={`tel:${a.guardianMobile}`}>{a.guardianMobile}</a>{a.schoolName?` · ${a.schoolName}`:''}</small>
    {a.note&&<small className="wa-msg">“{a.note}”</small>}{a.reason&&<small className="wa-msg">Reason: {a.reason}</small>}</div>
   <div className="wa-actions">{a.status==='pending'?<><button type="button" className="portal-primary" disabled={!!busy} onClick={()=>onAdmit(a)}>Admit</button>
    <button type="button" className="portal-secondary" disabled={!!busy} onClick={()=>reject(a)}>Reject</button></>
    :<button type="button" className="portal-text-button" disabled={!!busy} onClick={()=>void act(a.id,{applicationId:a.id,action:'reopen'})}>Move back to waiting</button>}</div>
  </li>)}</ul>}
 </section>;
}
