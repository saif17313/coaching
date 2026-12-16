'use client';
import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {clock,friendlyError,managementCommand,managementRead} from '@/client/management-api';
import {cameraErrorText,scanFeedback,startScanner,studentTokenFrom,type ScannerError,type ScannerHandle} from '@/client/qr-scanner';
import {PortalScreen} from './PortalScreen';
import {ProfileAvatar} from './ProfileAvatar';
import './v4-workspace.css';

type Status='present'|'late'|'absent'|'excused';
type Counts=Record<Status,number>;
type Settings={enabled:boolean;qrEnabled:boolean;rosterEnabled:boolean;graceMinutes:number;soundOnScan:boolean;vibrateOnScan:boolean;autoRecordOnScan:boolean};
type SessionRow={id:string;batchId:string;batch:string;batchCode:string;subject:string;date:string;startMinute:number;endMinute:number;status:string;topic:string;location:string;finalized:boolean;finalizedAt:string|null;counts?:Counts;eligible?:number;window?:'current'|'upcoming'|'past';recorded?:Status|null};
type Day={date:string;settings:Settings;sessions:SessionRow[]};
type Row={studentId:string;name:string;studentNumber:string;photoMediaId:string|null;status:Status|null;source:string|null;checkedAt:string|null;revision:number;note:string;eligible:boolean;onLeave:boolean};
type Roster={session:SessionRow;settings:Settings;students:Row[];pausedCount?:number};
type ScanStudent={studentId:string;name:string;studentNumber:string;photoMediaId:string|null};
type ScanResult={outcome:'recorded'|'duplicate'|'finalized'|'not_eligible'|'outside_window'|'choose_session'|'no_session';status?:Status;reason?:string;student:ScanStudent;session?:SessionRow;sessions?:SessionRow[]};

export const STATUS_META:Record<Status,{short:string;bn:string;label:string}>={
 present:{short:'P',bn:'উপস্থিত',label:'Present'},late:{short:'L',bn:'দেরি',label:'Late'},absent:{short:'A',bn:'অনুপস্থিত',label:'Absent'},excused:{short:'E',bn:'ছুটি',label:'Excused'}};
const ORDER:Status[]=['present','late','absent','excused'];
export const dhakaToday=()=>new Date(Date.now()+6*3600000).toISOString().slice(0,10);
const dayLabel=(iso:string)=>new Date(iso+'T00:00:00Z').toLocaleDateString('en-GB',{weekday:'long',day:'numeric',month:'long',timeZone:'UTC'});
const shiftDay=(iso:string,d:number)=>new Date(Date.parse(iso+'T00:00:00Z')+d*86400000).toISOString().slice(0,10);
const photo=(r:{studentId:string;photoMediaId:string|null})=>r.photoMediaId?`/api/v1/teacher/students/${r.studentId}/photo`:null;
const sessionTitle=(s:SessionRow)=>`${s.batch}${s.subject?' · '+s.subject:''}`;
const timeRange=(s:SessionRow)=>`${clock(s.startMinute)}–${clock(s.endMinute)}`;
const OUTCOME:Record<string,string>={recorded:'Recorded',duplicate:'Already recorded — no change',finalized:'This class is finalized — use the roster to correct',not_eligible:'Not eligible for this class',outside_window:'Outside the check-in time for this class',no_session:'No class today for this Student',choose_session:'Choose the class'};
const REASON:Record<string,string>={NOT_ENROLLED_IN_BATCH:'The Student is not actively enrolled in this batch.',SESSION_CANCELLED:'This class was cancelled.'};

