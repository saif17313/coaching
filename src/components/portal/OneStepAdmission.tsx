'use client';
import Image from 'next/image';
import {RoundPhotoPreview} from './RoundPhotoPreview';
import {GUARDIAN_MOBILE_LABEL,STUDENT_MOBILE_LABEL,WHATSAPP_HINT} from './contactLabels';
import {useEffect,useRef,useState} from 'react';
import {readApiJson,MAX_UPLOAD_BYTES} from '@/client/api-response.mjs';
import {friendlyError,managementCommand,managementRead,taka} from '@/client/management-api';
import {teacherCommand} from '@/client/teacher-management.mjs';
import {shrinkImage} from '@/client/shrink-image';
import './quick-admission.css';
import './one-step-admission.css';

type Batch={id:string;code:string;name:string;status:string;admissionOpen:boolean;isArchived:boolean;monthlyFeeMinor:string|number|null;admissionFeeMinor:string|number|null;availableSeats:number|null};
type Candidate={studentId:string;name:string;studentNumber:string;className:string;guardianName:string;reasons:string[]};
type Due={dueId:string;batchName:string;billPeriod:string;outstandingMinor:string};
type Result={studentId:string;name:string;studentNumber:string;batchName:string;enrolled:boolean;dueMinor:number;paidMinor:number;note:string};
const GENDERS:[string,string][]=[['male','Male'],['female','Female'],['other','Other']];
const CLASSES=['Eight','Nine','Ten','HSC'],RELATIONS=['Father','Mother','Brother','Sister','Other'];
const dhakaMonth=()=>new Date(Date.now()+6*3600000).toISOString().slice(0,7);
const METHODS:[string,string][]=[['cash','Cash'],['mobile_banking','bKash / Nagad'],['bank','Bank']];
const EMPTY={fullName:'',gender:'',className:'',phone:'',schoolName:'',guardianName:'',relationship:'Father',guardianMobile:'',batchId:'',paid:'',method:'cash',reference:''};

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
export function OneStepAdmission({onOpenIdCard,onCollect}:{onOpenIdCard?:(id:string)=>void;onCollect?:(id:string)=>void}){
 const [f,setF]=useState(EMPTY),[photo,setPhoto]=useState<File|null>(null),[batches,setBatches]=useState<Batch[]>([]),[busy,setBusy]=useState(''),[error,setError]=useState('');
 const [candidates,setCandidates]=useState<Candidate[]|null>(null),[result,setResult]=useState<Result|null>(null);
 const created=useRef<string|null>(null),[otherClass,setOtherClass]=useState(false);
 const [photoChoice,setPhotoChoice]=useState<File|null>(null),[photoUrl,setPhotoUrl]=useState('');
 const choosePhoto=(file:File|null)=>{setPhoto(file);setPhotoUrl(old=>{if(old)URL.revokeObjectURL(old);return file?URL.createObjectURL(file):'';});};
 useEffect(()=>{let live=true;managementRead<{batches:Batch[]}>('batches',{limit:50,offset:0}).then(d=>{if(live)setBatches(d.batches.filter(b=>!b.isArchived&&b.admissionOpen&&['open','running'].includes(b.status)));}).catch(()=>{});return()=>{live=false;};},[]);
 const set=(k:keyof typeof EMPTY,v:string)=>setF(x=>({...x,[k]:v}));
 const batch=batches.find(b=>b.id===f.batchId),paidMinor=Math.round(Number(f.paid||0)*100);
 const fee=batch?Number(batch.admissionFeeMinor??0)+Number(batch.monthlyFeeMinor??0):0;
 const missing=[f.fullName.trim().length<2&&'Student name',!f.gender&&'Gender',!f.className.trim()&&'Class',f.guardianName.trim().length<2&&'Guardian name',f.guardianMobile.replace(/\D/g,'').length<11&&'Guardian mobile (11 digits)',!f.batchId&&'Batch',
  (f.paid&&!(paidMinor>0))&&'Amount paid',(paidMinor>0&&f.method!=='cash'&&f.reference.trim().length<3)&&'Transaction ID'].filter(Boolean) as string[];
 async function start(){if(missing.length){setError('Please fill: '+missing.join(', ')+'.');return;}setError('');setBusy('Checking…');
  try{if(!created.current){const c=await managementRead<Candidate[]>('admission-dedupe',{name:f.fullName.trim(),phone:f.phone.trim(),guardianMobile:f.guardianMobile.trim()});if(c.length){setCandidates(c);setBusy('');return;}}
   await admit(null);}catch(e){setError(friendlyError((e as Error).message));setBusy('');}}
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
   setBusy('Adding to the batch…');
   try{await teacherCommand('requestEnrollment',{input:{studentId:id,batchId:f.batchId}});}catch(e){if(!/already exists/i.test((e as Error).message))throw e;}
   // Make sure this month's bill exists (the admission fee is added automatically with it).
   const month=dhakaMonth();
   try{await managementCommand('admission-charge',{studentId:id,batchId:f.batchId,period:month,includeAdmission:true});}catch{/* no fee rule or already billed */}
   let paid=0;
   if(paidMinor>0){setBusy('Recording the payment…');
    const fees=await managementRead<{dues:Due[]}>('collection-student',{studentId:id});let left=paidMinor;const allocations:{dueId:string;amountMinor:number}[]=[];
    for(const due of fees.dues){if(left<=0)break;const take=Math.min(left,Number(due.outstandingMinor));if(take>0){allocations.push({dueId:due.dueId,amountMinor:take});left-=take;}}
    if(!allocations.length)throw new Error('NOTHING_TO_PAY');if(left>0)throw new Error('PAYMENT_EXCEEDS_BALANCE');
    await managementCommand('collect-payment',{studentId:id,allocations,totalMinor:paidMinor,method:f.method,reference:f.reference.trim()});paid=paidMinor;}
   setBusy('Approving…');
   let enrolled=false,note='';
   const status=await managementRead<{studentNumber:string;batches:{enrollmentId:string;batchId:string;batchName:string;status:string;outstandingMinor:string}[]}>('admission-status',{studentId:id});
   const row=status.batches.find(b=>b.batchId===f.batchId);
   if(row?.status==='active')enrolled=true;
   else if(row){try{await teacherCommand('decideEnrollment',{id:row.enrollmentId,input:{decision:'approve'}});enrolled=true;}
    catch(e){note=/admission fee|verified payment|outstanding/i.test((e as Error).message)?'Enrollment will be approved when the required fee is paid (Settings → Admission rules).':friendlyError((e as Error).message);}}
   const after=await managementRead<{studentNumber:string;batches:{batchId:string;outstandingMinor:string}[]}>('admission-status',{studentId:id});
   setResult({studentId:id,name:f.fullName.trim(),studentNumber:after.studentNumber,batchName:batch?.name??'',enrolled,paidMinor:paid,dueMinor:Number(after.batches.find(b=>b.batchId===f.batchId)?.outstandingMinor??0),note});
   setF(EMPTY);choosePhoto(null);setOtherClass(false);created.current=null;
  }catch(e){setError(friendlyError((e as Error).message)+(created.current?' The Student record is saved — press “Admit Student” again to continue.':''));}
  finally{setBusy('');}
 }
 if(result)return <section className="osa-done" aria-live="polite">
  <span className="of-done-mark" aria-hidden="true">✓</span><h3>{result.name} is {result.enrolled?'admitted':'registered'}</h3>
  <dl className="osa-facts"><div><dt>Student ID</dt><dd>{result.studentNumber||'—'}</dd></div><div><dt>Batch</dt><dd>{result.batchName}{result.enrolled?'':' (waiting)'}</dd></div>
   <div><dt>Paid now</dt><dd>{taka(String(result.paidMinor))}</dd></div><div><dt>Still due</dt><dd className={result.dueMinor>0?'is-due':''}>{taka(String(result.dueMinor))}</dd></div></dl>
  {result.note&&<p className="qa-note">{result.note}</p>}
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
    <Chips label="Class" required value={otherClass?'__other':f.className} options={[...CLASSES.map(c=>[c,c] as [string,string]),['__other','Other']]} onChange={v=>{setOtherClass(v==='__other');set('className',v==='__other'?'':v);}}/>
    {otherClass&&field('className','Which class?',{req:true,max:80,ph:'e.g. Class 7'})}
    {field('phone',STUDENT_MOBILE_LABEL,{mode:'tel',max:30,ph:'01XXXXXXXXX'})}{field('schoolName','School / college',{max:200})}
    <div className="qa-field osa-photo"><span>Photo (optional)</span><div className="osa-photo-row">{photoUrl&&<Image unoptimized className="osa-photo-thumb" src={photoUrl} width={52} height={52} alt="Chosen Student photo"/>}<label className="portal-secondary osa-photo-pick">{photo?'Change photo':'Choose photo'}<input type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>{const file=e.target.files?.[0];if(file)setPhotoChoice(file);e.target.value='';}}/></label>{photo&&<button type="button" className="portal-text-button" onClick={()=>choosePhoto(null)}>Remove</button>}</div><small>{photo?'Shown round in the profile and on the ID card.':'Without a photo the ID card shows a placeholder.'}</small></div></div>
    {photoChoice&&<RoundPhotoPreview file={photoChoice} name={f.fullName} onUse={file=>{choosePhoto(file);setPhotoChoice(null);}} onCancel={()=>setPhotoChoice(null)}/>}
   <h4 className="osa-h">Guardian</h4>
   <div className="qa-grid">{field('guardianName','Guardian name',{req:true})}{field('guardianMobile',GUARDIAN_MOBILE_LABEL,{req:true,mode:'tel',max:30,ph:'01XXXXXXXXX'})}
    <Chips label="Guardian is the Student's" value={f.relationship} options={RELATIONS.map(r=>[r,r] as [string,string])} onChange={v=>set('relationship',v)}/></div>
   <p className="qa-wa-hint">{WHATSAPP_HINT}</p>
   <h4 className="osa-h">Batch and payment</h4>
   <div className="qa-grid"><label className="qa-field"><span>Batch<b aria-hidden="true"> *</b></span><select value={f.batchId} onChange={e=>set('batchId',e.target.value)}><option value="">Choose a batch</option>
     {batches.map(b=><option key={b.id} value={b.id} disabled={b.availableSeats!==null&&b.availableSeats<=0}>{b.name}{b.availableSeats!==null?` · ${b.availableSeats} seats left`:''}</option>)}</select>
     {batch&&<small>Admission {taka(String(batch.admissionFeeMinor??0))} + monthly {taka(String(batch.monthlyFeeMinor??0))} = <b>{taka(String(fee))}</b> this month</small>}</label>
    {field('paid','Paid now (৳, optional)',{mode:'decimal',max:12,ph:fee?String(fee/100):'0'})}
    {paidMinor>0&&<Chips label="Paid by" value={f.method} options={METHODS} onChange={v=>set('method',v)}/>}
    {paidMinor>0&&f.method!=='cash'&&field('reference','Transaction ID',{req:true,max:64,ph:'e.g. 8N7A6B5C4D'})}</div>
  </fieldset>
  {candidates&&<div className="qa-dupes" role="alert"><h4>Is this Student already registered?</h4><ul className="v4-rows">{candidates.map(c=><li key={c.studentId} className="v4-row qa-dupe"><span className="v4-row-name"><strong>{c.name} <small>{c.studentNumber}</small></strong><small>{c.className}{c.guardianName?' · guardian '+c.guardianName:''}</small></span>
    <button type="button" className="portal-secondary" onClick={()=>void admit(c.studentId)}>Use this record</button></li>)}</ul>
   <button type="button" className="portal-secondary" onClick={()=>void admit(null)}>Not the same person — create a new Student</button></div>}
  {error&&<div className="portal-alert" role="alert">{error}</div>}
  <div className="v4-sticky-actions"><button className="portal-primary osa-submit" disabled={!!busy}>{busy||'✓ Admit Student'}</button></div>
 </form>;
}
