'use client';
import {readApiJson} from '@/client/api-response.mjs';
import {useEffect,useRef,useState,type FormEvent} from 'react';
import Link from '@/components/common/ProgressLink';
import './access.css';

/** Landing page for emailed links: a Student invitation, or a password-reset link (type=recovery) for staff or Students. */
export function AcceptStudentInvitation(){
 const token=useRef(''),initialized=useRef(false),[available,setAvailable]=useState(false),[mode,setMode]=useState<'invite'|'recovery'>('invite'),[password,setPassword]=useState(''),[confirm,setConfirm]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 useEffect(()=>{
  if(initialized.current)return;initialized.current=true;
  const params=new URLSearchParams(window.location.hash.slice(1)),candidate=params.get('access_token')??'',type=params.get('type');
  // Erase all fragment credentials before loading any external resources.
  history.replaceState(null,'',window.location.pathname);
  if(/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(candidate)&&candidate.length<=8192){token.current=candidate;queueMicrotask(()=>{setMode(type==='recovery'?'recovery':'invite');setAvailable(true);});}
 },[]);
 const recovery=mode==='recovery';
 async function save(event:FormEvent){event.preventDefault();if(busy)return;if(password!==confirm){setError('The two passwords must match.');return;}setBusy(true);setError('');
  try{
   const response=await fetch(recovery?'/api/portal/auth/password-reset':'/api/portal/auth/accept-invite',{method:'POST',headers:{'Content-Type':'application/json','x-musa-ui':'1'},body:JSON.stringify({accessToken:token.current,password}),cache:'no-store'});
   const result=await readApiJson(response,{rejectHttpErrors:false}) as {success?:boolean;data?:{message?:string;role?:string};error?:{code?:string}}|null;const code=result?.error?.code;
   if(!response.ok||result?.success!==true)throw Error(code==='INVITATION_EXPIRED'||code==='LINK_EXPIRED'?(recovery?'This reset link expired. Ask for a new one from the sign-in page.':'This invitation expired. Request a new invitation from your Teacher.')
    :code==='STAFF_PASSWORD_TOO_SHORT'?'Staff passwords need at least 12 characters.':code==='PASSWORD_TOO_SHORT'?'Use at least 10 characters.':code==='PASSWORD_ONLY_DIGITS'?'Do not use only numbers.':code==='PASSWORD_TOO_SIMPLE'?'Use more different characters.'
    :code==='PASSWORD_POLICY_REJECTED'||code==='PASSWORD_REJECTED'?'Choose another password that meets the password policy.':'The password could not be saved. Try again in a moment.');
   token.current='';setAvailable(false);setPassword('');setConfirm('');setNotice(recovery?'Password changed. Sign in with your email (staff) or Student ID and the new password.':result.data?.message??'Password saved.');
  }catch(e){setError((e as Error).message);}finally{setBusy(false);}
 }
 const min=recovery?10:12;
 return <main className="acc-screen"><section className="acc-card" aria-labelledby="acc-title">
  <span className="acc-mark" aria-hidden="true">{notice?'✓':'🔑'}</span>
  <h1 id="acc-title">{notice?'All set':recovery?'Set a new password':'Welcome to Basic Math'}</h1>
  <p className="acc-lead">{notice?notice:recovery?'Choose a new password for your account.':'Choose a password for your Student account.'}</p>
  {error&&<p className="acc-alert" role="alert">{error}</p>}
  {!notice&&(available?<form className="acc-form" onSubmit={e=>void save(e)}>
   <label>New password<input type="password" required minLength={min} maxLength={128} autoComplete="new-password" value={password} onChange={e=>setPassword(e.target.value)}/></label>
   <label>Confirm password<input type="password" required minLength={min} maxLength={128} autoComplete="new-password" value={confirm} onChange={e=>setConfirm(e.target.value)}/></label>
   <p className="acc-hint">{recovery?'At least 10 characters (staff: 12), not only numbers.':'Use 12–128 characters including uppercase, lowercase, a number and a symbol.'}</p>
   <button disabled={busy} className="acc-primary">{busy?'Saving…':recovery?'Save new password':'Set my password'}</button></form>
   :<p className="acc-hint">Open the complete link from your email. For your privacy, refreshing removes the link from this page.</p>)}
  <Link className="acc-back" href="/portal">← Go to sign in</Link>
 </section></main>;
}
