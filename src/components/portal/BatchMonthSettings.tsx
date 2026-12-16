'use client';
import {useCallback,useEffect,useState} from 'react';
import {friendlyError,managementCommand,managementRead,taka,toMinor} from '@/client/management-api';
import {monthLabel} from './MonthPicker';
import {openNoticeDraft} from '@/client/notice-draft';

/**
 * One batch month (plan v3 phase 4): this month's monthly fee and exam fee, and the automatic WhatsApp / SMS alerts.
 * Blank = the batch's usual fee. A month that is already billed can only be lowered (each bill gets a waiver).
 * A month with billing OFF is the batch's break month: its alerts are off unless switched on here.
 */
type Month={period:string;monthlyDefaultMinor:string;monthlyMinor:string|null;examDefaultMinor:string;examMinor:string|null;billing:boolean;
 alertsWhatsapp:boolean;alertsSms:boolean;alertsWhatsappSet:boolean;alertsSmsSet:boolean;reason:string;billed:boolean};
type Data={months:Month[]};
type Fee='default'|'set'|'off';
type Alert='auto'|'on'|'off';

const feeOf=(minor:string|null,offAllowed:boolean):Fee=>minor===null?'default':offAllowed&&minor==='0'?'off':'set';
const bdt=(minor:string|null)=>minor===null?'':String(Number(minor)/100);

