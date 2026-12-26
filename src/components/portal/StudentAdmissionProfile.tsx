'use client';
import {GUARDIAN_MOBILE_LABEL,STUDENT_MOBILE_LABEL} from './contactLabels';
import {shrinkImage} from '@/client/shrink-image';
import {StudentAdmissionForm} from './StudentAdmissionForm';
import {MAX_UPLOAD_BYTES,readApiJson} from '@/client/api-response.mjs';
import {useEffect,useRef,useState,type FormEvent} from 'react';
import Image from 'next/image';
import {ProfileAvatar} from './ProfileAvatar';
import {useMyFace,useStudentFace} from '@/client/student-faces';
import {RoundPhotoPreview} from './RoundPhotoPreview';
import {StudentWorkflowPanel} from './StudentWorkflowPanel';
import {StudentLifecyclePanel} from './StudentLifecyclePanel';
import {StudentOverview} from './StudentOverview';
import {TeacherPaymentLedger} from './TeacherPaymentLedger';
import {StudentLoginActivation} from './StudentLoginActivation';
import {studentCommand} from '@/client/student-experience.mjs';
import {admissionFields,admissionId,selfAdmissionFields,validateAdmissionChanges,validateAdmissionProfile,type AdmissionProfile} from '@/client/student-admission.mjs';
type Fields=Record<string,string>;
export const admissionGroups=[{title:'ব্যক্তিগত তথ্য',fields:[['fullName','পুরো নাম'],['phone',STUDENT_MOBILE_LABEL],['dateOfBirth','জন্ম তারিখ']]},{title:'অভিভাবক',fields:[['guardianName','অভিভাবকের নাম'],['relationship','সম্পর্ক'],['guardianMobile',GUARDIAN_MOBILE_LABEL],['emergencyContact','বিপদে যোগাযোগের নম্বর']]},{title:'Academic information',fields:[['schoolName','স্কুল'],['className','শ্রেণি'],['stream','বিভাগ'],['academicSession','Academic session / year']]},{title:'Address',fields:[['presentAddress','বর্তমান ঠিকানা'],['district','জেলা']]},{title:'ভর্তি',fields:[['admittedOn','Admission date']]}];
function flat(profile:AdmissionProfile):Fields{return {...Object.fromEntries(Object.entries(profile.personal).map(([key,value])=>[key,value??''])),fullName:profile.fullName,guardianName:profile.guardian.fullName,relationship:profile.guardian.relationship,guardianMobile:profile.guardian.mobile,emergencyContact:profile.guardian.emergencyContact??'',admittedOn:profile.admittedOn??'',admissionDueId:profile.admissionDueId??''};}
async function read(path:string,role:'teacher'|'student',studentId?:string):Promise<AdmissionProfile>{const response=await fetch(path,{cache:'no-store'}),body=await readApiJson(response);if(!response.ok||!body.success)throw Error(body.error?.code??'PROFILE_UNAVAILABLE');return validateAdmissionProfile(body.data,studentId??body.data?.id,role);}
export function StudentAdmissionProfile({role,studentId,onClose,onAssignBatch,onOpenBatch}:{role:'teacher'|'student';studentId?:string;onClose?:()=>void;onAssignBatch?:()=>void;onOpenBatch?:(batchId:string)=>void}){
 const [profileTab,setProfileTab]=useState(role==='teacher'?'ভর্তির ফর্ম':'ব্যক্তিগত তথ্য');
 const path=role==='teacher'?`/api/v1/teacher/students/${studentId}/admission`:'/api/v1/student/admission-profile';
 const [profile,setProfile]=useState<AdmissionProfile|null>(null),[fields,setFields]=useState<Fields>({}),[error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false),[version,setVersion]=useState(0),[loading,setLoading]=useState(true);
 const pending=useRef(false),operation=useRef<{payload:string;id:string}|null>(null);
 const [previewFile,setPreviewFile]=useState<File|null>(null);
 const [charges,setCharges]=useState<{id:string;billPeriod:string;amountMinor:number}[]>([]),[chargeError,setChargeError]=useState('');
 useEffect(()=>{if(role!=='teacher'||!studentId)return;const controller=new AbortController();void fetch(`/api/v1/teacher/students/${studentId}/dues?limit=20&offset=0`,{cache:'no-store',signal:controller.signal}).then(async response=>{const body=await readApiJson(response);if(!response.ok||!body.success||!Array.isArray(body.data?.items))throw Error('Existing charge records are unavailable.');const rows=body.data.items;if(rows.some((row:{id:string;studentId:string;billPeriod:string;amountMinor:number})=>!admissionId(row.id)||row.studentId!==studentId||!/^\d{4}-\d{2}$/.test(row.billPeriod)||!Number.isSafeInteger(row.amountMinor)))throw Error('Invalid charge response.');setCharges(rows);}).catch(error=>{if(!controller.signal.aborted)setChargeError(error.message);});return()=>controller.abort();},[role,studentId]);
 const dirty=Boolean(profile&&JSON.stringify(fields)!==JSON.stringify(flat(profile)));
 useEffect(()=>{if(!dirty)return;const before=(event:BeforeUnloadEvent)=>event.preventDefault();const navigate=(event:MouseEvent)=>{const target=event.target instanceof Element?event.target.closest('.portal-nav-scroll button,.portal-workspace-switch button,.admission-profile>.studio-editor-head button'):null;if(target&&!window.confirm('যা বদলেছেন রাখা হয়নি। ফেলে দেবেন?')){event.preventDefault();event.stopPropagation();}};window.addEventListener('beforeunload',before);document.addEventListener('click',navigate,true);return()=>{window.removeEventListener('beforeunload',before);document.removeEventListener('click',navigate,true);};},[dirty]);
 const heading=useRef<HTMLHeadingElement>(null);
 useEffect(()=>{if(role==='teacher')heading.current?.focus();},[role]);
 useEffect(()=>{let active=true;void read(path,role,studentId).then(value=>{if(active){setProfile(value);setFields({...flat(value),...(role==='teacher'&&value.revision===0?{admittedOn:new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Dhaka'}).format(new Date())}:{})});setError('');}}).catch(e=>{if(active)setError(e.message);}).finally(()=>{if(active)setLoading(false);});return()=>{active=false;};},[path,role,studentId,version]);
 async function save(event:FormEvent){event.preventDefault();if(!profile||pending.current)return;setError('');setNotice('');
  const before=flat(profile),changed=Object.fromEntries(Object.entries(fields).filter(([key,value])=>value!==before[key]&&(role==='teacher'||selfAdmissionFields.includes(key)&&(profile.revision>0||key==='fullName'))));
  if(!Object.keys(changed).length&&profile.revision!==0){setNotice('রাখার মতো কোনো বদল নেই।');return;}
  if(profile.revision===0&&!Object.keys(changed).length)changed.fullName=profile.fullName;
  let data;try{data=validateAdmissionChanges(changed,role);}catch{setError('নাম, তারিখ আর ফোন নম্বর ঠিক আছে কিনা দেখুন।');return;}
  if(role==='teacher'&&profile.revision===0&&!window.confirm(`Create an admission record and permanent roll for ${profile.fullName}?`))return;
  const payload=JSON.stringify({data,expectedRevision:profile.revision});if(operation.current?.payload!==payload)operation.current={payload,id:crypto.randomUUID()};
  pending.current=true;setBusy(true);
  try{if(role==='student'&&profile.revision===0){if(Object.keys(data).some(key=>key!=='fullName'))throw Error('ভর্তি শেষ হলে বাকি তথ্য বদলানো যাবে।');await studentCommand('profile','',{fullName:data.fullName});const confirmed=await read(path,role,studentId);if(confirmed.fullName!==data.fullName)throw Error('Profile read-back did not confirm the saved name.');setProfile(confirmed);setFields(flat(confirmed));operation.current=null;setNotice('প্রোফাইল রাখা হল।');return;}const response=await fetch(path,{method:'PATCH',headers:{'Content-Type':'application/json','x-musa-ui':'1','Idempotency-Key':operation.current.id},body:payload});const body=await readApiJson(response);if(!response.ok||!body.success)throw Error(body.error?.code??'PROFILE_SAVE_FAILED');
   const receipt=validateAdmissionProfile(body.data,profile.id,role),confirmed=await read(path,role,studentId);
   if(confirmed.revision!==receipt.revision)throw Error('রাখার পরে প্রোফাইল আবার বদলেছে। নতুন করে এনে দেখুন।');
   setProfile(confirmed);setFields(flat(confirmed));operation.current=null;setNotice('প্রোফাইল রাখা হল।');
  }catch(e){setError((e as Error).message);}finally{pending.current=false;setBusy(false);}
 }
 async function upload(original:File){const file=await shrinkImage(original);if(pending.current||!profile)return;if(!['image/jpeg','image/png','image/webp','image/avif'].includes(file.type)||!file.size||file.size>MAX_UPLOAD_BYTES){setError('Choose JPEG, PNG, WebP or AVIF up to 4 MB.');return;}
  pending.current=true;setBusy(true);setError('');
  try{const response=await fetch('/api/v1/teacher/website/media/upload',{method:'POST',headers:{'Content-Type':file.type,'x-musa-ui':'1','Idempotency-Key':crypto.randomUUID(),'x-media-id':crypto.randomUUID(),'x-media-alt':'Student profile photograph'},body:file});const body=await readApiJson(response);if(!response.ok||!body.success||typeof body.data?.id!=='string')throw Error(body.error?.code??'PHOTO_UPLOAD_FAILED');setFields(previous=>({...previous,photoMediaId:body.data.id}));setNotice('ছবি তোলা হল। প্রোফাইল রাখলে ছবিটা বসবে।');}catch(e){setError((e as Error).message);}finally{pending.current=false;setBusy(false);}
 }
 const face=useStudentFace(role==='teacher'?profile?.id:null),ownFace=useMyFace(role==='student'),gender=(role==='teacher'?face:ownFace)?.gender;
 const photo=fields.photoMediaId,photoUrl=photo?(role==='teacher'?`/api/v1/teacher/website/media/${photo}/preview`:'/api/v1/student/profile-photo'):null;
 return <section className="portal-panel admission-profile" aria-label={role==='teacher'?'ভর্তি আর পুরো প্রোফাইল':'আমার ভর্তি ও প্রোফাইল'}>
  <div className="studio-editor-head student-profile-header-premium">
   <div className="student-profile-identity">
    {previewFile&&<RoundPhotoPreview file={previewFile} name={profile?.fullName} onUse={file=>{setPreviewFile(null);void upload(file);}} onCancel={()=>setPreviewFile(null)}/>}
    <div className="student-avatar-large">
     <ProfileAvatar key={(photo??'none')+':'+(profile?.id??'student')} src={photoUrl} name={profile?.fullName??'Student'} size={96} zoomable caption={profile?.admissionRoll??undefined} gender={gender}/>
     {role==='teacher'&&<label className="student-avatar-edit-badge" title="Upload student photograph"><input type="file" accept="image/jpeg,image/png,image/webp,image/avif" onChange={event=>{const file=event.target.files?.[0];if(file)setPreviewFile(file);event.target.value='';}}/><span aria-hidden="true">📷</span></label>}
    </div>
    <div>
     <span className="portal-kicker">{role==='teacher'?'ভর্তি':'আমার প্রোফাইল'}</span>
     <h3 ref={heading} tabIndex={-1}>{profile?.fullName||'ছাত্রের প্রোফাইল'}</h3>
     {profile?.admissionRoll&&<span className="student-roll-badge">Student ID: {profile.admissionRoll}</span>}
    </div>
   </div>
   <div className="mgmt-quick-row">{role==='teacher'&&profile?.id&&<a className="portal-secondary" href={`/api/v1/teacher/reports/student/${profile.id}`} target="_blank" rel="noopener">পড়ার হিসাব (PDF) ↗</a>}{onClose&&<button className="portal-secondary" onClick={onClose} disabled={busy}>বন্ধ করুন</button>}</div>
  </div>
  {error&&<p className="portal-alert" role="alert">{error.replaceAll('_',' ')}{error.includes('REVISION_CONFLICT')&&' — another update was saved. Reload before editing again.'}</p>}{notice&&<p className="portal-success" role="status">{notice}</p>}
  {loading?<p role="status">প্রোফাইল আসছে…</p>:profile?<>
   <dl className="admission-summary"><div><dt>Student ID</dt><dd>{profile.admissionRoll||'এখনও ভর্তি হয়নি'}</dd></div><div><dt>অ্যাকাউন্ট</dt><dd>{profile.accountStatus}</dd></div><div><dt>ইমেইল</dt><dd>{profile.email?.endsWith('@student-id.invalid')?'Student ID দিয়ে ঢোকে':profile.email||'পোর্টালে লগইন নেই'}</dd></div></dl>
   {role==='teacher'&&<StudentOverview studentId={profile.id} onOpenBatch={onOpenBatch}/>}
   {role==='teacher'&&<StudentLifecyclePanel studentId={profile.id}/>}
   {role==='teacher'&&<StudentLoginActivation studentId={profile.id}/>}
   <dl className="admission-summary" aria-label="Verified admission details"><div><dt>ছাত্রের ফোন</dt><dd>{profile.personal.phone||'দেওয়া হয়নি'}</dd></div><div><dt>স্কুল</dt><dd>{profile.personal.schoolName||'দেওয়া হয়নি'}</dd></div><div><dt>শ্রেণি / বিভাগ</dt><dd>{[profile.personal.className,profile.personal.stream].filter(Boolean).join(' · ')||'দেওয়া হয়নি'}</dd></div><div><dt>সেশন</dt><dd>{profile.personal.academicSession||'দেওয়া হয়নি'}</dd></div><div><dt>অভিভাবক</dt><dd>{profile.guardian.fullName||'দেওয়া হয়নি'}</dd></div><div><dt>অভিভাবকের ফোন</dt><dd>{profile.guardian.mobile||'দেওয়া হয়নি'}</dd></div></dl>
   {role==='teacher'&&profile.accountStatus==='pending'&&<button className="portal-secondary" disabled={busy} onClick={()=>{if(window.confirm('এই ছাত্রকে আমন্ত্রণ আবার পাঠাবেন?')){setBusy(true);setError('');void fetch('/api/v1/teacher/students/'+profile.id+'/resend-invite',{method:'POST',headers:{'x-musa-ui':'1','Idempotency-Key':crypto.randomUUID()}}).then(async response=>{const body=await readApiJson(response);if(!response.ok||!body.success)throw Error(body.error?.code??'INVITATION_UNAVAILABLE');setNotice(body.data.message);}).catch(e=>setError(e.message)).finally(()=>setBusy(false));}}}>আমন্ত্রণ আবার পাঠান</button>}
   <p className="studio-hint">Email is managed through verified account settings. Batch enrollment and fee records are managed separately.</p>
   <nav className="admission-profile-tabs" aria-label="Student profile sections">{[...(role==='teacher'?['ভর্তির ফর্ম']:[]),...admissionGroups.map(group=>group.title),'ছবি','ভর্তি ফি','ব্যাচের ইতিহাস',...(role==='teacher'?['পেমেন্ট ও বকেয়া']:[]),'ভর্তির তথ্য ও টাকা'].map(label=><button key={label} aria-pressed={profileTab===label} onClick={()=>{if(label==='ভর্তির তথ্য ও টাকা'&&dirty){if(!window.confirm('যা বদলেছেন রাখা হয়নি। ফেলে দিয়ে ভর্তির তথ্য খুলবেন?'))return;setFields(flat(profile));}setProfileTab(label);}}>{label}</button>)}</nav>
   {profileTab==='ভর্তির ফর্ম'&&role==='teacher'?<StudentAdmissionForm key={profile.id} studentId={profile.id}/>:profileTab==='পেমেন্ট ও বকেয়া'&&role==='teacher'?<TeacherPaymentLedger studentId={profile.id} compact/>:profileTab==='ভর্তির তথ্য ও টাকা'?<StudentWorkflowPanel role={role} studentId={profile?.id}/>:<>
   <form className="studio-form" onSubmit={event=>void save(event)}><fieldset disabled={busy} className="studio-form">
    {admissionGroups.filter(group=>group.title===profileTab).map(group=><fieldset className="studio-expansion" key={group.title}><legend>{group.title}</legend><div className="portal-form-grid">{group.fields.filter(([key])=>role==='teacher'||key!=='emergencyContact').map(([key,label])=>{const editable=role==='teacher'||selfAdmissionFields.includes(key)&&(profile.revision>0||key==='fullName');return <label key={key}>{label}{key==='presentAddress'?<textarea maxLength={admissionFields[key]} value={fields[key]??''} readOnly={!editable} onChange={event=>setFields(previous=>({...previous,[key]:event.target.value}))}/>:<input type={['dateOfBirth','admittedOn'].includes(key)?'date':['phone','guardianMobile'].includes(key)?'tel':'text'} required={key==='fullName'} minLength={key==='fullName'?2:undefined} maxLength={admissionFields[key]} value={fields[key]??''} readOnly={!editable} onChange={event=>setFields(previous=>({...previous,[key]:event.target.value}))}/>}</label>;})}</div></fieldset>)}
    {role==='teacher'&&profileTab==='ভর্তি ফি'&&<fieldset className="studio-expansion"><legend>Admission fee</legend>{chargeError&&<p role="alert">{chargeError}</p>}<label>আগের ভর্তি ফি জুড়ুন<select value={fields.admissionDueId??''} onChange={event=>setFields(previous=>({...previous,admissionDueId:event.target.value}))}><option value="">ভর্তি ফি জোড়া নেই</option>{profile.admissionDueId&&!charges.some(charge=>charge.id===profile.admissionDueId)&&<option value={profile.admissionDueId}>আগে জোড়া ফি</option>}{charges.map(charge=><option key={charge.id} value={charge.id}>{charge.billPeriod} · ৳{(charge.amountMinor/100).toFixed(2)}</option>)}</select></label><p className="studio-hint">Shows up to 20 existing charges, not necessarily the complete billing history. Create and review any new fee in Student dues before linking it here. Saving this profile does not create a charge or payment.</p></fieldset>}
    {profileTab==='ছবি'&&<fieldset className="studio-expansion"><legend>ছবি</legend>{photoUrl&&<Image unoptimized src={photoUrl} alt="Student profile photograph" width={120} height={120} style={{objectFit:'cover',borderRadius:'50%'}}/>}{role==='teacher'&&<><label>ছবি বদলান<input type="file" accept="image/jpeg,image/png,image/webp,image/avif" onChange={event=>{const file=event.target.files?.[0];if(file)setPreviewFile(file);event.target.value='';}}/></label>{photo&&<button type="button" className="portal-secondary" onClick={()=>setFields(previous=>({...previous,photoMediaId:''}))}>ছবি সরান</button>}</>}</fieldset>}
    <div className={'sf-savebar profile-savebar'+(dirty?' is-dirty':'')}><span>{dirty?'Unsaved changes — press Save':'সব রাখা হয়েছে'}</span><div className="studio-actions"><button type="button" className="portal-secondary" onClick={()=>{if(dirty&&!window.confirm('যা বদলেছেন রাখা হয়নি। ফেলে দিয়ে নতুন করে আনবেন?'))return;setLoading(true);setVersion(value=>value+1);}}>নতুন করে আনুন</button><button className="portal-primary">{role==='teacher'&&profile.revision===0?'ভর্তির তথ্য রাখুন':'প্রোফাইল রাখুন'}</button></div></div>
   </fieldset></form>
   {role==='student'&&profile.revision===0&&<p className="studio-hint">ভর্তি শেষ হলে এই তথ্যগুলো বদলানো যাবে।</p>}
   {profileTab==='ব্যাচের ইতিহাস'&&<details className="studio-expansion" open><summary>কোন কোন ব্যাচে আছে</summary>{onAssignBatch&&<button type="button" className="portal-secondary" disabled={profile.accountStatus!=='active'||busy} onClick={onAssignBatch}>আরেকটা ব্যাচে দিন</button>}{profile.enrollments.length?profile.enrollments.map(enrollment=><p key={enrollment.id}><strong>{enrollment.batchName}</strong> · {enrollment.status}</p>):<p>কোনো ব্যাচে ভর্তি নেই।</p>}</details>}
   {profileTab==='ভর্তি ফি'&&<details className="studio-expansion"><summary>মাসিক ফি</summary>{profile.feePlans.length?profile.feePlans.map(plan=><p key={plan.id}>{plan.billPeriod} · {plan.label} · ৳{(plan.amountMinor/100).toFixed(2)}</p>):<p>চালু ব্যাচে কোনো মাসিক ফি বসানো নেই।</p>}<p>Recorded charges, payments, waivers and refunds remain in the Billing and Student dues views.</p></details>}</>}
  </>:<button className="portal-secondary" onClick={()=>{setLoading(true);setVersion(value=>value+1);}}>আবার চেষ্টা</button>}
 </section>;
}
