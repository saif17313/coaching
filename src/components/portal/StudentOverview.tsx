'use client';
import {useEffect,useMemo,useState} from 'react';
import {clock,currentPeriod,friendlyError,managementRead,managementCommand} from '@/client/management-api';
import {minorToBDT} from '@/client/teacher-finance.mjs';
import {PortalIcon} from './PortalPrimitives';
import {teacherCommand} from '@/client/teacher-management.mjs';
import {StudentFeeGrid} from './StudentFeeGrid';
import {StudentBreaks,breakText} from './StudentBreaks';
import './student-overview.css';
import {StudentFace} from './ProfileAvatar';

type Counts={present:number;late:number;absent:number;excused:number};
type BatchRow=Counts&{batchId:string;enrollmentId?:string;studentNumber?:string|null;name:string;code:string;batchStatus:string;enrollmentStatus:string;requestedAt:string;decidedAt:string|null;outstandingMinor:string};
type Mark={date:string;startMinute:number;batch:string;subject:string;topic:string;status:'present'|'late'|'absent'|'excused';source:'manual'|'qr'};
type Result={examId:string;title:string;batch:string;subject:string;scheduledAt:string;maxMarks:number;marks:number|null;rank:number|null;published:boolean};
type Work={title:string;batch:string;submittedAt:string;dueAt:string;points:number|null;maxPoints:number;gradeStatus:string;gradesPublished:boolean};
type Overview={batches:BatchRow[];attendance:Mark[];results:Result[];assignments:Work[]};
type RosterRow=Counts&{studentId:string;fullName:string;admissionRoll:string|null;enrollmentStatus:string;requestedAt:string;outstandingMinor:string;onBreak?:boolean;breakUntil?:string|null};

/** Attendance rate = (present + late) ÷ (present + late + absent); excused and unmarked classes are left out. */
export function rate(c:Counts){const held=c.present+c.late+c.absent;return held?Math.round((c.present+c.late)/held*100):null;}
const due=(minor:string)=>{try{return BigInt(minor)>0n;}catch{return false;}};
const day=(iso:string)=>new Date(iso.length===10?iso+'T00:00:00+06:00':iso).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'Asia/Dhaka'});
const STATUS:Record<string,string>={present:'Present',late:'Late',absent:'Absent',excused:'Excused'};
const ENROLL:Record<string,string>={active:'Active',pending:'Pending',rejected:'Rejected',cancelled:'Cancelled',completed:'Completed',inactive:'Inactive'};

function RateBar({c}:{c:Counts}){const r=rate(c);const held=c.present+c.late+c.absent;
 return <div className="so-rate" aria-label={r===null?'No attendance marked yet':`Attendance ${r}%, ${c.present+c.late} of ${held} classes`}>
  <span className="so-rate-track"><span style={{width:(r??0)+'%'}} data-tone={r===null?'none':r>=80?'good':r>=60?'mid':'low'}/></span>
  <small>{r===null?'No classes marked':`${r}% · ${c.present+c.late}/${held}${c.late?` · ${c.late} late`:''}`}</small></div>;}