export function BatchMonthSettings({batchId,period,version,onSaved}:{batchId:string;period:string;version:number;onSaved?:()=>void}){
 const year=period.slice(0,4);
 const [data,setData]=useState<Data|null>(null),[loadError,setLoadError]=useState(''),[error,setError]=useState(''),[msg,setMsg]=useState(''),[busy,setBusy]=useState(false),[v,setV]=useState(0);
 const [monthly,setMonthly]=useState<{mode:Fee;value:string}>({mode:'default',value:''});
 const [exam,setExam]=useState<{mode:Fee;value:string}>({mode:'default',value:''});
 const [wa,setWa]=useState<Alert>('auto'),[sms,setSms]=useState<Alert>('auto'),[reason,setReason]=useState('');
 const load=useCallback(async()=>{try{setData(await managementRead<Data>('batch-month-settings',{batchId,year}));setLoadError('');}catch(e){setLoadError((e as Error).message);}},[batchId,year]);
 useEffect(()=>{void Promise.resolve().then(load);},[load,version,v]);
 const m=data?.months.find(x=>x.period===period)??null;
 useEffect(()=>{if(!m)return;void Promise.resolve().then(()=>{
  setMonthly({mode:feeOf(m.monthlyMinor,false),value:bdt(m.monthlyMinor)});setExam({mode:feeOf(m.examMinor,true),value:bdt(m.examMinor)});
  setWa(m.alertsWhatsappSet?(m.alertsWhatsapp?'on':'off'):'auto');setSms(m.alertsSmsSet?(m.alertsSms?'on':'off'):'auto');setReason(m.reason);setError('');
 });},[m]);
 if(loadError)return /migration not applied/i.test(loadError)?<p className="mgmt-hint bm-note">This month’s own fee and alert settings are being set up. They will appear here after the database update.</p>:<p className="portal-alert" role="alert">{friendlyError(loadError)}</p>;
 if(!m)return <div className="bm bm-skeleton" aria-busy="true"/>;
 const auto=m.billing;
 async function save(){
  if(!m)return;
  const mm=monthly.mode==='default'?null:toMinor(monthly.value);
  const em=exam.mode==='default'?null:exam.mode==='off'?0:toMinor(exam.value);
  if(monthly.mode==='set'&&mm===null){setError('Enter this month’s monthly fee in BDT, e.g. 800.');return;}
  if(exam.mode==='set'&&em===null){setError('Enter this month’s exam fee in BDT, e.g. 200.');return;}
  if((mm!==null||em!==null)&&reason.trim().length<3){setError('Write a short reason for the changed fee (e.g. "Eid holiday, fewer classes").');return;}
  if(m.billed&&(mm!==null||em!==null)&&!window.confirm(`${monthLabel(period)} is already billed.\n\nBills already added are lowered now with a waiver (shown on each Student’s fees). A billed month cannot be raised again.`))return;
  setBusy(true);setError('');setMsg('');
  try{
   const r=await managementCommand<{bills:number;lowered:number;waivedMinor:string}>('batch-month',{batchId,period,monthlyFeeMinor:mm,examFeeMinor:em,
    alertsWhatsapp:wa==='auto'?null:wa==='on',alertsSms:sms==='auto'?null:sms==='on',reason:reason.trim()});
   setMsg(`Saved for ${monthLabel(period)}.${r.lowered?` ${r.lowered} bill(s) lowered by ${taka(r.waivedMinor)} in total.`:''}`);
   setV(x=>x+1);onSaved?.();
  }catch(e){setError((e as Error).message);}finally{setBusy(false);}
 }
 const chips=<T extends string,>(value:T,set:(v:T)=>void,opts:[T,string][],label:string)=><div className="bm-chips" role="radiogroup" aria-label={label}>
  {opts.map(([k,t])=><button key={k} type="button" role="radio" aria-checked={value===k} className={value===k?'is-on':''} onClick={()=>set(k)}>{t}</button>)}</div>;
 return <div className="bm">
  <strong className="bm-title">This month’s fees and alerts</strong>
  <div className="bm-row"><span>Monthly fee</span>
   {chips(monthly.mode,mode=>setMonthly({...monthly,mode}),[['default',`Batch fee ${taka(m.monthlyDefaultMinor)}`],['set','Change']],'Monthly fee')}
   {monthly.mode==='set'&&<label className="bm-amount">৳<input inputMode="decimal" aria-label="Monthly fee for this month (BDT)" value={monthly.value} onChange={e=>setMonthly({...monthly,value:e.target.value})} placeholder="e.g. 800"/></label>}</div>
  <div className="bm-row"><span>Exam fee</span>
   {chips(exam.mode,mode=>setExam({...exam,mode}),[['default',`Batch exam fee ${taka(m.examDefaultMinor)}`],['set','Change'],['off','No exam fee']],'Exam fee')}
   {exam.mode==='set'&&<label className="bm-amount">৳<input inputMode="decimal" aria-label="Exam fee for this month (BDT)" value={exam.value} onChange={e=>setExam({...exam,value:e.target.value})} placeholder="e.g. 200"/></label>}</div>
  <div className="bm-row"><span>WhatsApp alerts</span>{chips(wa,setWa,[['auto',`Auto (${auto?'on':'off'})`],['on','On'],['off','Off']],'WhatsApp alerts')}</div>
  <div className="bm-row"><span>SMS alerts</span>{chips(sms,setSms,[['auto',`Auto (${auto?'on':'off'})`],['on','On'],['off','Off']],'SMS alerts')}</div>
  <p className="mgmt-hint">Auto: alerts go out in billed months and stop in a month with billing off (a batch break).</p>
  <label className="bc-reason">Reason<input maxLength={300} value={reason} onChange={e=>setReason(e.target.value)} placeholder="Needed when a fee is changed"/></label>
  <button type="button" className="portal-primary bm-save" disabled={busy} onClick={()=>void save()}>{busy?'Saving…':'Save this month'}</button>
  <button type="button" className="portal-text-button" onClick={()=>{const [y,mo]=period.split('-').map(Number);const last=new Date(Date.UTC(y,mo,0)).toISOString().slice(0,10);
   const today=new Date(Date.now()+6*3600000).toISOString().slice(0,10),first=period+'-01';
   openNoticeDraft({batchIds:[batchId],kind:m.billing?'notice':'batch_off',from:first<today&&today<=last?today:first,to:last});}}>Tell Students about this month →</button>
  {msg&&<p className="mgmt-notice" role="status">{msg}</p>}{error&&<p className="portal-alert" role="alert">{friendlyError(error)}</p>}
 </div>;
}
