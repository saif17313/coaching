'use client';
import {useEffect,useMemo,useState} from 'react';
import {clock,friendlyError,managementRead,periodLabel,taka} from '@/client/management-api';
import {readApiJson} from '@/client/api-response.mjs';
import {studentRead,type StudentItem} from '@/client/student-experience.mjs';
import {validateStudentWorkflow,type WorkflowCharge} from '@/client/student-workflow.mjs';
import {alertText} from '@/shared/alert-text.mjs';
import './dashboard-analytics.css';
import './class-sessions.css';
import './student-routine-hub.css';

/**
 * Student routine hub (owner request 2026-12-19): one page where a Student sees
 *  - every dated class, filtered by batch (or all batches) and by month;
 *  - the month's dues for each batch;
 *  - current alerts and the latest notifications;
 *  - where the study materials are (latest files per batch).
 * Read-only: it only uses reads the Student portal already has, so no permission changes.
 */
type Batch={id:string;name:string;code:string};
type Session={id:string;date:string;startMinute:number;endMinute:number;status:'scheduled'|'completed'|'cancelled';topic:string;location:string;subject:string;unit:string;unitStatus:string|null;batchId:string};
type Alert={kind:string}&Record<string,unknown>;
type View='upcoming'|'all';
const STATUS:Record<Session['status'],{label:string;tone:string}>={scheduled:{label:'Scheduled',tone:'info'},completed:{label:'Completed',tone:'active'},cancelled:{label:'Cancelled',tone:'rejected'}};
const DUE:Record<string,{label:string;bn:string;tone:string}>={unpaid:{label:'Not paid',bn:'বাকি',tone:'pending'},overdue:{label:'Overdue',bn:'সময় পার',tone:'rejected'},partially_paid:{label:'Partly paid',bn:'আংশিক',tone:'pending'},fully_paid:{label:'Paid',bn:'পরিশোধিত',tone:'active'}};
const dhakaToday=()=>new Date(Date.now()+6*3600000).toISOString().slice(0,10);
const monthRange=(month:string)=>{const [y,m]=month.split('-').map(Number);const last=new Date(Date.UTC(y,m,0)).getUTCDate();return {from:`${month}-01`,to:`${month}-${String(last).padStart(2,'0')}`};};
const dayLabel=(iso:string)=>new Date(iso+'T00:00:00Z').toLocaleDateString('en-GB',{weekday:'long',day:'numeric',month:'short',timeZone:'UTC'});
const shortTime=(v:unknown)=>typeof v==='string'&&!Number.isNaN(Date.parse(v))?new Date(v).toLocaleDateString('en-GB',{timeZone:'Asia/Dhaka',day:'numeric',month:'short'}):'';
const str=(v:unknown)=>typeof v==='string'?v:'';
const rows=(v:unknown):StudentItem[]=>Array.isArray(v)?v as StudentItem[]:v&&typeof v==='object'&&Array.isArray((v as {items?:unknown}).items)?(v as {items:StudentItem[]}).items:[];
const isLink=(value:string)=>/^https:\/\//i.test(value);
const sumMinor=(list:WorkflowCharge[])=>list.reduce((n,c)=>n+BigInt(c.outstandingMinor),0n);