/** Staff view of one Student across batches: enrollment, attendance, results and assignments, from recorded data only. */
export function StudentOverview({studentId,onOpenBatch}:{studentId:string;onOpenBatch?:(batchId:string)=>void}){
 const [data,setData]=useState<Overview|null>(null),[error,setError]=useState(''),[tab,setTab]=useState<'attendance'|'results'|'assignments'|'fees'>('attendance'),[v,setV]=useState(0),[busy,setBusy]=useState(''),[note,setNote]=useState(''),[moving,setMoving]=useState('');
 useEffect(()=>{const c=new AbortController();managementRead<Overview>('student-overview',{studentId},'teacher',c.signal).then(d=>{if(!c.signal.aborted)setData(d);}).catch(e=>{if(!c.signal.aborted)setError(friendlyError((e as Error).message));});return()=>c.abort();},[studentId,v]);
 async function complete(b:BatchRow){if(!window.confirm(`Mark ${b.name} as completed for this Student? The Student leaves this batch (kept in history) and can then be transferred to the next one. The Student ID stays the same.`))return;
  setBusy(b.batchId);setNote('');try{await managementCommand('complete-enrollment',{studentId,batchId:b.batchId,note:''},crypto.randomUUID());setNote(`${b.name} marked completed.`);setV(x=>x+1);}catch(e){setNote(friendlyError((e as Error).message));}finally{setBusy('');}}
 // Supplementary panel: if the summary cannot load (e.g. before its database update), the rest of the profile still works.
 if(error)return <p className="studio-hint" role="status">Batch, attendance and result summary is not available right now.</p>;
 if(!data)return <div className="so so-loading" aria-busy="true"><span/><span/><span/></div>;
 const totals=data.batches.reduce((a,b)=>({present:a.present+b.present,late:a.late+b.late,absent:a.absent+b.absent,excused:a.excused+b.excused}),{present:0,late:0,absent:0,excused:0});
 const active=data.batches.filter(b=>b.enrollmentStatus==='active').length;
 const owed=data.batches.reduce((a,b)=>a+BigInt(b.outstandingMinor||'0'),0n);
 const published=data.results.filter(r=>r.published&&r.marks!==null);
 const avg=published.length?Math.round(published.reduce((a,r)=>a+Number(r.marks)/r.maxMarks*100,0)/published.length):null;
 const r=rate(totals);
 return <section className="so" aria-label="Student overview">
  <div className="so-kpis">
   <div><strong>{active}</strong><span>Active batch{active===1?'':'es'}</span></div>
   <div><strong>{r===null?'—':r+'%'}</strong><span>Attendance</span></div>
   <div><strong>{avg===null?'—':avg+'%'}</strong><span>Exam average</span></div>
   <div data-tone={owed>0n?'due':'clear'}><strong>{owed>0n?minorToBDT(owed.toString()):'Clear'}</strong><span>Fees due</span></div>
  </div>
  <h4 className="so-h">Batches</h4>
  {data.batches.length?<ul className="so-batches">{data.batches.map(b=><li key={b.batchId}>
   <div className="so-batch-top"><div><strong>{b.name}</strong><small>{b.code} · joined {day(b.decidedAt??b.requestedAt)}{b.studentNumber?` · ID ${b.studentNumber}`:''}</small></div>
    <span className="so-pill" data-tone={b.enrollmentStatus}>{ENROLL[b.enrollmentStatus]??b.enrollmentStatus}</span></div>
   <RateBar c={b}/>
   <div className="so-batch-foot">{due(b.outstandingMinor)?<span className="so-due">{minorToBDT(b.outstandingMinor)} due</span>:<span className="so-clear">No fees due</span>}
    <span className="so-actions">{b.enrollmentStatus==='active'&&<button type="button" className="portal-secondary so-btn" disabled={busy===b.batchId} onClick={()=>void complete(b)}>{busy===b.batchId?'Saving…':'✓ Mark batch completed'}</button>}
    {b.enrollmentStatus==='active'&&<button type="button" className="portal-secondary so-btn" disabled={Boolean(busy)} onClick={()=>setMoving(moving===b.batchId?'':b.batchId)}>⇄ Transfer</button>}
    {onOpenBatch&&<button type="button" className="portal-secondary so-btn" onClick={()=>onOpenBatch(b.batchId)}>Open batch →</button>}</span></div>
   {moving===b.batchId&&<TransferForm studentId={studentId} from={b} onDone={message=>{setMoving('');setNote(message);setV(x=>x+1);}} onCancel={()=>setMoving('')}/>}
  </li>)}</ul>:<p className="studio-hint">Not enrolled in any batch yet.</p>}
  {note&&<p className="studio-hint" role="status">{note}</p>}
  <div className="so-tabs" role="tablist" aria-label="Student records">{([['attendance','Attendance',data.attendance.length],['results','Results',data.results.length],['assignments','Assignments',data.assignments.length],['fees','Fees · ফি',null]] as const).map(([id,label,n])=>
   <button key={id} type="button" role="tab" aria-selected={tab===id} className={tab===id?'is-on':''} onClick={()=>setTab(id)}>{label}{n!==null&&<small>{n}</small>}</button>)}</div>
  <div role="tabpanel" aria-label={tab}>
   {tab==='attendance'&&(data.attendance.length?<ul className="so-list">{data.attendance.map((m,i)=><li key={i}>
     <span className="so-date"><b>{new Date(m.date+'T00:00:00+06:00').toLocaleDateString('en-GB',{day:'2-digit',timeZone:'Asia/Dhaka'})}</b><small>{new Date(m.date+'T00:00:00+06:00').toLocaleDateString('en-GB',{month:'short',timeZone:'Asia/Dhaka'})}</small></span>
     <span className="so-main"><strong>{m.batch}{m.subject?' · '+m.subject:''}</strong><small>{clock(m.startMinute)}{m.topic?' · '+m.topic:''}{m.source==='qr'?' · QR':''}</small></span>
     <span className="so-pill" data-tone={m.status}>{STATUS[m.status]}</span></li>)}</ul>:<p className="studio-hint">No attendance has been marked for this Student yet.</p>)}
   {tab==='results'&&<p className="so-hint"><a className="portal-text-button" href={`/portal/exam-studio/students/${studentId}`}>Self exam marks (practice) →</a></p>}
   {tab==='results'&&(data.results.length?<ul className="so-list">{data.results.map(x=>{const pct=x.marks===null?null:Math.round(Number(x.marks)/x.maxMarks*100);return <li key={x.examId}>
     <span className="so-score" data-tone={pct===null?'none':pct>=80?'good':pct>=50?'mid':'low'}>{pct===null?'—':pct+'%'}</span>
     <span className="so-main"><strong>{x.title}</strong><small>{x.batch} · {x.subject} · {day(x.scheduledAt)}</small></span>
     <span className="so-marks"><b>{x.marks===null?'—':Number(x.marks)}</b>/{x.maxMarks}{x.rank?<small>Rank {x.rank}</small>:null}{!x.published&&<small className="so-draft">Draft</small>}</span></li>;})}</ul>
    :<p className="studio-hint">No exam results recorded yet.</p>)}
   {tab==='assignments'&&(data.assignments.length?<ul className="so-list">{data.assignments.map((a,i)=><li key={i}>
     <span className="so-icon"><PortalIcon name="assignments" size={18}/></span>
     <span className="so-main"><strong>{a.title}</strong><small>{a.batch} · submitted {day(a.submittedAt)}{new Date(a.submittedAt)>new Date(a.dueAt)?' · late':''}</small></span>
     <span className="so-marks">{a.points===null?<small>{a.gradeStatus==='ungraded'?'Not graded':a.gradeStatus}</small>:<><b>{a.points}</b>/{a.maxPoints}</>}{a.points!==null&&!a.gradesPublished&&<small className="so-draft">Unpublished</small>}</span></li>)}</ul>
    :<p className="studio-hint">No assignment submissions yet.</p>)}
   {tab==='fees'&&<><StudentFeeGrid studentId={studentId}/>{data.batches.filter(b=>b.enrollmentStatus==='active').map(b=><StudentBreaks key={'sb'+b.batchId} batchId={b.batchId} studentId={studentId} batchName={b.name}/>)}</>}
  </div>
 </section>;
}

