'use client';
import {useEffect,useState} from 'react';
import {currentPeriod,friendlyError,managementCommand,managementRead,taka,toMinor} from '@/client/management-api';
import './student-overview.css';
import {MonthPicker} from './MonthPicker';

type Roster={students:{studentId:string;fullName:string;admissionRoll:string|null}[]};
type Mode='off'|'set'|'discount';
/** Batch page: reduce or switch off a month's fee (whole batch or one Student) and relieve the admission fee. Every change is a waiver on the ledger. */
export function FeeAdjustPanel({batchId}:{batchId:string}){
 const [students,setStudents]=useState<Roster['students']>([]);
 const [tab,setTab]=useState<'month'|'admission'>('month');
 const [period,setPeriod]=useState(currentPeriod()),[who,setWho]=useState(''),[mode,setMode]=useState<Mode>('discount'),[amount,setAmount]=useState(''),[reason,setReason]=useState('');
 const [aStudent,setAStudent]=useState(''),[aMode,setAMode]=useState<'waive'|'discount'>('discount'),[aAmount,setAAmount]=useState(''),[aReason,setAReason]=useState('');
 const [busy,setBusy]=useState(false),[msg,setMsg]=useState<{ok:boolean;text:string}|null>(null);
 useEffect(()=>{let live=true;managementRead<Roster>('batch-roster',{batchId}).then(r=>{if(live)setStudents(r.students??[]);}).catch(()=>{});return()=>{live=false;};},[batchId]);
 const name=(id:string)=>students.find(s=>s.studentId===id)?.fullName??'';
 async function applyMonth(){const minor=mode==='off'?null:toMinor(amount);if(mode!=='off'&&(minor===null||minor<0)){setMsg({ok:false,text:'Enter the amount in taka.'});return;}
  if(reason.trim().length<5){setMsg({ok:false,text:'Write a short reason (at least 5 characters).'});return;}
  const scope=who?name(who):'every Student of this batch';const what=mode==='off'?'no fee':mode==='set'?`fee ${taka(minor!)}`:`${taka(minor!)} less`;
  if(!window.confirm(`${period}: ${what} for ${scope}?`))return;
  setBusy(true);setMsg(null);try{const r=await managementCommand<{bills:number;adjusted:number;totalMinor:string}>('month-fee-adjust',{batchId,period,studentId:who||null,mode,amountMinor:minor,reason:reason.trim()},crypto.randomUUID());
   setMsg({ok:true,text:`Done: ${r.adjusted} of ${r.bills} bill(s) reduced by ${taka(r.totalMinor)} in total.`});setReason('');}
  catch(e){setMsg({ok:false,text:friendlyError((e as Error).message)});}finally{setBusy(false);}}
 async function applyAdmission(){if(!aStudent){setMsg({ok:false,text:'Choose the Student.'});return;}const minor=aMode==='waive'?null:toMinor(aAmount);
  if(aMode==='discount'&&(!minor||minor<=0)){setMsg({ok:false,text:'Enter the discount in taka.'});return;}if(aReason.trim().length<5){setMsg({ok:false,text:'Write a short reason (at least 5 characters).'});return;}
  if(!window.confirm(aMode==='waive'?`Waive the full admission fee for ${name(aStudent)}?`:`Give ${name(aStudent)} ${taka(minor!)} off the admission fee?`))return;
  setBusy(true);setMsg(null);try{await managementCommand('admission-fee-relief',{studentId:aStudent,batchId,mode:aMode,amountMinor:minor,reason:aReason.trim()},crypto.randomUUID());
   setMsg({ok:true,text:aMode==='waive'?'Admission fee waived.':'Admission fee discount recorded.'});setAReason('');setAAmount('');}
  catch(e){setMsg({ok:false,text:friendlyError((e as Error).message)});}finally{setBusy(false);}}
 return <section className="mgmt-panel fa" aria-labelledby="fa-h">
  <div className="fa-head"><h3 id="fa-h">Fee adjustments · ফি সমন্বয়</h3>
   <div className="fa-tabs" role="tablist"><button type="button" role="tab" aria-selected={tab==='month'} className={tab==='month'?'is-on':''} onClick={()=>{setTab('month');setMsg(null);}}>Monthly fee</button><button type="button" role="tab" aria-selected={tab==='admission'} className={tab==='admission'?'is-on':''} onClick={()=>{setTab('admission');setMsg(null);}}>Admission fee</button></div></div>
  {tab==='month'?<fieldset disabled={busy} className="fa-form">
   <p className="studio-hint">For a month with fewer classes or a holiday month. Applies to bills already added for that month; the admission fee part is not changed.</p>
   <div className="fa-row"><div className="mgmt-field"><span>Month</span><MonthPicker label="Adjustment month" value={period} onChange={v=>setPeriod(v)}/></div>
    <label>Who<select value={who} onChange={e=>setWho(e.target.value)}><option value="">Whole batch</option>{students.map(s=><option key={s.studentId} value={s.studentId}>{s.fullName}{s.admissionRoll?` · ${s.admissionRoll}`:''}</option>)}</select></label></div>
   <div className="fa-modes" role="radiogroup" aria-label="Change">{([['off','No fee this month'],['set','Set fee to'],['discount','Discount']] as [Mode,string][]).map(([m,l])=><button key={m} type="button" role="radio" aria-checked={mode===m} className={mode===m?'is-on':''} onClick={()=>setMode(m)}>{l}</button>)}</div>
   {mode!=='off'&&<label>{mode==='set'?'New monthly fee (৳)':'Discount (৳)'}<input inputMode="decimal" value={amount} onChange={e=>setAmount(e.target.value)} placeholder="e.g. 1000"/></label>}
   <label>Reason<input value={reason} maxLength={300} onChange={e=>setReason(e.target.value)} placeholder="e.g. Two classes fewer this month"/></label>
   <button type="button" className="portal-primary" onClick={()=>void applyMonth()}>{busy?'Applying…':'Apply'}</button>
  </fieldset>:<fieldset disabled={busy} className="fa-form">
   <p className="studio-hint">The admission fee is added automatically when a Student is assigned to this batch. Waive it fully or give a discount here.</p>
   <label>Student<select value={aStudent} onChange={e=>setAStudent(e.target.value)}><option value="">Choose…</option>{students.map(s=><option key={s.studentId} value={s.studentId}>{s.fullName}{s.admissionRoll?` · ${s.admissionRoll}`:''}</option>)}</select></label>
   <div className="fa-modes" role="radiogroup" aria-label="Relief"><button type="button" role="radio" aria-checked={aMode==='discount'} className={aMode==='discount'?'is-on':''} onClick={()=>setAMode('discount')}>Discount</button><button type="button" role="radio" aria-checked={aMode==='waive'} className={aMode==='waive'?'is-on':''} onClick={()=>setAMode('waive')}>Waive fully (মওকুফ)</button></div>
   {aMode==='discount'&&<label>Discount (৳)<input inputMode="decimal" value={aAmount} onChange={e=>setAAmount(e.target.value)} placeholder="e.g. 500"/></label>}
   <label>Reason<input value={aReason} maxLength={300} onChange={e=>setAReason(e.target.value)} placeholder="e.g. Sibling already enrolled"/></label>
   <button type="button" className="portal-primary" onClick={()=>void applyAdmission()}>{busy?'Saving…':'Apply'}</button>
  </fieldset>}
  {msg&&<p className={msg.ok?'portal-success':'portal-alert'} role="status">{msg.text}</p>}
 </section>;
}
