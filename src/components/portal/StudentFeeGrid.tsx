'use client';
import {useEffect,useState} from 'react';
import {friendlyError,managementCommand,managementRead,periodLabel,taka,toMinor} from '@/client/management-api';
import './student-overview.css';

type Setting={id:string;mode:'off'|'set'|'discount';valueKind:'amount'|'percent'|null;valueMinor:string|null;reason:string};
type Month={period:string;billingOn:boolean;beforeStart:boolean;afterEnd:boolean;current:boolean;monthlyBaseMinor:string|null;examBaseMinor:string;
 monthly:Setting|null;exam:Setting|null;expectedMonthlyMinor:string|null;expectedExamMinor:string;
 due:{dueId:string;amountMinor:string;examMinor:string;outstandingMinor:string;status:'clear'|'partial'|'unpaid'}|null};
type Batch={batchId:string;name:string;code:string;enrollmentStatus:string;startPeriod:string;endPeriod:string|null;months:Month[]};
type Grid={year:number;currentPeriod:string;batches:Batch[]};
type Kind='monthly'|'exam';type Mode='off'|'set'|'discount';

const short=(period:string)=>new Date(Date.UTC(Number(period.slice(0,4)),Number(period.slice(5))-1,1)).toLocaleString('en-US',{month:'short',timeZone:'UTC'});
const settingText=(s:Setting)=>s.mode==='off'?'Off':s.mode==='set'?`Set ${taka(s.valueMinor)}`:s.valueKind==='percent'?`−${s.valueMinor}%`:`−${taka(s.valueMinor)}`;
const STATUS={clear:'Paid',partial:'Part paid',unpaid:'Due'} as const;

/** Staff: one Student's monthly fee and exam fee per batch and month. Tap months, then switch a fee off, set it or give a discount. */
export function StudentFeeGrid({studentId}:{studentId:string}){
 const [year,setYear]=useState(()=>Number(new Date(Date.now()+6*3600000).toISOString().slice(0,4)));
 const [grid,setGrid]=useState<Grid|null>(null),[error,setError]=useState(''),[v,setV]=useState(0);
 useEffect(()=>{const c=new AbortController();
  managementRead<Grid>('student-fee-grid',{studentId,year},'teacher',c.signal).then(d=>{if(!c.signal.aborted){setGrid(d);setError('');}})
   .catch(e=>{if(!c.signal.aborted){setGrid(null);setError((e as Error).message);}});return()=>c.abort();},[studentId,year,v]);
 const head=<div className="sfg-year"><button type="button" className="portal-secondary so-btn" aria-label="Previous year" onClick={()=>setYear(y=>y-1)}>‹</button><strong>{year}</strong><button type="button" className="portal-secondary so-btn" aria-label="Next year" onClick={()=>setYear(y=>y+1)}>›</button></div>;
 if(error)return <div className="sfg">{head}<p className="studio-hint" role="status">{/migration not applied/i.test(error)?'Month-by-month fee settings are being set up. They will appear here after the database update.':error}</p></div>;
 if(!grid)return <div className="so so-loading" aria-busy="true"><span/><span/></div>;
 return <div className="sfg">{head}
  {grid.batches.length?grid.batches.map(b=><BatchFees key={b.batchId+year} studentId={studentId} batch={b} onChanged={()=>setV(x=>x+1)}/>):<p className="studio-hint">Not in any batch yet.</p>}
 </div>;
}