/** Students of one batch with attendance and money due; tap a row to open the full profile. */
/** `fallback`: names from the older batch read, shown (without attendance and dues) if the roster read is not available yet. */
export function BatchRoster({batchId,onOpen,fallback=[]}:{batchId:string;onOpen:(studentId:string,name:string)=>void;fallback?:{id:string;fullName:string;admissionRoll:string|null}[]}){
 const [rows,setRows]=useState<RosterRow[]|null>(null),[limited,setLimited]=useState(false),[error,setError]=useState(''),[q,setQ]=useState(''),[show,setShow]=useState<'active'|'pending'|'all'>('active');
 useEffect(()=>{const c=new AbortController();managementRead<{students:RosterRow[]}>('batch-roster',{batchId},'teacher',c.signal).then(d=>{if(!c.signal.aborted)setRows(d.students);}).catch(e=>{if(c.signal.aborted)return;if(fallback.length){setRows(fallback.map(f=>({studentId:f.id,fullName:f.fullName,admissionRoll:f.admissionRoll,enrollmentStatus:'active',requestedAt:'',present:0,late:0,absent:0,excused:0,outstandingMinor:'-1'})));setLimited(true);}else setError(friendlyError((e as Error).message));});return()=>c.abort();
  // fallback is read once when the read fails; it does not need to re-run the request.
  // eslint-disable-next-line react-hooks/exhaustive-deps
 },[batchId]);
 const counts=useMemo(()=>({active:(rows??[]).filter(r=>r.enrollmentStatus==='active').length,pending:(rows??[]).filter(r=>r.enrollmentStatus==='pending').length,all:(rows??[]).length}),[rows]);
 const term=q.trim().toLowerCase();
 const shown=(rows??[]).filter(r=>(show==='all'||r.enrollmentStatus===show)&&(!term||r.fullName.toLowerCase().includes(term)||(r.admissionRoll??'').includes(term)));
 return <section className="mgmt-panel so-roster" aria-label="Enrolled Students">
  <div className="so-roster-head"><h4>Students <small>{counts.active} active{counts.pending?` · ${counts.pending} pending`:''}</small></h4></div>
  {error?<div className="portal-alert" role="alert">{error}</div>:rows===null?<div className="so so-loading" aria-busy="true"><span/><span/></div>:<>
   {rows.length>6&&<label className="so-search"><span className="sr-only">Search Students in this batch</span><PortalIcon name="search" size={16}/><input type="search" value={q} onChange={e=>setQ(e.target.value)} placeholder="Name or Student ID"/></label>}
   <div className="so-chips" role="group" aria-label="Enrollment status">{(['active','pending','all'] as const).map(k=><button key={k} type="button" aria-pressed={show===k} onClick={()=>setShow(k)}>{k==='all'?'All':ENROLL[k]} <small>{counts[k]}</small></button>)}</div>
   {shown.length?<ul className="so-roster-list">{shown.map(r=>{const p=rate(r);return <li key={r.studentId}><button type="button" onClick={()=>onOpen(r.studentId,r.fullName)}>
    <StudentFace studentId={r.studentId} name={r.fullName} size={36}/>
    <span className="so-main"><strong>{r.fullName}</strong><small>{r.admissionRoll??'ID pending'}{r.enrollmentStatus!=='active'?' · '+(ENROLL[r.enrollmentStatus]??r.enrollmentStatus):''}{r.onBreak&&<span className="so-break" title={breakText(currentPeriod(),r.breakUntil??null)}>On break</span>}</small></span>
    {!limited&&<span className="so-roster-stats"><b data-tone={p===null?'none':p>=80?'good':p>=60?'mid':'low'}>{p===null?'—':p+'%'}</b>{due(r.outstandingMinor)?<small className="so-due">{minorToBDT(r.outstandingMinor)}</small>:<small>Clear</small>}</span>}
    <span className="so-chev" aria-hidden="true">›</span></button></li>;})}</ul>
   :<p className="studio-hint">{rows.length?'No Students match.':'No Students enrolled yet. Use New admission or Enrollments to add them.'}</p>}
  </>}
 </section>;
}

