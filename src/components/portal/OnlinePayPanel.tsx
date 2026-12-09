'use client';
import {useEffect,useState} from 'react';
import {readApiJson} from '@/client/api-response.mjs';
import './student-alerts.css';

type Due={dueId:string;period:string;batch:string;label:string;dueOn:string;outstandingMinor:string;overdue:boolean};
type Data={enabled:boolean;dues:Due[];recent:{tranId:string;amountMinor:string;status:string;at:string}[]};
const taka=(m:string|number)=>'৳'+(Number(m)/100).toLocaleString('en-IN',{maximumFractionDigits:2});
const RESULT:Record<string,[string,string]>={paid:['Payment received ✓ — your due is updated.','is-ok'],review:['Payment received; the office will confirm it shortly.','is-warn'],pending:['Payment is being confirmed. Refresh in a minute.','is-warn'],cancelled:['Payment was cancelled. Nothing was charged.','is-warn'],failed:['Payment did not go through. You can try again or pay at the office.','is-bad']};

/** Student: pay a due online through SSLCommerz (bKash, Nagad, Rocket, cards). Cash is still paid at the office. */
export function OnlinePayPanel(){
 const [d,setD]=useState<Data|null>(null),[busy,setBusy]=useState(''),[err,setErr]=useState('');
 const [result]=useState(()=>typeof window==='undefined'?'':new URLSearchParams(window.location.search).get('payment')??'');
 useEffect(()=>{let live=true;fetch('/api/v1/student/pay/online',{cache:'no-store',credentials:'same-origin'}).then(r=>readApiJson(r)).then(b=>{if(live&&b?.success)setD(b.data);}).catch(()=>{});return()=>{live=false;};},[]);
 async function pay(due:Due){setBusy(due.dueId);setErr('');
  try{const r=await fetch('/api/v1/student/pay/online',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json','x-musa-ui':'1'},body:JSON.stringify({dueId:due.dueId,amountMinor:Number(due.outstandingMinor)})});
   const b=await readApiJson(r);if(!r.ok||!b?.success)throw Error(b?.error?.code==='TOO_MANY_ATTEMPTS'?'Too many attempts. Please wait 10 minutes.':'Online payment could not start. Try again or pay at the office.');
   window.location.assign(b.data.url);}catch(e){setErr((e as Error).message);setBusy('');}}
 if(!d)return null;
 return <section className="pay-panel" aria-label="Pay online">
  {result&&RESULT[result]&&<p className={'pay-result '+RESULT[result][1]} role="status">{RESULT[result][0]}</p>}
  {d.dues.length>0&&<><h3>Pay online · অনলাইনে পরিশোধ</h3>
   <ul>{d.dues.map(due=><li key={due.dueId} className={due.overdue?'is-overdue':''}><div><strong>{taka(due.outstandingMinor)}</strong><span>{due.label} · {due.batch}</span><small>{due.overdue?'Overdue since ':'Pay by '}{new Date(due.dueOn+'T00:00:00Z').toLocaleDateString('en-GB',{timeZone:'UTC',day:'numeric',month:'short'})}</small></div>
    {d.enabled?<button type="button" disabled={!!busy} onClick={()=>void pay(due)}>{busy===due.dueId?'Opening…':'Pay online'}</button>:<em>Pay at the office</em>}</li>)}</ul>
   {d.enabled?<p className="pay-note">Secure payment by SSLCommerz: bKash, Nagad, Rocket, cards and net banking. Your due updates automatically after payment.</p>:<p className="pay-note">Online payment is not switched on yet. Please pay at the office.</p>}</>}
  {err&&<p className="pay-result is-bad" role="alert">{err}</p>}
 </section>;
}
