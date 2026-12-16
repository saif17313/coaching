'use client';
import {useCallback,useEffect,useMemo,useState} from 'react';
import {currentPeriod,friendlyError,managementCommand,managementRead,periodLabel,taka} from '@/client/management-api';
import './batch-billing.css';

/**
 * Student break in one batch (plan v3 phase 5): one Student, a few, or the whole batch at once.
 * During a break month there is no monthly fee and no exam fee (the exam fee can be kept), the Student is left out
 * of attendance and exams, materials are locked and auto alerts skip the batch. Money already paid for those months
 * becomes a credit for a chosen month, or a refund. Resume from a month ends the break the month before.
 */
type Pause={id:string;studentId:string;name:string;studentNumber:string;fromPeriod:string;toPeriod:string|null;keepExamFee:boolean;reason:string;current:boolean;earliestResume?:string};
type RosterRow={studentId:string;fullName:string;admissionRoll:string|null;enrollmentStatus:string};
type Preview={students:{studentId:string;name:string;enrolled:boolean;overlap:boolean;paidMinor:string;unpaidMinor:string}[];paidMinor:string;unpaidMinor:string;ready:number;exams:number};

const addMonths=(p:string,n:number)=>{const [y,m]=p.split('-').map(Number);const d=new Date(Date.UTC(y,m-1+n,1));return d.toISOString().slice(0,7);};
const short=(p:string)=>{const [y,m]=p.split('-').map(Number);return new Date(Date.UTC(y,m-1,1)).toLocaleString('en-US',{month:'short',year:'numeric',timeZone:'UTC'});};
export const breakText=(from:string,to:string|null)=>to?(from===to?short(from):`${short(from)} – ${short(to)}`):`From ${short(from)}, until resumed`;
const METHODS=[['cash','Cash'],['mobile_banking','bKash / mobile'],['bank','Bank']] as const;

function ResumeRow({batchId,p,onDone}:{batchId:string;p:Pause;onDone:(msg:string)=>void}){
 const now=currentPeriod(),first=p.earliestResume&&p.earliestResume>now?p.earliestResume:now;
 const done=!!p.toPeriod&&first>p.toPeriod;
 const [open,setOpen]=useState(false),[month,setMonth]=useState(p.fromPeriod>first?p.fromPeriod:first),[busy,setBusy]=useState(false),[error,setError]=useState('');
 async function go(){
  if(!/^\d{4}-\d{2}$/.test(month)||month<first){setError(first>now?`Bills up to ${periodLabel(addMonths(first,-1))} were already made without the fee. Pick ${periodLabel(first)} or later.`:'Pick this month or a later one.');return;}
  setBusy(true);setError('');
  try{const r=await managementCommand<{cancelled:number}>('enrollment-resume',{studentIds:[p.studentId],batchId,resumePeriod:month});
   onDone(r.cancelled?`${p.name}'s break is called off.`:`${p.name} is back from ${periodLabel(month)}. Bills from that month are full again.`);}
  catch(e){const c=(e as Error).message;setError(/resume month billed/i.test(c)?'That month was already billed without the fee. Pick a later month.':friendlyError(c));}finally{setBusy(false);}
 }
 return <li>
  <div><strong>{p.name}{p.studentNumber?<small> · {p.studentNumber}</small>:null}</strong><span>{breakText(p.fromPeriod,p.toPeriod)}{p.keepExamFee?' · exam fee kept':''}</span><small>{p.reason}</small></div>
  {done?null:!open?<button type="button" className="portal-text-button" onClick={()=>setOpen(true)}>{p.current?'Resume':'End break'}</button>:
  <div className="sb-resume"><label>Back from<input type="month" min={first} value={month} onChange={e=>setMonth(e.target.value)}/></label>
   <button type="button" className="portal-primary" disabled={busy} onClick={()=>void go()}>{busy?'Saving…':'Resume'}</button>
   <button type="button" className="portal-text-button" onClick={()=>{setOpen(false);setError('');}}>Close</button>
   {error&&<p className="portal-alert" role="alert">{error}</p>}</div>}
 </li>;
}

