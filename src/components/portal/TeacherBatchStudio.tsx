'use client';
import {TimeSlotSelect} from './TimeSlotSelect';
import {hourAfter} from '@/client/time-slots.mjs';
import {BatchIdPanel} from './BatchIdPanel';
import {BillingCalendar} from './BillingCalendar';
import {ScheduleChange} from './ScheduleChange';
import {StudentBreaks} from './StudentBreaks';
import {MonthPicker} from './MonthPicker';
import {FeeAdjustPanel} from './FeeAdjustPanel';
import {AdmissionFeeBanner} from './AdmissionFeeBanner';
import {PortalScreen} from './PortalScreen';
import {ClassField} from './ClassField';
import {classOptions,compareClasses,extendTerm,normalizeClassName,termEnd,termLabel,termMonths,termState} from '@/client/batch-classes.mjs';
import Image from 'next/image';
import {useEffect,useState,type FormEvent} from 'react';
import {PortalEmpty,PortalIcon,PortalMetric} from './PortalPrimitives';
import {BatchRoster} from './StudentOverview';
import {StudentAdmissionProfile} from './StudentAdmissionProfile';
import {batchSubjectChoices} from '@/client/batch-subjects.mjs';
import {BATCH_STEPS,batchStepProblem,suggestBatchCode,suggestBatchName} from './batch-wizard-rules';
import {DAY_LABELS,WEEK_ORDER,clock,currentPeriod,managementCommand,managementRead,minuteOf,periodLabel,scheduleText,taka,toMinor,uploadImage} from '@/client/management-api';

type Status='draft'|'open'|'running'|'completed'|'archived'|'cancelled';
type Batch={id:string;code:string;name:string;capacity:number;status:Status;admissionOpen:boolean;isArchived:boolean;startsOn:string|null;endsOn:string|null;subject:string;academicLevel:string;academicSession:string;coverMediaId:string|null;scheduleDays:number[];classStartMinute:number|null;classEndMinute:number|null;monthlyFeeMinor:string|null;admissionFeeMinor:string|null;enrolled:number;pending:number;availableSeats:number;hasHistory:boolean;subjects:string[]};
type Directory={batches:Batch[];total:number;limit:number;offset:number;levels:string[];metrics:{total:number;running:number;open:number;draft:number;completed:number;closed:number;activeEnrollments:number;availableSeats:number}};
type FeeRule={id:string;effectiveFrom:string;monthlyFeeMinor:string;admissionFeeMinor:string;dueDay:number;reason:string;createdAt:string};
type Concession={id:string;studentId:string;studentName:string;kind:'percent'|'amount';value:string;startsPeriod:string;endsPeriod:string|null;reason:string;status:'active'|'revoked'};
type Profile=Omit<Batch,'monthlyFeeMinor'|'admissionFeeMinor'|'availableSeats'|'subjects'>&{description:string;currentFee:{effectiveFrom:string;monthlyFeeMinor:string;admissionFeeMinor:string;dueDay:number}|null;feeHistory:FeeRule[];concessions:Concession[]};
type Roster={students:{id:string;fullName:string;admissionRoll:string|null;lifecycleStatus?:string;batches:{batchId:string;status:string}[]}[]};

export const BATCH_STATUS:Record<Status,{label:string;tone:string}>={draft:{label:'খসড়া',tone:'draft'},open:{label:'ভর্তি চলছে',tone:'active'},running:{label:'ক্লাস চলছে',tone:'info'},completed:{label:'শেষ',tone:'completed'},archived:{label:'তুলে রাখা',tone:'disabled'},cancelled:{label:'বাতিল',tone:'rejected'}};
const TERMS=['3','6','9','12','18','24'];
const dhakaToday=()=>new Date(Date.now()+6*3600000).toISOString().slice(0,10);
const blankForm={code:'',name:'',subject:'',academicLevel:'',academicSession:'',startsOn:'',endsOn:'',term:'12',capacity:'30',status:'open' as Status,admissionOpen:true,scheduleDays:[] as number[],start:'',end:'',monthlyFee:'',admissionFee:'',dueDay:'10',description:'',coverMediaId:''};
type Form=typeof blankForm;
const cover=(id:string|null)=>id?`/api/v1/teacher/website/media/${id}/preview`:null;

/** Term select value for an existing batch: a whole-month term, a custom end date, or no end date. */
function termOf(startsOn:string|null,endsOn:string|null){if(!endsOn)return 'none';const m=termMonths(startsOn,endsOn);return m&&TERMS.includes(String(m))?String(m):'custom';}
/** Small note beside the term: about to end, or ended (Completed is set by the daily job). */
function TermNote({status,endsOn}:{status:Status;endsOn:string|null}){
 if(!['open','running'].includes(status))return null;const t=termState(endsOn,dhakaToday());
 if(t.state==='ending')return <small className="term-note" data-tone="warn"> · {t.daysLeft===0?'last day today':`${t.daysLeft} day${t.daysLeft===1?'':'s'} left`}</small>;
 if(t.state==='ended')return <small className="term-note" data-tone="ended"> · term ended</small>;
 return null;
}
function StatusBadge({status}:{status:Status}){return <span className="premium-badge" data-status={BATCH_STATUS[status].tone}>{BATCH_STATUS[status].label}</span>;}

