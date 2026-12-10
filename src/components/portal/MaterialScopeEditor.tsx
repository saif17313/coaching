'use client';
import {useMemo,useState} from 'react';
import {friendlyError,managementCommand,managementRead} from '@/client/management-api';
import './student-overview.css';

type Scope={materials:{id:string;unitId:string|null;availableUntil:string|null;excluded:string[]}[];units:{id:string;title:string;subject:string;parentId:string|null}[];students:{id:string;name:string;studentNumber:string}[]};
const cache=new Map<string,Promise<Scope>>();
/** Drop the cached scope of a batch after its materials changed elsewhere. */
export function forgetScope(batchId:string){cache.delete(batchId);}
const local=(iso:string|null)=>iso?new Date(new Date(iso).getTime()-new Date(iso).getTimezoneOffset()*60000).toISOString().slice(0,16):'';

/** Chapter, "visible until" and excluded Students for one material (everyone else in the batch sees it). */
export function MaterialScopeEditor({batchId,contentId,onSaved}:{batchId:string;contentId:string;onSaved?:()=>void}){
 const [open,setOpen]=useState(false),[scope,setScope]=useState<Scope|null>(null),[unit,setUnit]=useState(''),[until,setUntil]=useState(''),[excluded,setExcluded]=useState<string[]>([]),[q,setQ]=useState(''),[busy,setBusy]=useState(false),[msg,setMsg]=useState('');
 async function load(){setOpen(true);if(scope)return;try{if(!cache.has(batchId))cache.set(batchId,managementRead<Scope>('material-scope',{batchId}));const s=await cache.get(batchId)!;setScope(s);
  const m=s.materials.find(x=>x.id===contentId);setUnit(m?.unitId??'');setUntil(local(m?.availableUntil??null));setExcluded(m?.excluded??[]);}catch(e){setMsg(friendlyError((e as Error).message));}}
 const shown=useMemo(()=>(scope?.students??[]).filter(s=>!q.trim()||(s.name+' '+s.studentNumber).toLowerCase().includes(q.trim().toLowerCase())),[scope,q]);
 async function save(){setBusy(true);setMsg('');try{await managementCommand('material-scope',{contentId,unitId:unit||null,availableUntil:until?new Date(until).toISOString():null,excluded},crypto.randomUUID());cache.delete(batchId);setMsg('Saved ✓');onSaved?.();}
  catch(e){setMsg(friendlyError((e as Error).message));}finally{setBusy(false);}}
 if(!open)return <button type="button" className="portal-secondary" onClick={()=>void load()}>Chapter &amp; who can see</button>;
 const total=scope?.students.length??0;
 return <fieldset className="ms-editor" disabled={busy}><legend>Chapter &amp; visibility</legend>
  {!scope&&!msg&&<p role="status">Loading…</p>}
  {scope&&<>
   <label>Chapter<select value={unit} onChange={e=>setUnit(e.target.value)}><option value="">No chapter (whole batch)</option>{scope.units.map(u=><option key={u.id} value={u.id}>{u.subject} · {u.parentId?'— ':''}{u.title}</option>)}</select></label>
   <label>Visible until (optional)<input type="datetime-local" value={until} onChange={e=>setUntil(e.target.value)}/></label>
   <div className="ms-students"><div className="ms-students-head"><b>Who can see</b><span>{total-excluded.length} of {total} Students</span></div>
    {total>6&&<input type="search" placeholder="Search name or ID" value={q} onChange={e=>setQ(e.target.value)} aria-label="Search Students"/>}
    <ul>{shown.map(s=>{const hidden=excluded.includes(s.id);return <li key={s.id}><label className={hidden?'is-hidden':''}><input type="checkbox" checked={!hidden} onChange={e=>setExcluded(l=>e.target.checked?l.filter(x=>x!==s.id):[...l,s.id])}/>{s.name}<small>{s.studentNumber}</small></label></li>;})}</ul>
    {total>0&&<div className="ms-quick"><button type="button" onClick={()=>setExcluded([])}>Everyone</button></div>}</div>
   <div className="studio-actions"><button type="button" className="portal-primary" onClick={()=>void save()}>Save visibility</button><button type="button" className="portal-secondary" onClick={()=>setOpen(false)}>Close</button></div></>}
  {msg&&<p role="status" className="studio-hint">{msg}</p>}
 </fieldset>;
}