export function StudentRoutineHub({initialBatch='',onNavigate}:{initialBatch?:string;onNavigate:(page:string)=>void}){
 const [batches,setBatches]=useState<Batch[]|null>(null),[batch,setBatch]=useState(initialBatch),[month,setMonth]=useState(()=>dhakaToday().slice(0,7));
 const [sessions,setSessions]=useState<Session[]|null>(null),[charges,setCharges]=useState<WorkflowCharge[]|null>(null);
 const [alerts,setAlerts]=useState<Alert[]>([]),[inbox,setInbox]=useState<StudentItem[]>([]),[unread,setUnread]=useState(0);
 const [materials,setMaterials]=useState<(StudentItem&{batchId:string})[]|null>(null),[error,setError]=useState(''),[view,setView]=useState<View>('upcoming');

 useEffect(()=>{let live=true;Promise.resolve().then(()=>studentRead('batches','',{limit:20})).then(v=>{if(live)setBatches(rows(v).filter(b=>b.is_archived!==true).map(b=>({id:b.id,name:str(b.name)||str(b.code)||'Batch',code:str(b.code)})));}).catch(e=>{if(live){setBatches([]);setError(friendlyError((e as Error).message));}});return()=>{live=false;};},[]);
 // The admission workflow carries every monthly charge with its batch and status (the same data as "My dues").
 useEffect(()=>{let live=true;fetch('/api/v1/student/admission-workflow',{cache:'no-store'}).then(r=>readApiJson(r).then(body=>({ok:r.ok,body}))).then(({ok,body})=>{if(!ok||!body?.success)throw Error(body?.error?.code??'DUES_UNAVAILABLE');const w=validateStudentWorkflow(body.data,body.data.id,'student');if(live)setCharges(w.charges);}).catch(()=>{if(live)setCharges([]);});return()=>{live=false;};},[]);
 useEffect(()=>{let live=true;
  managementRead<{alerts:Alert[]}>('my-alerts',{},'student').then(d=>{if(live)setAlerts(Array.isArray(d?.alerts)?d.alerts:[]);}).catch(()=>{});
  Promise.resolve().then(()=>studentRead('notifications','',{limit:5})).then(v=>{if(live)setInbox(rows(v));}).catch(()=>{});
  Promise.resolve().then(()=>studentRead('unread','',{})).then(v=>{const n=Number((v as {unreadCount?:unknown})?.unreadCount);if(live)setUnread(Number.isSafeInteger(n)&&n>0?n:0);}).catch(()=>{});
  return()=>{live=false;};},[]);

 const chosen=useMemo(()=>batches?batch?batches.filter(b=>b.id===batch):batches:[],[batches,batch]);
 const nameOf=useMemo(()=>new Map((batches??[]).map(b=>[b.id,b.name])),[batches]);
 useEffect(()=>{if(!batches)return;const controller=new AbortController();const range=monthRange(month);
  Promise.resolve().then(()=>{if(!controller.signal.aborted)setSessions(null);});
  Promise.all(chosen.map(b=>managementRead<{sessions:Omit<Session,'batchId'>[]}>('sessions',{batchId:b.id,...range},'student',controller.signal).then(d=>(d?.sessions??[]).map(s=>({...s,batchId:b.id}))).catch(()=>[] as Session[])))
   .then(all=>{if(!controller.signal.aborted)setSessions(all.flat().sort((a,b)=>a.date.localeCompare(b.date)||a.startMinute-b.startMinute));});
  return()=>controller.abort();},[batches,chosen,month]);
 useEffect(()=>{if(!batches)return;let live=true;
  Promise.all(chosen.map(b=>Promise.resolve().then(()=>studentRead('materials',b.id,{limit:5})).then(v=>rows(v).map(m=>({...m,batchId:b.id}))).catch(()=>[]))).then(all=>{if(live)setMaterials(all.flat().slice(0,8));});
  return()=>{live=false;};},[batches,chosen]);

 const groups=useMemo(()=>{const map=new Map<string,Session[]>();for(const s of sessions??[])map.set(s.date,[...(map.get(s.date)??[]),s]);return [...map];},[sessions]);
 const today=dhakaToday();
 const visibleGroups=view==='upcoming'&&month===today.slice(0,7)?groups.filter(([d])=>d>=today):groups;
 const monthDues=useMemo(()=>(charges??[]).filter(c=>c.billPeriod===month&&(!batch||c.batchId===batch)),[charges,month,batch]);
 const openDues=useMemo(()=>(charges??[]).filter(c=>c.status!=='fully_paid'&&BigInt(c.outstandingMinor)>0n&&(!batch||c.batchId===batch)),[charges,batch]);
 const counts={scheduled:(sessions??[]).filter(s=>s.status==='scheduled').length,completed:(sessions??[]).filter(s=>s.status==='completed').length,cancelled:(sessions??[]).filter(s=>s.status==='cancelled').length};
 const shift=(delta:number)=>{const [y,m]=month.split('-').map(Number);setMonth(new Date(Date.UTC(y,m-1+delta,1)).toISOString().slice(0,7));};

 return <section className="srh" aria-labelledby="srh-title">
  <header className="srh-head"><div><span className="portal-kicker">MY ROUTINE · আমার রুটিন</span><h3 id="srh-title">Classes, dues, alerts and materials</h3><p>Choose a batch and a month to see when each class is, what is still to pay, and where your notes are.</p></div></header>
  <div className="srh-filters" role="group" aria-label="Routine filters">
   <label><span>Batch · ব্যাচ</span><select value={batch} onChange={e=>setBatch(e.target.value)} aria-label="Batch"><option value="">All my batches</option>{(batches??[]).map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
   <div className="srh-month"><span>Month · মাস</span><div><button type="button" className="portal-secondary" aria-label="Previous month" onClick={()=>shift(-1)}>‹</button><input type="month" aria-label="Month" value={month} onChange={e=>e.target.value&&setMonth(e.target.value)}/><button type="button" className="portal-secondary" aria-label="Next month" onClick={()=>shift(1)}>›</button></div></div>
   {month!==today.slice(0,7)&&<button type="button" className="portal-secondary srh-now" onClick={()=>setMonth(today.slice(0,7))}>This month</button>}
  </div>
  {error&&<div className="portal-alert" role="alert">{error}</div>}

  <div className="srh-tiles">
   <button type="button" className="srh-tile" onClick={()=>document.getElementById('srh-classes')?.scrollIntoView({behavior:'smooth'})}><span>Classes in {periodLabel(month)}</span><strong>{sessions?sessions.length:'…'}</strong><small>{counts.scheduled} upcoming · {counts.completed} done{counts.cancelled?` · ${counts.cancelled} off`:''}</small></button>
   <button type="button" className={'srh-tile'+(openDues.length?' is-warn':' is-ok')} onClick={()=>onNavigate('dues')}><span>Dues · বকেয়া</span><strong>{charges?taka(sumMinor(openDues).toString()):'…'}</strong><small>{charges?openDues.length?`${openDues.length} month(s) not fully paid`:'Nothing due. All paid ✓':'Loading…'}</small></button>
   <button type="button" className={'srh-tile'+(alerts.length||unread?' is-warn':'')} onClick={()=>onNavigate('notifications')}><span>Alerts · নোটিফিকেশন</span><strong>{alerts.length+unread}</strong><small>{alerts.length} alert(s) · {unread} unread message(s)</small></button>
   <button type="button" className="srh-tile" onClick={()=>onNavigate('materials')}><span>Study materials</span><strong>{materials?materials.length:'…'}</strong><small>Latest notes · Open Resources ↗</small></button>
  </div>

  <section id="srh-classes" className="srh-block" aria-labelledby="srh-classes-title">
   <div className="srh-block-head"><h4 id="srh-classes-title">Class routine · {periodLabel(month)}{batch?` · ${nameOf.get(batch)??''}`:''}</h4>
    {month===today.slice(0,7)&&<div className="srh-switch" role="group" aria-label="Show"><button type="button" aria-pressed={view==='upcoming'} onClick={()=>setView('upcoming')}>From today</button><button type="button" aria-pressed={view==='all'} onClick={()=>setView('all')}>Whole month</button></div>}</div>
   {!sessions?<div className="portal-loading" role="status">Loading classes…</div>:!visibleGroups.length?<p className="dash-empty">{batches?.length?'No classes are scheduled for this month yet. Your teacher adds them from the weekly routine.':'You are not enrolled in a batch yet.'}</p>:
    <ol className="cls-days">{visibleGroups.map(([date,list])=><li key={date} className={date===today?'is-today':''}><h4><time dateTime={date}>{dayLabel(date)}</time>{date===today&&<span className="premium-badge" data-status="info">Today</span>}</h4>
     <ul>{list.map(s=><li key={s.id} className={'cls-item is-'+s.status}>
      <span className="cls-time">{clock(s.startMinute)}<small>{clock(s.endMinute)}</small></span>
      <div className="cls-body"><strong>{s.subject||'Class'}{s.topic&&<span> · {s.topic}</span>}</strong>
       <small>{!batch&&<b className="srh-batch">{nameOf.get(s.batchId)}</b>}{s.unit&&<>Syllabus: {s.unit}{s.unitStatus==='completed'?' ✓':''} · </>}{s.location?isLink(s.location)?<a href={s.location} target="_blank" rel="noopener noreferrer">Join online ↗</a>:s.location:'Location to be confirmed'}</small></div>
      <span className="premium-badge" data-status={STATUS[s.status].tone}>{STATUS[s.status].label}</span>
     </li>)}</ul></li>)}</ol>}
  </section>

  <div className="srh-pair">
   <section className="srh-block" aria-labelledby="srh-dues-title">
    <div className="srh-block-head"><h4 id="srh-dues-title">Fees for {periodLabel(month)}</h4><button type="button" className="portal-secondary" onClick={()=>onNavigate('dues')}>Pay / all dues ↗</button></div>
    {!charges?<div className="portal-loading" role="status">Loading fees…</div>:!monthDues.length?<p className="dash-empty">No fee for this month{batch?' in this batch':''}.</p>:
     <ul className="srh-list">{monthDues.map(c=>{const st=DUE[c.status]??DUE.unpaid;return <li key={c.id}><div><strong>{c.batchName}</strong><small>{c.label} · due {new Date(c.dueOn+'T00:00:00Z').toLocaleDateString('en-GB',{day:'numeric',month:'short',timeZone:'UTC'})}</small></div><div className="srh-amount"><b>{taka(c.outstandingMinor)}</b><small>of {taka(c.amountMinor)}</small></div><span className="premium-badge" data-status={st.tone}>{st.label} · <span lang="bn">{st.bn}</span></span></li>;})}</ul>}
    {charges&&openDues.some(c=>c.billPeriod!==month)&&<p className="srh-note">Other months still due: {[...new Set(openDues.filter(c=>c.billPeriod!==month).map(c=>periodLabel(c.billPeriod)))].join(', ')}</p>}
   </section>
   <section className="srh-block" aria-labelledby="srh-alerts-title">
    <div className="srh-block-head"><h4 id="srh-alerts-title">Alerts & notifications</h4><button type="button" className="portal-secondary" onClick={()=>onNavigate('notifications')}>Open inbox ↗</button></div>
    {!alerts.length&&!inbox.length?<p className="dash-empty">No alerts. You are all caught up ✓</p>:<ul className="srh-list">
     {alerts.map((a,i)=>{const t=alertText(a);return <li key={'a'+i} className={'is-'+t.tone}><div><strong>{t.title}</strong><small lang="bn">{t.bn}</small></div></li>;})}
     {inbox.map(n=><li key={n.id} className={n.readAt?'':'is-unread'}><div><strong>{str(n.title)}</strong><small>{str(n.body).slice(0,120)}</small></div><small className="srh-date">{shortTime(n.createdAt)}</small></li>)}
    </ul>}
   </section>
  </div>

  <section className="srh-block" aria-labelledby="srh-mat-title">
   <div className="srh-block-head"><h4 id="srh-mat-title">Study materials · কোথায় আছে</h4><button type="button" className="portal-secondary" onClick={()=>onNavigate('materials')}>All materials ↗</button></div>
   <p className="srh-note">All notes and PDFs are in <b>Learning → Materials</b> (phone: More → Materials). The newest ones are here:</p>
   {!materials?<div className="portal-loading" role="status">Loading materials…</div>:!materials.length?<p className="dash-empty">No study materials published yet.</p>:
    <ul className="srh-list">{materials.map(m=><li key={m.id}><div><strong>{str(m.title)}</strong><small>{!batch&&<b className="srh-batch">{nameOf.get(m.batchId)}</b>}{str(m.description)||'Study material'}</small></div><a className="portal-secondary" download href={`/api/v1/student/materials/${m.id}/file`}>Download</a></li>)}</ul>}
  </section>
 </section>;
}
