'use client';
import {readApiJson} from '@/client/api-response.mjs';
import {managementRead} from '@/client/management-api';
import {CmsImageField} from './CmsImageField';
import {TeacherBatchStudio} from './TeacherBatchStudio';
import {TeacherStudentDirectory} from './TeacherStudentDirectory';
import {StudentAdmissionProfile,admissionGroups} from './StudentAdmissionProfile';
import {workflowInput} from '@/client/student-workflow.mjs';
import {admissionFields,validateAdmissionChanges} from '@/client/student-admission.mjs';
import {useCallback,useEffect,useMemo,useRef,useState,type FormEvent} from 'react';
import {PortalScreen} from './PortalScreen';
import {CollectionCounter} from './OfficeFinance';
import {normalizeTeacherList,readTeacherList,teacherCommand,type TeacherManagementScope,type TeacherRow} from '@/client/teacher-management.mjs';

type Mode=TeacherManagementScope;
type Action='create'|'edit'|'enroll'|'onboard'|'invite'|'offline'|null;
const ID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const stateOptions={students:['','pending','active','disabled','rejected'],enrollments:['','pending','active','rejected','cancelled']};
const isId=(x:unknown):x is string=>typeof x==='string'&&ID.test(x);
function short(id:string){return id.slice(0,8);}
function heading(mode:Mode){return ({students:'Student directory',batches:'Batch management',enrollments:'Enrollment requests'})[mode];}
function roleLabel(status?:string){return (status||'unknown').replace(/^./,s=>s.toUpperCase());}
function confirmAction(action:string,subject:string){return window.confirm(`${action} — ${subject}? This updates the saved record and may change account access.`);}
export function TeacherManagement({mode,onNavigate,onSelectBatch}:{mode:Mode;onNavigate?:(page:string)=>void;onSelectBatch?:(id:string)=>void}){
 const [items,setItems]=useState<TeacherRow[]>([]),[offset,setOffset]=useState(0),[filter,setFilter]=useState('');
 const [collect,setCollect]=useState<{studentId:string;name:string;studentNumber:string}|null>(null);
 const [loading,setLoading]=useState(true),[saving,setSaving]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const [refresh,setRefresh]=useState(0),[action,setAction]=useState<Action>(null),[selected,setSelected]=useState<TeacherRow|null>(null);
 const [name,setName]=useState(''),[code,setCode]=useState(''),[capacity,setCapacity]=useState('30');
 const [studentId,setStudentId]=useState(''),[batchId,setBatchId]=useState('');
 const submissionBusy=useRef(false);
 const offlineOperation=useRef(crypto.randomUUID());
 const [email,setEmail]=useState(''),[initialPassword,setInitialPassword]=useState('');
 const [photoUploading,setPhotoUploading]=useState(false);
 const [registration,setRegistration]=useState<Record<string,string>>({});
 // Enrollment rows carry only IDs; resolve readable Student and batch names from the directories.
 const [names,setNames]=useState<{students:Record<string,string>;batches:Record<string,string>}>({students:{},batches:{}});
 useEffect(()=>{if(mode!=='enrollments')return;let active=true;void Promise.allSettled([managementRead<{students:{id:string;fullName:string;admissionRoll:string|null}[]}>('students',{limit:50}),managementRead<{batches:{id:string;name:string;code:string}[]}>('batches',{limit:50})]).then(([students,batches])=>{if(!active)return;
  setNames({students:students.status==='fulfilled'?Object.fromEntries(students.value.students.map(row=>[row.id,row.fullName+(row.admissionRoll?` (${row.admissionRoll})`:'')])):{},batches:batches.status==='fulfilled'?Object.fromEntries(batches.value.batches.map(row=>[row.id,`${row.name} · ${row.code}`])):{}});});
  return()=>{active=false;};},[mode,refresh]);
 const [students,setStudents]=useState<TeacherRow[]>([]),[batches,setBatches]=useState<TeacherRow[]>([]);
 const [search,setSearch]=useState('');
 const [admissionStudent,setAdmissionStudent]=useState<string|null>(null),[admissionRow,setAdmissionRow]=useState<TeacherRow|null>(null);
 const load=useCallback(async()=>normalizeTeacherList(mode,await readTeacherList(mode,{offset,filter})),[mode,offset,filter]);
 useEffect(()=>{
  let alive=true;
  Promise.resolve().then(()=>{if(alive){setLoading(true);setError('');}});
  load().then(rows=>{if(alive)setItems(rows);}).catch((err:Error)=>{if(alive)setError(err.message);}).finally(()=>{if(alive)setLoading(false);});
  return()=>{alive=false;};
 },[load,refresh]);
 const listed=useMemo(()=>items.filter(x=>{
  const q=search.trim().toLowerCase();return !q||[x.name,x.code,x.status,x.studentId,x.batchId,x.id].some(value=>String(value||'').toLowerCase().includes(q));
 }),[items,search]);
 function begin(next:Action,row:TeacherRow|null=null){
  setSelected(row);setAction(next);setNotice('');setError('');
  setName(row?.name||'');setCode(row?.code||'');setCapacity(String(row?.capacity||30));setStudentId('');setBatchId('');setEmail('');setInitialPassword('');setRegistration({});
 }
 const run=async(kind:Parameters<typeof teacherCommand>[0],input:Record<string,unknown>,id?:string)=>{
  setSaving(true);setError('');setNotice('');
  try{
   await teacherCommand(kind,{id,input});setNotice('Saved successfully. Data refreshed from the server.');setAction(null);setSelected(null);setRefresh(n=>n+1);
  }catch(err){setError((err as Error).message);}finally{setSaving(false);}
 };
 async function submitForm(event:FormEvent<HTMLFormElement>){
  event.preventDefault();
  if(action==='onboard'&&mode==='students')return onboardStudent();
  if(action==='invite'&&mode==='students')return inviteStudent();
  if(action==='offline'&&mode==='students')return admitOfflineStudent();
  if(action==='create'&&mode==='batches')return run('createBatch',{code:code.trim(),name:name.trim(),capacity:Number(capacity)});
  if(action==='edit'&&selected&&mode==='batches')return run('updateBatch',{name:name.trim(),capacity:Number(capacity)},selected.id);
  if(action==='edit'&&selected&&mode==='students')return run('renameStudent',{fullName:name.trim()},selected.id);
  if(action==='enroll'&&isId(studentId)&&isId(batchId))return run('requestEnrollment',{studentId,batchId});
  setError('Complete the required fields.');
 }
 async function inviteStudent(){
  if(submissionBusy.current||photoUploading)return;submissionBusy.current=true;setSaving(true);setError('');setNotice('');
  try{
   const core=validateAdmissionChanges({fullName:name.trim(),admittedOn:new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Dhaka'}).format(new Date()),...Object.fromEntries(Object.entries(registration).filter(([key,value])=>Object.hasOwn(admissionFields,key)&&value))},'teacher');
   const extras={gender:registration.gender??'',guardianEmail:registration.guardianEmail??'',previousSchool:registration.previousSchool??'',previousClass:registration.previousClass??'',previousResult:registration.previousResult??'',privateNotes:registration.privateNotes??'',applicationStatus:'draft',reviewReason:'',documents:[],expectedRevision:0};
   workflowInput('details.save',extras,'teacher');
   const identity=await fetch('/api/v1/teacher/students/identity',{method:'POST',headers:{'Content-Type':'application/json','x-musa-ui':'1'},body:JSON.stringify({email:email.trim().toLowerCase()})});const existing=await readApiJson(identity);
   if(!identity.ok||!existing.success)throw Error('The account identity check failed. Retry before creating an account.');
   if(existing.data.state==='role_conflict')throw Error('This email belongs to a different account role. It cannot be linked as a Student.');
   if(existing.data.state==='existing'){if(window.confirm('An existing Student account uses this email. Open its current profile without creating a duplicate?')){setAdmissionStudent(existing.data.studentId);setAction(null);setNotice('Existing Auth identity linked through its original Student profile. No account was created or replaced.');}return;}
   const response=await fetch('/api/v1/teacher/students/invite',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json','x-musa-ui':'1','Idempotency-Key':crypto.randomUUID()},body:JSON.stringify({email:email.trim().toLowerCase(),fullName:name.trim()})});
   const result=await readApiJson(response);
   if(!response.ok||result?.success!==true)throw Error(result?.error?.code==='AUTH_ADMIN_NOT_CONFIGURED'?'The server Auth invitation credential is not configured. Configure SUPABASE_AUTH_ADMIN_KEY on the server, then restart the reviewed DEV launcher. Never share it in chat.':result?.error?.code==='AUTH_INVITATION_REJECTED'?'Supabase rejected this invitation. Check whether the email already has an account; do not send repeated invitations.':`Invitation could not be confirmed (${result?.error?.code??response.status}).`);
   const id=result.data.studentId;if(!isId(id))throw Error('Invitation was accepted, but the Student identifier requires review.');
   setAdmissionStudent(id);setAction(null);setInitialPassword('');
   const currentProfile=await readApiJson(await fetch(`/api/v1/teacher/students/${id}/admission`,{cache:'no-store'}));
   if(!Number.isSafeInteger(currentProfile.data?.revision))throw Error('Student details could not be loaded. Open the Student profile to continue.');
   const profile=await fetch(`/api/v1/teacher/students/${id}/admission`,{method:'PATCH',headers:{'Content-Type':'application/json','x-musa-ui':'1','Idempotency-Key':crypto.randomUUID()},body:JSON.stringify({data:core,expectedRevision:currentProfile.data.revision})});const saved=await readApiJson(profile);
   if(!profile.ok||!saved.success)throw Error('Invitation was accepted. Admission details were not confirmed; finish them in the open Student profile. Do not create another account.');
   const workflow=await fetch(`/api/v1/teacher/students/${id}/workflow`,{method:'POST',headers:{'Content-Type':'application/json','x-musa-ui':'1','Idempotency-Key':crypto.randomUUID()},body:JSON.stringify({action:'details.save',data:extras})});if(!workflow.ok)throw Error('Student and admission were created. Finish the application details in the open profile; no second account is needed.');
   setNotice('Invitation and admission details confirmed. Review the application, verify fees and explicitly approve account access and enrollment when eligible.');setRefresh(x=>x+1);
  }catch(e){setError((e as Error).message);}finally{submissionBusy.current=false;setSaving(false);}
 }
 /** Offline admission: no email, password or Auth account. A portal login can be activated later from the profile. */
 async function admitOfflineStudent(){
  if(submissionBusy.current||photoUploading)return;submissionBusy.current=true;setSaving(true);setError('');setNotice('');
  try{
   const core=validateAdmissionChanges({fullName:name.trim(),admittedOn:registration.admittedOn||new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Dhaka'}).format(new Date()),...Object.fromEntries(Object.entries(registration).filter(([key,value])=>Object.hasOwn(admissionFields,key)&&value))},'teacher');
   const extras={gender:registration.gender??'',guardianEmail:registration.guardianEmail??'',previousSchool:registration.previousSchool??'',previousClass:registration.previousClass??'',previousResult:registration.previousResult??'',privateNotes:registration.privateNotes??'',applicationStatus:'draft',reviewReason:'',documents:[],expectedRevision:0};
   workflowInput('details.save',extras,'teacher');
   const response=await fetch('/api/v1/teacher/students/offline',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json','x-musa-ui':'1','Idempotency-Key':offlineOperation.current},body:JSON.stringify({fullName:name.trim()})});
   const result=await readApiJson(response);
   if(!response.ok||result?.success!==true)throw Error(result?.error?.code==='MIGRATION_NOT_APPLIED'?'Offline admission is not available until the database update is applied.':`Student could not be created (${result?.error?.code??response.status}).`);
   const id=result.data.studentId;if(!isId(id))throw Error('The Student was created, but its identifier requires review.');
   offlineOperation.current=crypto.randomUUID();setAdmissionStudent(id);setAction(null);
   const currentProfile=await readApiJson(await fetch(`/api/v1/teacher/students/${id}/admission`,{cache:'no-store'}));
   if(!Number.isSafeInteger(currentProfile.data?.revision))throw Error('Student details could not be loaded. Open the Student profile to continue.');
   const profile=await fetch(`/api/v1/teacher/students/${id}/admission`,{method:'PATCH',headers:{'Content-Type':'application/json','x-musa-ui':'1','Idempotency-Key':crypto.randomUUID()},body:JSON.stringify({data:core,expectedRevision:currentProfile.data.revision})});const saved=await readApiJson(profile);
   if(!profile.ok||!saved.success)throw Error('The Student was created. Admission details were not confirmed; finish them in the open profile. Do not add the Student again.');
   const workflow=await fetch(`/api/v1/teacher/students/${id}/workflow`,{method:'POST',headers:{'Content-Type':'application/json','x-musa-ui':'1','Idempotency-Key':crypto.randomUUID()},body:JSON.stringify({action:'details.save',data:extras})});if(!workflow.ok)throw Error('The Student and admission were saved. Finish the application details in the open profile.');
   setNotice('Student admitted with an automatically assigned Student ID and no portal login. Add the photograph, assign batches and record payments from the profile. Activate a login later if the Student needs portal access.');setRefresh(x=>x+1);
  }catch(e){setError((e as Error).message);}finally{submissionBusy.current=false;setSaving(false);}
 }
 async function onboardStudent(){
  if(submissionBusy.current||photoUploading)return;submissionBusy.current=true;
  setSaving(true);setError('');setNotice('');
  try{
   const response=await fetch('/api/v1/teacher/students/onboard',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json','x-musa-ui':'1'},body:JSON.stringify({email:email.trim().toLowerCase(),fullName:name.trim(),initialPassword})});
   const payload:unknown=await readApiJson(response);
   if(!response.ok||!payload||typeof payload!=='object'||Reflect.get(payload,'success')!==true){
    const code=payload&&typeof payload==='object'?Reflect.get(Reflect.get(payload,'error')??{},'code'):null;
    throw Error(code==='AUTH_SIGNUP_DISABLED'?'Public signup is disabled in Supabase. Use an approved server-side Auth invitation; enabling the CMS write gate does not enable account signup.':code==='AUTH_WEAK_PASSWORD'?'The password does not meet the Supabase password policy. Choose another password locally.':code==='WRITE_SERVICE_UNAVAILABLE'?'Student onboarding requires the guarded write gate.':code==='STUDENT_ALREADY_EXISTS_OR_UNCONFIRMED'?'Account already exists or needs confirmation. Do not create a duplicate.':`Student onboarding failed (${String(code||response.status)}).`);
   }
   const outcome=Reflect.get(payload,'data');const named=outcome&&typeof outcome==='object'&&Reflect.get(outcome,'nameSaved')===true;
   setNotice(named?'Student created with name in Supabase. Ask the student to confirm email; then activate and enroll. Share the temporary password privately.':'Student Auth account created, but the full name needs updating from the student directory. Confirm email, then activate and enroll.');
   setAction(null);setInitialPassword('');setRefresh(n=>n+1);
  }catch(err){setError((err as Error).message);}finally{submissionBusy.current=false;setSaving(false);}
 }
 async function beginEnrollment(preselected?:TeacherRow){
  begin('enroll');
  try{
   const [s,b]=await Promise.all([readTeacherList('students',{offset:0}),readTeacherList('batches',{offset:0})]);
   const eligible=normalizeTeacherList('students',s).filter(x=>x.status==='active');if(preselected?.status==='active'&&!eligible.some(row=>row.id===preselected.id))eligible.push(preselected);setStudents(eligible);if(preselected)setStudentId(preselected.id);
   setBatches(normalizeTeacherList('batches',b).filter(x=>!x.archived));
  }catch(err){setError((err as Error).message);setAction(null);}
 }
 const decision=(row:TeacherRow,choice:'approve'|'reject'|'cancel')=>{
  if(!confirmAction(choice==='approve'?'Approve enrollment':choice==='reject'?'Reject enrollment':'Cancel enrollment',`record ${short(row.id)}`))return;
  void run('decideEnrollment',{decision:choice},row.id);
 };
 const updateStatus=(row:TeacherRow,status:'active'|'disabled'|'rejected')=>{
  if(!confirmAction(status==='disabled'?'Disable student access':status==='rejected'?'Reject student account':'Activate student account',row.name||short(row.id)))return;
  void run('changeStudentStatus',{status},row.id);
 };
 const archive=(row:TeacherRow)=>{
  if(!confirmAction('Archive batch',row.name||short(row.id)))return;
  void run('updateBatch',{isArchived:true},row.id);
 };
 const formTitle=action==='create'?'Create a batch':action==='enroll'?'Request enrollment':action==='onboard'?'Add a student':action==='invite'?'Invite a student':action==='offline'?'Add a student':mode==='students'?'Edit student name':'Edit batch';
 return <div className="teacher-ops" data-mode={mode}>
  {mode!=='students'&&<>  <div className="teacher-ops-top"><div><span className="portal-kicker">TEACHER OPERATIONS</span><h2>{heading(mode)}</h2><p>{(mode as string)==='students'?'Edit student profiles and manage account access. Create student Auth accounts securely, then activate and enroll them.':mode==='batches'?'Create batches, adjust capacity and archive completed batches.':'Request membership and review pending enrollment decisions.'}</p></div>
   <div className="teacher-ops-buttons"><button className="portal-secondary" disabled={loading||saving} onClick={()=>setRefresh(x=>x+1)}>↻ Refresh</button>{false}{(mode as string)==='students'&&<><button className="portal-primary" onClick={()=>onNavigate?.('admission')} title="Admission always includes a batch">+ New admission (with batch)</button></>}{mode==='enrollments'&&<button className="portal-primary" onClick={()=>void beginEnrollment()}>+ Enrollment request</button>}</div>
  </div>
  <div className="teacher-ops-note" role="note">Active Teacher access is required. Account activation and enrollment approval are separate actions.</div></>}
  {notice&&<div className="portal-success" role="status">{notice}</div>}
  {error&&<div className="portal-alert" role="alert">{error}</div>}
  {mode==='enrollments'&&<>  <p className="qa-note mode-explain"><b>Batch requests</b> = a Student asking to join a batch (class group). A new Student is first admitted once (<b>New admission</b>: profile, guardian, Student ID); every batch they join later is a request here. Approve it when the batch’s fee rule is met.</p><div className="teacher-ops-filters"><label>Search current page<input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search by name, code or ID"/></label>
    <label>Status<select value={filter} onChange={e=>{setFilter(e.target.value);setOffset(0);}}>{stateOptions.enrollments.map(s=><option key={s} value={s}>{s?roleLabel(s):'All statuses'}</option>)}</select></label>
    <span className="teacher-ops-count">{items.length} records on this page</span>
  </div></>}
  {['students','batches'].includes(mode)?mode==='students'?<TeacherStudentDirectory version={refresh} onAdd={()=>onNavigate?.('admission')} onCreateAccount={()=>begin('onboard')} onRefresh={()=>setRefresh(value=>value+1)} onOpen={row=>{setAdmissionStudent(row.id);setAdmissionRow(row);}} onRename={row=>begin('edit',row)} onStatus={updateStatus} onCollect={setCollect}/>:<TeacherBatchStudio version={refresh} onNavigate={(page,id)=>{onSelectBatch?.(id);onNavigate?.(page);}}/>:loading?<div className="portal-loading" role="status">Loading verified records…</div>:<>
   {listed.length===0?<div className="teacher-ops-empty"><span>◇</span><h3>{items.length?'No matching records':'No records yet'}</h3><p>{items.length?'Try another search or status.':mode==='batches'?'Create the first batch using the form above.':'Create an enrollment request for an active student and available batch.'}</p></div>:
    <div className="teacher-ops-list">{listed.map(row=><article className="teacher-ops-row" key={row.id}>
      <div className="teacher-ops-row-top"><div className="teacher-ops-avatar">{(row.name||row.code||(mode==='enrollments'?names.students[row.studentId||'']:'')||'E').slice(0,1).toUpperCase()}</div><div className="teacher-ops-row-name"><strong>{row.name||row.code||(mode==='enrollments'?names.students[row.studentId||'']||`Student ${short(row.studentId||'')}`:`Enrollment ${short(row.id)}`)}</strong><small>{mode==='batches'?`${row.code} · ${row.capacity} seats`:mode==='enrollments'?names.batches[row.batchId||'']||`Batch ${short(row.batchId||'')}`:`Student ${short(row.studentId||'')} · Batch ${short(row.batchId||'')}`}</small></div>
        <span className={'teacher-ops-pill '+((row.status==='active'||!row.archived&&mode==='batches')?'good':row.status==='rejected'||row.archived?'off':'wait')}>{mode==='batches'?(row.archived?'Archived':'Open'):roleLabel(row.status)}</span></div>
      <div className="teacher-ops-row-actions">
       {mode==='batches'&&<><button className="portal-secondary" disabled={saving||!!row.archived} onClick={()=>begin('edit',row)}>Edit batch</button>{!row.archived&&<button className="portal-secondary teacher-ops-danger" disabled={saving||photoUploading} onClick={()=>archive(row)}>Archive</button>}</>}
       {mode==='enrollments'&&row.status==='pending'&&<><button className="portal-secondary" disabled={saving||photoUploading} onClick={()=>decision(row,'approve')}>Approve</button><button className="portal-secondary teacher-ops-danger" disabled={saving||photoUploading} onClick={()=>decision(row,'reject')}>Reject</button><button className="portal-secondary" disabled={saving||photoUploading} onClick={()=>decision(row,'cancel')}>Cancel</button></>}
      </div>
     </article>)}</div>}
   <div className="teacher-ops-pagination"><button className="portal-secondary" disabled={offset===0||loading||saving} onClick={()=>setOffset(n=>Math.max(0,n-20))}>← Previous</button><span>Page {offset/20+1}</span><button className="portal-secondary" disabled={items.length<20||loading||saving} onClick={()=>setOffset(n=>n+20)}>Next →</button></div>
  </>}
  {mode==='students'&&collect&&<PortalScreen trail={[collect.name,'টাকা নিন']} kicker="টাকা নিন" title={collect.name} subtitle={collect.studentNumber?`ID ${collect.studentNumber}`:undefined} onBack={()=>setCollect(null)} backLabel="তালিকায় ফিরুন">
   <CollectionCounter initialStudentId={collect.studentId} onDone={()=>{setCollect(null);setRefresh(value=>value+1);}}/>
  </PortalScreen>}
  {mode==='students'&&admissionStudent&&<PortalScreen trail={[admissionRow?.name||'Student profile']} kicker="STUDENT PROFILE" title={admissionRow?.name||'Student profile'} hideHead onBack={()=>{setAdmissionStudent(null);setRefresh(value=>value+1);}}><StudentAdmissionProfile key={`${admissionStudent}:${refresh}`} role="teacher" studentId={admissionStudent} onAssignBatch={()=>void beginEnrollment(admissionRow??items.find(row=>row.id===admissionStudent))}/></PortalScreen>}
  {action&&<PortalScreen trail={[...(action==='enroll'&&admissionStudent&&admissionRow?.name?[admissionRow.name]:[]),...(action==='edit'&&selected?.name?[selected.name]:[]),formTitle]} kicker="MANAGEMENT ACTION" title={formTitle} onBack={()=>{if(!saving&&!photoUploading)setAction(null);}}><div className="teacher-ops-modal"><div className="teacher-ops-modal-head"><div><span className="portal-kicker">MANAGEMENT ACTION</span><h3 id="teacher-form-heading">{action==='create'?'Create a batch':action==='enroll'?'Request enrollment':action==='onboard'?'Add a student':action==='invite'?'Invite a student':action==='offline'?'Add a student':mode==='students'?'Edit student name':'Edit batch'}</h3></div><button type="button" className="portal-secondary" aria-label="Close form" disabled={saving||photoUploading} onClick={()=>setAction(null)}>✕</button></div>
    {error&&<div className="portal-alert" role="alert">{error}</div>}
    <form className="teacher-ops-form" onSubmit={e=>void submitForm(e)}>{mode==='students'&&['offline','invite','onboard'].includes(action??'')&&<p className="studio-hint">A Student ID is assigned automatically at admission (SSC year + 3-digit serial, e.g. 28001) and stays the same for life, even after a batch change. You do not need to enter an ID.</p>}
     {mode==='batches'&&action!=='enroll'&&<>{action==='create'&&<label>Batch code <small>2–24 uppercase letters, numbers, underscores or hyphens</small><input required minLength={2} maxLength={24} pattern="[A-Z0-9][A-Z0-9_-]{1,23}" value={code} onChange={e=>setCode(e.target.value.toUpperCase())} placeholder="MATH_2026"/></label>}<label>Batch name<input required minLength={2} maxLength={120} value={name} onChange={e=>setName(e.target.value)} placeholder="Class 9 Mathematics"/></label><label>Capacity<input required type="number" min={1} max={100000} step={1} value={capacity} onChange={e=>setCapacity(e.target.value)}/></label></>}
     {mode==='students'&&action==='invite'&&<><p className="portal-muted">Sends an invitation through the server Auth administrator. Public signup can remain disabled. The student confirms email and chooses their own password; Teacher approval and enrollment remain required.</p><label>Student name<input required minLength={2} maxLength={160} value={name} onChange={e=>setName(e.target.value)}/></label><label>Student email<input required type="email" maxLength={254} value={email} onChange={e=>setEmail(e.target.value)}/></label></>}
     {mode==='students'&&action==='offline'&&<><p className="portal-muted">Records a Student admitted at the centre. Email and password are not needed: the Student gets a permanent record now, and a portal login can be activated later from the profile without losing any data.</p><label>Student name<input required minLength={2} maxLength={160} value={name} onChange={e=>setName(e.target.value)}/></label><label>Admission date<input type="date" value={registration.admittedOn??''} onChange={e=>setRegistration(previous=>({...previous,admittedOn:e.target.value}))}/></label></>}
     {mode==='students'&&(action==='invite'||action==='offline')&&<details className="studio-expansion" open><summary>Complete admission information</summary><p className="studio-hint">{action==='offline'?'Only the name is required.':'Name and email above are required.'} Other fields are optional while drafting; class and guardian details are required for admission approval.</p>{admissionGroups.filter(group=>group.title!=='Admission').map(group=><fieldset className="studio-expansion" key={group.title}><legend>{group.title}</legend><div className="portal-form-grid">{group.fields.filter(([key])=>key!=='fullName').map(([key,label])=><label key={key}>{label}<input aria-label={'New Student '+label} maxLength={admissionFields[key]} type={key==='dateOfBirth'?'date':['phone','guardianMobile'].includes(key)?'tel':'text'} value={registration[key]??''} onChange={e=>setRegistration(previous=>({...previous,[key]:e.target.value}))}/></label>)}</div></fieldset>)}<div className="portal-form-grid"><label>Gender<select aria-label="New Student gender" value={registration.gender??''} onChange={e=>setRegistration(previous=>({...previous,gender:e.target.value}))}><option value="">Not provided</option>{['female','male','other','prefer_not_to_say'].map(value=><option key={value}>{value}</option>)}</select></label><label>Guardian email<input type="email" value={registration.guardianEmail??''} onChange={e=>setRegistration(previous=>({...previous,guardianEmail:e.target.value}))}/></label>{[['previousSchool','Previous school'],['previousClass','Previous class'],['previousResult','Previous academic result'],['privateNotes','Private Teacher notes']].map(([key,label])=><label key={key}>{label}<input value={registration[key]??''} maxLength={key==='privateNotes'?2000:200} onChange={e=>setRegistration(previous=>({...previous,[key]:e.target.value}))}/></label>)}</div><CmsImageField label="Student photograph" value={registration.photoMediaId??''} disabled={saving||photoUploading} onBusyChange={setPhotoUploading} onChange={value=>setRegistration(previous=>({...previous,photoMediaId:value}))}/><p className="studio-hint">After identity creation, use the profile&apos;s Photograph, Application & finances and Enrollment history tabs for private scans, fees and batch assignments.</p></details>}
     {mode==='students'&&action==='onboard'&&<><p className="portal-muted">Creates a <strong>pending student</strong> in Supabase Auth. The student must own this email address and confirm it. Share the initial password privately; never paste it into chat or public messages. The account cannot access student data until you activate and enroll it.</p><label>Student name<input autoComplete="name" required minLength={2} maxLength={160} value={name} onChange={e=>setName(e.target.value)} placeholder="Student full name"/></label><label>Student email<input type="email" autoComplete="off" required maxLength={254} value={email} onChange={e=>setEmail(e.target.value)} placeholder="student@example.org"/></label><label>Initial password <small>12–128 characters with uppercase, lowercase, number and symbol. Student should change it using Auth recovery after first login.</small><input type="password" required minLength={12} maxLength={128} autoComplete="new-password" value={initialPassword} onChange={e=>setInitialPassword(e.target.value)}/></label></>}
     {mode==='students'&&action==='edit'&&<label>Student full name<input required minLength={2} maxLength={160} value={name} onChange={e=>setName(e.target.value)}/></label>}
     {action==='enroll'&&<><p className="portal-muted">Choose an active student and an open batch from the first 20 records. To select others, use the directory and pagination in a later workflow.</p><label>Active student<select aria-label="Active student" required value={studentId} onChange={e=>setStudentId(e.target.value)}><option value="">Select student</option>{students.map(row=><option key={row.id} value={row.id}>{row.name||short(row.id)}</option>)}</select></label><label>Open batch<select aria-label="Open batch" required value={batchId} onChange={e=>setBatchId(e.target.value)}><option value="">Select batch</option>{batches.map(row=><option key={row.id} value={row.id}>{row.name} · {row.code}</option>)}</select></label>{(students.length===0||batches.length===0)&&<p className="portal-muted">You need at least one active student and an open batch to create an enrollment.</p>}</>}
     <div className="teacher-ops-form-actions"><button type="button" className="portal-secondary" disabled={saving||photoUploading} onClick={()=>setAction(null)}>Cancel</button><button type="submit" className="portal-primary" disabled={saving||photoUploading||(action==='enroll'&&(!studentId||!batchId))}>{saving?'Saving…':action==='onboard'?'Create pending student':action==='invite'?'Send invitation':action==='offline'?'Admit student':'Save changes'}</button></div>
    </form></div></PortalScreen>}
 </div>;
}
