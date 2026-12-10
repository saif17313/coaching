'use client';
import {useRef,useState,type FormEvent} from 'react';
import {readApiJson} from '@/client/api-response.mjs';
import './review-submit.css';

const RELATIONS=['Student','Father','Mother','Guardian'] as const;
const MESSAGES:Record<string,string>={TOO_MANY_REVIEWS:'You have already sent reviews today. Please try again tomorrow.',REVIEWS_CLOSED:'Reviews are not being accepted right now.',
 REVIEW_QUEUE_FULL:'We have many reviews waiting. Please try again in a few days.',INVALID_REVIEW:'Please check the form: name, who you are, a rating and at least 20 characters. Links are not allowed.'};

/** “Write a review” button and dialog. The review is saved for approval; it appears on the website only after the office approves it. */
export function ReviewSubmit({compact=false}:{compact?:boolean}){
 const dialog=useRef<HTMLDialogElement>(null),started=useRef(0);
 const [f,setF]=useState({author:'',relationship:'',studentContext:'',rating:0,title:'',body:'',contact:'',website:''});
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[done,setDone]=useState(false);
 const set=<K extends keyof typeof f>(k:K,v:(typeof f)[K])=>setF(x=>({...x,[k]:v}));
 function open(){started.current=Date.now();setError('');setDone(false);dialog.current?.showModal();}
 const valid=f.author.trim().length>=2&&!!f.relationship&&f.rating>0&&f.body.trim().length>=20;
 async function submit(e:FormEvent){e.preventDefault();if(!valid||busy)return;setBusy(true);setError('');
  try{const r=await fetch('/api/v1/public/reviews',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json','x-musa-ui':'1'},
    body:JSON.stringify({...f,startedAt:started.current})});
   const j=await readApiJson(r,{rejectHttpErrors:false}) as {success?:boolean;error?:{code?:string}}|null;
   if(!r.ok||!j?.success){setError(MESSAGES[j?.error?.code??'']??'Your review could not be sent. Please try again.');return;}
   setDone(true);setF({author:'',relationship:'',studentContext:'',rating:0,title:'',body:'',contact:'',website:''});
  }catch{setError('No connection. Please try again.');}finally{setBusy(false);}}
 return <>
  <div className={'rs-cta'+(compact?' is-compact':'')}><button type="button" className="rs-open" onClick={open}><span aria-hidden="true">★</span> Write a review</button>
   {!compact&&<p>Studied with us? Share your experience. Reviews appear after a quick check by the office.</p>}</div>
  <dialog ref={dialog} className="rs-dialog" aria-labelledby="rs-title" onClose={()=>setError('')}>
   {done?<div className="rs-done" role="status"><span className="rs-done-mark" aria-hidden="true">✓</span><h3 id="rs-title">Thank you!</h3>
     <p>Your review was sent. It will appear on the website after the office approves it.</p><button type="button" className="rs-primary" onClick={()=>dialog.current?.close()}>Close</button></div>
   :<form onSubmit={e=>void submit(e)} noValidate>
    <header className="rs-head"><div><span className="rs-kicker">YOUR REVIEW</span><h3 id="rs-title">Share your experience</h3></div>
     <button type="button" className="rs-close" aria-label="Close" onClick={()=>dialog.current?.close()}>✕</button></header>
    <label className="rs-field"><span>Your name *</span><input value={f.author} maxLength={80} autoComplete="name" required onChange={e=>set('author',e.target.value)}/></label>
    <div className="rs-field" role="radiogroup" aria-label="You are"><span>You are *</span><div className="rs-chips">{RELATIONS.map(r=><button key={r} type="button" role="radio" aria-checked={f.relationship===r} className={f.relationship===r?'is-on':''} onClick={()=>set('relationship',r)}>{r==='Student'?'A Student':`${r==='Guardian'?'A':'The'} ${r.toLowerCase()}`}</button>)}</div></div>
    <label className="rs-field"><span>Class / batch (optional)</span><input value={f.studentContext} maxLength={80} placeholder="e.g. HSC 2026, Batch A" onChange={e=>set('studentContext',e.target.value)}/></label>
    <div className="rs-field" role="radiogroup" aria-label="Rating"><span>Rating *</span><div className="rs-stars">{[1,2,3,4,5].map(n=><button key={n} type="button" role="radio" aria-checked={f.rating===n} aria-label={`${n} star${n>1?'s':''}`} className={n<=f.rating?'is-on':''} onClick={()=>set('rating',n)}>★</button>)}</div></div>
    <label className="rs-field"><span>Headline (optional)</span><input value={f.title} maxLength={100} placeholder="e.g. Math finally makes sense" onChange={e=>set('title',e.target.value)}/></label>
    <label className="rs-field"><span>Your review *</span><textarea value={f.body} maxLength={800} rows={5} required onChange={e=>set('body',e.target.value)}/><small>{f.body.trim().length<20?`At least 20 characters (${f.body.trim().length}/20)`:`${f.body.length}/800`}</small></label>
    <label className="rs-field"><span>Phone (optional, never shown)</span><input value={f.contact} maxLength={30} inputMode="tel" autoComplete="tel" placeholder="01XXXXXXXXX" onChange={e=>set('contact',e.target.value)}/><small>Only the office sees it, in case they need to confirm your review.</small></label>
    <label className="rs-hp" aria-hidden="true">Website<input tabIndex={-1} autoComplete="off" value={f.website} onChange={e=>set('website',e.target.value)}/></label>
    {error&&<p className="rs-error" role="alert">{error}</p>}
    <div className="rs-actions"><button type="button" className="rs-secondary" onClick={()=>dialog.current?.close()}>Cancel</button><button className="rs-primary" disabled={!valid||busy}>{busy?'Sending…':'Send review'}</button></div>
    <p className="rs-note">By sending, you agree that your name, class and review may be shown on this website.</p>
   </form>}
  </dialog>
 </>;
}
