'use client';
import {useEffect,useState} from 'react';
import {friendlyError,managementRead} from '@/client/management-api';
import {ProfileAvatar} from './ProfileAvatar';
import {BulkIdCards,StudentIdCardPanel} from './StudentIdCard';
import {STATUS_META} from './TeacherAttendance';
import {GuardianSharePanel} from './GuardianAlerts';
import {AccessCodePanel} from './AccessRecovery';
import {StudentAdmissionForm} from './StudentAdmissionForm';
import './v4-workspace.css';

type Dir={students:{id:string;fullName:string;admissionRoll:string;className:string;photoMediaId:string|null;lifecycleStatus:string}[]};
type Summary={excusedInDenominator:boolean;batches:{batchId:string;batch:string;present:number;late:number;absent:number;excused:number;rate:number|null}[];
 recent:{date:string;startMinute:number;batch:string;subject:string;status:'present'|'late'|'absent'|'excused';source:string}[]};

/** Teacher → ID cards: find a Student's card, open a scanned card, print cards in bulk. */
export function IdCardsWorkspace({batches}:{batches:{id:string;name:string}[]}){
 const [q,setQ]=useState(''),[list,setList]=useState<Dir['students']>([]),[selected,setSelected]=useState<string|null>(null),[error,setError]=useState('');
 // Opened from global search: the chosen Student's card and attendance.
 useEffect(()=>{const pick=(id:string)=>{if(/^[0-9a-f-]{36}$/i.test(id))setSelected(id);};let stored='';try{stored=sessionStorage.getItem('v4.openStudent')??'';sessionStorage.removeItem('v4.openStudent');}catch{}
  if(stored)void Promise.resolve().then(()=>pick(stored));const on=(e:Event)=>pick(String((e as CustomEvent).detail??''));window.addEventListener('educentre:open-student',on);return()=>window.removeEventListener('educentre:open-student',on);},[]);
 useEffect(()=>{const token=new URL(location.href).searchParams.get('scanToken');if(!token)return;
  managementRead<{studentId:string}>('resolve-token',{token}).then(r=>setSelected(r.studentId)).catch(e=>setError(friendlyError((e as Error).message)));},[]);
 useEffect(()=>{const c=new AbortController();const t=window.setTimeout(()=>{managementRead<Dir>('students',{q:q.trim(),limit:20,offset:0},'teacher',c.signal).then(d=>{if(!c.signal.aborted)setList(d.students);}).catch(e=>{if(!c.signal.aborted)setError(friendlyError((e as Error).message));});},250);
  return()=>{c.abort();window.clearTimeout(t);};},[q]);
 return <div className="v4">
  <header className="v4-head"><div><span className="portal-kicker">STUDENT ID CARDS · আইডি কার্ড</span><h3>Student ID cards & QR</h3>
   <p>Every Student has one permanent QR (reissued only if a card is lost). The same card works for every batch they join.</p></div></header>
  <BulkIdCards batches={batches}/>
  {error&&<div className="portal-alert" role="alert">{error}</div>}
  {selected?<><button type="button" className="portal-secondary" onClick={()=>setSelected(null)}>← All Students</button><StudentIdCardPanel studentId={selected} role="teacher"/><StudentAttendanceSummary studentId={selected}/><GuardianSharePanel studentId={selected} studentName={list.find(s=>s.id===selected)?.fullName??'Student'}/><AccessCodePanel studentId={selected} studentName={list.find(s=>s.id===selected)?.fullName??'Student'}/><StudentAdmissionForm key={selected} studentId={selected}/></>
   :<><label className="v4-search"><span className="sr-only">Search Students</span><input type="search" placeholder="Search name, Student ID or phone" value={q} onChange={e=>setQ(e.target.value)}/></label>
    <ul className="v4-rows">{list.map(s=><li key={s.id}><button type="button" className="v4-row v4-row-button" onClick={()=>setSelected(s.id)}>
     <ProfileAvatar src={s.photoMediaId?`/api/v1/teacher/students/${s.id}/photo`:null} name={s.fullName} size={40}/>
     <span className="v4-row-name"><strong>{s.fullName||'Unnamed Student'}</strong><small>{s.admissionRoll} · {s.className||'Class not set'}{s.lifecycleStatus!=='active'&&<em className="v4-tag">{s.lifecycleStatus}</em>}</small></span></button></li>)}</ul></>}
 </div>;
}

/** Attendance summary for a Student (Teacher view) or the signed-in Student. */
export function StudentAttendanceSummary({studentId}:{studentId?:string}){
 const role=studentId?'teacher':'student';
 const [data,setData]=useState<Summary|null>(null),[error,setError]=useState('');
 useEffect(()=>{const c=new AbortController();managementRead<Summary>('attendance-summary',studentId?{studentId}:{},role,c.signal).then(d=>{if(!c.signal.aborted)setData(d);}).catch(e=>{if(!c.signal.aborted)setError(friendlyError((e as Error).message));});return()=>c.abort();},[studentId,role]);
 if(error)return <div className="portal-alert" role="alert">{error}</div>;
 if(!data)return <div className="v4-skeleton" aria-busy="true"><span/></div>;
 return <section className="v4" aria-labelledby="att-sum">
  <header className="v4-head"><div><span className="portal-kicker">ATTENDANCE · উপস্থিতি</span><h3 id="att-sum">{role==='student'?'My attendance':'Attendance'}</h3>
   <p>Rate = (present + late) ÷ (present + late + absent{data.excusedInDenominator?' + excused':''}). Unmarked and cancelled classes are not counted.</p></div></header>
  {data.batches.length===0?<div className="portal-empty"><p>No batches yet.</p></div>:<ul className="v4-sessions">{data.batches.map(b=><li key={b.batchId} className="v4-session">
   <div className="v4-session-time"><strong>{b.rate===null?'—':`${b.rate}%`}</strong><small>rate</small></div>
   <div className="v4-session-body"><strong>{b.batch}</strong><div className="v4-progress" role="img" aria-label={b.rate===null?'No finalized attendance yet':`${b.rate} percent`}><span style={{width:`${b.rate??0}%`}}/></div>
    <small className="v4-counts">Present {b.present} · Late {b.late} · Absent {b.absent} · Excused {b.excused}</small></div></li>)}</ul>}
  {data.recent.length>0&&<details className="studio-expansion"><summary>Recent classes</summary><ul className="v4-rows">{data.recent.map((r,i)=><li key={i} className={'v4-row has-'+r.status}>
   <span className="v4-session-time"><strong>{r.date.slice(5)}</strong></span><span className="v4-row-name"><strong>{r.batch}{r.subject?' · '+r.subject:''}</strong><small>{STATUS_META[r.status].label} · {STATUS_META[r.status].bn}{r.source==='qr'?' · QR':''}</small></span></li>)}</ul></details>}
 </section>;
}
