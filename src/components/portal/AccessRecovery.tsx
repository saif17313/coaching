'use client';
import {useEffect,useState,type FormEvent} from 'react';
import Link from 'next/link';
import {readApiJson} from '@/client/api-response.mjs';
import {friendlyError,managementCommand,managementRead} from '@/client/management-api';
import './v4-workspace.css';

type State={login:{state:'none'|'reserved'|'invited'|'linked';email:string};latest:null|{status:string;expiresAt:string;attempts:number;createdAt:string;usedAt:string|null;createdBy:string}};
const when=(iso:string)=>new Date(iso).toLocaleString('en-GB',{timeZone:'Asia/Dhaka',dateStyle:'medium',timeStyle:'short'});
const STATUS:Record<string,string>={active:'Active',redeeming:'Being used',used:'Used',revoked:'Turned off',expired:'Expired',locked:'Locked (5 wrong tries)'};

/** U02 (office side): one-time recovery code after checking the Student's identity in person. Shown once. */
export function AccessCodePanel({studentId,studentName}:{studentId:string;studentName:string}){
 const [state,setState]=useState<State|null>(null),[note,setNote]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[fresh,setFresh]=useState<{code:string;expiresAt:string}|null>(null),[version,setVersion]=useState(0);
 useEffect(()=>{let live=true;managementRead<State>('access-code-state',{studentId}).then(s=>{if(live)setState(s);}).catch(e=>{if(live)setError(friendlyError((e as Error).message));});return()=>{live=false;};},[studentId,version]);
 async function act(action:'issue'|'revoke'){setBusy(true);setError('');
  try{const r=await managementCommand<{code?:string;expiresAt?:string}>('access-code',{action,studentId,note:note.trim()});if(action==='issue'&&r.code&&r.expiresAt)setFresh({code:r.code,expiresAt:r.expiresAt});else setFresh(null);setNote('');setVersion(v=>v+1);}
  catch(e){setError(friendlyError((e as Error).message));}finally{setBusy(false);}}
 const linked=state?.login.state==='linked',latest=state?.latest;
 return <section className="v4" aria-labelledby="access-title">
  <header className="v4-head"><div><span className="portal-kicker">LOGIN RECOVERY · পাসওয়ার্ড ভুলে গেলে</span><h3 id="access-title">Recovery code</h3>
   <p>For a Student who forgot the password and cannot open their email. Check identity in person, then give the code privately. It works once, for 2 hours, and signs the Student out everywhere.</p></div></header>
  {state&&!linked&&<p className="v4-empty">{state.login.state==='invited'?`An invitation was sent to ${state.login.email} but not accepted yet — ask the Student to open that email.`:'This Student has no portal login yet. Set up a login with the Student’s own email from the Students page; a code cannot create a login without an email.'}</p>}
  {linked&&!fresh&&<div className="v4-settings-fields">
   <label>How did you check identity? (required)<input value={note} maxLength={200} onChange={e=>setNote(e.target.value)} placeholder="e.g. Student in person with ID card"/></label>
   <div className="v4-idcard-actions"><button type="button" className="portal-primary" disabled={busy||note.trim().length<3} onClick={()=>void act('issue')}>Create recovery code</button>
    {latest&&['active','redeeming'].includes(latest.status)&&<button type="button" className="portal-secondary" disabled={busy} onClick={()=>void act('revoke')}>Turn off current code</button>}</div></div>}
  {fresh&&<div className="v4-code" role="status"><p>Code for <strong>{studentName}</strong> — give it only to the Student. It will not be shown again.</p>
   <output className="v4-code-value" aria-label="Recovery code">{fresh.code}</output>
   <p>Valid until {when(fresh.expiresAt)}. The Student opens <strong>Portal → Forgot password? Use an office code</strong>, enters the Student ID, this code and a new password.</p>
   <button type="button" className="portal-secondary" onClick={()=>setFresh(null)}>Done (hide code)</button></div>}
  {latest&&!fresh&&<p className="v4-muted-line">Latest code: {STATUS[latest.status]??latest.status} · created {when(latest.createdAt)} by {latest.createdBy}{latest.attempts?` · ${latest.attempts} wrong tr${latest.attempts>1?'ies':'y'}`:''}{latest.usedAt?` · used ${when(latest.usedAt)}`:''}</p>}
  {error&&<div className="portal-alert" role="alert">{error}</div>}
 </section>;
}

