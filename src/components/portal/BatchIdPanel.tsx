'use client';
import {useEffect,useState} from 'react';
import {friendlyError,managementCommand,managementRead} from '@/client/management-api';
import './student-overview.css';

type Status={prefix:number;nextRoll:number|null;sscYear?:number|null;nextId?:string|null;withBatchId:number;withoutBatchId:number};
/** Batch page: a Student's ID is the SSC exam year of the batch + a 3-digit serial (owner 2026-12-24), given at the
 * first batch and never changed by a later batch. A batch with no class or SSC year falls back to the Settings prefix.
 * Students who still have a 10-digit number get their ID with one tap. */
export function BatchIdPanel({batchId,onChanged}:{batchId:string;onChanged?:()=>void}){
 const [st,setSt]=useState<Status|null>(null),[busy,setBusy]=useState(false),[msg,setMsg]=useState(''),[v,setV]=useState(0);
 useEffect(()=>{let live=true;managementRead<Status>('batch-id-status',{batchId}).then(s=>{if(live)setSt(s);}).catch(()=>{if(live)setSt(null);});return()=>{live=false;};},[batchId,v]);
 if(!st)return null;
 const ssc=st.sscYear??null;
 const next=ssc?(st.nextId??'SSC year full'):st.nextRoll?`${st.prefix}${String(st.nextRoll).padStart(3,'0')}`:'prefix full';
 async function giveIds(){if(!window.confirm(`Give short Student IDs to ${st!.withoutBatchId} Student(s) who still have a 10-digit number? Their old number stops working for sign-in; tell them the new ID.`))return;
  setBusy(true);setMsg('');try{const r=await managementCommand<{students:{name:string;studentNumber:string}[]}>('batch-ids',{batchId},crypto.randomUUID());setMsg(`New IDs: ${r.students.map(s=>`${s.name} ${s.studentNumber}`).join(', ')}`);setV(x=>x+1);onChanged?.();}catch(e){setMsg(friendlyError((e as Error).message));}finally{setBusy(false);}}
 return <section className="mgmt-panel bid" aria-labelledby="bid-h">
  <div className="bid-head"><h3 id="bid-h">Student IDs · আইডি</h3><span className="bid-chip">Next ID {next}</span></div>
  {ssc?<p className="studio-hint">SSC <b>{ssc}</b>: new Students of this batch get <b>{String(ssc%100).padStart(2,'0')}</b> + a 3-digit serial. The ID stays the same when they move up to the next class.</p>
  :<p className="studio-hint">This batch has no Class 6–10 or SSC year, so new Students get prefix <b>{st.prefix}</b> + a 3-digit serial. Set the batch&rsquo;s class to use SSC-year IDs.</p>}
  {st.withoutBatchId>0&&<button type="button" className="portal-primary" disabled={busy} onClick={()=>void giveIds()}>Give short IDs to {st.withoutBatchId} Student{st.withoutBatchId>1?'s':''} with old 10-digit numbers</button>}
  {msg&&<p className="studio-hint" role="status">{msg}</p>}
 </section>;
}
