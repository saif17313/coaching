'use client';
import {useCallback,useEffect,useState} from 'react';
import {friendlyError,managementCommand,managementRead,taka} from '@/client/management-api';
import {monthLabel} from './MonthPicker';
import {BatchMonthSettings} from './BatchMonthSettings';
import './batch-billing.css';

/**
 * Batch billing calendar (owner 2026-12-15). Every month is billed (ON) by default from the batch's first month.
 * The owner can switch any month OFF in advance or later. OFF: unpaid tuition for that month is waived and tuition a
 * Student already paid moves to their next billed month automatically. A selected ON month can be billed here.
 */
type Month={period:string;billing:boolean;reason:string;billed:boolean;bills:number;beforeStart:boolean;creditMinor:string};
type Calendar={year:number;startPeriod:string;currentPeriod:string;nextBillingPeriod:string|null;months:Month[]};
const SHORT=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

export function BillingCalendar({batchId,onBilled,onHistory}:{batchId:string;onBilled?:()=>void;onHistory?:()=>void}){
 const [year,setYear]=useState(()=>Number(new Date(Date.now()+6*3600000).toISOString().slice(0,4)));
 const [cal,setCal]=useState<Calendar|null>(null),[sel,setSel]=useState(''),[reason,setReason]=useState(''),[busy,setBusy]=useState(''),[msg,setMsg]=useState(''),[err,setErr]=useState(''),[v,setV]=useState(0);
 const load=useCallback(async()=>{try{const c=await managementRead<Calendar>('billing-months',{batchId,year});setCal(c);setErr('');setSel(s=>s&&s.startsWith(String(year))?s:(c.currentPeriod.startsWith(String(year))?c.currentPeriod:''));}catch(e){setErr(friendlyError((e as Error).message));}},[batchId,year]);
 useEffect(()=>{void Promise.resolve().then(load);},[load,v]);
 const month=cal?.months.find(m=>m.period===sel)??null;
 async function run(kind:'bill'|'off'|'on'){
  if(!month)return;
  if(kind==='off'&&reason.trim().length<3){setErr('Write a short reason (e.g. "Eid holiday") before switching the month off.');return;}
  if(kind==='off'&&!window.confirm(`Switch billing OFF for ${monthLabel(month.period)}?\n\n• Unpaid tuition for this month is waived.\n• Tuition already paid for this month moves to each Student's next billed month.\n• Admission fees are not changed.`))return;
  setBusy(kind);setErr('');setMsg('');
  try{
   if(kind==='bill'){const r=await managementCommand<{created?:number;concessionsApplied?:number}>('bill-period',{batchId,period:month.period});setMsg(`${monthLabel(month.period)} billed: ${r?.created??0} new bill(s), ${r?.concessionsApplied??0} discount(s) applied.`);onBilled?.();}
   else{const r=await managementCommand<{bills:number;waivedMinor:string;credits:number;creditMinor:string;appliedMinor:string}>('billing-month',{batchId,period:month.period,billing:kind==='on',reason:reason.trim()});
    setMsg(kind==='on'?`${monthLabel(month.period)} is billed again.`:`${monthLabel(month.period)} is off. ${r.bills?`${taka(r.waivedMinor)} unpaid tuition waived; ${r.credits} Student(s) had paid ${taka(r.creditMinor)}, moved to their next billed month${r.appliedMinor!=='0'?` (${taka(r.appliedMinor)} already applied)`:''}.`:'No bills existed yet, so nothing else changed.'}`);
    setReason('');onBilled?.();}
   setV(x=>x+1);
  }catch(e){const code=(e as Error).message;setErr(code.includes('MONTH_ALREADY_SETTLED')?'This month was already settled as OFF (waivers and credits were recorded), so it stays off. Bill a Student individually from Payments if needed.':code.includes('MONTH_BILLING_OFF')?'Billing is off for this month. Switch it on first.':friendlyError(code));}
  finally{setBusy('');}
 }
 return <section className="mgmt-panel bc" aria-labelledby={`bc-${batchId}`}>
  <div className="bc-head"><div><h4 id={`bc-${batchId}`}>Monthly billing · মাসিক বিল</h4><p className="mgmt-hint">Every month is billed from the batch start. Switch off holiday months in advance; money already paid for an off month moves to the next billed month.</p></div>
   <div className="bc-year" role="group" aria-label="Year"><button type="button" aria-label="Previous year" onClick={()=>setYear(y=>y-1)}>‹</button><strong>{year}</strong><button type="button" aria-label="Next year" onClick={()=>setYear(y=>y+1)}>›</button></div></div>
  {cal?.nextBillingPeriod&&<p className="bc-next">Next billed month: <b>{monthLabel(cal.nextBillingPeriod)}</b></p>}
  {!cal?<div className="bc-grid bc-skeleton" aria-busy="true">{SHORT.map(m=><span key={m}/>)}</div>:
  <div className="bc-grid" role="listbox" aria-label={`Billing months ${year}`}>{cal.months.map((m,i)=>{const state=m.beforeStart?'before':!m.billing?'off':m.billed?'billed':'on';
   return <button type="button" role="option" aria-selected={sel===m.period} key={m.period} className={`bc-month is-${state}`+(sel===m.period?' is-sel':'')+(m.period===cal.currentPeriod?' is-now':'')} onClick={()=>{setSel(m.period);setMsg('');setErr('');}}>
    <span className="bc-m">{SHORT[i]}</span><span className="bc-s">{state==='before'?'Before start':state==='off'?'Off':state==='billed'?`Billed · ${m.bills}`:'On'}</span>
   </button>;})}</div>}
  <div className="bc-legend" aria-hidden="true"><span className="is-on">On</span><span className="is-billed">Billed</span><span className="is-off">Off</span><span className="is-before">Before start</span></div>
  {month&&<div className="bc-action">
   <strong>{monthLabel(month.period)}</strong>
   {month.beforeStart?<p className="mgmt-hint">This month is before the batch started; nothing to bill.</p>:month.billing?<>
    <div className="bc-buttons"><button type="button" className="portal-primary" disabled={Boolean(busy)} onClick={()=>void run('bill')}>{busy==='bill'?'Billing…':month.billed?'Bill new Students for this month':'Add monthly fees'}</button></div>
    <label className="bc-reason">Batch break: switch this month off<input maxLength={300} value={reason} onChange={e=>setReason(e.target.value)} placeholder="Reason, e.g. Eid holiday"/></label>
    <button type="button" className="portal-secondary bc-off" disabled={Boolean(busy)} onClick={()=>void run('off')}>{busy==='off'?'Switching off…':'Turn billing off'}</button>
   </>:<>
    <p className="mgmt-hint">Billing is off{month.reason?`: ${month.reason}`:''}.{month.creditMinor!=='0'?` ${taka(month.creditMinor)} already paid moved forward.`:''}</p>
    <button type="button" className="portal-secondary" disabled={Boolean(busy)} onClick={()=>void run('on')}>{busy==='on'?'Saving…':'Turn billing on'}</button>
   </>}
   {!month.beforeStart&&<BatchMonthSettings key={month.period} batchId={batchId} period={month.period} version={v} onSaved={onBilled}/>}
  </div>}
  {msg&&<p className="mgmt-notice" role="status">{msg}</p>}{err&&<p className="portal-alert" role="alert">{err}</p>}
  {onHistory&&<button type="button" className="portal-text-button" onClick={onHistory}>View payment history →</button>}
 </section>;
}
