'use client';
import Image from 'next/image';
import {RoundPhotoPreview} from './RoundPhotoPreview';
import {GUARDIAN_MOBILE_LABEL,STUDENT_MOBILE_LABEL,WHATSAPP_HINT} from './contactLabels';
import {useEffect,useRef,useState} from 'react';
import {readApiJson,MAX_UPLOAD_BYTES} from '@/client/api-response.mjs';
import {friendlyError,managementCommand,managementRead,taka} from '@/client/management-api';
import {teacherCommand} from '@/client/teacher-management.mjs';
import {shrinkImage} from '@/client/shrink-image';
import {BUILTIN_CLASSES,classKey,classOptions,normalizeClassName} from '@/client/batch-classes.mjs';
import './quick-admission.css';
import './one-step-admission.css';

type Batch={id:string;code:string;name:string;status:string;admissionOpen:boolean;isArchived:boolean;academicLevel?:string;monthlyFeeMinor:string|number|null;admissionFeeMinor:string|number|null;availableSeats:number|null};
/** Admission fee for one batch: the full fee, a discount (৳ or %), or none. A discount or none needs a reason. */
type Choice={mode:'full'|'discount'|'waive';kind:'amount'|'percent';value:string;reason:string};
type PriorFee={batchId:string;batchName:string;admissionMinor:string;waivedMinor:string};
type Line={batchId:string;batchName:string;enrolled:boolean;dueMinor:number;note:string};
type Candidate={studentId:string;name:string;studentNumber:string;className:string;guardianName:string;reasons:string[]};
type Due={dueId:string;batchName:string;billPeriod:string;outstandingMinor:string};
type Result={studentId:string;name:string;studentNumber:string;lines:Line[];dueMinor:number;paidMinor:number};
const GENDERS:[string,string][]=[['male','Male'],['female','Female'],['other','Other']];
const RELATIONS=['Father','Mother','Brother','Sister','Other'];
const dhakaMonth=()=>new Date(Date.now()+6*3600000).toISOString().slice(0,7);
const METHODS:[string,string][]=[['cash','Cash'],['mobile_banking','bKash / Nagad'],['bank','Bank']];
const FULL:Choice={mode:'full',kind:'amount',value:'',reason:''};
const MODES:[Choice['mode'],string][]=[['full','Full'],['discount','Discount'],['waive','None']];
const num=(v:string|number|null|undefined)=>Number(v??0)||0;
/** Admission fee after the choice, in paisa (same rounding as the database). */
export function admissionAfter(fee:number,c:Choice){
 if(c.mode==='waive')return 0;if(c.mode==='full')return fee;
 const v=Number(c.value);if(!(v>0))return fee;
 return c.kind==='percent'?Math.max(0,fee-Math.round(fee*Math.min(v,100)/100)):Math.max(0,fee-Math.min(Math.round(v*100),fee));
}
function choiceProblem(c:Choice,fee:number){
 if(c.mode==='full'||fee<=0)return '';
 if(c.reason.trim().length<5)return 'reason (5+ letters)';
 if(c.mode==='discount'){const v=Number(c.value);if(!(v>0)||(c.kind==='percent'&&v>100)||(c.kind==='amount'&&Math.round(v*100)>fee))return 'discount amount';}
 return '';
}
const EMPTY={fullName:'',gender:'',className:'',phone:'',schoolName:'',guardianName:'',relationship:'Father',guardianMobile:'',paid:'',method:'cash',reference:''};

