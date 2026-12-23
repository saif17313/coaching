'use client';
import {useState,type FormEvent} from 'react';
import {STUDENT_PASSWORD_MIN} from '@/shared/student-password.mjs';
import {PortalIcon} from './PortalPrimitives';
import './account-security.css';

const STAFF_MIN=8;
const PROBLEM:Record<string,string>={
 PASSWORD_TOO_SHORT:`Use at least ${STUDENT_PASSWORD_MIN} characters.`,STAFF_PASSWORD_TOO_SHORT:`Use at least ${STAFF_MIN} characters.`,
 PASSWORD_TOO_LONG:'Use at most 128 characters.',PASSWORD_INVALID:'Use at most 72 normal characters.',PASSWORD_ONLY_DIGITS:'Do not use only numbers.',PASSWORD_TOO_SIMPLE:'Use more different characters.',
 SAME_AS_OLD_PASSWORD:'Do not use your first password (your name and Student ID). Choose a different one.',SAME_AS_CURRENT_PASSWORD:'This is already your password. Choose a different one.',
 AUTH_POLICY_STRICTER:'The login system (Supabase Auth) refused this password because its own password rules are stricter. Use a capital letter, a small letter, a number and a symbol, or ask the admin to relax the rules in Supabase.',
 SIGN_IN_AGAIN_FIRST:'For safety, sign out and sign in again, then change your password.',UNAUTHORIZED:'Your session has expired. Sign in again, then change your password.',
 TOO_MANY_ATTEMPTS:'Too many attempts. Wait 15 minutes and try again.'};

/** Change your own password (typed twice, saved only when both match) and sign out. Same panel for teacher/admin and Student. */
export function AccountSecurity({role,onLogout}:{role:'teacher'|'student';onLogout:()=>void}){
 const [password,setPassword]=useState(''),[again,setAgain]=useState(''),[show,setShow]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[done,setDone]=useState(false);
 const min=role==='teacher'?STAFF_MIN:STUDENT_PASSWORD_MIN,matches=password===again;
 async function submit(event:FormEvent){
  event.preventDefault();if(busy)return;setError('');setDone(false);
  if(!matches){setError('The two passwords do not match. Type the same password in both boxes.');return;}
  setBusy(true);
  try{
   const response=await fetch('/api/portal/auth/change-password',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json','x-musa-ui':'1'},body:JSON.stringify({password})});
   const body=await response.json().catch(()=>null);
   if(!response.ok||body?.success!==true)throw Error(PROBLEM[body?.error?.code]??'The password could not be changed. Please try again.');
   setPassword('');setAgain('');setShow(false);setDone(true);
  }catch(e){setError(e instanceof TypeError?'No connection. Check your internet and try again.':(e as Error).message);}finally{setBusy(false);}
 }
 return <div className="account-security">
  <form className="studio-form" onSubmit={event=>void submit(event)} aria-label="Change password">
   <h4>Change password</h4>
   <label>New password<input type={show?'text':'password'} autoComplete="new-password" required minLength={min} maxLength={role==='teacher'?72:128} value={password} onChange={e=>{setPassword(e.target.value);setDone(false);setError('');}}/></label>
   <label>Confirm new password<input type={show?'text':'password'} autoComplete="new-password" required value={again} aria-invalid={again!==''&&!matches} aria-describedby="account-security-match" onChange={e=>{setAgain(e.target.value);setDone(false);setError('');}}/></label>
   <p id="account-security-match" className={'account-security-match'+(again===''?'':matches?' is-ok':' is-bad')} aria-live="polite">{again===''?`At least ${min} characters. Type the same password in both boxes.`:matches?'✓ Both passwords match.':'The two passwords do not match yet.'}</p>
   <label className="account-security-show"><input type="checkbox" checked={show} onChange={e=>setShow(e.target.checked)}/>Show passwords</label>
   {error&&<p className="portal-alert" role="alert">{error}</p>}
   {done&&<p className="portal-success" role="status">Password changed. Use the new password next time you sign in.</p>}
   <button className="portal-primary" disabled={busy||again===''||!matches}>{busy?'Saving…':'Change password'}</button>
  </form>
  <button type="button" className="portal-secondary portal-signout-button" onClick={onLogout} disabled={busy}><PortalIcon name="signout" size={17}/>Sign out</button>
 </div>;
}
