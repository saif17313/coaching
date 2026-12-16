'use client';
import {readApiJson} from '@/client/api-response.mjs';
import './student-overview.css';
import {useEffect,useState,type FormEvent} from 'react';
type LoginState={studentId:string;state:'none'|'reserved'|'invited'|'linked';email:string};
const labels:Record<LoginState['state'],string>={none:'No portal login (offline record)',reserved:'Email reserved, invitation not sent',invited:'Invitation sent, waiting for the Student to verify',linked:'Portal login active (Student ID or email + password)'};
const errors:Record<string,string>={
 EMAIL_ALREADY_REGISTERED:'This email already belongs to another account. Use an email the Student owns that is not registered yet.',
 EMAIL_ALREADY_RESERVED:'This email is already reserved for another Student.',
 STUDENT_ALREADY_HAS_LOGIN:'This Student already has a verified portal login.',
 LOGIN_EMAIL_MISMATCH:'An invitation was already sent to a different email. Ask the Student to use that invitation.',
 AUTH_RATE_LIMIT:'Too many invitation emails were sent recently. Try again later.',
 AUTH_ADMIN_NOT_CONFIGURED:'The server invitation credential is not configured.',
 MIGRATION_NOT_APPLIED:'Portal activation is not available until the database update is applied.',
 LOGIN_INVITE_PENDING:'An email invitation is already waiting for this Student. Let them accept it, or resend it below.',
 STUDENT_NOT_ACTIVE:'Approve the Student first: a login opens only for an active Student.',
 STUDENT_ID_REQUIRED:'This Student has no Student ID yet.',
 LOGIN_UNAVAILABLE:'The login service is not available right now. Try again with the same request.'
};

