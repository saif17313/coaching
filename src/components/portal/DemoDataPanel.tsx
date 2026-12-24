'use client';
import {useCallback,useEffect,useState} from 'react';
import {readApiJson} from '@/client/api-response.mjs';
import {friendlyError} from '@/client/management-api';

type Status={present:boolean;addedAt:string|null;students:number;batches:number;payments:number;exams:number;rows:number};
const ERRORS:Record<string,string>={
 DEMO_ALREADY_ADDED:'The demo data is already on the site.',
 DEMO_IN_USE:'Some real records now use the demo data (for example a payment taken on a demo Student), so nothing was removed.',
 MIGRATION_NOT_APPLIED:'The demo button needs the database update first. Ask the person who runs the database.',
 FORBIDDEN:'Only the admin account can do this.',
};
const message=(code:string)=>ERRORS[code]??friendlyError(code);
async function call(init?:RequestInit){
 const response=await fetch('/api/v1/teacher/demo-data',{cache:'no-store',credentials:'same-origin',...init});
 const body=await readApiJson(response,{rejectHttpErrors:false}) as {success?:boolean;data?:Status;error?:{code?:string}}|null;
 if(!response.ok||!body?.success||!body.data)throw new Error(message(body?.error?.code??`HTTP_${response.status}`));
 return body.data;
}
const when=(iso:string|null)=>iso&&!Number.isNaN(Date.parse(iso))?new Date(iso).toLocaleString('en-GB',{timeZone:'Asia/Dhaka',day:'numeric',month:'short',hour:'numeric',minute:'2-digit',hour12:true}):'';

/**
 * Admin only (Settings), owner 2026-12-24: one button fills the site with sample data to show it to people,
 * another takes exactly that data away. Real records are never touched.
 */
export function DemoDataPanel(){
 const [status,setStatus]=useState<Status|null>(null),[busy,setBusy]=useState<''|'add'|'remove'>(''),[error,setError]=useState(''),[done,setDone]=useState('');
 const load=useCallback(()=>call().then(setStatus).catch(e=>setError(e.message)),[]);
 useEffect(()=>{void load();},[load]);
 async function run(action:'add'|'remove'){
  const ask=action==='add'?'Add demo data? This adds 5 sample batches (Class 6 to 10), 40 Students, fees, payments, exams and results.':'Remove all demo data? Only the sample records go; real records stay.';
  if(!window.confirm(ask))return;
  setBusy(action);setError('');setDone('');
  try{const s=await call({method:'POST',headers:{'Content-Type':'application/json','x-musa-ui':'1'},body:JSON.stringify({action})});setStatus(s);setDone(action==='add'?'Demo data added. Open Students, Batches, Payments or Exams to see it.':'Demo data removed.');}
  catch(e){setError(e instanceof Error?e.message:'Something went wrong.');}
  finally{setBusy('');}
 }
 return <section className="portal-panel" aria-labelledby="demo-data-title">
  <h3 id="demo-data-title">Demo data · ডেমো ডেটা</h3>
  <p className="studio-hint">Fill the site with sample batches, Students, fees, payments, exams and results to show how it works, then remove them with one press. Only the sample records are removed; anything real stays.</p>
  {status?.present?<p role="status"><strong>On the site now:</strong> {status.batches} batches, {status.students} Students, {status.payments} payments, {status.exams} exams{status.addedAt?` · added ${when(status.addedAt)}`:''}</p>
   :status&&<p role="status">No demo data on the site.</p>}
  <div className="studio-actions">
   <button type="button" className="portal-primary" disabled={!!busy||!status||status.present} onClick={()=>void run('add')}>{busy==='add'?'Adding…':'Add demo data'}</button>
   <button type="button" className="portal-secondary mgmt-danger" disabled={!!busy||!status?.present} onClick={()=>void run('remove')}>{busy==='remove'?'Removing…':'Remove demo data'}</button>
  </div>
  {done&&<p className="studio-hint" role="status">{done}</p>}
  {error&&<p className="premium-error" role="alert">{error}</p>}
 </section>;
}