export function TeacherBatchStudio({version=0,onNavigate}:{version?:number;onNavigate?:(page:string,batchId:string)=>void}){
 const [data,setData]=useState<Directory|null>(null),[loading,setLoading]=useState(true),[error,setError]=useState(''),[search,setSearch]=useState(''),[query,setQuery]=useState(''),[status,setStatus]=useState(''),[admission,setAdmission]=useState(''),[level,setLevel]=useState(''),[offset,setOffset]=useState(0),[reload,setReload]=useState(0);
 const [editing,setEditing]=useState<{id:string|null;form:Form;locked:boolean}|null>(null),[detail,setDetail]=useState<string|null>(null),[notice,setNotice]=useState('');
 useEffect(()=>{const timer=setTimeout(()=>{setQuery(search.trim());setOffset(0);},250);return()=>clearTimeout(timer);},[search]);
 // Another page (e.g. the timetable) can ask to open one batch: it leaves the id here before switching to Batches.
 useEffect(()=>{let id:string|null=null;try{id=sessionStorage.getItem('v4.openBatch');sessionStorage.removeItem('v4.openBatch');}catch{}if(id&&/^[0-9a-f-]{36}$/i.test(id)){const open=id;void Promise.resolve().then(()=>setDetail(open));}},[]);
 useEffect(()=>{const controller=new AbortController();void Promise.resolve().then(()=>{if(!controller.signal.aborted){setLoading(true);setError('');}});
  managementRead<Directory>('batches',{q:query,status,admission,level,limit:20,offset},'teacher',controller.signal).then(next=>{if(!controller.signal.aborted)setData(next);}).catch(e=>{if(!controller.signal.aborted)setError(e.message);}).finally(()=>{if(!controller.signal.aborted)setLoading(false);});
  return()=>controller.abort();},[query,status,admission,level,offset,reload,version]);
 const refresh=(message='')=>{setNotice(message);setReload(value=>value+1);};
 async function openEditor(batch?:Batch){
  if(!batch){setEditing({id:null,form:{...blankForm,startsOn:dhakaToday()},locked:false});return;}
  try{const p=await managementRead<Profile>('batch-profile',{batchId:batch.id});
   setEditing({id:batch.id,locked:p.hasHistory||p.status!=='draft',form:{...blankForm,code:p.code,name:p.name,subject:p.subject,academicLevel:p.academicLevel,academicSession:p.academicSession,startsOn:p.startsOn??'',endsOn:p.endsOn??'',term:termOf(p.startsOn,p.endsOn),
    capacity:String(p.capacity),status:p.status,admissionOpen:p.admissionOpen,scheduleDays:p.scheduleDays,start:clock(p.classStartMinute),end:clock(p.classEndMinute),description:p.description,coverMediaId:p.coverMediaId??''}});}
  catch(e){setError((e as Error).message);}
 }
 const metrics=data?.metrics;
 return <section className="mgmt-studio" aria-label="Batch management">
  <div className="batch-top"><button className="portal-primary batch-new" onClick={()=>void openEditor()}><PortalIcon name="plus" size={17}/>নতুন ব্যাচ খুলুন</button>
   <label className="premium-search"><span className="sr-only">ব্যাচ খুঁজুন</span><PortalIcon name="search"/><input value={search} maxLength={100} onChange={e=>setSearch(e.target.value)} placeholder="ব্যাচের নাম, শ্রেণি বা বিষয় লিখে খুঁজুন"/></label></div>
  <details className="premium-filterbar batch-filters"><summary>ছাঁকনি (অবস্থা, ভর্তি, শ্রেণি)</summary>
   <select aria-label="Batch status filter" value={status} onChange={e=>{setStatus(e.target.value);setOffset(0);}}><option value="">সব অবস্থা</option><option value="current">চালু</option>{(Object.keys(BATCH_STATUS) as Status[]).map(s=><option key={s} value={s}>{BATCH_STATUS[s].label}</option>)}<option value="upcoming">পরে শুরু হবে</option></select>
   <select aria-label="Admission filter" value={admission} onChange={e=>{setAdmission(e.target.value);setOffset(0);}}><option value="">ভর্তি চালু বা বন্ধ</option><option value="open">ভর্তি চালু</option><option value="closed">ভর্তি বন্ধ</option></select>
   <select aria-label="Class filter" value={level} onChange={e=>{setLevel(e.target.value);setOffset(0);}}><option value="">সব শ্রেণি</option>{[...(data?.levels??[])].sort(compareClasses).map(l=><option key={l}>{l}</option>)}</select>
  </details>
  {metrics&&<details className="batch-numbers"><summary>মোট {metrics.total}টা ব্যাচ, {metrics.activeEnrollments} জন ছাত্র, {metrics.availableSeats}টা সিট খালি</summary><div className="premium-metrics"><PortalMetric icon="batches" label="Total batches" value={metrics.total} detail={`${metrics.draft} draft · ${metrics.completed} completed`}/><PortalMetric icon="clock" label="Running" value={metrics.running} detail={`${metrics.open} open for admission`}/><PortalMetric icon="students" label="Active enrollments" value={metrics.activeEnrollments} detail="Across open and running batches"/><PortalMetric icon="profile" label="Seats available" value={metrics.availableSeats} detail="In open and running batches"/></div></details>}
  {notice&&<div className="mgmt-notice" role="status">{notice}<button className="portal-text-button" onClick={()=>setNotice('')} aria-label="Dismiss">✕</button></div>}
  {error&&<div className="premium-error" role="alert">{error} <button className="portal-secondary" onClick={()=>refresh()}>Retry</button></div>}
  {loading&&!data?<div className="mgmt-skeleton-grid" aria-busy="true">{[0,1,2].map(i=><div key={i} className="mgmt-skeleton-card"/>)}</div>:data?.batches.length?<div className="mgmt-batch-grid" aria-busy={loading}>{data.batches.map(b=>{const fill=b.capacity?Math.min(100,Math.round(b.enrolled/b.capacity*100)):0;return <article key={b.id} className="mgmt-batch-card" data-status={b.status}>
    <div className="mgmt-batch-cover">{b.coverMediaId?<Image unoptimized src={cover(b.coverMediaId)!} alt="" width={640} height={260}/>:<span aria-hidden="true">{b.code.slice(0,3)}</span>}<div className="mgmt-batch-badges"><StatusBadge status={b.status}/><span className="premium-badge" data-status={b.admissionOpen?'active':'disabled'}>{b.admissionOpen?'ভর্তি চালু':'ভর্তি বন্ধ'}</span></div></div>
    <div className="mgmt-batch-body"><small className="mgmt-code">{b.code}</small><h3>{b.name}</h3><p>{[b.subject,b.academicLevel,b.academicSession].filter(Boolean).join(' · ')||'Subject and level not set'}</p>
     <dl className="mgmt-facts"><div><dt>ক্লাস</dt><dd>{scheduleText(b.scheduleDays,b.classStartMinute,b.classEndMinute)}</dd></div><div><dt>মাসিক ফি</dt><dd>{b.monthlyFeeMinor?taka(b.monthlyFeeMinor):'বসানো হয়নি'}{b.admissionFeeMinor&&b.admissionFeeMinor!=='0'&&<small> · ভর্তি {taka(b.admissionFeeMinor)}</small>}</dd></div><div><dt>মেয়াদ</dt><dd>{termLabel(b.startsOn,b.endsOn)||'—'}<TermNote status={b.status} endsOn={b.endsOn}/></dd></div></dl>
     <div className="mgmt-capacity" aria-label={b.capacity>=100000?`${b.enrolled} enrolled, unlimited seats`:`${b.enrolled} of ${b.capacity} seats filled`}><div><span style={{width:fill+'%'}}/></div><small>{b.enrolled}/{b.capacity>=100000?'∞':b.capacity} জন ছাত্র{b.pending?` · ${b.pending} জন অপেক্ষায়`:''}</small></div></div>
    <div className="mgmt-batch-actions"><button className="portal-primary" onClick={()=>setDetail(b.id)}>খুলুন</button><button className="portal-secondary" onClick={()=>void openEditor(b)}>বদলান</button><button className="portal-secondary" onClick={()=>onNavigate?.('dues-batch',b.id)} title="এই ব্যাচের বকেয়া">বকেয়া</button></div>
   </article>;})}</div>:!error&&<PortalEmpty icon="batches" title={query||status||admission||level?'এমন ব্যাচ পাওয়া যায়নি':'এখনও কোনো ব্যাচ নেই'} detail={query||status||admission||level?'অন্য কিছু লিখে খুঁজুন।':'উপরের "নতুন ব্যাচ খুলুন" চাপুন।'}/>}
  {data&&data.total>data.limit&&<div className="premium-pagination"><span>Showing {data.offset+1}–{Math.min(data.offset+data.limit,data.total)} of {data.total}</span><div><button className="portal-secondary" disabled={offset===0} onClick={()=>setOffset(v=>Math.max(0,v-20))}>‹</button><button className="portal-secondary" disabled={offset+20>=data.total} onClick={()=>setOffset(v=>v+20)}>›</button></div></div>}
  {editing&&<BatchEditor codes={data?.batches.map(b=>b.code)??[]} state={editing} levels={data?.levels??[]} onClose={()=>setEditing(null)} onSaved={message=>{setEditing(null);refresh(message);}}/>}
  {detail&&<BatchDetail batchId={detail} onClose={()=>setDetail(null)} onChanged={message=>refresh(message)} onEdit={b=>{setDetail(null);void openEditor(b);}} onNavigate={onNavigate}/>}
 </section>;
}

