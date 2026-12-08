'use client';
import {useEffect,useState,type FormEvent} from 'react';
import Link from 'next/link';
import {readApiJson} from '@/client/api-response.mjs';
import {friendlyError,managementCommand,managementRead} from '@/client/management-api';
import './v4-workspace.css';
import './access.css';

type State={login:{state:'none'|'reserved'|'invited'|'linked';email:string};idLogin:boolean;studentNumber:string|null;latest:null|{purpose:'recovery'|'activation';status:string;expiresAt:string;attempts:number;createdAt:string;usedAt:string|null;createdBy:string}};
const when=(iso:string)=>new Date(iso).toLocaleString('en-GB',{timeZone:'Asia/Dhaka',dateStyle:'medium',timeStyle:'short'});
const STATUS:Record<string,string>={active:'Active',redeeming:'Being used',used:'Used',revoked:'Turned off',expired:'Expired',locked:'Locked (5 wrong tries)'};

/** U02 (office side): one-time recovery code after checking the Student's identity in person. Shown once. */
export function AccessCodePanel({studentId,studentName}:{studentId:string;studentName:string}){
 const [state,setState]=useState<State|null>(null),[note,setNote]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[fresh,setFresh]=useState<{code:string;expiresAt:string;purpose:string;studentNumber:string}|null>(null),[version,setVersion]=useState(0);
 useEffect(()=>{let live=true;managementRead<State>('access-code-state',{studentId}).then(s=>{if(live)setState(s);}).catch(e=>{if(live)setError(friendlyError((e as Error).message));});return()=>{live=false;};},[studentId,version]);
 async function act(action:'issue'|'revoke'){setBusy(true);setError('');
  try{const r=await managementCommand<{code?:string;expiresAt?:string;purpose?:string;studentNumber?:string}>('access-code',{action,studentId,note:note.trim()});if(action==='issue'&&r.code&&r.expiresAt)setFresh({code:r.code,expiresAt:r.expiresAt,purpose:r.purpose??'recovery',studentNumber:r.studentNumber??''});else setFresh(null);setNote('');setVersion(v=>v+1);}
  catch(e){setError(friendlyError((e as Error).message));}finally{setBusy(false);}}
 const linked=state?.login.state==='linked',none=state?.login.state==='none',latest=state?.latest,canIssue=linked||none;
 return <section className="v4" aria-labelledby="access-title">
  <header className="v4-head"><div><span className="portal-kicker">PORTAL LOGIN · লগইন চালু / পাসওয়ার্ড</span><h3 id="access-title">{!state?'Portal login':none?'Activate portal login':'Login recovery code'}</h3>
   <p>{none?'This Student has no portal login yet. Create a one-time activation code (valid 7 days). The Student signs in with the Student ID and chooses a password — no email needed.'
    :'For a Student who forgot the password. Check identity in person, then give the code privately. It works once, for 2 hours, and signs the Student out everywhere.'}</p>
   {linked&&<p className="v4-muted-line">{state?.idLogin?`Signs in with Student ID ${state.studentNumber??''}`:`Signs in with Student ID ${state?.studentNumber??''} or ${state?.login.email}`}</p>}</div></header>
  {state&&!canIssue&&<p className="v4-empty">{`An email invitation was sent to ${state.login.email} but not accepted yet — ask the Student to open that email.`}</p>}
  {canIssue&&!fresh&&<div className="v4-settings-fields">
   <label>How did you check identity? (required)<input value={note} maxLength={200} onChange={e=>setNote(e.target.value)} placeholder="e.g. Student in person with ID card"/></label>
   <div className="v4-idcard-actions"><button type="button" className="portal-primary" disabled={busy||note.trim().length<3} onClick={()=>void act('issue')}>{none?'Create activation code':'Create recovery code'}</button>
    {latest&&['active','redeeming'].includes(latest.status)&&<button type="button" className="portal-secondary" disabled={busy} onClick={()=>void act('revoke')}>Turn off current code</button>}</div></div>}
  {fresh&&<div className="v4-code" role="status"><p>Code for <strong>{studentName}</strong> — give it only to the Student. It will not be shown again.</p>
   <output className="v4-code-value" aria-label="Recovery code">{fresh.code}</output>
   <p>Student ID: <strong>{fresh.studentNumber}</strong> · valid until {when(fresh.expiresAt)}. The Student opens <strong>Portal → First time or forgot password?</strong>, enters the Student ID, this code and {fresh.purpose==='activation'?'chooses a password':'a new password'}.</p>
   <button type="button" className="portal-secondary" onClick={()=>setFresh(null)}>Done (hide code)</button></div>}
  {latest&&!fresh&&<p className="v4-muted-line">Latest {latest.purpose==='activation'?'activation':'recovery'} code: {STATUS[latest.status]??latest.status} · created {when(latest.createdAt)} by {latest.createdBy}{latest.attempts?` · ${latest.attempts} wrong tr${latest.attempts>1?'ies':'y'}`:''}{latest.usedAt?` · used ${when(latest.usedAt)}`:''}</p>}
  {error&&<div className="portal-alert" role="alert">{error}</div>}
 </section>;
}

const PROBLEM:Record<string,string>={PASSWORD_TOO_SHORT:'Use at least 10 characters.',PASSWORD_ONLY_DIGITS:'Do not use only numbers.',PASSWORD_TOO_SIMPLE:'Use more different characters.',PASSWORD_CONTAINS_ID:'Do not put your Student ID in the password.',
 PASSWORD_INVALID:'Use 10–72 normal characters.',PASSWORD_REJECTED:'This password was not accepted. Choose a different one.',CODE_NOT_ACCEPTED:'The Student ID or code is not correct, or the code has expired. After 5 wrong tries the code stops working — ask the office for a new one.',
 TOO_MANY_ATTEMPTS:'Too many attempts. Wait a few minutes and try again.',INVALID_RECOVERY:'Check the Student ID (10 digits) and the 12-character code.',INVALID_EMAIL:'Enter a valid email address.',
 WRITE_SERVICE_UNAVAILABLE:'This service is not available right now.',AUTH_UNAVAILABLE:'This service is not available right now. Try again later.',PORTAL_ORIGIN_NOT_CONFIGURED:'Email reset is not set up yet. Ask the site administrator.'};