function BatchFees({studentId,batch,onChanged}:{studentId:string;batch:Batch;onChanged:()=>void}){
 const [picked,setPicked]=useState<string[]>([]),[kind,setKind]=useState<Kind>('monthly'),[mode,setMode]=useState<Mode>('off'),[unit,setUnit]=useState<'amount'|'percent'>('amount');
 const [value,setValue]=useState(''),[reason,setReason]=useState(''),[busy,setBusy]=useState(false),[msg,setMsg]=useState<{ok:boolean;text:string}|null>(null);
 const usable=(m:Month)=>m.billingOn&&!m.beforeStart&&!m.afterEnd;
 const toggle=(p:string)=>{setMsg(null);setPicked(x=>x.includes(p)?x.filter(y=>y!==p):[...x,p].sort());};
 const chosen=batch.months.filter(m=>picked.includes(m.period));
 const existing=chosen.flatMap(m=>[m.monthly&&{m,k:'monthly' as Kind,s:m.monthly},m.exam&&{m,k:'exam' as Kind,s:m.exam}].filter(Boolean) as {m:Month;k:Kind;s:Setting}[]);
 async function apply(){
  let minor:number|null=null;
  if(mode!=='off'){minor=unit==='percent'&&mode==='discount'?Number(value):toMinor(value);
   if(minor===null||!Number.isInteger(minor)||minor<0||(mode==='discount'&&minor<1)||(unit==='percent'&&mode==='discount'&&minor>100)){setMsg({ok:false,text:mode==='discount'&&unit==='percent'?'Enter a percent from 1 to 100.':'Enter the amount in taka.'});return;}}
  if(reason.trim().length<3){setMsg({ok:false,text:'Write a short reason.'});return;}
  const what=`${kind==='monthly'?'Monthly fee':'Exam fee'}: ${mode==='off'?'off':mode==='set'?'set to '+taka(minor!):unit==='percent'?minor+'% off':taka(minor!)+' off'}`;
  if(!window.confirm(`${what} for ${chosen.map(m=>short(m.period)).join(', ')} ${batch.months[0].period.slice(0,4)} (${batch.name})? Months already billed are lowered now.`))return;
  setBusy(true);setMsg(null);
  try{const r=await managementCommand<{saved:number;billedChanged:number;waivedMinor:string;alreadyPaidMinor:string}>('student-month-fee',{studentIds:[studentId],batchId:batch.batchId,periods:picked,feeKind:kind,mode,
    valueKind:mode==='off'?null:mode==='set'?'amount':unit,valueMinor:minor,reason:reason.trim()},crypto.randomUUID());
   const paid=BigInt(r.alreadyPaidMinor||'0');
   setMsg({ok:true,text:`Saved for ${r.saved} month(s).${r.billedChanged?` ${r.billedChanged} bill(s) lowered by ${taka(r.waivedMinor)}.`:''}${paid>0n?` ${taka(paid)} was already paid for these months; give it back as a credit or refund from Payments.`:''}`});
   setPicked([]);setValue('');setReason('');onChanged();}
  catch(e){setMsg({ok:false,text:friendlyError((e as Error).message)});}finally{setBusy(false);}
 }
 async function remove(s:Setting,m:Month){
  if(!window.confirm(`Remove this setting for ${periodLabel(m.period)}? The normal batch fee applies again.`))return;
  setBusy(true);setMsg(null);try{await managementCommand('student-month-fee-cancel',{id:s.id},crypto.randomUUID());setMsg({ok:true,text:'Setting removed.'});onChanged();}
  catch(e){setMsg({ok:false,text:friendlyError((e as Error).message)});}finally{setBusy(false);}
 }
 return <section className="sfg-batch" aria-label={`${batch.name} fees`}>
  <div className="sfg-bhead"><strong>{batch.name}</strong><small>{batch.code} · tap months to change</small></div>
  <div className="sfg-months" role="group" aria-label="Months">{batch.months.map(m=>{const on=usable(m),sel=picked.includes(m.period),set=Boolean(m.monthly||m.exam);
   return <button key={m.period} type="button" className="sfg-m" aria-pressed={sel} disabled={!on||busy} data-current={m.current||undefined} onClick={()=>toggle(m.period)}
    title={!m.billingOn?'Billing is off for this month':m.beforeStart?'Before the batch starts':m.afterEnd?'After the batch ends':undefined}>
    <span className="sfg-mn">{short(m.period)}{set&&<i className="sfg-dot" aria-label="changed"/>}</span>
    {on?<>
     <span className="sfg-line"><em>M</em>{m.monthly?<b>{settingText(m.monthly)}</b>:taka(m.expectedMonthlyMinor)}</span>
     {(m.examBaseMinor!=='0'||m.exam)&&<span className="sfg-line"><em>E</em>{m.exam?<b>{settingText(m.exam)}</b>:taka(m.expectedExamMinor)}</span>}
     {m.due&&<span className="sfg-st" data-tone={m.due.status}>{m.due.status==='clear'?STATUS.clear:m.due.status==='partial'?`${taka(m.due.outstandingMinor)} left`:`${taka(m.due.outstandingMinor)} due`}</span>}
    </>:<span className="sfg-off">{!m.billingOn?'Off':'—'}</span>}
   </button>;})}</div>
  {picked.length>0&&<fieldset className="fa-form sfg-edit" disabled={busy}>
   <legend>{chosen.map(m=>short(m.period)).join(', ')} · change fee</legend>
   <div className="fa-modes" role="radiogroup" aria-label="Which fee">{([['monthly','Monthly fee'],['exam','Exam fee']] as [Kind,string][]).map(([k,l])=><button key={k} type="button" role="radio" aria-checked={kind===k} className={kind===k?'is-on':''} onClick={()=>setKind(k)}>{l}</button>)}</div>
   <div className="fa-modes" role="radiogroup" aria-label="Change">{([['off','No fee'],['set','Set to ৳'],['discount','Discount']] as [Mode,string][]).map(([k,l])=><button key={k} type="button" role="radio" aria-checked={mode===k} className={mode===k?'is-on':''} onClick={()=>setMode(k)}>{l}</button>)}</div>
   {mode==='discount'&&<div className="fa-modes" role="radiogroup" aria-label="Discount in">{([['amount','৳ amount'],['percent','% percent']] as const).map(([k,l])=><button key={k} type="button" role="radio" aria-checked={unit===k} className={unit===k?'is-on':''} onClick={()=>setUnit(k)}>{l}</button>)}</div>}
   {mode!=='off'&&<label>{mode==='set'?`New ${kind==='monthly'?'monthly':'exam'} fee (৳)`:unit==='percent'?'Discount (%)':'Discount (৳)'}<input inputMode="decimal" value={value} onChange={e=>setValue(e.target.value)} placeholder={unit==='percent'&&mode==='discount'?'e.g. 50':'e.g. 500'}/></label>}
   <label>Reason<input value={reason} maxLength={300} onChange={e=>setReason(e.target.value)} placeholder="e.g. Scholarship, missed exam"/></label>
   {existing.length>0&&<ul className="sfg-existing">{existing.map(({m,k,s})=><li key={s.id}><span>{short(m.period)} · {k==='monthly'?'Monthly':'Exam'}: <b>{settingText(s)}</b> · {s.reason}</span>
    {!m.due&&<button type="button" className="portal-secondary so-btn" onClick={()=>void remove(s,m)}>Remove</button>}</li>)}</ul>}
   <div className="so-transfer-actions"><button type="button" className="portal-secondary so-btn" onClick={()=>{setPicked([]);setMsg(null);}}>Cancel</button><button type="button" className="portal-primary so-btn" onClick={()=>void apply()}>{busy?'Saving…':'Apply'}</button></div>
  </fieldset>}
  {msg&&<p className={msg.ok?'portal-success':'portal-alert'} role="status">{msg.text}</p>}
 </section>;
}
