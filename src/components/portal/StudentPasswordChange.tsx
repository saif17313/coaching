'use client';
import {useState,type FormEvent} from 'react';
export function StudentPasswordChange({onComplete,onLogout}:{onComplete:()=>void;onLogout:()=>void}){
 const [password,setPassword]=useState(''),[confirmation,setConfirmation]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
 async function submit(event:FormEvent){
  event.preventDefault();if(busy)return;setError('');
  if(password.length<12||password!==confirmation){setError('Use at least 12 characters with uppercase, lowercase, a number and a symbol and enter the same password twice.');return;}
  setBusy(true);try{
   const response=await fetch('/api/portal/auth/change-password',{method:'POST',headers:{'Content-Type':'application/json','x-musa-ui':'1'},body:JSON.stringify({password}),credentials:'same-origin'});
   const body=await response.json();if(!response.ok||!body.success)throw Error(body.error?.code==='PASSWORD_SAVED_SIGN_IN_AGAIN'?'Password saved. Sign out and sign in with your new password.':body.error?.code==='WEAK_PASSWORD'?'Choose a stronger password that is different from your Student ID.':'Password could not be changed. Please try again.');
   setPassword('');setConfirmation('');onComplete();
  }catch(e){setError((e as Error).message);}finally{setBusy(false);}
 }
 return <div className="portal-login-screen"><section className="portal-panel" style={{maxWidth:520,margin:'8vh auto',padding:32}}><span className="portal-kicker">STUDENT ACCOUNT</span><h1>Choose your own password</h1><p>Your Student ID is a temporary password. Set a private password before opening your records.</p><form className="portal-form" onSubmit={submit}><label>New password<input type="password" autoComplete="new-password" required minLength={12} maxLength={128} value={password} onChange={e=>setPassword(e.target.value)}/></label><label>Confirm new password<input type="password" autoComplete="new-password" required value={confirmation} onChange={e=>setConfirmation(e.target.value)}/></label>{error&&<p className="portal-alert" role="alert">{error}</p>}<button className="portal-primary" disabled={busy}>{busy?'Saving…':'Save password and continue'}</button></form><button type="button" onClick={onLogout} disabled={busy}>Sign out</button></section></div>;
}
