'use client';
import {BUILTIN_CLASSES} from '@/client/batch-classes.mjs';
import {GUARDIAN_MOBILE_LABEL,STUDENT_MOBILE_LABEL,WHATSAPP_HINT} from './contactLabels';
import {useCallback,useEffect,useRef,useState,type ReactNode} from 'react';
import {readApiJson} from '@/client/api-response.mjs';
import {friendlyError,managementCommand,managementRead,taka} from '@/client/management-api';
import {teacherCommand} from '@/client/teacher-management.mjs';
import {CollectionCounter} from './OfficeFinance';
import {OneStepAdmission} from './OneStepAdmission';
import {WebsiteApplications,prefillOf,type Application} from './WebsiteApplications';
import {WEBSITE_ADMISSION_FORM} from '@/shared/website-admission.mjs';
import './v4-workspace.css';
import './office-finance.css';
import './quick-admission.css';

type Candidate={studentId:string;name:string;studentNumber:string;className:string;guardianName:string;accountStatus:string;reasons:('same_phone'|'same_name'|'same_guardian_mobile')[]};
type Unfinished={studentId:string;name:string;studentNumber:string;createdAt:string;pendingBatches:number;reviewStatus:string};
type BatchGate={enrollmentId:string;batchId:string;batchName:string;status:'pending'|'active'|'rejected'|'cancelled';batchOpen:boolean;admissionOpen:boolean;capacity:number;activeCount:number;hasFeeRule:boolean;
 feeRule:{monthlyFeeMinor:string;admissionFeeMinor:string;dueDay:number}|null;policy:{requireReview:boolean;requireSettled:boolean;minimumPaidMinor:string};chargedMinor:string;dueCount:number;paidMinor:string;outstandingMinor:string;pendingClaimMinor:string};
type Status={studentId:string;name:string;studentNumber:string;className:string;guardianName:string;guardianMobile:string;missing:string[];lifecycle:string;admitted:boolean;
 gates:{review:{status:'draft'|'submitted'|'approved'|'rejected';reason:string;revision:number};account:{status:string};login:{state:'none'|'reserved'|'invited'|'linked';email:string}};batches:BatchGate[]};
type Batch={id:string;code:string;name:string;capacity:number;status:string;admissionOpen:boolean;isArchived:boolean;monthlyFeeMinor:string|number|null;admissionFeeMinor:string|number|null;availableSeats:number|null};
type Form={fullName:string;className:string;phone:string;schoolName:string;guardianName:string;relationship:string;guardianMobile:string};
const EMPTY:Form={fullName:'',className:'',phone:'',schoolName:'',guardianName:'',relationship:'',guardianMobile:''};
const REASON:Record<string,string>={same_phone:'Same phone number',same_name:'Same name',same_guardian_mobile:'Same guardian mobile (may be a sibling)'};
const STEPS=['Student','Batch','Fees','Review'] as const;
const CLASSES=[...BUILTIN_CLASSES],RELATIONS=['Father','Mother','Brother','Sister','Other'];
const DRAFT_KEY='v4.admission.form';
const dhakaMonth=()=>new Date(Date.now()+6*3600000).toISOString().slice(0,7);
// Enrollment routes return lowercase codes ("admission review required"); explain the gate instead.
const GATE_TEXT:Record<string,string>={'admission review required':'Approve the application first (gate 1).','verified payment required':'This batch needs a minimum verified payment before approval (gate 2).',
 'outstanding dues':'This batch needs all its fees paid before approval (gate 2).','batch full':'The batch is full.','student not active':'The Student record is not active.','enrollment already exists':'Already requested for this batch.'};
const explain=(m:string)=>GATE_TEXT[m.toLowerCase()]??friendlyError(m);

