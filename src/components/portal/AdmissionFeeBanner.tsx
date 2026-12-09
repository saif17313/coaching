'use client';
import {useEffect,useState} from 'react';
import {friendlyError,managementCommand,managementRead,taka} from '@/client/management-api';
import './student-overview.css';

type Status={admissionFeeMinor:string;missing:{studentId:string;name:string}[]};
/** Batch page: Students enrolled before the admission-fee rule have no admission fee on their bill. Add it here. */
export function AdmissionFeeBanner({batchId,onChanged}:{batchId:string;onChanged?:()=>void}){
 const [st,setSt]=useState<Status|null>(null),[busy,setBusy]=useState(false),[msg,setMsg]=useState(''),[open,setOpen]=useState(false),[v,setV]=useState(0);
 useEffect(()=>{let live=true;managementRead<Status>('admission-fee-status',{batchId}).then(s=>{if(live)setSt(s);}).catch(()=>{if(live)setSt(null);});return()=>{live=false;};},[batchId,v]);
 if(!st||!st.missing.length||Number(st.admissionFeeMinor)<=0)return msg?<p className="portal-success" role="status">{msg}</p>:null;
 async function add(studentId:string|null){const who=studentId?st!.missing.find(m=>m.studentId===studentId)?.name:`${st!.missing.length} Students`;
  if(!window.confirm(`Add the admission fee ${taka(st!.admissionFeeMinor)} to this month's bill for ${who}?`))return;
  setBusy(true);setMsg('');try{const r=await managementCommand<{count:number}>('admission-fee',{batchId,studentId},crypto.randomUUID());setMsg(`Admission fee added for ${r.count} Student${r.count===1?'':'s'}. Collect it from Collect fees.`);setV(x=>x+1);onChanged?.();}
  catch(e){setMsg(friendlyError((e as Error).message));}finally{setBusy(false);}}
 return <section className="af-banner" aria-label="Admission fee not charged">
  <div><strong>{st.missing.length} Student{st.missing.length>1?'s have':' has'} no admission fee yet</strong><span>Batch admission fee {taka(st.admissionFeeMinor)}. It is added to this month&apos;s bill and shown separately on the receipt.</span></div>
  <div className="af-banner-actions"><button type="button" className="portal-primary" disabled={busy} onClick={()=>void add(null)}>Add to all</button><button type="button" className="portal-secondary" onClick={()=>setOpen(o=>!o)} aria-expanded={open}>Choose</button></div>
  {open&&<ul>{st.missing.map(m=><li key={m.studentId}><span>{m.name}</span><button type="button" className="portal-secondary" disabled={busy} onClick={()=>void add(m.studentId)}>Add</button></li>)}</ul>}
  {msg&&<p role="status" className="studio-hint">{msg}</p>}
 </section>;
}