function useClock(){const [now,setNow]=useState(()=>new Date());useEffect(()=>{const t=window.setInterval(()=>setNow(new Date()),30000);return()=>window.clearInterval(t);},[]);
 return now.toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit',timeZone:'Asia/Dhaka'});}

/** Teacher → Attendance: classes of a day, one-tap roster and Student ID QR scanning on the same records. */
export function TeacherAttendance(){
 const [date,setDate]=useState(dhakaToday),[day,setDay]=useState<Day|null>(null),[error,setError]=useState(''),[version,setVersion]=useState(0);
 const [open,setOpen]=useState<{id:string;mode:'roster'|'scan'}|null>(null),[quick,setQuick]=useState(false);
 useEffect(()=>{const c=new AbortController();void Promise.resolve().then(()=>{if(!c.signal.aborted)setDay(null);});managementRead<Day>('attendance-day',{date},'teacher',c.signal).then(d=>{if(!c.signal.aborted){setDay(d);setError('');}}).catch(e=>{if(!c.signal.aborted)setError(friendlyError((e as Error).message));});return()=>c.abort();},[date,version]);
 const today=date===dhakaToday();
 const live=(day?.sessions??[]).filter(s=>s.status!=='cancelled');
 return <section className="v4" aria-labelledby="att-title">
  <header className="v4-head"><div><span className="portal-kicker">ATTENDANCE · উপস্থিতি</span><h3 id="att-title">{today?'Today’s classes':dayLabel(date)}</h3>
   <p>Pick a class, then mark the roster with one tap or scan Student ID cards. Both write the same attendance record.</p></div>
   <div className="v4-toolbar"><div className="v4-daypick" role="group" aria-label="Day"><button type="button" className="portal-secondary" aria-label="Previous day" onClick={()=>setDate(d=>shiftDay(d,-1))}>‹</button>
    <input type="date" aria-label="Date" value={date} max={dhakaToday()} onChange={e=>e.target.value&&setDate(e.target.value)}/><button type="button" className="portal-secondary" aria-label="Next day" disabled={today} onClick={()=>setDate(d=>shiftDay(d,1))}>›</button></div>
    {today&&day?.settings.qrEnabled!==false&&<button type="button" className="portal-primary v4-scan-cta" onClick={()=>setQuick(true)}><span aria-hidden="true">⌖</span> Quick scan</button>}</div>
  </header>
  {error&&<div className="portal-alert" role="alert">{error} <button type="button" className="portal-secondary" onClick={()=>setVersion(v=>v+1)}>Retry</button></div>}
  {day?.settings.enabled===false&&<div className="portal-alert" role="status">Attendance is turned off in Settings → Feature settings.</div>}
  {!day&&!error&&<div className="v4-skeleton" aria-busy="true" aria-label="Loading classes"><span/><span/><span/></div>}
  {day&&day.sessions.length===0&&<div className="portal-empty v4-empty"><span aria-hidden="true">◎</span><h3>No dated classes on this day</h3><p>Create the day’s classes from <strong>Routine → Dated classes</strong> (“Fill month from weekly routine” or “Add a class”). Attendance is always taken for a real dated class.</p></div>}
  {day&&day.sessions.length>0&&<ul className="v4-sessions">{day.sessions.map(s=>{const c=s.counts??{present:0,late:0,absent:0,excused:0};const marked=c.present+c.late+c.absent+c.excused,eligible=s.eligible??0;
   const cancelled=s.status==='cancelled';
   return <li key={s.id} className={'v4-session'+(cancelled?' is-cancelled':'')+(s.finalized?' is-final':'')}>
    <div className="v4-session-time"><strong>{clock(s.startMinute)}</strong><small>{clock(s.endMinute)}</small></div>
    <div className="v4-session-body"><strong>{sessionTitle(s)}</strong><small>{[s.topic,s.location].filter(Boolean).join(' · ')||s.batchCode}</small>
     {!cancelled&&<div className="v4-progress" role="img" aria-label={`${marked} of ${eligible} marked`}><span style={{width:`${eligible?Math.min(100,marked/eligible*100):0}%`}}/></div>}
     <small className="v4-counts">{cancelled?'Cancelled — not counted as absence':`${marked}/${eligible} marked · P ${c.present} · L ${c.late} · A ${c.absent} · E ${c.excused}${s.finalized?' · Finalized':''}`}</small></div>
    {!cancelled&&<div className="v4-session-actions"><button type="button" className="portal-primary" onClick={()=>setOpen({id:s.id,mode:'roster'})}>Roster</button>
     {today&&day.settings.qrEnabled!==false&&<button type="button" className="portal-secondary" onClick={()=>setOpen({id:s.id,mode:'scan'})}>Scan</button>}</div>}
   </li>;})}</ul>}
  {live.length>0&&<p className="studio-hint">Session completion (“Completed”) on the Routine page is separate from attendance and never marks anyone present.</p>}
  {open&&<SessionAttendance sessionId={open.id} initialMode={open.mode} onClose={()=>{setOpen(null);setVersion(v=>v+1);}}/>}
  {quick&&<PortalScreen trail={['Quick scan']} kicker="ATTENDANCE" title="Quick scan" subtitle="Scan a Student ID card. If the Student has more than one class now, you choose which one — nothing is marked automatically across batches." onBack={()=>{setQuick(false);setVersion(v=>v+1);}}>
   <ScanPanel sessionId={null} settings={day?.settings??null} onSession={()=>{}}/></PortalScreen>}
 </section>;
}

function SessionAttendance({sessionId,initialMode,onClose}:{sessionId:string;initialMode:'roster'|'scan';onClose:()=>void}){
 const [mode,setMode]=useState(initialMode),[roster,setRoster]=useState<Roster|null>(null),[error,setError]=useState(''),[version,setVersion]=useState(0);
 const time=useClock();
 useEffect(()=>{const c=new AbortController();managementRead<Roster>('attendance-roster',{sessionId},'teacher',c.signal).then(r=>{if(!c.signal.aborted){setRoster(r);setError('');}}).catch(e=>{if(!c.signal.aborted)setError(friendlyError((e as Error).message));});return()=>c.abort();},[sessionId,version]);
 const s=roster?.session;
 return <PortalScreen trail={[s?sessionTitle(s):'Class']} kicker="ATTENDANCE" title={s?sessionTitle(s):'Loading class…'} onBack={onClose}
  subtitle={s?<span className="v4-active-session"><span className="v4-live-dot" aria-hidden="true"/>{dayLabel(s.date)} · {timeRange(s)}{s.location?' · '+s.location:''} · now {time}{s.finalized?' · Finalized':''}</span>:undefined}>
  <div className="v4-segment" role="tablist" aria-label="Attendance method">
   {(['roster','scan'] as const).map(m=><button key={m} type="button" role="tab" aria-selected={mode===m} className={mode===m?'is-on':''} onClick={()=>setMode(m)}>{m==='roster'?'One-tap roster':'Scan Student ID'}</button>)}</div>
  {error&&<div className="portal-alert" role="alert">{error}</div>}
  {!roster&&!error&&<div className="v4-skeleton" aria-busy="true"><span/><span/><span/></div>}
  {roster&&!!roster.pausedCount&&<p className="studio-hint" role="note">{roster.pausedCount} Student{roster.pausedCount===1?' is':'s are'} on a break this month and not on this list.</p>}
  {roster&&mode==='roster'&&<RosterPanel roster={roster} onChanged={()=>setVersion(v=>v+1)}/>}
  {roster&&mode==='scan'&&<ScanPanel sessionId={sessionId} settings={roster.settings} session={roster.session} onSession={()=>setVersion(v=>v+1)}/>}
 </PortalScreen>;
}

function RosterPanel({roster,onChanged}:{roster:Roster;onChanged:()=>void}){
 const finalized=roster.session.finalized;
 const [pending,setPending]=useState<Record<string,Status>>({}),[query,setQuery]=useState(''),[busy,setBusy]=useState(false),[notice,setNotice]=useState(''),[error,setError]=useState('');
 const [reason,setReason]=useState(''),[confirm,setConfirm]=useState(false),[policy,setPolicy]=useState<'keep'|'absent'>('absent');
 const rows=roster.students;
 const effective=(r:Row)=>pending[r.studentId]??r.status;
 const counts=useMemo(()=>{const c={unmarked:0,present:0,late:0,absent:0,excused:0};for(const r of rows){const st=effective(r);if(st)c[st]++;else c.unmarked++;}return c;},[rows,pending]);// eslint-disable-line react-hooks/exhaustive-deps
 const shown=useMemo(()=>{const q=query.trim().toLowerCase();return rows.filter(r=>!q||r.name.toLowerCase().includes(q)||r.studentNumber.includes(q));},[rows,query]);
 const changes=Object.entries(pending).filter(([id,st])=>rows.find(r=>r.studentId===id)?.status!==st);
 const set=(id:string,st:Status)=>{setNotice('');setPending(p=>({...p,[id]:st}));};
 const allPresent=()=>{setPending(p=>{const n={...p};for(const r of rows)if(!effective(r)&&r.eligible)n[r.studentId]=r.onLeave?'excused':'present';return n;});};
 async function save(){
  if(!changes.length)return;if(finalized&&reason.trim().length<3){setError('This class is finalized. Add a short reason for the correction.');return;}
  setBusy(true);setError('');setNotice('');let applied=0,conflicts=0;
  try{
   for(let i=0;i<changes.length;i+=100){const chunk=changes.slice(i,i+100).map(([studentId,status])=>({studentId,status,expectedRevision:rows.find(r=>r.studentId===studentId)?.revision??0}));
    const r=await managementCommand<{applied:number;conflicts:unknown[]}>('attendance-mark',{sessionId:roster.session.id,marks:chunk,...(finalized?{reason:reason.trim()}:{})});applied+=r.applied;conflicts+=r.conflicts.length;}
   setPending({});setReason('');setNotice(`Saved ${applied} change(s).${conflicts?` ${conflicts} Student(s) were changed by someone else meanwhile — reloaded, please check them.`:''}`);onChanged();
  }catch(e){setError(friendlyError((e as Error).message));}finally{setBusy(false);}
 }
 async function finalize(){setBusy(true);setError('');try{if(changes.length)await save();const r=await managementCommand<{markedFromUnmarked:number}>('attendance-finalize',{sessionId:roster.session.id,unmarked:policy});setConfirm(false);setNotice(`Class finalized.${r.markedFromUnmarked?` ${r.markedFromUnmarked} unmarked Student(s) recorded as absent (or excused when on leave).`:''}`);onChanged();}
  catch(e){setError(friendlyError((e as Error).message));}finally{setBusy(false);}}
 return <div className="v4-roster">
  <div className="v4-chips" aria-label="Counts"><span className="v4-chip is-unmarked">Unmarked <b>{counts.unmarked}</b></span>{ORDER.map(st=><span key={st} className={'v4-chip is-'+st}>{STATUS_META[st].label} <b>{counts[st]}</b></span>)}</div>
  <div className="v4-roster-tools"><label className="v4-search"><span className="sr-only">Search Students</span><input type="search" inputMode="search" placeholder="Search name or Student ID" value={query} onChange={e=>setQuery(e.target.value)}/></label>
   {!finalized&&<button type="button" className="portal-secondary" onClick={allPresent} disabled={!counts.unmarked}>Mark all unmarked present</button>}</div>
  {rows.length===0&&<div className="portal-empty"><h3>No eligible Students</h3><p>Only Students actively enrolled in this batch on the class date appear here.</p></div>}
  <ul className="v4-rows">{shown.map(r=>{const st=effective(r);const changed=pending[r.studentId]!==undefined&&pending[r.studentId]!==r.status;
   return <li key={r.studentId} className={'v4-row'+(changed?' is-changed':'')+(st?' has-'+st:'')}>
    <ProfileAvatar src={photo(r)} name={r.name} size={40}/>
    <div className="v4-row-name"><strong>{r.name}</strong><small>{r.studentNumber||'—'}{r.onLeave&&<em className="v4-tag">On leave</em>}{r.source==='qr'&&r.status&&<em className="v4-tag">QR</em>}{!r.eligible&&<em className="v4-tag">Not currently enrolled</em>}</small></div>
    <div className="v4-pal" role="radiogroup" aria-label={`Attendance for ${r.name}`}>{ORDER.map(o=><button key={o} type="button" role="radio" aria-checked={st===o} aria-label={`${STATUS_META[o].label} (${STATUS_META[o].bn})`} title={STATUS_META[o].label}
     className={'v4-pal-btn is-'+o+(st===o?' is-on':'')} onClick={()=>set(r.studentId,o)}>{STATUS_META[o].short}</button>)}</div>
   </li>;})}</ul>
  {notice&&<div className="portal-success" role="status">{notice}</div>}
  {error&&<div className="portal-alert" role="alert">{error}</div>}
  <div className="v4-sticky-actions">
   {finalized&&changes.length>0&&<label className="v4-reason">Correction reason<input maxLength={300} value={reason} onChange={e=>setReason(e.target.value)} placeholder="e.g. Marked wrongly; Student was present"/></label>}
   <button type="button" className="portal-primary" disabled={busy||!changes.length} onClick={()=>void save()}>{busy?'Saving…':changes.length?`Save ${changes.length} change${changes.length>1?'s':''}`:'No changes'}</button>
   {!finalized&&<button type="button" className="portal-secondary" disabled={busy} onClick={()=>setConfirm(true)}>Finalize class</button>}
  </div>
  {confirm&&<div className="v4-sheet-backdrop" onClick={()=>!busy&&setConfirm(false)}><div className="v4-sheet" role="dialog" aria-modal="true" aria-labelledby="fin-title" onClick={e=>e.stopPropagation()}>
   <h4 id="fin-title">Finalize this class?</h4><p>{counts.unmarked} Student(s) are still unmarked. What should happen to them?</p>
   <label className="v4-radio"><input type="radio" name="unmarked" checked={policy==='absent'} onChange={()=>setPolicy('absent')}/> Mark them absent (Students with an approved leave become excused)</label>
   <label className="v4-radio"><input type="radio" name="unmarked" checked={policy==='keep'} onChange={()=>setPolicy('keep')}/> Keep them unmarked (not counted in attendance rate)</label>
   <p className="studio-hint">After finalizing, any change is recorded as a correction with a reason.</p>
   <div className="teacher-ops-modal-actions"><button type="button" className="portal-secondary" disabled={busy} onClick={()=>setConfirm(false)}>Cancel</button><button type="button" className="portal-primary" disabled={busy} onClick={()=>void finalize()}>{busy?'Finalizing…':'Finalize'}</button></div>
  </div></div>}
 </div>;
}

/** Continuous Student ID scanning. With sessionId=null (Quick scan) the staff member chooses the class once. */
function ScanPanel({sessionId,settings,session,onSession}:{sessionId:string|null;settings:Settings|null;session?:SessionRow;onSession:()=>void}){
 const video=useRef<HTMLVideoElement>(null),handle=useRef<ScannerHandle|null>(null),last=useRef<{token:string;at:number}>({token:'',at:0}),busyRef=useRef(false);
 const [active,setActive]=useState<SessionRow|null>(session??null),[running,setRunning]=useState(false),[camError,setCamError]=useState('');
 const [results,setResults]=useState<(ScanResult&{at:number;id:string})[]>([]),[choice,setChoice]=useState<{token:string;result:ScanResult}|null>(null),[manual,setManual]=useState(''),[error,setError]=useState('');
 const activeId=sessionId??active?.id??null;
 const feedback={sound:settings?.soundOnScan!==false,vibrate:settings?.vibrateOnScan!==false};
 const submit=useCallback(async(token:string,target:string|null)=>{
  busyRef.current=true;setError('');
  try{const r=await managementCommand<ScanResult>('attendance-scan',{token,...(target?{sessionId:target}:{})});
   if(r.outcome==='choose_session'||(r.outcome==='not_eligible'&&!sessionId&&(r.sessions?.length??0)>0)){setChoice({token,result:r});scanFeedback(true,feedback);}
   else{scanFeedback(r.outcome==='recorded',feedback);if(r.outcome==='recorded')onSession();}
   setResults(list=>[{...r,at:Date.now(),id:crypto.randomUUID()},...list].slice(0,8));
  }catch(e){scanFeedback(false,feedback);setError(friendlyError((e as Error).message));}
  finally{busyRef.current=false;}
 },[sessionId,onSession,feedback.sound,feedback.vibrate]);// eslint-disable-line react-hooks/exhaustive-deps
 const onValue=useCallback((value:string)=>{
  const token=studentTokenFrom(value);if(!token||busyRef.current||choice)return;
  const now=Date.now();if(last.current.token===token&&now-last.current.at<4000)return;last.current={token,at:now};
  void submit(token,activeId);
 },[submit,activeId,choice]);
 const handler=useRef(onValue);useEffect(()=>{handler.current=onValue;},[onValue]);
 const start=async()=>{if(!video.current)return;setCamError('');handle.current?.stop();
  handle.current=await startScanner(video.current,v=>handler.current(v),code=>{setCamError(cameraErrorText(code as ScannerError));setRunning(false);});setRunning(true);};
 const stop=()=>{handle.current?.stop();handle.current=null;setRunning(false);};
 useEffect(()=>()=>{handle.current?.stop();},[]);
 if(settings&&(!settings.enabled||!settings.qrEnabled))return <div className="portal-alert" role="status">QR attendance is turned off in Settings → Feature settings. Use the roster instead.</div>;
 return <div className="v4-scan">
  {!sessionId&&<div className="v4-active-bar">{active?<><span><span className="v4-live-dot" aria-hidden="true"/>Recording into <strong>{sessionTitle(active)}</strong> · {timeRange(active)}</span><button type="button" className="portal-secondary" onClick={()=>setActive(null)}>Change class</button></>
   :<span>No class selected — each scan shows the Student’s classes today and you choose.</span>}</div>}
  <div className={'v4-camera'+(running?' is-live':'')}><video ref={video} muted playsInline aria-label="Camera preview"/><div className="v4-camera-frame" aria-hidden="true"/>
   {!running&&<div className="v4-camera-idle"><p>Point the camera at the QR code on the Student ID card.</p><button type="button" className="portal-primary" onClick={()=>void start()}>Start camera</button></div>}</div>
  {running&&<button type="button" className="portal-secondary" onClick={stop}>Stop camera</button>}
  {camError&&<div className="portal-alert" role="alert">{camError}</div>}
  <form className="v4-manual" onSubmit={e=>{e.preventDefault();const t=studentTokenFrom(manual);if(!t){setError('Paste the full card link or code.');return;}setManual('');void submit(t,activeId);}}>
   <label>Camera not available? Paste the card link<input value={manual} onChange={e=>setManual(e.target.value)} placeholder="https://…/verify/student/…" autoComplete="off"/></label><button className="portal-secondary">Check</button></form>
  {error&&<div className="portal-alert" role="alert">{error}</div>}
  <ol className="v4-results" aria-live="polite" aria-label="Recent scans">{results.map(r=><li key={r.id} className={'v4-result is-'+r.outcome}>
   <ProfileAvatar src={photo(r.student)} name={r.student.name} size={44}/>
   <div><strong>{r.student.name}</strong><small>{r.student.studentNumber}{r.session?' · '+sessionTitle(r.session):''}</small>
    <span className="v4-result-text">{OUTCOME[r.outcome]}{r.status?` — ${STATUS_META[r.status].label} (${STATUS_META[r.status].bn})`:''}{r.reason&&REASON[r.reason]?` ${REASON[r.reason]}`:''}</span></div></li>)}</ol>
  {choice&&<div className="v4-sheet-backdrop"><div className="v4-sheet" role="dialog" aria-modal="true" aria-labelledby="choose-title">
   <h4 id="choose-title">{choice.result.student.name}: choose the class</h4>
   <p>{(choice.result.sessions??[]).length>1?'This Student has more than one class today. Attendance is recorded only in the class you choose.':'Confirm the class for this Student.'}</p>
   <ul className="v4-choices">{(choice.result.sessions??[]).map(s=><li key={s.id}><button type="button" disabled={s.window!=='current'||!!s.recorded} onClick={()=>{const token=choice.token;setChoice(null);if(!sessionId)setActive(s);void submit(token,s.id);}}>
    <strong>{sessionTitle(s)}</strong><small>{timeRange(s)}{s.location?' · '+s.location:''} · {s.recorded?`already ${STATUS_META[s.recorded].label.toLowerCase()}`:s.window==='current'?'now':s.window==='upcoming'?'later today':'ended'}</small></button></li>)}</ul>
   {(choice.result.sessions??[]).every(s=>s.window!=='current')&&<p className="studio-hint">None of these classes is within its check-in time. Use the class roster to record attendance with the right status.</p>}
   <div className="teacher-ops-modal-actions"><button type="button" className="portal-secondary" onClick={()=>setChoice(null)}>Skip this Student</button></div>
  </div></div>}
 </div>;
}