/** Teacher-only: activates portal access for an existing Student without changing any of its records. */
export function StudentLoginActivation({studentId}:{studentId:string}){
 const [state,setState]=useState<LoginState|null>(null);const [email,setEmail]=useState('');const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');const [notice,setNotice]=useState('');const [credential,setCredential]=useState<{id:string;password:string}|null>(null);const [sms,setSms]=useState('');const [version,setVersion]=useState(0);const [alsoStudent,setAlsoStudent]=useState(false);const [operation,setOperation]=useState(()=>crypto.randomUUID());
 useEffect(()=>{let active=true;void fetch(`/api/v1/teacher/students/${studentId}/login`,{cache:'no-store',credentials:'same-origin'}).then(r=>readApiJson(r)).then(body=>{
  if(!active)return;if(body?.success){setState(body.data);setEmail(current=>current||body.data.email||'');}else setError(errors[body?.error?.code]??`Login status unavailable (${body?.error?.code??'error'}).`);
 }).catch(()=>{if(active)setError('Login status unavailable.');});return()=>{active=false;};},[studentId,version]);
 async function activate(event:FormEvent<HTMLFormElement>){
  event.preventDefault();if(busy)return;
  if(!window.confirm(`Send a portal invitation to ${email.trim()}? The Student verifies this email and chooses a password. All existing records stay attached.`))return;
  setBusy(true);setError('');setNotice('');
  try{
   const response=await fetch(`/api/v1/teacher/students/${studentId}/login`,{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json','x-musa-ui':'1','Idempotency-Key':operation},body:JSON.stringify({email:email.trim().toLowerCase()})});
   const body=await readApiJson(response);
   if(!response.ok||!body?.success)throw Error(errors[body?.error?.code]??`Activation failed (${body?.error?.code??response.status}).`);
   setNotice('Invitation sent. The Student keeps the same record, batches, payments and results after signing in.');setOperation(crypto.randomUUID());setVersion(v=>v+1);
  }catch(e){setError((e as Error).message);setOperation(crypto.randomUUID());}finally{setBusy(false);}
 }
 async function openInstant(){
  if(busy||!window.confirm('Open a portal login now? Login ID = Student ID, first password = last name + Student ID. The Student chooses a private password at the first sign-in.'))return;
  setBusy(true);setError('');setNotice('');setCredential(null);
  try{
   const response=await fetch(`/api/v1/teacher/students/${studentId}/instant-login`,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json','x-musa-ui':'1','Idempotency-Key':operation},body:'{}'});
   const body=await readApiJson(response);if(!response.ok||!body?.success)throw Error(errors[body?.error?.code]??`Login could not be opened (${body?.error?.code??response.status}).`);
   setCredential({id:body.data.studentNumber,password:body.data.password});setNotice('Portal login opened. Login details go by SMS; the Student chooses a private password at the first sign-in.');setOperation(crypto.randomUUID());setVersion(v=>v+1);void sendSms();
  }catch(e){setError((e as Error).message);setOperation(crypto.randomUUID());}finally{setBusy(false);}
 }
 async function sendSms(linkOnly=false){
  setSms('Sending…');
  try{const r=await fetch(`/api/v1/teacher/students/${studentId}/welcome-sms`,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json','x-musa-ui':'1'},body:JSON.stringify({alsoStudent,linkOnly})});const b=await readApiJson(r);
   if(!r.ok||!b?.success){setSms(b?.error?.code==='NO_MOBILE'?'No Student or guardian mobile on the admission form.':b?.error?.code==='NO_GUARDIAN_MOBILE'?'No guardian mobile on the admission form.':'SMS could not be sent right now.');return;}
   type W={status:string;error:string}|null;const d=b.data as {login?:{status:string;toGuardian:boolean;error:string;whatsapp?:W};guardian?:{status:string;error:string;whatsapp?:W};guardianToStudent?:{status:string;error:string;whatsapp?:W};email?:{status:string}};
   const word=(x?:{status:string;error?:string})=>!x?'—':x.status==='sent'?'sent ✓':x.error==='SMS_NOT_CONFIGURED'?'not sent (SMS gateway not set up)':x.status==='skipped'?'logged only':'failed';
   const wa=[d.login?.whatsapp,d.guardian?.whatsapp,d.guardianToStudent?.whatsapp].filter(Boolean) as {status:string;error:string}[];
   setSms(`${linkOnly?'':`Login SMS${d.login?.toGuardian?' (to guardian)':''}: ${word(d.login)} · `}Guardian link SMS: ${word(d.guardian)}${d.guardianToStudent?` · Link to Student's number: ${word(d.guardianToStudent)}`:''}${wa.length?` · WhatsApp: ${wa.every(w=>w.status==='sent')?'sent ✓':wa.some(w=>w.status==='sent')?'partly sent':'failed'}`:''}${d.email?` · Email: ${d.email.status}`:''}`);
  }catch{setSms('SMS could not be sent right now.');}
 }
 async function resetPassword(){
  if(busy||!window.confirm('Reset the password to last name + Student ID? The Student must choose a new password at the next sign-in.'))return;
  setBusy(true);setError('');setNotice('');
  try{
   const response=await fetch(`/api/v1/teacher/students/${studentId}/reset-password`,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json','x-musa-ui':'1','Idempotency-Key':operation},body:'{}'});
   const body=await response.json();if(!response.ok||!body.success)throw Error(body.error?.code==='RESET_RATE_LIMIT'?'Please wait one minute before resetting again.':'Password reset failed. Retry with the same request.');
   setCredential({id:body.data.studentNumber,password:body.data.password??body.data.studentNumber});setNotice('Password reset. The Student must choose a private password after signing in.');setOperation(crypto.randomUUID());
  }catch(e){setError((e as Error).message);}finally{setBusy(false);}
 }
 return <fieldset className="studio-expansion" aria-label="Portal login">
  <legend>Portal login</legend>
  {state?<p><strong>{labels[state.state]}</strong>{state.email&&<> · {state.email}</>}</p>:!error&&<p role="status">Checking portal login…</p>}
  {error&&<p className="portal-alert" role="alert">{error}</p>}{notice&&<p className="portal-success" role="status">{notice}</p>}
  {credential&&<div className="login-credential" role="group" aria-label="First-login details"><div><small>Login ID</small><strong>{credential.id}</strong></div><div><small>First password</small><strong>{credential.password}</strong></div><button type="button" className="portal-secondary" onClick={()=>void navigator.clipboard?.writeText(`Basic Math portal
ID: ${credential.id}
Password: ${credential.password}
${location.origin}/portal`)}>Copy</button></div>}
  {sms&&<p className="studio-hint" role="status">{sms}</p>}
  <label className="studio-check"><input type="checkbox" checked={alsoStudent} onChange={e=>setAlsoStudent(e.target.checked)}/> Also send the guardian link to the Student&rsquo;s own number</label>
  <div className="studio-actions"><button type="button" className="portal-secondary" disabled={busy||sms==='Sending…'} onClick={()=>void sendSms(true)}>Send guardian link again</button></div>
  {state?.state==='linked'&&<div className="studio-actions"><button type="button" className="portal-secondary" disabled={busy} onClick={()=>void sendSms()}>Send login + guardian link by SMS</button><button type="button" className="portal-primary" disabled={busy} onClick={()=>void resetPassword()}>{busy?'Resetting...':'Reset to name + Student ID'}</button><p className="studio-hint">First password = last word of the name + Student ID (e.g. Saif1000001003). The Student then chooses a private password.</p></div>}
  {state?.state==='none'&&<div className="studio-actions"><button type="button" className="portal-primary" disabled={busy} onClick={()=>void openInstant()}>{busy?'Opening…':'Open login with Student ID'}</button><p className="studio-hint">No email needed. Login ID = Student ID; first password = last name + Student ID.</p></div>}
  {state&&state.state!=='linked' &&<details className="login-email-option" open={state.state!=='none'}><summary>Or invite by email</summary><form className="studio-form" onSubmit={event=>void activate(event)}>
   <label>Student email<input type="email" required maxLength={254} autoComplete="off" value={email} onChange={e=>setEmail(e.target.value)} disabled={busy}/></label>
   <p className="studio-hint">Use an email the student owns. After verifying the email and choosing a password, the student can sign in with their Student ID or email address.</p>
   <div className="studio-actions"><button type="submit" className="portal-primary" disabled={busy||!email.trim()}>{busy?'Sending…':state.state==='invited'?'Resend invitation':'Send email invitation'}</button></div>
  </form></details>}
 </fieldset>;
}
