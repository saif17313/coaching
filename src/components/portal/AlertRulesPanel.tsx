'use client';
import {useEffect,useState} from 'react';
import {friendlyError,managementCommand,managementRead} from '@/client/management-api';
import './student-overview.css';

type Settings=Partial<{enabled:boolean;absenceStreak:number;missedExamStreak:number;lowResultStreak:number;lowResultPercent:number;lowAttendancePercent:number;feeOverdue:boolean;smsGuardian:boolean;smsStudent:boolean}>;
type Override={id:string;scope:'batch'|'student';targetId:string;name:string;settings:Settings};
type Data={defaults:Required<Settings>;overrides:Override[]};
const NUM:[keyof Settings,string,number,number,string][]=[['absenceStreak','Absent classes in a row',1,30,'classes'],['missedExamStreak','Missed exams in a row',1,10,'exams'],['lowResultStreak','Low results in a row',1,10,'exams'],['lowResultPercent','Low result means below',1,99,'%'],['lowAttendancePercent','Attendance rate below',1,99,'%']];
const BOOL:[keyof Settings,string][]=[['enabled','Alerts on'],['feeOverdue','Fee overdue alert'],['smsGuardian','SMS to guardian'],['smsStudent','SMS to Student']];

/** Alerts page: rules for one batch or one Student, on top of Settings → Alerts. Empty = use the default. */
export function AlertRulesPanel({batches}:{batches:{id:string;name:string}[]}){
 const [data,setData]=useState<Data|null>(null),[students,setStudents]=useState<{studentId:string;name:string;studentNumber:string}[]>([]),[v,setV]=useState(0);
 const [scope,setScope]=useState<'batch'|'student'>('batch'),[target,setTarget]=useState(''),[form,setForm]=useState<Settings>({}),[busy,setBusy]=useState(false),[msg,setMsg]=useState('');
 useEffect(()=>{let live=true;managementRead<Data>('alert-rules').then(d=>{if(live)setData(d);}).catch(()=>{if(live)setData(null);});return()=>{live=false;};},[v]);
 useEffect(()=>{let live=true;managementRead<{cards:{studentId:string;name:string;studentNumber:string}[]}>('id-cards',{limit:200,offset:0}).then(d=>{if(live)setStudents(d.cards??[]);}).catch(()=>{});return()=>{live=false;};},[]);
 if(!data)return null;
 const existing=(t:string)=>data.overrides.find(o=>o.targetId===t)?.settings??{};
 function pick(t:string){setTarget(t);setForm(existing(t));setMsg('');}
 async function save(settings:Settings){if(!target)return;setBusy(true);setMsg('');
  try{await managementCommand('alert-rules',{scope,targetId:target,settings},crypto.randomUUID());setMsg(Object.keys(settings).length?'Rule saved.':'Back to the default rule.');setV(x=>x+1);}catch(e){setMsg(friendlyError((e as Error).message));}finally{setBusy(false);}}
 const set=(k:keyof Settings,val:number|boolean|undefined)=>setForm(f=>{const n={...f};if(val===undefined||Number.isNaN(val))delete n[k];else (n as Record<string,unknown>)[k]=val;return n;});
 return <section className="portal-panel ar" aria-labelledby="ar-h">
  <h3 id="ar-h">Alert rules · অ্যালার্টের নিয়ম</h3>
  <p className="studio-hint">Default rule comes from Settings → Alerts. Here you can change it for one batch or one Student (a Student&apos;s rule wins over the batch rule). Leave a box empty to use the default.</p>
  {data.overrides.length>0&&<ul className="ar-list">{data.overrides.map(o=><li key={o.id}><button type="button" className="portal-secondary" onClick={()=>{setScope(o.scope);pick(o.targetId);}}><b>{o.scope==='batch'?'Batch':'Student'}: {o.name}</b><small>{o.settings.enabled===false?'Alerts off':Object.entries(o.settings).map(([k,val])=>`${k}: ${String(val)}`).join(' · ')}</small></button></li>)}</ul>}
  <div className="fa-modes" role="radiogroup" aria-label="Rule for"><button type="button" role="radio" aria-checked={scope==='batch'} className={scope==='batch'?'is-on':''} onClick={()=>{setScope('batch');pick('');}}>A batch</button><button type="button" role="radio" aria-checked={scope==='student'} className={scope==='student'?'is-on':''} onClick={()=>{setScope('student');pick('');}}>A Student</button></div>
  <label className="ar-target">{scope==='batch'?'Batch':'Student'}<select value={target} onChange={e=>pick(e.target.value)}><option value="">Choose…</option>
   {scope==='batch'?batches.map(b=><option key={b.id} value={b.id}>{b.name}</option>):students.map(s=><option key={s.studentId} value={s.studentId}>{s.name} · {s.studentNumber}</option>)}</select></label>
  {target&&<fieldset className="ar-form" disabled={busy}>
   <div className="ar-grid">{NUM.map(([k,l,min,max,unit])=><label key={k}>{l}<span><input type="number" min={min} max={max} value={form[k]===undefined?'':String(form[k])} placeholder={`Default ${String(data.defaults[k])}`} onChange={e=>set(k,e.target.value===''?undefined:Number(e.target.value))}/><em>{unit}</em></span></label>)}</div>
   <div className="ar-bools">{BOOL.map(([k,l])=>{const val=form[k]===undefined?undefined:Boolean(form[k]);const def=k==='enabled'?true:Boolean(data.defaults[k]);
    return <div key={k} className="ar-bool"><span>{l}</span><div className="fa-modes">{([['default',`Default (${def?'on':'off'})`],['on','On'],['off','Off']] as const).map(([m,lab])=><button key={m} type="button" className={(m==='default'&&val===undefined)||(m==='on'&&val===true)||(m==='off'&&val===false)?'is-on':''} onClick={()=>set(k,m==='default'?undefined:m==='on')}>{lab}</button>)}</div></div>;})}</div>
   <div className="studio-actions"><button type="button" className="portal-primary" onClick={()=>void save(form)}>Save rule</button><button type="button" className="portal-secondary" onClick={()=>{setForm({});void save({});}}>Use default rule</button></div>
  </fieldset>}
  {msg&&<p className="studio-hint" role="status">{msg}</p>}
 </section>;
}