async function post(path:string,body:unknown){
 const r=await fetch(path,{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json','x-musa-ui':'1'},body:JSON.stringify(body)});
 const j=await readApiJson(r,{rejectHttpErrors:false}) as {success?:boolean;data?:{activated?:boolean};error?:{code?:string}}|null;
 if(!r.ok||!j?.success)throw new Error(PROBLEM[j?.error?.code??'']??PROBLEM.AUTH_UNAVAILABLE);return j.data??{};
}
/** Account access page: Students use an office code (activation or reset); staff/admin get an email link. */
export function RecoverWithCode(){
 const [tab,setTab]=useState<'student'|'staff'>('student');
 const [studentNumber,setStudentNumber]=useState(''),[code,setCode]=useState(''),[password,setPassword]=useState(''),[again,setAgain]=useState(''),[email,setEmail]=useState('');
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[done,setDone]=useState<null|'activated'|'changed'|'sent'>(null);
 async function submitStudent(e:FormEvent){e.preventDefault();setError('');if(password!==again){setError('The two passwords are different.');return;}setBusy(true);
  try{const d=await post('/api/v1/public/account/recover',{studentNumber:studentNumber.trim(),code:code.trim(),password});setDone(d.activated?'activated':'changed');setPassword('');setAgain('');setCode('');}
  catch(x){setError((x as Error).message);}finally{setBusy(false);}}
 async function submitStaff(e:FormEvent){e.preventDefault();setError('');setBusy(true);
  try{await post('/api/portal/auth/password-reset-request',{email:email.trim()});setDone('sent');}catch(x){setError((x as Error).message);}finally{setBusy(false);}}
 const title=done==='activated'?'Your login is ready':done==='changed'?'Password changed':done==='sent'?'Check your email':'Account access';
 const lead=done==='activated'?'লগইন চালু হয়েছে। Sign in with your Student ID and the password you just chose, then complete your admission form.'
  :done==='changed'?'পাসওয়ার্ড বদলানো হয়েছে। Sign in with your Student ID and the new password. Other devices were signed out.'
  :done==='sent'?`If ${email.trim()} belongs to an account, a reset link is on its way. Open it on this device within one hour. Check spam too.`
  :'First time, or forgot your password? Choose who you are.';
 return <main className="acc-screen"><section className="acc-card" aria-labelledby="acc-title">
  <span className="acc-mark" aria-hidden="true">{done?'✓':'🔑'}</span>
  <h1 id="acc-title">{title}</h1><p className="acc-lead">{lead}</p>
  {!done&&<div className="acc-tabs" role="tablist" aria-label="Account type">
   <button type="button" role="tab" aria-selected={tab==='student'} className={tab==='student'?'is-on':''} onClick={()=>{setTab('student');setError('');}}>Student<small>শিক্ষার্থী</small></button>
   <button type="button" role="tab" aria-selected={tab==='staff'} className={tab==='staff'?'is-on':''} onClick={()=>{setTab('staff');setError('');}}>Staff / Admin<small>শিক্ষক / অফিস</small></button></div>}
  {!done&&tab==='student'&&<form onSubmit={e=>void submitStudent(e)} className="acc-form">
   <p className="acc-hint">Get a code from the coaching office — they check who you are first. It works for a first login and for a forgotten password.</p>
   <label>Student ID (10 digits)<input inputMode="numeric" autoComplete="username" value={studentNumber} onChange={e=>setStudentNumber(e.target.value)} required maxLength={14} placeholder="1000000001"/></label>
   <label>Code from the office<input autoComplete="one-time-code" autoCapitalize="characters" spellCheck={false} value={code} onChange={e=>setCode(e.target.value.toUpperCase())} required maxLength={16} placeholder="XXXX-XXXX-XXXX" className="acc-code"/></label>
   <div className="acc-two"><label>New password<input type="password" autoComplete="new-password" value={password} onChange={e=>setPassword(e.target.value)} required minLength={10} maxLength={72}/></label>
    <label>Again<input type="password" autoComplete="new-password" value={again} onChange={e=>setAgain(e.target.value)} required minLength={10} maxLength={72}/></label></div>
   <p className="acc-hint">At least 10 characters, not only numbers, and not your Student ID.</p>
   {error&&<p className="acc-alert" role="alert">{error}</p>}
   <button type="submit" className="acc-primary" disabled={busy}>{busy?'Checking…':'Save password'}</button></form>}
  {!done&&tab==='staff'&&<form onSubmit={e=>void submitStaff(e)} className="acc-form">
   <p className="acc-hint">Enter the email you sign in with. We will email a link to set a new password.</p>
   <label>Email<input type="email" autoComplete="email" inputMode="email" value={email} onChange={e=>setEmail(e.target.value)} required maxLength={254} placeholder="name@example.com"/></label>
   {error&&<p className="acc-alert" role="alert">{error}</p>}
   <button type="submit" className="acc-primary" disabled={busy}>{busy?'Sending…':'Email me a reset link'}</button>
   <p className="acc-hint">No access to that email any more? The site owner can reset it in the Supabase dashboard (Authentication → Users).</p></form>}
  <Link href="/portal" className="acc-back">← Back to sign in</Link>
 </section></main>;
}