type OpenBatch={id:string;name:string;code:string;isArchived:boolean;admissionOpen:boolean;availableSeats:number|null};
/** Transfer: the current batch is ended first (kept in the Student's history), then the Student joins the new batch.
 * The Student ID never changes. The new batch's monthly fee starts from this month; no new admission fee is added. */
function TransferForm({studentId,from,onDone,onCancel}:{studentId:string;from:BatchRow;onDone:(message:string)=>void;onCancel:()=>void}){
 const [batches,setBatches]=useState<OpenBatch[]|null>(null),[to,setTo]=useState(''),[busy,setBusy]=useState(''),[error,setError]=useState('');
 useEffect(()=>{let live=true;managementRead<{batches:OpenBatch[]}>('batches',{limit:50,offset:0}).then(d=>{if(live)setBatches(d.batches.filter(x=>!x.isArchived&&x.id!==from.batchId));}).catch(()=>{if(live)setBatches([]);});return()=>{live=false;};},[from.batchId]);
 const target=batches?.find(x=>x.id===to);
 async function run(){
  if(!target||!window.confirm(`End ${from.name} for this Student and move them to ${target.name}? The Student ID stays the same.`))return;
  setError('');
  try{
   setBusy('Ending the current batch…');
   await managementCommand('complete-enrollment',{studentId,batchId:from.batchId,note:`Transferred to ${target.name}`.slice(0,300)},crypto.randomUUID());
   setBusy('Adding to the new batch…');
   try{await teacherCommand('requestEnrollment',{input:{studentId,batchId:target.id}});}catch(e){if(!/already exists/i.test((e as Error).message))throw e;}
   const month=new Date(Date.now()+6*3600000).toISOString().slice(0,7);
   try{await managementCommand('admission-charge',{studentId,batchId:target.id,period:month,includeAdmission:false});}catch{/* no fee rule or already billed */}
   const status=await managementRead<{batches:{enrollmentId:string;batchId:string;status:string}[]}>('admission-status',{studentId});
   const row=status.batches.find(x=>x.batchId===target.id);let msg=`Moved to ${target.name}.`;
   if(row&&row.status!=='active'){try{await teacherCommand('decideEnrollment',{id:row.enrollmentId,input:{decision:'approve'}});}catch(e){msg=`${from.name} ended. The move to ${target.name} waits for approval: ${friendlyError((e as Error).message)}`;}}
   onDone(msg);
  }catch(e){setError(friendlyError((e as Error).message));}finally{setBusy('');}
 }
 return <div className="so-transfer" role="group" aria-label={`Transfer from ${from.name}`}>
  <p className="studio-hint">Step 1 ends <b>{from.name}</b> (kept in history). Step 2 adds the Student to the new batch. The Student ID does not change.</p>
  <label className="so-transfer-field">New batch<select value={to} disabled={Boolean(busy)||!batches} onChange={e=>setTo(e.target.value)}><option value="">{batches?'Choose a batch':'Loading…'}</option>{batches?.map(x=><option key={x.id} value={x.id} disabled={!x.admissionOpen||(x.availableSeats!==null&&x.availableSeats<=0)}>{x.name} ({x.code}){!x.admissionOpen?' · admission closed':x.availableSeats!==null&&x.availableSeats<=0?' · full':''}</option>)}</select></label>
  {error&&<p className="portal-alert" role="alert">{error}</p>}
  <div className="so-transfer-actions"><button type="button" className="portal-secondary so-btn" disabled={Boolean(busy)} onClick={onCancel}>Cancel</button><button type="button" className="portal-primary so-btn" disabled={!target||Boolean(busy)} onClick={()=>void run()}>{busy||'End batch & transfer'}</button></div>
 </div>;
}
