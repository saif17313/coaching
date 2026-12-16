'use client';
import {useEffect,useState} from 'react';
import {currentPeriod,friendlyError,managementCommand,managementRead,periodLabel,taka,toMinor} from '@/client/management-api';
import './student-overview.css';
import {MonthPicker} from './MonthPicker';

type Roster={students:{studentId:string;fullName:string;admissionRoll:string|null}[]};
type Mode='off'|'set'|'discount';
type ExamFee={currentPeriod:string;currentMinor:string;history:{effectiveFrom:string;examFeeMinor:string;reason:string}[]};
/** Batch page: reduce or switch off a month's fee (whole batch or one Student) and relieve the admission fee. Every change is a waiver on the ledger. */
export function FeeAdjustPanel({batchId}:{batchId:string}){
 const [students,setStudents]=useState<Roster['students']>([]);
 const [tab,setTab]=useState<'month'|'admission'|'exam'>('month');
 const [exam,setExam]=useState<ExamFee|null>(null),[eFrom,setEFrom]=useState(currentPeriod()),[eAmount,setEAmount]=useState(''),[eReason,setEReason]=useState(''),[eVersion,setEVersion]=useState(0);
 const [period,setPeriod]=useState(currentPeriod()),[who,setWho]=useState(''),[mode,setMode]=useState<Mode>('discount'),[amount,setAmount]=useState(''),[reason,setReason]=useState('');
 const [aStudent,setAStudent]=useState(''),[aMode,setAMode]=useState<'waive'|'discount'>('discount'),[aAmount,setAAmount]=useState(''),[aReason,setAReason]=useState('');
 const [busy,setBusy]=useState(false),[msg,setMsg]=useState<{ok:boolean;text:string}|null>(null);
 useEffect(()=>{let live=true;managementRead<Roster>('batch-roster',{batchId}).then(r=>{if(live)setStudents(r.students??[]);}).catch(()=>{});return()=>{live=false;};},[batchId]);
 // The exam fee tab shows only once its database update is in place.
 useEffect(()=>{let live=true;managementRead<ExamFee>('batch-exam-fee',{batchId}).then(r=>{if(live)setExam(r);}).catch(()=>{if(live)setExam(null);});return()=>{live=false;};},[batchId,eVersion]);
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
 async function saveExam(){const minor=toMinor(eAmount);if(minor===null||minor<0){setMsg({ok:false,text:'Enter the exam fee in taka (0 for no exam fee).'});return;}
  if(!window.confirm(`Exam fee ${taka(minor)} per month from ${periodLabel(eFrom)}? Bills already added are not changed.`))return;
  setBusy(true);setMsg(null);try{const r=await managementCommand<{billedMonthsUnchanged:number}>('batch-exam-fee',{batchId,effectiveFrom:eFrom,examFeeMinor:minor,reason:eReason.trim()},crypto.randomUUID());
   setMsg({ok:true,text:`Exam fee saved from ${periodLabel(eFrom)}.${r.billedMonthsUnchanged?` ${r.billedMonthsUnchanged} month(s) already billed keep their old bills.`:''}`});setEAmount('');setEReason('');setEVersion(v=>v+1);}
  catch(e){setMsg({ok:false,text:friendlyError((e as Error).message)});}finally{setBusy(false);}}
 return <section className="mgmt-panel fa" aria-labelledby="fa-h">
  <div className="fa-head"><h3 id="fa-h">Fee adjustments · ফি সমন্বয়</h3>
   <div className="fa-tabs" role="tablist"><button type="button" role="tab" aria-selected={tab==='month'} className={tab==='month'?'is-on':''} onClick={()=>{setTab('month');setMsg(null);}}>Monthly fee</button><button type="button" role="tab" aria-selected={tab==='admission'} className={tab==='admission'?'is-on':''} onClick={()=>{setTab('admission');setMsg(null);}}>Admission fee</button>{exam&&<button type="button" role="tab" aria-selected={tab==='exam'} className={tab==='exam'?'is-on':''} onClick={()=>{setTab('exam');setMsg(null);}}>Exam fee</button>}</div></div>
  {tab==='exam'&&exam?<fieldset disabled={busy} className="fa-form">
   <p className="studio-hint">Monthly exam fee (পরীক্ষার ফি), added to each month’s bill as its own line. Now: <b>{taka(exam.currentMinor)}</b> per month. To lower or switch it off for one Student, open the Student → Fees.</p>
   {exam.history.length>0&&<ul className="fa-history">{exam.history.map(h=><li key={h.effectiveFrom}><b>{periodLabel(h.effectiveFrom)}</b> → {taka(h.examFeeMinor)}{h.reason?` · ${h.reason}`:''}</li>)}</ul>}
   <div className="fa-row"><div className="mgmt-field"><span>From month</span><MonthPicker label="Exam fee from month" value={eFrom} onChange={v=>setEFrom(v)}/></div>
    <label>Exam fee per month (৳)<input inputMode="decimal" value={eAmount} onChange={e=>setEAmount(e.target.value)} placeholder="e.g. 200 (0 = no exam fee)"/></label></div>
   <label>Note (optional)<input value={eReason} maxLength={300} onChange={e=>setEReason(e.target.value)} placeholder="e.g. Weekly tests"/></label>
   <button type="button" className="portal-primary" onClick={()=>void saveExam()}>{busy?'Saving…':'Save exam fee'}</button>
  </fieldset>:tab==='month'?<fieldset disabled={busy} className="fa-form">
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