function BatchEditor({state,levels,codes=[],onClose,onSaved}:{state:{id:string|null;form:Form;locked:boolean};levels:readonly string[];codes?:readonly string[];onClose:()=>void;onSaved:(message:string)=>void}){
 const [form,setForm]=useState(state.form),[busy,setBusy]=useState(false),[error,setError]=useState(''),[uploading,setUploading]=useState(false),[operation]=useState(()=>crypto.randomUUID());
 const set=<K extends keyof Form>(key:K,value:Form[K])=>{setError('');setForm(f=>({...f,[key]:value}));};
 const create=!state.id;
 const [step,setStep]=useState(0);
 async function submit(e:FormEvent){e.preventDefault();setError('');
  const start=minuteOf(form.start),end=minuteOf(form.end);
  if((form.start||form.end)&&(start===null||end===null||end<=start))return setError('Class end time must be after the start time.');
  const months=TERMS.includes(form.term)?Number(form.term):0;
  if(months&&!form.startsOn)return setError('Choose a start date so the term end can be worked out.');
  const endsOn=months?termEnd(form.startsOn,months):form.term==='custom'?form.endsOn:'';
  if(form.term==='custom'&&!endsOn)return setError('Choose the end date, or pick a term length.');
  if(form.startsOn&&endsOn&&endsOn<form.startsOn)return setError('End date must be after the start date.');
  const academicLevel=normalizeClassName(form.academicLevel,classOptions(levels));
  const data:Record<string,unknown>={name:form.name.trim(),capacity:Number(form.capacity),subject:form.subject.trim(),academicLevel,academicSession:form.academicSession.trim(),
   startsOn:form.startsOn,endsOn,status:form.status,admissionOpen:form.admissionOpen,scheduleDays:form.scheduleDays,classStartMinute:start,classEndMinute:end,description:form.description,coverMediaId:form.coverMediaId};
  if(create||!state.locked)data.code=form.code.trim().toUpperCase();
  if(create){const fee=form.monthlyFee?toMinor(form.monthlyFee):null,adm=form.admissionFee?toMinor(form.admissionFee):0;
   if(form.monthlyFee&&fee===null||adm===null)return setError('Enter fees as amounts in BDT, e.g. 3000.');
   if(fee!==null){data.monthlyFeeMinor=fee;data.admissionFeeMinor=adm;data.dueDay=Number(form.dueDay);}}
  setBusy(true);
  try{await managementCommand('batch-write',create?{action:'create',data}:{action:'update',batchId:state.id,data},operation);onSaved(create?`নতুন ব্যাচ খোলা হল: ${form.name.trim()}`:'ব্যাচের তথ্য রাখা হল।');}
  catch(err){setError((err as Error).message);}finally{setBusy(false);}
 }
 function nextStep(){const problem=batchStepProblem(step,form);if(problem)return setError(problem);setError('');
  if(step===0)setForm(f=>({...f,name:f.name.trim()?f.name:suggestBatchName(f.academicLevel,f.subject),code:f.code.trim()?f.code:suggestBatchCode(f.academicLevel,f.subject,codes)}));
  setStep(s=>Math.min(s+1,BATCH_STEPS.length-1));}
 if(create)return <PortalScreen trail={['নতুন ব্যাচ']} kicker="নতুন ব্যাচ" title="নতুন ব্যাচ খুলুন" subtitle={`ধাপ ${'১২৩৪'[step]} / ৪: ${BATCH_STEPS[step]}`} onBack={()=>{if(busy)return;if(step>0){setError('');setStep(step-1);}else onClose();}} backLabel={step>0?'আগের ধাপ':'ফিরুন'}>
  <form className="teacher-ops-modal mgmt-modal-wide batch-wizard" aria-label="নতুন ব্যাচ" onSubmit={e=>{if(step<BATCH_STEPS.length-1){e.preventDefault();nextStep();}else void submit(e);}}>
   <ol className="batch-steps" aria-label="ধাপ">{BATCH_STEPS.map((label,i)=><li key={label} className={i===step?'is-on':i<step?'is-done':''}><span>{'১২৩৪'[i]}</span>{label}</li>)}</ol>
   {step===0&&<div className="mgmt-form-grid">
    <ClassField label="শ্রেণি" value={form.academicLevel} known={levels} onChange={v=>{setError('');setForm(f=>({...f,academicLevel:v,subject:batchSubjectChoices(v).includes(f.subject)?f.subject:''}))}}/>
    <label>বিষয়<select value={form.subject} onChange={e=>set('subject',e.target.value)}><option value="">বিষয় বাছুন</option>{batchSubjectChoices(form.academicLevel).map(x=><option key={x} value={x}>{x}</option>)}</select></label>
   </div>}
   {step===1&&<fieldset className="mgmt-fieldset"><legend>কোন কোন দিন ক্লাস</legend><div className="mgmt-day-pills" role="group" aria-label="ক্লাসের দিন">{WEEK_ORDER.map(i=>{const d=DAY_LABELS[i];return <button type="button" key={d} aria-pressed={form.scheduleDays.includes(i)} className={form.scheduleDays.includes(i)?'is-on':''} onClick={()=>set('scheduleDays',form.scheduleDays.includes(i)?form.scheduleDays.filter(x=>x!==i):[...form.scheduleDays,i].sort())}>{d}</button>;})}</div>
    <div className="mgmt-form-grid"><label>শুরু<TimeSlotSelect kind="start" value={form.start} saved="" onChange={v=>setForm(f=>({...f,start:v,end:v&&(!f.end||f.end<=v)?hourAfter(v):f.end}))}/></label><label>শেষ<TimeSlotSelect kind="end" value={form.end} saved="" onChange={v=>set('end',v)}/></label></div></fieldset>}
   {step===2&&<div className="mgmt-form-grid">
    <label>মাসিক ফি (টাকা)<input inputMode="decimal" value={form.monthlyFee} onChange={e=>set('monthlyFee',e.target.value)} placeholder="2000"/></label>
    <label>ভর্তি ফি (টাকা)<input inputMode="decimal" value={form.admissionFee} onChange={e=>set('admissionFee',e.target.value)} placeholder="0"/></label>
    <label>মাসের কত তারিখের মধ্যে দিতে হবে<input type="number" min={1} max={28} value={form.dueDay} onChange={e=>set('dueDay',e.target.value)}/></label>
    <p className="mgmt-hint">ফি পরে বদলানো যায় (পেমেন্ট → ফি ঠিক করুন)। ফি না দিলে ব্যাচ খুলবে, টাকা পরে বসানো যাবে।</p>
   </div>}
   {step===3&&<>
    <dl className="batch-review">
     <div><dt>শ্রেণি ও বিষয়</dt><dd>{form.academicLevel} · {form.subject}</dd></div>
     <div><dt>ক্লাস</dt><dd>{form.scheduleDays.map(d=>DAY_LABELS[d]).join(', ')} · {form.start}–{form.end}</dd></div>
     <div><dt>ফি</dt><dd>{form.monthlyFee?`মাসে ৳${form.monthlyFee}, ভর্তি ৳${form.admissionFee||0}, ${form.dueDay} তারিখের মধ্যে`:'পরে বসানো হবে'}</dd></div>
    </dl>
    <div className="mgmt-form-grid"><label>ব্যাচের নাম<input required maxLength={160} value={form.name} onChange={e=>set('name',e.target.value)}/></label></div>
    <details className="batch-more"><summary>আরও সেটিং</summary><div className="mgmt-form-grid">
     <label>ব্যাচের কোড<input required pattern="[A-Za-z0-9][A-Za-z0-9_\-]{1,31}" maxLength={32} value={form.code} onChange={e=>set('code',e.target.value.toUpperCase())}/></label>
     <label>সর্বোচ্চ ছাত্র<input type="number" min={1} max={100000} value={form.capacity} onChange={e=>set('capacity',e.target.value)}/></label>
     <label>শুরুর তারিখ<input type="date" value={form.startsOn} onChange={e=>set('startsOn',e.target.value)}/></label>
     <label>মেয়াদ<select value={form.term} onChange={e=>set('term',e.target.value)}>{TERMS.map(t=><option key={t} value={t}>{t} মাস</option>)}<option value="none">শেষ তারিখ নেই</option></select></label>
     <label>সেশন<input maxLength={80} value={form.academicSession} onChange={e=>set('academicSession',e.target.value)} placeholder="2026-27"/></label>
     <label className="mgmt-check"><input type="checkbox" checked={form.admissionOpen} onChange={e=>set('admissionOpen',e.target.checked)}/>নতুন ভর্তি চালু</label>
    </div></details>
   </>}
   {error&&<div className="portal-alert" role="alert">{error}</div>}
   <div className="teacher-ops-modal-actions">
    <button type="button" className="portal-secondary" disabled={busy} onClick={()=>{if(step>0){setError('');setStep(step-1);}else onClose();}}>{step>0?'আগের ধাপ':'বাতিল'}</button>
    <button type="submit" className="portal-primary" disabled={busy}>{step<BATCH_STEPS.length-1?'পরের ধাপ':busy?'খোলা হচ্ছে…':'ব্যাচ খুলুন'}</button>
   </div>
  </form></PortalScreen>;
 async function chooseCover(file:File|undefined){if(!file)return;setUploading(true);setError('');try{set('coverMediaId',await uploadImage(file,`${form.name||'Batch'} cover image`));}catch(e){setError((e as Error).message);}finally{setUploading(false);}}
 return <PortalScreen trail={create?['Create batch']:[state.form.name||'Batch','Edit']} kicker="BATCH PROFILE" title={create?'Create a batch':`Edit ${state.form.name}`} subtitle={create?'Profile, class schedule, capacity and fees.':'Changes apply immediately; fee changes take effect from the month you choose.'} onBack={()=>{if(!busy)onClose();}}><form className="teacher-ops-modal mgmt-modal-wide" aria-label={create?'Create a batch':`Edit ${state.form.name}`} onSubmit={submit}>
  <div className="teacher-ops-modal-head"><div><span className="portal-kicker">BATCH PROFILE</span><h3 id="batch-editor-heading">{create?'Create a batch':`Edit ${state.form.name}`}</h3></div><button type="button" className="portal-secondary" onClick={onClose} aria-label="Close batch editor">✕</button></div>
  {!create&&state.locked&&<p className="mgmt-hint">The batch code is locked because this batch already has enrollments or is past the draft stage.</p>}
  <div className="mgmt-form-grid">
   <label>Batch name<input required minLength={1} maxLength={160} value={form.name} onChange={e=>set('name',e.target.value)} placeholder="e.g. Class 9 Math Batch A"/></label>
   <label>Batch code<input required pattern="[A-Za-z0-9][A-Za-z0-9_\-]{1,31}" maxLength={32} value={form.code} disabled={!create&&state.locked} onChange={e=>set('code',e.target.value.toUpperCase())} placeholder="MATH-C9-A"/></label>
   <ClassField value={form.academicLevel} known={levels} onChange={v=>setForm(f=>({...f,academicLevel:v,subject:batchSubjectChoices(v,state.form.subject).includes(f.subject)?f.subject:''}))}/>
   <label>Subject<select value={form.subject} onChange={e=>set('subject',e.target.value)}><option value="">Choose a subject</option>{batchSubjectChoices(form.academicLevel,state.form.subject).map(s=><option key={s} value={s}>{s}{s===state.form.subject&&!batchSubjectChoices(form.academicLevel).includes(s)?' (earlier name)':''}</option>)}</select></label>
   <label>Academic session<input maxLength={80} value={form.academicSession} onChange={e=>set('academicSession',e.target.value)} placeholder="2026-27"/></label>
   <label>Maximum Students<input required type="number" min={1} max={100000} disabled={form.capacity==='100000'} value={form.capacity==='100000'?'':form.capacity} placeholder={form.capacity==='100000'?'Unlimited':undefined} onChange={e=>set('capacity',e.target.value)}/><span className="mgmt-inline-check"><input type="checkbox" checked={form.capacity==='100000'} onChange={e=>set('capacity',e.target.checked?'100000':'30')}/> Unlimited</span></label>
   <label>Start date<input type="date" value={form.startsOn} onChange={e=>set('startsOn',e.target.value)}/></label>
   <div className="term-field"><label>Term (duration)<select value={form.term} onChange={e=>set('term',e.target.value)}>{TERMS.map(t=><option key={t} value={t}>{t} months{t==='12'?' (1 year)':''}</option>)}<option value="custom">Custom end date</option><option value="none">No end date</option></select></label>
    {TERMS.includes(form.term)&&<small>{form.startsOn?`Ends on ${termEnd(form.startsOn,Number(form.term))} · then marked Completed automatically`:'Choose a start date'}</small>}
    {form.term==='custom'&&<label>End date<input type="date" value={form.endsOn} min={form.startsOn||undefined} onChange={e=>set('endsOn',e.target.value)}/></label>}</div>
   <label>Status<select value={form.status} onChange={e=>set('status',e.target.value as Status)}>{(Object.keys(BATCH_STATUS) as Status[]).filter(s=>create||state.form.status==='draft'||s!=='draft').map(s=><option key={s} value={s}>{BATCH_STATUS[s].label}</option>)}</select></label>
   <label className="mgmt-check"><input type="checkbox" checked={form.admissionOpen} onChange={e=>set('admissionOpen',e.target.checked)}/>Admission open (accepting new Students)</label>
  </div>
  <fieldset className="mgmt-fieldset"><legend>Class schedule</legend><div className="mgmt-day-pills" role="group" aria-label="Class days">{WEEK_ORDER.map(i=>{const d=DAY_LABELS[i];return <button type="button" key={d} aria-pressed={form.scheduleDays.includes(i)} className={form.scheduleDays.includes(i)?'is-on':''} onClick={()=>set('scheduleDays',form.scheduleDays.includes(i)?form.scheduleDays.filter(x=>x!==i):[...form.scheduleDays,i].sort())}>{d}</button>;})}</div>
   <div className="mgmt-form-grid"><label>Start time<TimeSlotSelect kind="start" value={form.start} saved={state.form.start} onChange={v=>setForm(f=>({...f,start:v,end:v&&(!f.end||f.end<=v)?hourAfter(v):f.end}))}/></label><label>End time<TimeSlotSelect kind="end" value={form.end} saved={state.form.end} onChange={v=>set('end',v)}/></label></div></fieldset>
  {create&&<fieldset className="mgmt-fieldset"><legend>Fees (BDT)</legend><div className="mgmt-form-grid"><label>Monthly tuition<input inputMode="decimal" value={form.monthlyFee} onChange={e=>set('monthlyFee',e.target.value)} placeholder="3000"/></label><label>Admission fee<input inputMode="decimal" value={form.admissionFee} onChange={e=>set('admissionFee',e.target.value)} placeholder="0"/></label><label>Pay within (day of month)<input type="number" min={1} max={28} title="Monthly fee is due from day 1 until this day; after it the Student and guardian see an overdue alert." value={form.dueDay} onChange={e=>set('dueDay',e.target.value)}/></label></div><p className="mgmt-hint">Later fee changes are added from Manage → Fees with an effective month, so issued dues are never rewritten.</p></fieldset>}
  <label className="mgmt-block">Description<textarea maxLength={2000} rows={3} value={form.description} onChange={e=>set('description',e.target.value)} placeholder="Curriculum focus, prerequisites, materials…"/></label>
  <div className="mgmt-cover-field">{form.coverMediaId?<Image unoptimized src={cover(form.coverMediaId)!} alt="Batch cover preview" width={320} height={130}/>:<div className="mgmt-cover-empty">No cover image</div>}<label className="portal-secondary mgmt-file">{uploading?'Uploading…':form.coverMediaId?'Replace cover':'Upload cover'}<input type="file" accept="image/jpeg,image/png,image/webp" disabled={uploading} onChange={e=>void chooseCover(e.target.files?.[0])}/></label>{form.coverMediaId&&<button type="button" className="portal-text-button" onClick={()=>set('coverMediaId','')}>Remove</button>}</div>
  {error&&<div className="portal-alert" role="alert">{error}</div>}
  <div className="teacher-ops-modal-actions"><button type="button" className="portal-secondary" onClick={onClose} disabled={busy}>Cancel</button><button type="submit" className="portal-primary" disabled={busy||uploading}>{busy?'Saving…':create?'Create batch':'Save changes'}</button></div>
 </form></PortalScreen>;
}

