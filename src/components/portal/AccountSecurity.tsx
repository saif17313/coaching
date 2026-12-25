'use client';
import {useState,type FormEvent} from 'react';
import {STUDENT_PASSWORD_MIN} from '@/shared/student-password.mjs';
import {PortalIcon} from './PortalPrimitives';
import './account-security.css';

const STAFF_MIN=8;
const PROBLEM:Record<string,string>={
 PASSWORD_TOO_SHORT:`Use at least ${STUDENT_PASSWORD_MIN} characters.`,STAFF_PASSWORD_TOO_SHORT:`Use at least ${STAFF_MIN} characters.`,
 PASSWORD_TOO_LONG:'Use at most 128 characters.',PASSWORD_INVALID:'Use at most 72 normal characters.',PASSWORD_ONLY_DIGITS:'শুধু সংখ্যা দিয়ে নয়।',PASSWORD_TOO_SIMPLE:'আরও আলাদা আলাদা অক্ষর দিন।',
 SAME_AS_OLD_PASSWORD:'প্রথম পাসওয়ার্ডটা (নাম আর Student ID) আবার দেবেন না। অন্য একটা দিন।',SAME_AS_CURRENT_PASSWORD:'এটাই তো এখনকার পাসওয়ার্ড। অন্য একটা দিন।',
 AUTH_POLICY_STRICTER:'The login system (Supabase Auth) refused this password because its own password rules are stricter. Use a capital letter, a small letter, a number and a symbol, or ask the admin to relax the rules in Supabase.',
 SIGN_IN_AGAIN_FIRST:'নিরাপত্তার জন্য একবার বের হয়ে আবার ঢুকুন, তারপর পাসওয়ার্ড বদলান।',UNAUTHORIZED:'অনেকক্ষণ হয়ে গেছে। আবার ঢুকে পাসওয়ার্ড বদলান।',
 TOO_MANY_ATTEMPTS:'Too many attempts. Wait 15 minutes and try again.'};

/** Change your own password (typed twice, saved only when both match) and sign out. Same panel for teacher/admin and Student. */
export function AccountSecurity({role,onLogout}:{role:'teacher'|'student';onLogout:()=>void}){
 const [password,setPassword]=useState(''),[again,setAgain]=useState(''),[show,setShow]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[done,setDone]=useState(false);
 const min=role==='teacher'?STAFF_MIN:STUDENT_PASSWORD_MIN,matches=password===again;
 async function submit(event:FormEvent){
  event.preventDefault();if(busy)return;setError('');setDone(false);
  if(!matches){setError('দুই ঘরে একই পাসওয়ার্ড লিখুন।');return;}
  setBusy(true);
  try{
   const response=await fetch('/api/portal/auth/change-password',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json','x-musa-ui':'1'},body:JSON.stringify({password})});
   const body=await response.json().catch(()=>null);
   if(!response.ok||body?.success!==true)throw Error(PROBLEM[body?.error?.code]??'পাসওয়ার্ড বদলানো যায়নি। আবার চেষ্টা করুন।');
   setPassword('');setAgain('');setShow(false);setDone(true);
  }catch(e){setError(e instanceof TypeError?'ইন্টারনেট নেই। দেখে আবার চেষ্টা করুন।':(e as Error).message);}finally{setBusy(false);}
 }
 return <div className="account-security">
  <form className="studio-form" onSubmit={event=>void submit(event)} aria-label="Change password">
   <h4>পাসওয়ার্ড বদলান</h4>
   <label>নতুন পাসওয়ার্ড<input type={show?'text':'password'} autoComplete="new-password" required minLength={min} maxLength={role==='teacher'?72:128} value={password} onChange={e=>{setPassword(e.target.value);setDone(false);setError('');}}/></label>
   <label>নতুন পাসওয়ার্ড আবার লিখুন<input type={show?'text':'password'} autoComplete="new-password" required value={again} aria-invalid={again!==''&&!matches} aria-describedby="account-security-match" onChange={e=>{setAgain(e.target.value);setDone(false);setError('');}}/></label>
   <p id="account-security-match" className={'account-security-match'+(again===''?'':matches?' is-ok':' is-bad')} aria-live="polite">{again===''?`At least ${min} characters. Type the same password in both boxes.`:matches?'✓ Both passwords match.':'দুই ঘরের পাসওয়ার্ড এখনও মেলেনি।'}</p>
   <label className="account-security-show"><input type="checkbox" checked={show} onChange={e=>setShow(e.target.checked)}/>পাসওয়ার্ড দেখান</label>
   {error&&<p className="portal-alert" role="alert">{error}</p>}
   {done&&<p className="portal-success" role="status">পাসওয়ার্ড বদলানো হল। পরের বার নতুনটা দিয়ে ঢুকুন।</p>}
   <button className="portal-primary" disabled={busy||again===''||!matches}>{busy?'Saving…':'পাসওয়ার্ড বদলান'}</button>
  </form>
  <button type="button" className="portal-secondary portal-signout-button" onClick={onLogout} disabled={busy}><PortalIcon name="signout" size={17}/>বের হোন</button>
 </div>;
}
