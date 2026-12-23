'use client';
import {useEffect,useState,type FormEvent} from 'react';
import {readApiJson} from '@/client/api-response.mjs';
import {friendlyError} from '@/client/management-api';
import './staff-accounts.css';

type Staff={userId:string;fullName:string;email:string;accountStatus:string;createdAt:string};
const ERRORS:Record<string,string>={
 EMAIL_ALREADY_REGISTERED:'This email already has an account. Use another email.',
 STAFF_PASSWORD_TOO_SHORT:'The password needs at least 8 characters.',PASSWORD_INVALID:'Use at most 72 normal characters.',
 INVALID_STAFF_INPUT:'Check the name (at least 2 letters) and the email.',
 AUTH_REJECTED_STAFF:'Supabase did not accept this email or password. Try another password or email.',
 AUTH_PASSWORD_POLICY:'The login system (Supabase Auth) refused this password because its own password rules are stricter. Set Authentication → Password requirements to minimum 8 with no required characters, or use a password with a capital letter, a small letter, a number and a symbol.',
 MIGRATION_NOT_APPLIED:'Staff accounts need the database update first. Ask the person who runs the database.',
 ADMIN_ONLY:'Only the admin account can do this.',CANNOT_CHANGE_OWN_ACCOUNT:'You cannot switch off your own account.',
};
const message=(code:string)=>ERRORS[code]??friendlyError(code);
async function call(path:string,init?:RequestInit){
 const response=await fetch(path,{cache:'no-store',credentials:'same-origin',...init});
 const body=await readApiJson(response,{rejectHttpErrors:false}) as {success?:boolean;data?:unknown;error?:{code?:string}}|null;
 if(!response.ok||!body?.success)throw new Error(message(body?.error?.code??`HTTP_${response.status}`));
 return body.data;
}
const post=(path:string,body:unknown)=>call(path,{method:'POST',headers:{'Content-Type':'application/json','x-musa-ui':'1','Idempotency-Key':crypto.randomUUID()},body:JSON.stringify(body)});

/**
 * Admin only (Settings): staff logins. Staff admit Students, take payments and run batches and exams; they cannot open
 * payment history, payment verification, fee setup, cashflow, expenses, centre settings or the audit log. They can edit the website.
 */
export function StaffAccounts(){
 const [staff,setStaff]=useState<Staff[]|null>(null),[error,setError]=useState(''),[v,setV]=useState(0);
 const [name,setName]=useState(''),[email,setEmail]=useState(''),[password,setPassword]=useState(''),[busy,setBusy]=useState(''),[msg,setMsg]=useState('');
 useEffect(()=>{let live=true;call('/api/v1/teacher/staff').then(d=>{if(live){setStaff(((d as {staff?:Staff[]})?.staff)??[]);setError('');}}).catch(e=>{if(live)setError((e as Error).message);});return()=>{live=false;};},[v]);
 async function create(e:FormEvent){
  e.preventDefault();setBusy('create');setMsg('');
  try{await post('/api/v1/teacher/staff',{fullName:name.trim(),email:email.trim(),password});setMsg(`Staff account made for ${name.trim()}. They sign in at /portal with this email and password.`);setName('');setEmail('');setPassword('');setV(x=>x+1);}
  catch(err){setMsg((err as Error).message);}finally{setBusy('');}
 }
 async function setActive(s:Staff,active:boolean){
  setBusy(s.userId);setMsg('');
  try{await post(`/api/v1/teacher/staff/${s.userId}/status`,{active});setV(x=>x+1);}catch(err){setMsg((err as Error).message);}finally{setBusy('');}
 }
 return <section className="portal-panel staff-accounts" aria-labelledby="staff-h">
  <h3 id="staff-h">Staff accounts · স্টাফ</h3>
  <p className="studio-hint">Staff can admit Students, take payments, see dues and close the cash day, run batches, classes, exams and results, and edit the website. Only the admin sees payment history, payment verification, fee setup, cashflow, expenses, settings and the audit log.</p>
  {error?<p className="portal-alert" role="alert">{error}</p>:staff===null?<p className="studio-hint">Loading staff…</p>:staff.length===0?<p className="studio-hint">No staff accounts yet.</p>:
   <ul className="staff-list">{staff.map(s=><li key={s.userId}><span><b>{s.fullName}</b><small>{s.email} · {s.accountStatus==='active'?'Active':'Switched off'}</small></span>
    <button type="button" className="portal-secondary" disabled={busy===s.userId} onClick={()=>void setActive(s,s.accountStatus!=='active')}>{s.accountStatus==='active'?'Switch off':'Switch on'}</button></li>)}</ul>}
  <form className="staff-form" onSubmit={create}>
   <h4>Add a staff account</h4>
   <label>Full name<input value={name} onChange={e=>setName(e.target.value)} minLength={2} maxLength={160} required autoComplete="off"/></label>
   <label>Email<input type="email" value={email} onChange={e=>setEmail(e.target.value)} maxLength={254} required autoComplete="off"/></label>
   <label>Password (at least 8 characters, letters or numbers)<input type="password" value={password} onChange={e=>setPassword(e.target.value)} minLength={8} maxLength={72} required autoComplete="new-password"/></label>
   <button type="submit" className="portal-primary" disabled={busy==='create'}>{busy==='create'?'Creating…':'Create staff account'}</button>
  </form>
  {msg&&<p role="status" className="studio-hint">{msg}</p>}
 </section>;
}