function BatchDetail({batchId,onClose,onChanged,onEdit,onNavigate}:{batchId:string;onClose:()=>void;onChanged:(message:string)=>void;onEdit:(batch:Batch)=>void;onNavigate?:(page:string,batchId:string)=>void}){
 const [profile,setProfile]=useState<Profile|null>(null),[roster,setRoster]=useState<Roster['students']>([]),[error,setError]=useState(''),[message,setMessage]=useState(''),[busy,setBusy]=useState(''),[version,setVersion]=useState(0);
 const [viewStudent,setViewStudent]=useState<{id:string;name:string}|null>(null);
 const [fee,setFee]=useState({effectiveFrom:currentPeriod(),monthly:'',admission:'0',dueDay:'10',reason:''}),[grant,setGrant]=useState({studentId:'',kind:'percent',value:'',startsPeriod:currentPeriod(),endsPeriod:'',reason:''});
 useEffect(()=>{let active=true;Promise.all([managementRead<Profile>('batch-profile',{batchId}),managementRead<Roster>('students',{batchId,limit:50})]).then(([p,r])=>{if(active){setProfile(p);setRoster(r.students);
   if(p.currentFee)setFee(f=>({...f,admission:String(Number(p.currentFee!.admissionFeeMinor)/100),dueDay:String(p.currentFee!.dueDay)}));}}).catch(e=>{if(active)setError(e.message);});return()=>{active=false;};},[batchId,version]);
 async function act(label:string,action:string,body:unknown,done:string){setBusy(label);setError('');setMessage('');try{const result=await managementCommand<Record<string,unknown>>(action,body);setMessage(typeof done==='string'?done.replace('{created}',String(result?.created??'')).replace('{applied}',String(result?.concessionsApplied??'')):'Saved.');setVersion(v=>v+1);onChanged('');}catch(e){setError((e as Error).message);}finally{setBusy('');}}
 // One screen for both the loading and loaded states, so it is never remounted (one history entry).
 if(!profile)return <PortalScreen trail={['Batch']} kicker="BATCH" title="Loading batch…" onBack={onClose}>{error?<div className="portal-alert" role="alert">{error}</div>:<div className="portal-loading" role="status">Loading batch…</div>}</PortalScreen>;
 const p=profile,active=roster.filter(s=>s.batches.some(b=>b.batchId===batchId&&b.status==='active'));
 // A Student opened from the roster gets the full staff profile (batches, attendance, results, dues).
 if(viewStudent)return <PortalScreen trail={[p.name,viewStudent.name]} kicker="STUDENT PROFILE" title={viewStudent.name} hideHead onBack={()=>setViewStudent(null)}><StudentAdmissionProfile key={viewStudent.id} role="teacher" studentId={viewStudent.id} onOpenBatch={id=>{if(id===batchId)setViewStudent(null);else onNavigate?.('batches',id);}}/></PortalScreen>;
 const transition=(status:Status,label:string)=>void act(status,'batch-write',{action:'update',batchId,data:{status}},`Batch marked ${label.toLowerCase()}.`);
 return <PortalScreen trail={[p.name]} kicker={p.code} title={p.name} subtitle={[p.subject,p.academicLevel,p.academicSession].filter(Boolean).join(' · ')||undefined} onBack={()=>{if(!busy)onClose();}}><section className="teacher-ops-modal mgmt-modal-wide mgmt-detail" aria-label={`${p.name} details`}>
  <div className="teacher-ops-modal-head"><div><span className="portal-kicker">{p.code}</span><h3 id="batch-detail-heading">{p.name}</h3><p className="portal-muted">{[p.subject,p.academicLevel,p.academicSession].filter(Boolean).join(' · ')}</p></div><button className="portal-secondary" onClick={onClose} aria-label="Close batch details">✕</button></div>
  <div className="mgmt-detail-status"><StatusBadge status={p.status}/><span className="premium-badge" data-status={p.admissionOpen?'active':'disabled'}>{p.admissionOpen?'Admission open':'Admission closed'}</span><span>{scheduleText(p.scheduleDays,p.classStartMinute,p.classEndMinute)}</span><span>{p.enrolled}/{p.capacity} enrolled{p.pending?` · ${p.pending} pending`:''}</span></div>
  {message&&<div className="mgmt-notice" role="status">{message}</div>}{error&&<div className="portal-alert" role="alert">{error}</div>}
  <div className="mgmt-quick-row">
   <button className="portal-secondary" disabled={!!busy} onClick={()=>onEdit({...p,monthlyFeeMinor:p.currentFee?.monthlyFeeMinor??null,admissionFeeMinor:p.currentFee?.admissionFeeMinor??null,availableSeats:Math.max(0,p.capacity-p.enrolled),subjects:[]})}>Edit details</button>
   {!['archived','cancelled','completed'].includes(p.status)&&<button className="portal-secondary" disabled={!!busy} onClick={()=>void act('admission','batch-write',{action:'update',batchId,data:{admissionOpen:!p.admissionOpen}},p.admissionOpen?'Admission closed.':'Admission opened.')}>{p.admissionOpen?'Close admission':'Open admission'}</button>}
   {p.status==='draft'&&<button className="portal-secondary" onClick={()=>transition('open','Open')}>Publish (open)</button>}
   {['draft','open'].includes(p.status)&&<button className="portal-secondary" onClick={()=>transition('running','Running')}>Start classes</button>}
   {['open','running'].includes(p.status)&&<button className="portal-secondary" onClick={()=>transition('completed','Completed')}>Mark completed</button>}
   {['completed','cancelled'].includes(p.status)&&<button className="portal-secondary" onClick={()=>transition('archived','Archived')}>Archive</button>}
   {['archived','completed','cancelled'].includes(p.status)&&<button className="portal-secondary" onClick={()=>transition('running','Running')}>Reopen</button>}
   {!['cancelled','archived'].includes(p.status)&&<button className="portal-secondary mgmt-danger" onClick={()=>{if(confirm(`Cancel ${p.name}? Enrollments, payments and results are kept, but no new enrollments or billing will be allowed.`))transition('cancelled','Cancelled');}}>Cancel batch</button>}
  </div>
  {p.endsOn&&!['archived','cancelled'].includes(p.status)&&<div className="term-extend" role="group" aria-label="Extend the batch term"><span>Term: {termLabel(p.startsOn,p.endsOn)}<TermNote status={p.status} endsOn={p.endsOn}/> · Extend by</span>{[1,3,6,12].map(n=><button key={n} type="button" className="portal-secondary" disabled={!!busy} onClick={()=>{const next=extendTerm(p.endsOn,n);void act('extend','batch-write',{action:'update',batchId,data:{endsOn:next,...(p.status==='completed'&&next>=dhakaToday()?{status:'running'}:{})}},`Term extended to ${termLabel(p.startsOn,next)}.${p.status==='completed'&&next>=dhakaToday()?' The batch is running again.':''}`);}}>+{n} month{n>1?'s':''}</button>)}</div>}
  <div className="mgmt-detail-grid">
   <AdmissionFeeBanner key={"af"+version} batchId={batchId}/>
   <BatchRoster key={version} batchId={batchId} fallback={active.map(s=>({id:s.id,fullName:s.fullName,admissionRoll:s.admissionRoll??null}))} onOpen={(id,name)=>setViewStudent({id,name})}/>
   <BatchIdPanel key={"bid"+version} batchId={batchId}/>
   <ScheduleChange key={"sc"+batchId} batchId={batchId}/>
   <StudentBreaks key={"sb"+batchId+version} batchId={batchId}/>
   <section className="mgmt-panel batch-fees-hub" aria-labelledby="batch-fees-title"><h4 id="batch-fees-title">Fees · ফি</h4>
    <p className="mgmt-hint">Everything about this batch’s fees is here, in this order. Bills already made are never rewritten: a lower fee on a billed month is saved as a waiver.</p>
    <nav className="mgmt-quick-row" aria-label="Fee tools of this batch"><button type="button" className="portal-text-button" onClick={()=>document.getElementById('batch-fee-usual')?.scrollIntoView({behavior:'smooth',block:'start'})}>Usual monthly fee</button><button type="button" className="portal-text-button" onClick={()=>document.getElementById('batch-fee-months')?.scrollIntoView({behavior:'smooth',block:'start'})}>Lower or switch off months</button><button type="button" className="portal-text-button" onClick={()=>document.getElementById('batch-fee-calendar')?.scrollIntoView({behavior:'smooth',block:'start'})}>Month by month</button><button type="button" className="portal-text-button" onClick={()=>document.getElementById('batch-fee-discounts')?.scrollIntoView({behavior:'smooth',block:'start'})}>Fee discounts</button><button type="button" className="portal-text-button" onClick={()=>onNavigate?.('fees',batchId)}>All fee changes →</button><button type="button" className="portal-text-button" onClick={()=>onNavigate?.('dues-batch',batchId)}>Dues of this batch →</button></nav></section>
   <section className="mgmt-panel" id="batch-fee-usual"><h4>Usual monthly fee</h4>{p.currentFee?<p className="mgmt-fee-now"><strong>{taka(p.currentFee.monthlyFeeMinor)}</strong> / month · admission {taka(p.currentFee.admissionFeeMinor)} · due day {p.currentFee.dueDay}<small>In force from {periodLabel(p.currentFee.effectiveFrom)}</small></p>:<p className="mgmt-hint">No monthly fee set yet.</p>}
    <form className="mgmt-form-grid mgmt-compact" onSubmit={e=>{e.preventDefault();const m=toMinor(fee.monthly),a=toMinor(fee.admission||'0');if(m===null||a===null){setError('Enter the fees as BDT amounts, e.g. 3000.');return;}void act('fee','fee-rule',{batchId,effectiveFrom:fee.effectiveFrom,monthlyFeeMinor:m,admissionFeeMinor:a,dueDay:Number(fee.dueDay),reason:fee.reason.trim()||'Fee update'},'Fee change saved. Existing dues are unchanged.');}}>
     <div className="mgmt-field"><span>Effective from</span><MonthPicker label="Effective from" value={fee.effectiveFrom} onChange={v=>setFee({...fee,effectiveFrom:v})}/></div><label>Monthly fee (BDT)<input required inputMode="decimal" value={fee.monthly} onChange={e=>setFee({...fee,monthly:e.target.value})} placeholder="3000"/></label>
     <label>Admission fee<input inputMode="decimal" value={fee.admission} onChange={e=>setFee({...fee,admission:e.target.value})}/></label><label>Pay within (day)<input type="number" min={1} max={28} value={fee.dueDay} onChange={e=>setFee({...fee,dueDay:e.target.value})}/></label>
     <label className="mgmt-span">Reason<input maxLength={300} value={fee.reason} onChange={e=>setFee({...fee,reason:e.target.value})} placeholder="e.g. New session fee"/></label><button className="portal-secondary" disabled={!!busy}>{p.currentFee?'Add fee change':'Set monthly fee'}</button></form>
    {p.feeHistory.length>0&&<ul className="mgmt-history">{p.feeHistory.map(f=><li key={f.id}><strong>{periodLabel(f.effectiveFrom)}</strong> {taka(f.monthlyFeeMinor)}/month<small>{f.reason}</small></li>)}</ul>}</section>
   <div id="batch-fee-months"><FeeAdjustPanel key={"fa"+version} batchId={batchId}/></div>
   <div id="batch-fee-calendar"><BillingCalendar key={"bc"+batchId} batchId={batchId} onBilled={()=>{setVersion(v=>v+1);onChanged('');}} onHistory={()=>onNavigate?.('ledger',batchId)}/></div>
   <section className="mgmt-panel" id="batch-fee-discounts"><h4>Fee discounts</h4><p className="mgmt-hint">Approved fee discounts are applied automatically when monthly fees are added.</p>
    {p.concessions.length?<ul className="mgmt-history">{p.concessions.map(c=><li key={c.id}><strong>{c.studentName}</strong> {c.kind==='percent'?`${c.value}%`:taka(c.value)} off · {c.startsPeriod}{c.endsPeriod?` → ${c.endsPeriod}`:' onward'}<small>{c.reason}</small>{c.status==='active'?<button className="portal-text-button" onClick={()=>void act('revoke','concession',{action:'revoke',concessionId:c.id},'Fee discount stopped. Discounts already applied to previous bills are kept.')}>Revoke</button>:<span className="premium-badge" data-status="disabled">Revoked</span>}</li>)}</ul>:<p className="portal-muted">No fee discounts added.</p>}
    <form className="mgmt-form-grid mgmt-compact" onSubmit={e=>{e.preventDefault();const value=grant.kind==='percent'?Number(grant.value):toMinor(grant.value);if(!value){setError('Enter the fee discount amount or percentage.');return;}void act('grant','concession',{action:'grant',studentId:grant.studentId,batchId,kind:grant.kind,value,startsPeriod:grant.startsPeriod,...(grant.endsPeriod?{endsPeriod:grant.endsPeriod}:{}),reason:grant.reason.trim()},'Fee discount added.');}}>
     <label className="mgmt-span">Student<select required value={grant.studentId} onChange={e=>setGrant({...grant,studentId:e.target.value})}><option value="">Choose an enrolled Student</option>{active.map(s=><option key={s.id} value={s.id}>{s.fullName}{s.admissionRoll?` (${s.admissionRoll})`:''}</option>)}</select></label>
     <label>Type<select value={grant.kind} onChange={e=>setGrant({...grant,kind:e.target.value})}><option value="percent">Percent</option><option value="amount">Fixed BDT</option></select></label><label>{grant.kind==='percent'?'Percent off':'BDT off'}<input required inputMode="decimal" value={grant.value} onChange={e=>setGrant({...grant,value:e.target.value})}/></label>
     <div className="mgmt-field"><span>From</span><MonthPicker label="Discount from" value={grant.startsPeriod} onChange={v=>setGrant({...grant,startsPeriod:v})}/></div><div className="mgmt-field"><span>Until (optional)</span><MonthPicker label="Discount until" optional placeholder="No end" min={grant.startsPeriod} value={grant.endsPeriod} onChange={v=>setGrant({...grant,endsPeriod:v})}/></div>
     <label className="mgmt-span">Reason<input required minLength={5} maxLength={300} value={grant.reason} onChange={e=>setGrant({...grant,reason:e.target.value})} placeholder="e.g. Sibling discount approved"/></label><button className="portal-secondary" disabled={!!busy||!grant.studentId}>Add fee discount</button></form></section>
   <section className="mgmt-panel mgmt-links"><h4>Batch workspace</h4>
    <div className="mgmt-quick-row"><button className="portal-text-button" onClick={()=>onNavigate?.('enrollments',batchId)}>Enrollments →</button><button className="portal-text-button" onClick={()=>onNavigate?.('syllabus',batchId)}>Syllabus →</button><button className="portal-text-button" onClick={()=>onNavigate?.('exams',batchId)}>Exams →</button><button className="portal-text-button" onClick={()=>onNavigate?.('materials',batchId)}>Materials →</button></div></section>
  </div>
 </section></PortalScreen>;
}
