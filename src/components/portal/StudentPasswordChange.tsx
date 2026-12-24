'use client';
import {useState,type FormEvent} from 'react';
import {STUDENT_PASSWORD_MIN,studentNewPasswordProblem} from '@/shared/student-password.mjs';
const PROBLEM:Record<string,string>={PASSWORD_TOO_SHORT:`Use at least ${STUDENT_PASSWORD_MIN} characters (letters, numbers or symbols — any kind).`,PASSWORD_TOO_LONG:'Use at most 128 characters.',SAME_AS_OLD_PASSWORD:'This is your old password. Choose a different one.',AUTH_POLICY_STRICTER:'The login system needs a stronger password right now: use 12 or more characters with A–Z, a–z, a number and a symbol.',PASSWORD_SAVED_SIGN_IN_AGAIN:'Password saved. Sign out and sign in with your new password.'};
export function StudentPasswordChange({onComplete,onLogout}:{onComplete:()=>void;onLogout:()=>void}){
 const [password,setPassword]=useState(''),[confirmation,setConfirmation]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
 async function submit(event:FormEvent){
  event.preventDefault();if(busy)return;setError('');
  const problem=studentNewPasswordProblem(password);if(problem){setError(PROBLEM[problem]??'Choose a different password.');return;}
  if(password!==confirmation){setError('The two passwords are not the same. Type the same password twice.');return;}
  setBusy(true);try{
   const response=await fetch('/api/portal/auth/change-password',{method:'POST',headers:{'Content-Type':'application/json','x-musa-ui':'1'},body:JSON.stringify({password}),credentials:'same-origin'});
   const body=await response.json();if(!response.ok||!body.success)throw Error(PROBLEM[body.error?.code]??'Password could not be changed. Please try again.');
   setPassword('');setConfirmation('');onComplete();
  }catch(e){setError((e as Error).message);}finally{setBusy(false);}
 }
 return <div className="portal-login-screen"><section className="portal-panel" style={{maxWidth:520,margin:'8vh auto',padding:32}}><span className="portal-kicker">STUDENT ACCOUNT</span><h1>Choose your own password</h1><p>Your first password was temporary. Set your own private password before opening your records: at least {STUDENT_PASSWORD_MIN} characters of any kind, not the old password.</p><form className="portal-form" onSubmit={submit}><label>New password<input type="password" autoComplete="new-password" required minLength={STUDENT_PASSWORD_MIN} maxLength={128} value={password} onChange={e=>setPassword(e.target.value)}/></label><label>Confirm new password<input type="password" autoComplete="new-password" required value={confirmation} onChange={e=>setConfirmation(e.target.value)}/></label>{error&&<p className="portal-alert" role="alert">{error}</p>}<button className="portal-primary" disabled={busy}>{busy?'Saving…':'Save password and continue'}</button></form><button type="button" className="portal-secondary" style={{width:'100%',marginTop:12}} onClick={onLogout} disabled={busy}>Sign out</button></section></div>;
}