const PROBLEM:Record<string,string>={PASSWORD_TOO_SHORT:'Use at least 10 characters.',PASSWORD_ONLY_DIGITS:'Do not use only numbers.',PASSWORD_TOO_SIMPLE:'Use more different characters.',PASSWORD_CONTAINS_ID:'Do not put your Student ID in the password.',
 PASSWORD_INVALID:'Use 10–72 normal characters.',PASSWORD_REJECTED:'This password was not accepted. Choose a different one.',CODE_NOT_ACCEPTED:'The Student ID or code is not correct, or the code has expired. After 5 wrong tries the code stops working — ask the office for a new one.',
 TOO_MANY_ATTEMPTS:'Too many attempts. Wait a few minutes and try again.',INVALID_RECOVERY:'Check the Student ID (10 digits) and the 12-character code.',WRITE_SERVICE_UNAVAILABLE:'This service is not available right now.',AUTH_UNAVAILABLE:'This service is not available right now. Try again later.'};
/** U02 (Student side): Student ID + office code → new password. */
export function RecoverWithCode(){
 const [studentNumber,setStudentNumber]=useState(''),[code,setCode]=useState(''),[password,setPassword]=useState(''),[again,setAgain]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[done,setDone]=useState(false);
 async function submit(e:FormEvent){e.preventDefault();setError('');if(password!==again){setError('The two passwords are different.');return;}setBusy(true);
  try{const r=await fetch('/api/v1/public/account/recover',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json','x-musa-ui':'1'},body:JSON.stringify({studentNumber:studentNumber.trim(),code:code.trim(),password})});
   const j=await readApiJson(r,{rejectHttpErrors:false}) as {success?:boolean;error?:{code?:string}}|null;
   if(!r.ok||!j?.success){const c=j?.error?.code??'AUTH_UNAVAILABLE';setError(PROBLEM[c]??PROBLEM.AUTH_UNAVAILABLE);return;}
   setDone(true);setPassword('');setAgain('');setCode('');}
  catch{setError(PROBLEM.AUTH_UNAVAILABLE);}finally{setBusy(false);}}
 if(done)return <div className="portal-login-screen"><div className="portal-login-wrap recover-wrap"><div className="portal-login-card"><h1>Password changed</h1><p>পাসওয়ার্ড বদলানো হয়েছে। Sign in with your Student ID and the new password. Other devices were signed out.</p>
  <Link className="portal-primary" href="/portal">Go to sign in</Link></div></div></div>;
 return <div className="portal-login-screen"><div className="portal-login-wrap recover-wrap"><div className="portal-login-card">
  <h1>Forgot password? · পাসওয়ার্ড ভুলে গেছেন?</h1>
  <p>Ask the coaching office for a recovery code (they will check who you are). Then enter it here with your Student ID and choose a new password.</p>
  <form onSubmit={e=>void submit(e)} className="portal-login-form">
   <label>Student ID (10 digits)<input inputMode="numeric" autoComplete="username" value={studentNumber} onChange={e=>setStudentNumber(e.target.value)} required maxLength={14} placeholder="1000000001"/></label>
   <label>Recovery code from the office<input autoComplete="one-time-code" autoCapitalize="characters" spellCheck={false} value={code} onChange={e=>setCode(e.target.value.toUpperCase())} required maxLength={16} placeholder="XXXX-XXXX-XXXX"/></label>
   <label>New password<input type="password" autoComplete="new-password" value={password} onChange={e=>setPassword(e.target.value)} required minLength={10} maxLength={72}/></label>
   <label>New password again<input type="password" autoComplete="new-password" value={again} onChange={e=>setAgain(e.target.value)} required minLength={10} maxLength={72}/></label>
   <p className="portal-form-note">At least 10 characters, not only numbers, and not your Student ID.</p>
   {error&&<div className="portal-alert" role="alert">{error}</div>}
   <button type="submit" className="portal-primary" disabled={busy}>{busy?'Checking…':'Set new password'}</button>
  </form>
  <Link href="/portal" className="portal-back">← Back to sign in</Link></div></div></div>;
}
