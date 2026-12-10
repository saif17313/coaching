'use client';
import {useEffect,useState} from 'react';
import {friendlyError,managementCommand,managementRead} from '@/client/management-api';
import './student-overview.css';

type Status={prefix:number|null;nextRoll:number;withBatchId:number;withoutBatchId:number};
/** Batch page: the batch's Student ID prefix (IDs = prefix + roll, 4 digits) and giving IDs to Students enrolled earlier. */
export function BatchIdPanel({batchId,onChanged}:{batchId:string;onChanged?:()=>void}){
 const [st,setSt]=useState<Status|null>(null),[prefix,setPrefix]=useState(''),[busy,setBusy]=useState(false),[msg,setMsg]=useState(''),[v,setV]=useState(0);
 useEffect(()=>{let live=true;managementRead<Status>('batch-id-status',{batchId}).then(s=>{if(!live)return;setSt(s);setPrefix(s.prefix?String(s.prefix):'');}).catch(()=>{if(live)setSt(null);});return()=>{live=false;};},[batchId,v]);
 if(!st)return null;
 const width=st.prefix?4-String(st.prefix).length:3,example=st.prefix?`${st.prefix}${'1'.padStart(width,'0')}`:'1001';
 async function savePrefix(){const n=Number(prefix);if(!Number.isInteger(n)||n<1||n>99){setMsg('Prefix must be a number from 1 to 99.');return;}
  setBusy(true);setMsg('');try{await managementCommand('batch-id-prefix',{batchId,prefix:n},crypto.randomUUID());setMsg('Prefix saved.');setV(x=>x+1);}catch(e){setMsg(friendlyError((e as Error).message));}finally{setBusy(false);}}
 async function giveIds(){if(!window.confirm(`Give batch Student IDs to ${st!.withoutBatchId} Student(s)? Their old IDs stop working for sign-in; tell them the new ID.`))return;
  setBusy(true);setMsg('');try{const r=await managementCommand<{students:{name:string;studentNumber:string}[]}>('batch-ids',{batchId},crypto.randomUUID());setMsg(`New IDs: ${r.students.map(s=>`${s.name} ${s.studentNumber}`).join(', ')}`);setV(x=>x+1);onChanged?.();}catch(e){setMsg(friendlyError((e as Error).message));}finally{setBusy(false);}}
 return <section className="mgmt-panel bid" aria-labelledby="bid-h">
  <div className="bid-head"><h3 id="bid-h">Student IDs · আইডি</h3><span className="bid-chip">{st.prefix?`Prefix ${st.prefix} · e.g. ${example}`:'Prefix set on first admission'}</span></div>
  <p className="studio-hint">IDs are 4 digits: this batch&apos;s number + the Student&apos;s roll (e.g. {example}). A Student moving to another batch gets that batch&apos;s ID.</p>
  {st.withBatchId===0&&<div className="bid-row"><label>Batch number (prefix)<input inputMode="numeric" maxLength={2} value={prefix} onChange={e=>setPrefix(e.target.value.replace(/\D/g,''))} placeholder="1–99"/></label><button type="button" className="portal-secondary" disabled={busy||!prefix} onClick={()=>void savePrefix()}>Save prefix</button></div>}
  {st.withoutBatchId>0&&<button type="button" className="portal-primary" disabled={busy} onClick={()=>void giveIds()}>Give batch IDs to {st.withoutBatchId} current Student{st.withoutBatchId>1?'s':''}</button>}
  {msg&&<p className="studio-hint" role="status">{msg}</p>}
 </section>;
}