async function postJson(path:string,body:unknown,operation:string,method='POST'){
 const r=await fetch(path,{method,credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json','x-musa-ui':'1','Idempotency-Key':operation},body:JSON.stringify(body)});
 const j=await readApiJson(r,{rejectHttpErrors:false}) as {success?:boolean;data?:unknown;error?:{code?:string}}|null;
 if(!r.ok||!j?.success)throw new Error(j?.error?.code??`HTTP_${r.status}`);return j.data;
}
async function getJson<T>(path:string):Promise<T>{const r=await fetch(path,{credentials:'same-origin',cache:'no-store'});const j=await readApiJson(r,{rejectHttpErrors:false}) as {success?:boolean;data?:T;error?:{code?:string}}|null;
 if(!r.ok||!j?.success)throw new Error(j?.error?.code??`HTTP_${r.status}`);return j.data as T;}

/** U01: quick admission. Each step calls the existing audited command; the Review step shows every gate's real state. */
export function QuickAdmission({onOpenIdCard}:{onOpenIdCard?:(studentId:string)=>void}){
 const [studentId,setStudentId]=useState<string|null>(null),[step,setStep]=useState(0),[status,setStatus]=useState<Status|null>(null),[version,setVersion]=useState(0);
 const [app,setApp]=useState<Application|null>(null),[appsVersion,setAppsVersion]=useState(0),[appNote,setAppNote]=useState('');
 const [unfinished,setUnfinished]=useState<Unfinished[]|null>(null),[error,setError]=useState(''),[started,setStarted]=useState(false),[collectFor,setCollectFor]=useState<string|null>(null);
 useEffect(()=>{if(studentId)return;let live=true;managementRead<Unfinished[]>('admission-unfinished').then(u=>{if(live)setUnfinished(u);}).catch(e=>{if(live)setError(friendlyError((e as Error).message));});return()=>{live=false;};},[studentId,version]);
 const refresh=useCallback(()=>setVersion(v=>v+1),[]);
 useEffect(()=>{if(!studentId)return;let live=true;managementRead<Status>('admission-status',{studentId}).then(s=>{if(live){setStatus(s);setError('');}}).catch(e=>{if(live)setError(friendlyError((e as Error).message));});return()=>{live=false;};},[studentId,version]);
 function open(id:string,at=1){setStudentId(id);setStatus(null);setStep(at);setStarted(true);}
 function close(){setStudentId(null);setStatus(null);setStep(0);setStarted(false);refresh();}

 if(!started)return <section className="v4 of qa" aria-labelledby="qa-title">
  <header className="v4-head"><div><span className="portal-kicker">NEW ADMISSION · নতুন ভর্তি</span><h3 id="qa-title">Admit a new Student</h3>
   <p>Fill the form and press <b>Admit Student</b>. The Student ID, batch, admission fee and any payment are done together.</p></div></header>
  {collectFor?<div className="qa-step"><CollectionCounter initialStudentId={collectFor} onDone={()=>{setCollectFor(null);refresh();}}/><button type="button" className="portal-secondary" onClick={()=>setCollectFor(null)}>← Back to admission</button></div>
   :<>{WEBSITE_ADMISSION_FORM&&<WebsiteApplications version={appsVersion} onAdmit={a=>{setApp(a);setAppNote(`From the website: ${a.studentName}. Check the details with the guardian, then press Admit Student.`);window.setTimeout(()=>document.getElementById('osa-from-app')?.scrollIntoView({behavior:'smooth',block:'start'}),50);}}/>}
    <div id="osa-from-app">{app&&appNote&&<p className="mgmt-hint" role="status">{appNote} <button type="button" className="portal-text-button" onClick={()=>{setApp(null);setAppNote('');}}>Clear</button></p>}
    <OneStepAdmission key={app?.id??'new'} prefill={app?prefillOf(app):undefined} onOpenIdCard={onOpenIdCard} onCollect={setCollectFor}
     onAdmitted={studentId=>{if(!app)return;const a=app;void managementCommand('admission-application-decide',{applicationId:a.id,action:'admitted',studentId})
      .then(()=>setAppNote(`${a.studentName}'s website application is marked admitted.`)).catch(e=>setAppNote(`Admitted, but the application could not be marked: ${friendlyError((e as Error).message)}`)).finally(()=>setAppsVersion(v=>v+1));}}/></div></>}
  {error&&<div className="portal-alert" role="alert">{error}</div>}
  {unfinished&&unfinished.length>0&&<><h4 className="qa-sub">Waiting for approval or unfinished</h4><ul className="v4-rows">{unfinished.map(u=><li key={u.studentId}><button type="button" className="v4-row v4-row-button of-hit" onClick={()=>open(u.studentId,u.pendingBatches?2:1)}>
   <span className="of-initial" aria-hidden="true">{u.name.slice(0,1)}</span><span className="v4-row-name"><strong>{u.name}</strong><small>{u.studentNumber} · started {new Date(u.createdAt).toLocaleDateString('en-GB',{timeZone:'Asia/Dhaka'})}</small></span>
   <span className="of-due"><small>{u.pendingBatches?`${u.pendingBatches} batch${u.pendingBatches>1?'es':''} waiting`:'no batch yet'}</small><small>application: {u.reviewStatus}</small></span></button></li>)}</ul></>}
  {unfinished&&unfinished.length===0&&<p className="v4-empty">No unfinished admissions.</p>}
 </section>;

 const done=[!!studentId&&!!status&&status.missing.length===0,!!status&&status.batches.some(b=>b.status==='pending'||b.status==='active'),!!status&&status.batches.some(b=>b.dueCount>0),!!status?.admitted];
 return <section className="v4 of qa" aria-labelledby="qa-wizard">
  <header className="v4-head of-student-head"><div><span className="portal-kicker">QUICK ADMISSION</span><h3 id="qa-wizard">{status?.name??'New Student'}</h3>{status&&<p>Student ID {status.studentNumber}{status.className?' · '+status.className:''}</p>}</div>
   <button type="button" className="portal-secondary" onClick={close}>Save & close</button></header>
  <ol className="qa-steps" aria-label="Admission steps">{STEPS.map((s,i)=><li key={s}><button type="button" aria-current={step===i?'step':undefined} className={(step===i?'is-on ':'')+(done[i]?'is-done':'')} disabled={i>0&&!studentId} onClick={()=>setStep(i)}>
   <span aria-hidden="true">{done[i]?'✓':i+1}</span>{s}</button></li>)}</ol>
  {error&&<div className="portal-alert" role="alert">{error}</div>}
  {step===0&&<StudentStep studentId={studentId} status={status} onCreated={id=>{setStudentId(id);refresh();setStep(1);}} onOpenExisting={id=>open(id,1)} onSaved={()=>{refresh();setStep(1);}}/>}
  {step===1&&studentId&&<BatchStep studentId={studentId} status={status} onChanged={refresh} onNext={()=>setStep(2)}/>}
  {step===2&&studentId&&<FeeStep studentId={studentId} status={status} onChanged={refresh} onNext={()=>{refresh();setStep(3);}}/>}
  {step===3&&studentId&&status&&<ReviewStep status={status} onChanged={refresh} onGo={setStep} onOpenIdCard={onOpenIdCard}/>}
 </section>;
}

function StudentStep({studentId,status,onCreated,onOpenExisting,onSaved}:{studentId:string|null;status:Status|null;onCreated:(id:string)=>void;onOpenExisting:(id:string)=>void;onSaved:()=>void}){
 const [form,setForm]=useState<Form>(()=>{if(typeof window==='undefined'||studentId)return EMPTY;try{return {...EMPTY,...JSON.parse(sessionStorage.getItem(DRAFT_KEY)??'{}')};}catch{return EMPTY;}});
 const [candidates,setCandidates]=useState<Candidate[]|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[partial,setPartial]=useState<string|null>(null);
 const op=useRef<{key:string;id:string}|null>(null),loaded=useRef(false);
 useEffect(()=>{if(!studentId||!status||loaded.current)return;loaded.current=true;
  Promise.resolve().then(()=>setForm(f=>({...f,fullName:status.name,className:status.className,guardianName:status.guardianName,guardianMobile:status.guardianMobile})));},[studentId,status]);
 useEffect(()=>{if(studentId)return;try{sessionStorage.setItem(DRAFT_KEY,JSON.stringify(form));}catch{}},[form,studentId]);
 const set=(k:keyof Form,v:string)=>setForm(f=>({...f,[k]:v}));
 const valid=form.fullName.trim().length>=2&&form.className.trim().length>0&&form.guardianName.trim().length>=2&&form.guardianMobile.replace(/\D/g,'').length>=7;
 async function saveDetails(id:string){
  const profile=await getJson<{revision:number}>(`/api/v1/teacher/students/${id}/admission`);
  const data={className:form.className.trim(),phone:form.phone.trim(),schoolName:form.schoolName.trim(),guardianName:form.guardianName.trim(),relationship:form.relationship.trim(),guardianMobile:form.guardianMobile.trim(),...(studentId?{fullName:form.fullName.trim()}:{})};
  await postJson(`/api/v1/teacher/students/${id}/admission`,{data,expectedRevision:profile.revision},crypto.randomUUID(),'PATCH');
 }
 async function check(){setBusy(true);setError('');
  try{const c=await managementRead<Candidate[]>('admission-dedupe',{name:form.fullName.trim(),phone:form.phone.trim(),guardianMobile:form.guardianMobile.trim()});
   if(c.length){setCandidates(c);return;}await create();}catch(e){setError(friendlyError((e as Error).message));}finally{setBusy(false);}}
 async function create(){setBusy(true);setError('');setCandidates(null);
  const key=JSON.stringify({n:form.fullName.trim()});if(op.current?.key!==key)op.current={key,id:crypto.randomUUID()};
  let id=partial;
  try{if(!id){const r=await postJson('/api/v1/teacher/students/offline',{fullName:form.fullName.trim()},op.current.id) as {studentId:string};id=r.studentId;setPartial(id);}
   try{await saveDetails(id);}catch(e){setError(`The Student record was created, but the details were not saved (${friendlyError((e as Error).message)}). Press “Try again” — nothing will be created twice.`);return;}
   try{sessionStorage.removeItem(DRAFT_KEY);}catch{}onCreated(id);
  }catch(e){setError(friendlyError((e as Error).message));}finally{setBusy(false);}}
 async function update(){if(!studentId)return;setBusy(true);setError('');try{await saveDetails(studentId);onSaved();}catch(e){setError(friendlyError((e as Error).message));}finally{setBusy(false);}}
 const field=(k:keyof Form,label:string,opts:{req?:boolean;type?:string;mode?:'tel'|'text';ph?:string;max?:number}={})=><label className="qa-field"><span>{label}{opts.req&&<b aria-hidden="true"> *</b>}</span>
  <input value={form[k]} required={opts.req} inputMode={opts.mode} type={opts.type??'text'} maxLength={opts.max??160} placeholder={opts.ph} autoComplete="off" onChange={e=>set(k,e.target.value)}/></label>;
 return <div className="qa-step">
  <div className="qa-grid">{field('fullName','Student name',{req:true,ph:'e.g. Tania Islam'})}{field('phone',STUDENT_MOBILE_LABEL,{mode:'tel',max:30,ph:'01XXXXXXXXX'})}
   <ChipField label="Class" required value={form.className} options={CLASSES} otherLabel="Other class" placeholder="e.g. SSC 2027" onChange={v=>set('className',v)}/>
   {field('schoolName','School',{max:200})}{field('guardianName','Guardian name',{req:true})}{field('guardianMobile',GUARDIAN_MOBILE_LABEL,{req:true,mode:'tel',max:30,ph:'01XXXXXXXXX'})}
   <ChipField label="Guardian is the Student's" value={form.relationship} options={RELATIONS} otherLabel="Relation" placeholder="e.g. Uncle" onChange={v=>set('relationship',v)}/></div>
  <p className="qa-wa-hint">{WHATSAPP_HINT}</p>
  {candidates&&<div className="qa-dupes" role="alert"><h4>Is this Student already registered?</h4><ul className="v4-rows">{candidates.map(c=><li key={c.studentId} className="v4-row qa-dupe"><span className="v4-row-name"><strong>{c.name} <small>{c.studentNumber}</small></strong>
    <small>{c.className}{c.guardianName?' · guardian '+c.guardianName:''}</small><small className="of-warn">{c.reasons.map(r=>REASON[r]).join(' · ')}</small></span>
    <button type="button" className="portal-secondary" onClick={()=>onOpenExisting(c.studentId)}>Use this record</button></li>)}</ul>
   <p className="qa-note">A shared guardian mobile is normal for brothers and sisters — it does not mean the same Student.</p>
   <button type="button" className="portal-secondary" disabled={busy} onClick={()=>void create()}>Not the same person — create a new Student</button></div>}
  {error&&<div className="portal-alert" role="alert">{error}</div>}
  <div className="v4-sticky-actions">{studentId?<button type="button" className="portal-primary" disabled={busy||!valid} onClick={()=>void update()}>{busy?'Saving…':'Save and continue'}</button>
   :<button type="button" className="portal-primary" disabled={busy||!valid} onClick={()=>void(partial?create():check())}>{busy?'Checking…':partial?'Try again':'Check and create Student'}</button>}</div>
 </div>;
}

/** Tap a common answer; "Other" opens a short text box. A value that is not one of the options counts as Other. */
function ChipField({label,value,options,onChange,required,otherLabel,placeholder}:{label:string;value:string;options:string[];onChange:(v:string)=>void;required?:boolean;otherLabel:string;placeholder:string}){
 const named=options.filter(o=>o!=='Other');
 const [other,setOther]=useState(()=>!!value&&!named.includes(value));
 const isOther=other||(!!value&&!named.includes(value));
 return <div className="qa-field qa-chipfield" role="group" aria-label={label}><span>{label}{required&&<b aria-hidden="true"> *</b>}</span>
  <div className="qa-chips">{named.map(o=><button key={o} type="button" aria-pressed={value===o&&!isOther} className={value===o&&!isOther?'is-on':''} onClick={()=>{setOther(false);onChange(o);}}>{o}</button>)}
   <button type="button" aria-pressed={isOther} className={isOther?'is-on':''} onClick={()=>{setOther(true);if(named.includes(value))onChange('');}}>Other</button></div>
  {isOther&&<input aria-label={otherLabel} value={value} maxLength={80} placeholder={placeholder} autoComplete="off" autoFocus onChange={e=>onChange(e.target.value)}/>}</div>;
}

function BatchStep({studentId,status,onChanged,onNext}:{studentId:string;status:Status|null;onChanged:()=>void;onNext:()=>void}){
 const [batches,setBatches]=useState<Batch[]|null>(null),[busy,setBusy]=useState(''),[error,setError]=useState('');
 useEffect(()=>{let live=true;managementRead<{batches:Batch[]}>('batches',{limit:50,offset:0}).then(d=>{if(live)setBatches(d.batches.filter(b=>!b.isArchived&&['open','running'].includes(b.status)));}).catch(e=>{if(live)setError(friendlyError((e as Error).message));});return()=>{live=false;};},[]);
 const chosen=new Map((status?.batches??[]).map(b=>[b.batchId,b]));
 async function request(b:Batch){setBusy(b.id);setError('');try{await teacherCommand('requestEnrollment',{input:{studentId,batchId:b.id}});onChanged();}
  catch(e){const m=(e as Error).message;if(/already exists/i.test(m))onChanged();else setError(explain(m));}finally{setBusy('');}}
 return <div className="qa-step">
  <p className="qa-note">Choose one or more batches. This sends an enrollment request; approval happens in the Review step after the batch’s conditions are met.</p>
  {!batches&&!error&&<div className="v4-skeleton" aria-hidden="true"/>}
  <ul className="v4-rows">{batches?.map(b=>{const c=chosen.get(b.id),full=b.availableSeats!==null&&b.availableSeats<=0;
   return <li key={b.id} className={'v4-row qa-batch'+(c?' has-present':'')}><span className="v4-row-name"><strong>{b.name} <small>{b.code}</small></strong>
    <small>{b.monthlyFeeMinor!==null?`Monthly ${taka(String(b.monthlyFeeMinor))}`:'No monthly fee set'}{b.admissionFeeMinor&&Number(b.admissionFeeMinor)>0?` · admission ${taka(String(b.admissionFeeMinor))}`:''}{b.availableSeats!==null?` · ${b.availableSeats} seats left`:''}{!b.admissionOpen?' · admission closed':''}</small></span>
    {c?<span className={'v4-chip '+(c.status==='active'?'is-present':c.status==='pending'?'is-late':'is-absent')}>{c.status==='active'?'Enrolled':c.status==='pending'?'Requested':c.status}</span>
     :<button type="button" className="portal-secondary" disabled={!!busy||full||!b.admissionOpen} onClick={()=>void request(b)}>{busy===b.id?'Adding…':full?'Full':'Add'}</button>}</li>;})}</ul>
  {batches&&batches.length===0&&<p className="v4-empty">No open batches. Open a batch in Management → Batches first.</p>}
  {error&&<div className="portal-alert" role="alert">{error}</div>}
  <div className="v4-sticky-actions"><button type="button" className="portal-primary" disabled={!status?.batches.some(b=>b.status==='pending'||b.status==='active')} onClick={onNext}>Continue to fees</button></div>
 </div>;
}

function FeeStep({studentId,status,onChanged,onNext}:{studentId:string;status:Status|null;onChanged:()=>void;onNext:()=>void}){
 const [busy,setBusy]=useState(''),[error,setError]=useState(''),[withAdmission,setWithAdmission]=useState<Record<string,boolean>>({}),[collecting,setCollecting]=useState(false);
 const month=dhakaMonth(),open=(status?.batches??[]).filter(b=>b.status==='pending'||b.status==='active');
 async function charge(b:BatchGate){setBusy(b.batchId);setError('');
  try{await managementCommand('admission-charge',{studentId,batchId:b.batchId,period:month,includeAdmission:withAdmission[b.batchId]??Number(b.feeRule?.admissionFeeMinor??0)>0});onChanged();}
  catch(e){setError(friendlyError((e as Error).message));}finally{setBusy('');}}
 if(collecting)return <div className="qa-step"><CollectionCounter initialStudentId={studentId} onDone={()=>{setCollecting(false);onNext();}}/>
  <button type="button" className="portal-secondary" onClick={()=>{setCollecting(false);onChanged();}}>Back to fees</button></div>;
 return <div className="qa-step">
  <p className="qa-note">Add this month’s fee for each batch, then collect what the guardian pays now. Only money actually received is recorded; a Student’s “I paid” report counts as nothing until it is verified.</p>
  <ul className="v4-rows">{open.map(b=>{const adm=Number(b.feeRule?.admissionFeeMinor??0),inc=withAdmission[b.batchId]??adm>0;
   return <li key={b.batchId} className={'v4-row qa-fee'+(b.dueCount>0?' has-present':'')}><span className="v4-row-name"><strong>{b.batchName}</strong>
    {b.dueCount>0?<small>Charged {taka(b.chargedMinor)} · paid {taka(b.paidMinor)} · still due {taka(b.outstandingMinor)}{Number(b.pendingClaimMinor)>0?` · reported ${taka(b.pendingClaimMinor)} (not counted)`:''}</small>
     :!b.hasFeeRule?<small className="of-warn">No monthly fee is set for this batch. Set it in Management → Batches → Fees.</small>
     :<small>{month}: monthly {taka(b.feeRule!.monthlyFeeMinor)}{adm>0?` + admission ${taka(b.feeRule!.admissionFeeMinor)}`:''}</small>}
    {b.dueCount===0&&adm>0&&<label className="v4-switch qa-inline"><input type="checkbox" checked={inc} onChange={e=>setWithAdmission(w=>({...w,[b.batchId]:e.target.checked}))}/><span>Include admission fee</span></label>}
    {Number(b.policy.minimumPaidMinor)>0&&<small>Needs at least {taka(b.policy.minimumPaidMinor)} paid before enrollment approval</small>}{b.policy.requireSettled&&<small>Needs all fees paid before enrollment approval</small>}</span>
    {b.dueCount===0&&b.hasFeeRule&&<button type="button" className="portal-secondary" disabled={!!busy} onClick={()=>void charge(b)}>{busy===b.batchId?'Adding…':`Add fee ${taka(Number(b.feeRule!.monthlyFeeMinor)+(inc?adm:0))}`}</button>}</li>;})}</ul>
  {error&&<div className="portal-alert" role="alert">{error}</div>}
  <div className="v4-sticky-actions"><button type="button" className="portal-secondary" disabled={!open.some(b=>Number(b.outstandingMinor)>0)} onClick={()=>setCollecting(true)}>Collect payment now</button>
   <button type="button" className="portal-primary" onClick={onNext}>Continue to review</button></div>
 </div>;
}

function ReviewStep({status,onChanged,onGo,onOpenIdCard}:{status:Status;onChanged:()=>void;onGo:(s:number)=>void;onOpenIdCard?:(id:string)=>void}){
 const [busy,setBusy]=useState(''),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const review=status.gates.review,open=status.batches.filter(b=>b.status==='pending'||b.status==='active');
 async function approveApplication(){setBusy('review');setError('');
  try{const wf=await getJson<{revision:number;details:Record<string,unknown>}>(`/api/v1/teacher/students/${status.studentId}/workflow`);
   const d=wf.details;const data={gender:d.gender??'',guardianEmail:d.guardianEmail??'',previousSchool:d.previousSchool??'',previousClass:d.previousClass??'',previousResult:d.previousResult??'',privateNotes:d.privateNotes??'',
    applicationStatus:'approved',reviewReason:'',documents:Array.isArray(d.documents)?d.documents:[],expectedRevision:wf.revision};
   await postJson(`/api/v1/teacher/students/${status.studentId}/workflow`,{action:'details.save',data},crypto.randomUUID());setNotice('Application approved.');onChanged();}
  catch(e){setError(explain((e as Error).message));}finally{setBusy('');}}
 async function approveEnrollment(b:BatchGate){setBusy(b.batchId);setError('');setNotice('');
  try{await teacherCommand('decideEnrollment',{id:b.enrollmentId,input:{decision:'approve'}});setNotice(`${b.batchName}: enrolled.`);onChanged();}
  catch(e){setError(`${b.batchName}: ${explain((e as Error).message)}`);onChanged();}finally{setBusy('');}}
 const feeOk=(b:BatchGate)=>Number(b.paidMinor)>=Number(b.policy.minimumPaidMinor)&&(!b.policy.requireSettled||(b.dueCount>0&&Number(b.outstandingMinor)===0));
 const gate=(n:number,title:string,state:'ok'|'wait'|'stop'|'info',text:string,action?:ReactNode)=><li className={'qa-gate is-'+state}><span className="qa-gate-n" aria-hidden="true">{state==='ok'?'✓':n}</span>
  <span className="v4-row-name"><strong>{title}</strong><small>{text}</small></span>{action}</li>;
 return <div className="qa-step">
  {status.admitted?<div className="of-done" role="status"><span className="of-done-mark" aria-hidden="true">✓</span><h3>{status.name} is admitted</h3><p>Enrolled in {open.filter(b=>b.status==='active').map(b=>b.batchName).join(', ')}.</p></div>
   :<p className="qa-note"><strong>Not admitted yet.</strong> The Student is admitted only when a batch enrollment is approved. Each condition below is checked by the system and cannot be skipped.</p>}
  <ol className="qa-gates">
   {gate(1,'Application review',review.status==='approved'?'ok':review.status==='rejected'?'stop':'wait',
    status.missing.length?`Missing: ${status.missing.map(m=>({className:'class',guardianName:'guardian name',guardianMobile:'guardian mobile'} as Record<string,string>)[m]??m).join(', ')}`:review.status==='approved'?'Approved':review.status==='rejected'?`Rejected: ${review.reason}`:`Status: ${review.status}`,
    review.status!=='approved'&&(status.missing.length?<button type="button" className="portal-secondary" onClick={()=>onGo(0)}>Complete details</button>
     :<button type="button" className="portal-secondary" disabled={!!busy} onClick={()=>void approveApplication()}>{busy==='review'?'Saving…':'Approve application'}</button>))}
   {gate(2,'Fees',open.length&&open.every(feeOk)?'ok':open.length?'wait':'info',open.length?open.map(b=>`${b.batchName}: paid ${taka(b.paidMinor)}${Number(b.policy.minimumPaidMinor)>0?` of required ${taka(b.policy.minimumPaidMinor)}`:''}${b.policy.requireSettled?' (all fees required)':''}`).join(' · '):'No batch chosen',
    open.some(b=>!feeOk(b))?<button type="button" className="portal-secondary" onClick={()=>onGo(2)}>Fees</button>:undefined)}
   {gate(3,'Enrollment approval',open.length&&open.every(b=>b.status==='active')?'ok':open.length?'wait':'info',open.length?open.map(b=>`${b.batchName}: ${b.status==='active'?'enrolled':'waiting'}`).join(' · '):'Choose a batch first',
    <span className="qa-actions">{open.filter(b=>b.status==='pending').map(b=><button key={b.batchId} type="button" className="portal-primary" disabled={!!busy} onClick={()=>void approveEnrollment(b)}>{busy===b.batchId?'Approving…':`Approve ${b.batchName}`}</button>)}
     {!open.length&&<button type="button" className="portal-secondary" onClick={()=>onGo(1)}>Choose batch</button>}</span>)}
   {gate(4,'Account',status.gates.account.status==='active'&&status.lifecycle==='active'?'ok':'stop',status.gates.account.status==='active'?(status.lifecycle==='active'?'Active Student record':`Lifecycle: ${status.lifecycle}`):`Account: ${status.gates.account.status}`)}
   {gate(5,'Portal login (optional)',status.gates.login.state==='linked'?'ok':'info',status.gates.login.state==='linked'?`Signed up with ${status.gates.login.email}`:status.gates.login.state==='invited'?`Invitation sent to ${status.gates.login.email}`:'No login yet. The Student can use the ID card now; set up a login later from the Student profile.')}
  </ol>
  {notice&&<div className="portal-success" role="status">{notice}</div>}{error&&<div className="portal-alert" role="alert">{error}</div>}
  {onOpenIdCard&&<div className="v4-idcard-actions"><button type="button" className="portal-secondary" onClick={()=>onOpenIdCard(status.studentId)}>Print ID card</button></div>}
 </div>;
}