export function StudentBreaks({batchId,studentId,studentName,batchName}:{batchId:string;studentId?:string;studentName?:string;batchName?:string}){
 const now=currentPeriod();
 const [pauses,setPauses]=useState<Pause[]|null>(null),[roster,setRoster]=useState<RosterRow[]>([]),[loadError,setLoadError]=useState(''),[v,setV]=useState(0);
 const [open,setOpen]=useState(false),[picked,setPicked]=useState<string[]>(studentId?[studentId]:[]),[q,setQ]=useState('');
 const [form,setForm]=useState({from:now,to:now,open:false,reason:'',keepExam:false});
 const [preview,setPreview]=useState<Preview|null>(null),[handling,setHandling]=useState<'credit'|'refund'>('credit'),[creditFrom,setCreditFrom]=useState(''),[method,setMethod]=useState('cash');
 const [busy,setBusy]=useState(''),[error,setError]=useState(''),[msg,setMsg]=useState('');
 const load=useCallback(async()=>{
  try{
   const [p,r]=await Promise.all([managementRead<{pauses:Pause[]}>('enrollment-pauses',{batchId,studentId}),studentId?Promise.resolve({students:[] as RosterRow[]}):managementRead<{students:RosterRow[]}>('batch-roster',{batchId})]);
   setPauses(p.pauses);setRoster(r.students.filter(s=>s.enrollmentStatus==='active'));setLoadError('');
  }catch(e){setLoadError((e as Error).message);}
 },[batchId,studentId]);
 useEffect(()=>{void Promise.resolve().then(load);},[load,v]);
 const onBreak=useMemo(()=>new Set((pauses??[]).map(p=>p.studentId)),[pauses]);
 const choices=roster.filter(s=>!onBreak.has(s.studentId));
 const term=q.trim().toLowerCase();
 const shown=choices.filter(s=>!term||s.fullName.toLowerCase().includes(term)||(s.admissionRoll??'').includes(term));
 const title=studentId?`Break · বিরতি${batchName?` · ${batchName}`:''}`:'Student break · বিরতি';
 if(loadError)return <section className="mgmt-panel sb"><h4>{title}</h4><p className="mgmt-hint">{/migration not applied/i.test(loadError)?'Student breaks are being set up. They will appear here after the database update.':friendlyError(loadError)}</p></section>;
 if(!pauses)return <section className="mgmt-panel sb" aria-busy="true"><h4>{title}</h4><div className="bm-skeleton"/></section>;
 const to=form.open?null:form.to;
 const reset=()=>{setOpen(false);setPreview(null);setError('');setPicked(studentId?[studentId]:[]);setForm({from:now,to:now,open:false,reason:'',keepExam:false});setCreditFrom('');};
 function check(){
  if(!picked.length)return 'Pick at least one Student.';
  if(!/^\d{4}-\d{2}$/.test(form.from)||form.from<now)return 'The break can start this month or later.';
  if(to!==null&&(!/^\d{4}-\d{2}$/.test(to)||to<form.from))return 'The last month must be the same as or after the first month.';
  if(form.reason.trim().length<3)return 'Write a short reason (e.g. "Exam leave").';
  return '';
 }
 async function runPreview(){
  const bad=check();if(bad){setError(bad);return;}
  setBusy('preview');setError('');setMsg('');
  try{const p=await managementCommand<Preview>('pause-preview',{studentIds:picked,batchId,from:form.from,to,keepExamFee:form.keepExam});setPreview(p);
   if(!creditFrom)setCreditFrom(to?addMonths(to,1):'');}
  catch(e){setError(friendlyError((e as Error).message));}finally{setBusy('');}
 }
 async function save(){
  if(!preview)return;
  const ids=preview.students.filter(s=>s.enrolled&&!s.overlap).map(s=>s.studentId);
  if(!ids.length){setError('None of the chosen Students can take this break.');return;}
  const paid=Number(preview.paidMinor)>0;
  if(paid&&handling==='credit'&&creditFrom&&creditFrom<form.from){setError('The credit month must be after the break starts.');return;}
  if(paid&&handling==='refund'&&!window.confirm(`Refund ${taka(preview.paidMinor)} (${METHODS.find(m=>m[0]===method)?.[1]})?\n\nThe refund comes off today's collections and cash.`))return;
  setBusy('save');setError('');
  try{
   const r=await managementCommand<{students:number;waivedMinor:string;creditedMinor:string;refundedMinor:string}>('enrollment-pause',{studentIds:ids,batchId,from:form.from,to,keepExamFee:form.keepExam,reason:form.reason.trim(),
    paidHandling:paid?handling:'none',creditPeriod:paid&&handling==='credit'&&creditFrom?creditFrom:null,refundMethod:paid&&handling==='refund'?method:null});
   const parts=[`${r.students} Student${r.students===1?'':'s'} on a break: ${breakText(form.from,to)}.`];
   if(Number(r.waivedMinor))parts.push(`${taka(r.waivedMinor)} taken off unpaid bills.`);
   if(Number(r.creditedMinor))parts.push(`${taka(r.creditedMinor)} kept as credit${creditFrom?` from ${periodLabel(creditFrom)}`:' for the next bill'}.`);
   if(Number(r.refundedMinor))parts.push(`${taka(r.refundedMinor)} refunded.`);
   setMsg(parts.join(' '));reset();setV(x=>x+1);
  }catch(e){const c=(e as Error).message;setError(/pause overlap/i.test(c)?'One of these Students already has a break in these months.':/paid handling required/i.test(c)?'Some of this money was already paid. Choose credit or refund.':friendlyError(c));}
  finally{setBusy('');}
 }
 const paidMinor=preview?Number(preview.paidMinor):0;
 return <section className="mgmt-panel sb" aria-labelledby={`sb-${batchId}${studentId??''}`}>
  <h4 id={`sb-${batchId}${studentId??''}`}>{title}</h4>
  <p className="mgmt-hint">During a break: no monthly or exam fee, not on attendance or exams, materials locked, no alerts. Earlier results stay.</p>
  {pauses.length>0&&<ul className="sc-list">{pauses.map(p=><ResumeRow key={p.id} batchId={batchId} p={p} onDone={m=>{setMsg(m);setV(x=>x+1);}}/>)}</ul>}
  {!open?<button type="button" className="portal-secondary sc-open" disabled={!studentId&&!choices.length} onClick={()=>{setOpen(true);setMsg('');}}>{studentId?`Give ${studentName??'this Student'} a break`:'Give Students a break'}</button>:<div className="sc-form">
   {!studentId&&<fieldset className="sb-pick"><legend>Students <small>{picked.length} chosen</small></legend>
    <div className="sb-pick-head">
     <label className="sb-all"><input type="checkbox" checked={choices.length>0&&picked.length===choices.length} onChange={e=>{setPicked(e.target.checked?choices.map(s=>s.studentId):[]);setPreview(null);}}/>All ({choices.length})</label>
     {choices.length>8&&<input type="search" value={q} onChange={e=>setQ(e.target.value)} placeholder="Name or Student ID" aria-label="Search Students"/>}
    </div>
    <ul className="sb-pick-list">{shown.map(s=><li key={s.studentId}><label><input type="checkbox" checked={picked.includes(s.studentId)} onChange={e=>{setPicked(p=>e.target.checked?[...p,s.studentId]:p.filter(x=>x!==s.studentId));setPreview(null);}}/>{s.fullName}<small>{s.admissionRoll??''}</small></label></li>)}</ul>
   </fieldset>}
   <div className="sc-dates"><label>First month<input type="month" min={now} value={form.from} onChange={e=>{setForm(f=>({...f,from:e.target.value,to:f.to<e.target.value?e.target.value:f.to}));setPreview(null);}}/></label>
    {!form.open&&<label>Last month<input type="month" min={form.from} value={form.to} onChange={e=>{setForm(f=>({...f,to:e.target.value}));setPreview(null);}}/></label>}</div>
   <label className="sb-check"><input type="checkbox" checked={form.open} onChange={e=>{setForm(f=>({...f,open:e.target.checked}));setPreview(null);}}/>Until I resume (no last month)</label>
   <label className="sb-check"><input type="checkbox" checked={form.keepExam} onChange={e=>{setForm(f=>({...f,keepExam:e.target.checked}));setPreview(null);}}/>Keep only the exam fee</label>
   <label className="bc-reason">Reason<input maxLength={300} value={form.reason} onChange={e=>setForm(f=>({...f,reason:e.target.value}))} placeholder="e.g. Exam leave, illness"/></label>
   {preview&&<div className="sb-preview" aria-live="polite">
    <p><strong>{preview.ready} Student{preview.ready===1?'':'s'}</strong> · {breakText(form.from,to)} · fee {form.keepExam?'exam fee only':'৳0'}{preview.exams?` · ${preview.exams} exam(s) in these months`:''}</p>
    {preview.students.filter(s=>!s.enrolled||s.overlap).map(s=><p key={s.studentId} className="sb-skip">{s.name}: {s.overlap?'already has a break in these months':'not active in this batch'} (left out)</p>)}
    {Number(preview.unpaidMinor)>0&&<p>{taka(preview.unpaidMinor)} unpaid will be taken off the bills already made.</p>}
    {paidMinor>0&&<div className="sb-paid"><p><strong>{taka(preview.paidMinor)}</strong> was already paid for these months{preview.students.filter(s=>Number(s.paidMinor)>0).length>0?` (${preview.students.filter(s=>Number(s.paidMinor)>0).map(s=>`${s.name} ${taka(s.paidMinor)}`).join(', ')})`:''}.</p>
     <div className="sb-choice" role="radiogroup" aria-label="Money already paid">
      <label><input type="radio" name={`h-${batchId}`} checked={handling==='credit'} onChange={()=>setHandling('credit')}/>Keep as credit</label>
      <label><input type="radio" name={`h-${batchId}`} checked={handling==='refund'} onChange={()=>setHandling('refund')}/>Refund</label>
     </div>
     {handling==='credit'?<label className="sb-inline">Use from<input type="month" min={form.from} value={creditFrom} onChange={e=>setCreditFrom(e.target.value)}/><small>{creditFrom?'':'Empty: the next bill'}</small></label>
      :<label className="sb-inline">Paid back by<select value={method} onChange={e=>setMethod(e.target.value)}>{METHODS.map(([k,l])=><option key={k} value={k}>{l}</option>)}</select></label>}
    </div>}
   </div>}
   <div className="bc-buttons">
    {!preview?<button type="button" className="portal-primary" disabled={!!busy} onClick={()=>void runPreview()}>{busy==='preview'?'Checking…':'Check'}</button>
     :<button type="button" className="portal-primary" disabled={!!busy||!preview.ready} onClick={()=>void save()}>{busy==='save'?'Saving…':'Confirm break'}</button>}
    <button type="button" className="portal-secondary" onClick={reset}>Close</button>
   </div>
  </div>}
  {msg&&<p className="mgmt-notice" role="status">{msg}</p>}{error&&<p className="portal-alert" role="alert">{error}</p>}
 </section>;
}