async function call(path:string,body:unknown,method='POST'){
 const r=await fetch(path,{method,credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json','x-musa-ui':'1','Idempotency-Key':crypto.randomUUID()},body:JSON.stringify(body)});
 const j=await readApiJson(r,{rejectHttpErrors:false}) as {success?:boolean;data?:unknown;error?:{code?:string}}|null;
 if(!r.ok||!j?.success)throw new Error(j?.error?.code??`HTTP_${r.status}`);return j.data;
}
async function read<T>(path:string):Promise<T>{const r=await fetch(path,{credentials:'same-origin',cache:'no-store'});const j=await readApiJson(r,{rejectHttpErrors:false}) as {success?:boolean;data?:T;error?:{code?:string}}|null;
 if(!r.ok||!j?.success)throw new Error(j?.error?.code??`HTTP_${r.status}`);return j.data as T;}
function Chips({label,value,options,onChange,required}:{label:string;value:string;options:[string,string][];onChange:(v:string)=>void;required?:boolean}){
 return <div className="qa-field qa-chipfield" role="radiogroup" aria-label={label}><span>{label}{required&&<b aria-hidden="true"> *</b>}</span>
  <div className="qa-chips">{options.map(([v,l])=><button key={v} type="button" role="radio" aria-checked={value===v} className={value===v?'is-on':''} onClick={()=>onChange(v)}>{l}</button>)}</div></div>;
}

/** New admission in one form: Student, guardian, batch and (optionally) the money paid now. One button does every step. */
/** Details from a website application, to start the form with. The office checks and completes them as usual. */
export type AdmissionPrefill={fullName:string;gender:string;className:string;phone:string;schoolName:string;guardianName:string;relationship:string;guardianMobile:string;batchId:string};
export function OneStepAdmission({onOpenIdCard,onCollect,prefill,onAdmitted}:{onOpenIdCard?:(id:string)=>void;onCollect?:(id:string)=>void;prefill?:AdmissionPrefill;onAdmitted?:(studentId:string)=>void}){
 const [f,setF]=useState(()=>prefill?{...EMPTY,fullName:prefill.fullName,gender:prefill.gender,className:prefill.className,phone:prefill.phone,schoolName:prefill.schoolName,
  guardianName:prefill.guardianName,relationship:RELATIONS.includes(prefill.relationship)?prefill.relationship:'Other',guardianMobile:prefill.guardianMobile}:EMPTY),[photo,setPhoto]=useState<File|null>(null),[batches,setBatches]=useState<Batch[]>([]),[busy,setBusy]=useState(''),[error,setError]=useState('');
 const [candidates,setCandidates]=useState<Candidate[]|null>(null),[result,setResult]=useState<Result|null>(null);
 const created=useRef<string|null>(null);
 const [picked,setPicked]=useState<string[]>(()=>prefill?.batchId?[prefill.batchId]:[]),[choices,setChoices]=useState<Record<string,Choice>>({}),[allBatches,setAllBatches]=useState(false);
 const [examFees,setExamFees]=useState<Record<string,number>>({}),[existing,setExisting]=useState<{id:string;name:string;prior:PriorFee[]}|null>(null);
 const [photoChoice,setPhotoChoice]=useState<File|null>(null),[photoUrl,setPhotoUrl]=useState('');
 const choosePhoto=(file:File|null)=>{setPhoto(file);setPhotoUrl(old=>{if(old)URL.revokeObjectURL(old);return file?URL.createObjectURL(file):'';});};
 useEffect(()=>{let live=true;managementRead<{batches:Batch[]}>('batches',{limit:50,offset:0}).then(d=>{if(live)setBatches(d.batches.filter(b=>!b.isArchived&&b.admissionOpen&&['open','running'].includes(b.status)));}).catch(()=>{});return()=>{live=false;};},[]);
 const set=(k:keyof typeof EMPTY,v:string)=>setF(x=>({...x,[k]:v}));
 // Exam fee of each chosen batch (shown in the month's total).
 useEffect(()=>{const need=picked.filter(id=>!(id in examFees));if(!need.length)return;let live=true;
  Promise.all(need.map(id=>managementRead<{currentMinor:string}>('batch-exam-fee',{batchId:id}).then(r=>[id,num(r.currentMinor)] as const).catch(()=>[id,0] as const)))
   .then(rows=>{if(live)setExamFees(x=>({...x,...Object.fromEntries(rows)}));});return()=>{live=false;};},[picked,examFees]);
 const classList=classOptions(batches.map(b=>b.academicLevel??'').filter(Boolean));
 const chosen=picked.map(id=>batches.find(b=>b.id===id)).filter(Boolean) as Batch[];
 const choiceOf=(id:string)=>choices[id]??FULL;
 const setChoice=(id:string,c:Partial<Choice>)=>setChoices(x=>({...x,[id]:{...(x[id]??FULL),...c}}));
 const togglePick=(id:string)=>setPicked(x=>x.includes(id)?x.filter(v=>v!==id):[...x,id]);
 const classKeyNow=classKey(normalizeClassName(f.className,classList));
 const shown=batches.filter(b=>allBatches||!classKeyNow||picked.includes(b.id)||classKey(normalizeClassName(b.academicLevel??'',classList))===classKeyNow);
 const hidden=batches.length-shown.length;
 const lineOf=(b:Batch)=>{const adm=admissionAfter(num(b.admissionFeeMinor),choiceOf(b.id)),monthly=num(b.monthlyFeeMinor),exam=examFees[b.id]??0;return {adm,monthly,exam,total:adm+monthly+exam};};
 const fee=chosen.reduce((sum,b)=>sum+lineOf(b).total,0),paidMinor=Math.round(Number(f.paid||0)*100);
 const choiceIssues=chosen.map(b=>{const p=choiceProblem(choiceOf(b.id),num(b.admissionFeeMinor));return p?`${b.name}: admission fee ${p}`:'';}).filter(Boolean);
 const missing=[f.fullName.trim().length<2&&'Student name',!f.gender&&'Gender',!f.className.trim()&&'Class',f.guardianName.trim().length<2&&'Guardian name',f.guardianMobile.replace(/\D/g,'').length<11&&'Guardian mobile (11 digits)',!chosen.length&&'Batch',...choiceIssues,
  (f.paid&&!(paidMinor>0))&&'Amount paid',(paidMinor>0&&f.method!=='cash'&&f.reference.trim().length<3)&&'Transaction ID'].filter(Boolean) as string[];
 async function start(){if(missing.length){setError('Please fill: '+missing.join(', ')+'.');return;}setError('');setBusy('Checking…');
  try{if(existing){await admit(existing.id);return;}
   if(!created.current){const c=await managementRead<Candidate[]>('admission-dedupe',{name:f.fullName.trim(),phone:f.phone.trim(),guardianMobile:f.guardianMobile.trim()});if(c.length){setCandidates(c);setBusy('');return;}}
   await admit(null);}catch(e){setError(friendlyError((e as Error).message));setBusy('');}}
 /** An existing Student: show where an admission fee is already on the bills, so the office can choose for the new batch. */
 async function pickRecord(c:Candidate){setCandidates(null);setError('');setBusy('Checking earlier admission fees…');
  let prior:PriorFee[]=[];try{prior=(await managementRead<PriorFee[]>('student-admission-fees',{studentId:c.studentId})).filter(p=>!picked.includes(p.batchId)&&num(p.admissionMinor)>0);}catch{/* read not available yet */}
  setBusy('');
  if(prior.length){setExisting({id:c.studentId,name:c.name,prior});return;}
  await admit(c.studentId);}
 /** Every step uses the existing audited commands; a retry continues where it stopped (nothing is created twice). */
 async function admit(existingId:string|null){setCandidates(null);setError('');
  try{let id=existingId??created.current;
   if(!id){setBusy('Creating the Student…');id=(await call('/api/v1/teacher/students/offline',{fullName:f.fullName.trim()}) as {studentId:string}).studentId;created.current=id;}
   setBusy('Saving details…');
   let photoMediaId:string|null=null;
   if(photo){const file=await shrinkImage(photo,640,0.8);if(file.size>MAX_UPLOAD_BYTES)throw new Error('The photo is larger than 4 MB.');
    const r=await fetch('/api/v1/teacher/website/media/upload',{method:'POST',headers:{'Content-Type':file.type,'x-musa-ui':'1','Idempotency-Key':crypto.randomUUID(),'x-media-id':crypto.randomUUID(),'x-media-alt':'Student profile photograph'},body:file});
    const j=await readApiJson(r,{rejectHttpErrors:false}) as {success?:boolean;data?:{id?:string}}|null;if(!r.ok||!j?.success||!j.data?.id)throw new Error('PHOTO_UPLOAD_FAILED');photoMediaId=j.data.id;}
   const profile=await read<{revision:number}>(`/api/v1/teacher/students/${id}/admission`);
   await call(`/api/v1/teacher/students/${id}/admission`,{data:{className:f.className.trim(),phone:f.phone.trim(),schoolName:f.schoolName.trim(),guardianName:f.guardianName.trim(),relationship:f.relationship.trim(),guardianMobile:f.guardianMobile.trim(),...(existingId?{fullName:f.fullName.trim()}:{}),...(photoMediaId?{photoMediaId}:{})},expectedRevision:profile.revision},'PATCH');
   // Gender and the application approval (the office is admitting the Student in person).
   const wf=await read<{revision:number;details:Record<string,unknown>}>(`/api/v1/teacher/students/${id}/workflow`);const d=wf.details;
   await call(`/api/v1/teacher/students/${id}/workflow`,{action:'details.save',data:{gender:f.gender,guardianEmail:d.guardianEmail??'',previousSchool:d.previousSchool??'',previousClass:d.previousClass??'',previousResult:d.previousResult??'',privateNotes:d.privateNotes??'',
    applicationStatus:'approved',reviewReason:'',documents:Array.isArray(d.documents)?d.documents:[],expectedRevision:wf.revision}});
   const month=dhakaMonth();
   for(const b of chosen){const c=choiceOf(b.id),feeSet=c.mode!=='full'&&num(b.admissionFeeMinor)>0;
    const saveChoice=()=>managementCommand('admission-fee-choice',{studentId:id,batchId:b.id,mode:c.mode,...(c.mode==='discount'?{valueKind:c.kind,valueMinor:c.kind==='percent'?Math.round(Number(c.value)):Math.round(Number(c.value)*100)}:{}),reason:c.reason.trim()});
    setBusy(`Adding to ${b.name}…`);
    // The choice is saved first, so the admission fee is lowered the moment it is added to the bill.
    if(feeSet)await saveChoice();
    try{await teacherCommand('requestEnrollment',{input:{studentId:id,batchId:b.id}});}catch(e){if(!/already exists/i.test((e as Error).message))throw e;}
    // Make sure this month's bill exists (the admission fee is added automatically with it).
    try{await managementCommand('admission-charge',{studentId:id,batchId:b.id,period:month,includeAdmission:true});}catch{/* no fee rule or already billed */}
    if(feeSet)await saveChoice();}
   let paid=0;
   if(paidMinor>0){setBusy('Recording the payment…');
    const fees=await managementRead<{dues:Due[]}>('collection-student',{studentId:id});let left=paidMinor;const allocations:{dueId:string;amountMinor:number}[]=[];
    for(const due of fees.dues){if(left<=0)break;const take=Math.min(left,Number(due.outstandingMinor));if(take>0){allocations.push({dueId:due.dueId,amountMinor:take});left-=take;}}
    if(!allocations.length)throw new Error('NOTHING_TO_PAY');if(left>0)throw new Error('PAYMENT_EXCEEDS_BALANCE');
    await managementCommand('collect-payment',{studentId:id,allocations,totalMinor:paidMinor,method:f.method,reference:f.reference.trim()});paid=paidMinor;}
   setBusy('Approving…');
   type Status={studentNumber:string;batches:{enrollmentId:string;batchId:string;batchName:string;status:string;outstandingMinor:string}[]};
   const status=await managementRead<Status>('admission-status',{studentId:id});const lines:Line[]=[];
   for(const b of chosen){const row=status.batches.find(x=>x.batchId===b.id);let enrolled=row?.status==='active',note='';
    if(row&&!enrolled){try{await teacherCommand('decideEnrollment',{id:row.enrollmentId,input:{decision:'approve'}});enrolled=true;}
     catch(e){note=/admission fee|verified payment|outstanding/i.test((e as Error).message)?'Approved when the required fee is paid (Settings → Admission rules).':friendlyError((e as Error).message);}}
    lines.push({batchId:b.id,batchName:b.name,enrolled,dueMinor:0,note});}
   const after=await managementRead<Status>('admission-status',{studentId:id});
   for(const l of lines)l.dueMinor=num(after.batches.find(x=>x.batchId===l.batchId)?.outstandingMinor);
   onAdmitted?.(id);
   setResult({studentId:id,name:f.fullName.trim()||existing?.name||'',studentNumber:after.studentNumber,lines,paidMinor:paid,dueMinor:lines.reduce((t,l)=>t+l.dueMinor,0)});
   setPicked([]);setChoices({});setExisting(null);setAllBatches(false);
   setF(EMPTY);choosePhoto(null);created.current=null;
  }catch(e){setError(friendlyError((e as Error).message)+(created.current?' The Student record is saved — press “Admit Student” again to continue.':''));}
  finally{setBusy('');}
 }
 if(result)return <section className="osa-done" aria-live="polite">
  <span className="of-done-mark" aria-hidden="true">✓</span><h3>{result.name} is {result.lines.some(l=>l.enrolled)?'admitted':'registered'}</h3>
  <dl className="osa-facts"><div><dt>Student ID</dt><dd>{result.studentNumber||'—'}</dd></div>
   <div><dt>Paid now</dt><dd>{taka(String(result.paidMinor))}</dd></div><div><dt>Still due</dt><dd className={result.dueMinor>0?'is-due':''}>{taka(String(result.dueMinor))}</dd></div></dl>
  <ul className="osa-lines">{result.lines.map(l=><li key={l.batchId}><b>{l.batchName}</b><span>{l.enrolled?'Admitted':'Waiting'}{l.dueMinor>0?` · ${taka(String(l.dueMinor))} due`:''}</span>{l.note&&<small>{l.note}</small>}</li>)}</ul>
  <div className="osa-actions">{onOpenIdCard&&<button type="button" className="portal-secondary" onClick={()=>onOpenIdCard(result.studentId)}>🪪 Print ID card</button>}
   {result.dueMinor>0&&onCollect&&<button type="button" className="portal-secondary" onClick={()=>onCollect(result.studentId)}>৳ Collect fee</button>}
   <button type="button" className="portal-primary" onClick={()=>setResult(null)}>+ Admit another Student</button></div>
 </section>;
 const field=(k:keyof typeof EMPTY,label:string,o:{req?:boolean;mode?:'tel'|'decimal';ph?:string;max?:number}={})=><label className="qa-field"><span>{label}{o.req&&<b aria-hidden="true"> *</b>}</span>
  <input value={f[k]} required={o.req} inputMode={o.mode} maxLength={o.max??160} placeholder={o.ph} autoComplete="off" onChange={e=>set(k,e.target.value)}/></label>;
 return <form className="osa" onSubmit={e=>{e.preventDefault();void start();}} noValidate>
  <fieldset disabled={!!busy}>
   <h4 className="osa-h">Student</h4>
   <div className="qa-grid">{field('fullName','Student name',{req:true,ph:'e.g. Tania Islam'})}
    <Chips label="Gender" required value={f.gender} options={GENDERS} onChange={v=>set('gender',v)}/>
    <Chips label="Class" required value={f.className} options={BUILTIN_CLASSES.map(c=>[c,c] as [string,string])} onChange={v=>set('className',v)}/>
    {field('phone',STUDENT_MOBILE_LABEL,{mode:'tel',max:30,ph:'01XXXXXXXXX'})}{field('schoolName','School / college',{max:200})}
    <div className="qa-field osa-photo"><span>Photo (optional)</span><div className="osa-photo-row">{photoUrl&&<Image unoptimized className="osa-photo-thumb" src={photoUrl} width={52} height={52} alt="Chosen Student photo"/>}<label className="portal-secondary osa-photo-pick">{photo?'Change photo':'Choose photo'}<input type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>{const file=e.target.files?.[0];if(file)setPhotoChoice(file);e.target.value='';}}/></label>{photo&&<button type="button" className="portal-text-button" onClick={()=>choosePhoto(null)}>Remove</button>}</div><small>{photo?'Shown round in the profile and on the ID card.':'Without a photo the ID card shows a placeholder.'}</small></div></div>
    {photoChoice&&<RoundPhotoPreview file={photoChoice} name={f.fullName} onUse={file=>{choosePhoto(file);setPhotoChoice(null);}} onCancel={()=>setPhotoChoice(null)}/>}
   <h4 className="osa-h">Guardian</h4>
   <div className="qa-grid">{field('guardianName','Guardian name',{req:true})}{field('guardianMobile',GUARDIAN_MOBILE_LABEL,{req:true,mode:'tel',max:30,ph:'01XXXXXXXXX'})}
    <Chips label="Guardian is the Student's" value={f.relationship} options={RELATIONS.map(r=>[r,r] as [string,string])} onChange={v=>set('relationship',v)}/></div>
   <p className="qa-wa-hint">{WHATSAPP_HINT}</p>
   <h4 className="osa-h">Batches and payment</h4>
   {existing&&<p className="osa-warn" role="status"><b>{existing.name}</b> already has an admission fee in {existing.prior.map(p=>`${p.batchName} (${taka(p.admissionMinor)}${num(p.waivedMinor)>0?`, ${taka(p.waivedMinor)} off`:''})`).join(', ')}. Choose the admission fee for the new batch below, then press “Admit Student”.</p>}
   <div className="osa-batches" role="group" aria-label="Batches">
    {!batches.length&&<p className="qa-note">No batch is open for admission.</p>}
    {shown.map(b=>{const on=picked.includes(b.id),full=b.availableSeats!==null&&b.availableSeats<=0&&!on,c=choiceOf(b.id),admFee=num(b.admissionFeeMinor),l=lineOf(b);
     return <div key={b.id} className={'osa-batch'+(on?' is-on':'')}>
      <label className="osa-batch-pick"><input type="checkbox" checked={on} disabled={full} onChange={()=>togglePick(b.id)}/>
       <span><b>{b.name}</b><small>{b.academicLevel?b.academicLevel+' · ':''}Monthly {taka(String(num(b.monthlyFeeMinor)))}{b.availableSeats!==null?` · ${full?'full':b.availableSeats+' seats left'}`:''}</small></span></label>
      {on&&<div className="osa-batch-fees">
       <p>Monthly {taka(String(l.monthly))}{l.exam>0?` + exam ${taka(String(l.exam))}`:''}{admFee>0?` + admission ${taka(String(l.adm))}`:''} = <b>{taka(String(l.total))}</b> this month</p>
       {admFee>0&&<><Chips label={`Admission fee (${taka(String(admFee))})`} value={c.mode} options={MODES} onChange={v=>setChoice(b.id,{mode:v as Choice['mode']})}/>
        {c.mode==='discount'&&<div className="osa-discount"><label className="qa-field"><span>Discount</span><input inputMode="decimal" maxLength={12} value={c.value} placeholder={c.kind==='percent'?'e.g. 50':'e.g. 500'} onChange={e=>setChoice(b.id,{value:e.target.value})}/></label>
         <Chips label="In" value={c.kind} options={[['amount','৳'],['percent','%']]} onChange={v=>setChoice(b.id,{kind:v as Choice['kind']})}/></div>}
        {c.mode!=='full'&&<label className="qa-field"><span>Reason<b aria-hidden="true"> *</b></span><input value={c.reason} maxLength={300} placeholder={c.mode==='waive'?'e.g. Sibling already admitted':'e.g. Early admission'} onChange={e=>setChoice(b.id,{reason:e.target.value})}/></label>}</>}
      </div>}
     </div>;})}
    {hidden>0&&<button type="button" className="portal-text-button" onClick={()=>setAllBatches(true)}>Show all batches ({hidden} more for other classes)</button>}
   </div>
   {chosen.length>1&&<p className="osa-total">{chosen.length} batches · this month <b>{taka(String(fee))}</b></p>}
   <div className="qa-grid">
    {field('paid','Paid now (৳, optional)',{mode:'decimal',max:12,ph:fee?String(fee/100):'0'})}
    {paidMinor>0&&<Chips label="Paid by" value={f.method} options={METHODS} onChange={v=>set('method',v)}/>}
    {paidMinor>0&&f.method!=='cash'&&field('reference','Transaction ID',{req:true,max:64,ph:'e.g. 8N7A6B5C4D'})}</div>
  </fieldset>
  {candidates&&<div className="qa-dupes" role="alert"><h4>Is this Student already registered?</h4><ul className="v4-rows">{candidates.map(c=><li key={c.studentId} className="v4-row qa-dupe"><span className="v4-row-name"><strong>{c.name} <small>{c.studentNumber}</small></strong><small>{c.className}{c.guardianName?' · guardian '+c.guardianName:''}</small></span>
    <button type="button" className="portal-secondary" onClick={()=>void pickRecord(c)}>Use this record</button></li>)}</ul>
   <button type="button" className="portal-secondary" onClick={()=>{setExisting(null);void admit(null);}}>Not the same person — create a new Student</button></div>}
  {error&&<div className="portal-alert" role="alert">{error}</div>}
  <div className="v4-sticky-actions"><button className="portal-primary osa-submit" disabled={!!busy}>{busy||'✓ Admit Student'}</button></div>
 </form>;
}
