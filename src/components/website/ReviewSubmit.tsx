'use client';
import {useEffect,useRef,useState,type FormEvent} from 'react';
import {createPortal} from 'react-dom';
import Link from '@/components/common/ProgressLink';
import {readApiJson} from '@/client/api-response.mjs';
import './review-submit.css';

const MESSAGES:Record<string,string>={TOO_MANY_REVIEWS:'You have already sent reviews today. Please try again tomorrow.',REVIEWS_CLOSED:'Reviews are not being accepted right now.',
 REVIEW_QUEUE_FULL:'We have many reviews waiting. Please try again in a few days.',INVALID_REVIEW:'Please check the form: your name, a rating and at least 20 characters. Links are not allowed.'};
const EMPTY={role:'Student',rating:5,author:'',body:'',batch:'',achievement:'',website:''};

/** “See All Reviews” + “Submit a Review”, and the review popup. Reviews appear on the website after the office approves them. */
export function ReviewSubmit({compact=false,showAllLink=true}:{compact?:boolean;showAllLink?:boolean}){
 const dialog=useRef<HTMLDialogElement>(null),started=useRef(0);
 const [f,setF]=useState(EMPTY),[busy,setBusy]=useState(false),[error,setError]=useState(''),[toast,setToast]=useState(false);
 const set=<K extends keyof typeof EMPTY>(k:K,v:(typeof EMPTY)[K])=>setF(x=>({...x,[k]:v}));
 useEffect(()=>{if(!toast)return;const t=window.setTimeout(()=>setToast(false),6000);return()=>window.clearTimeout(t);},[toast]);
 function open(){started.current=Date.now();setError('');dialog.current?.showModal();}
 const valid=f.author.trim().length>=2&&f.rating>0&&f.body.trim().length>=20;
 async function submit(e:FormEvent){e.preventDefault();if(busy)return;if(!valid){setError(MESSAGES.INVALID_REVIEW);return;}setBusy(true);setError('');
  // Batch and achievement are shown together under the name, e.g. “SSC Batch 2027 | GPA 5.00”.
  const context=[f.batch.trim().slice(0,40),f.achievement.trim().slice(0,38)].filter(Boolean).join(' | ');
  try{const r=await fetch('/api/v1/public/reviews',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json','x-musa-ui':'1'},
    body:JSON.stringify({author:f.author,relationship:f.role,studentContext:context,rating:f.rating,title:'',body:f.body,contact:'',website:f.website,startedAt:started.current})});
   const j=await readApiJson(r,{rejectHttpErrors:false}) as {success?:boolean;error?:{code?:string}}|null;
   if(!r.ok||!j?.success){setError(MESSAGES[j?.error?.code??'']??'Your review could not be sent. Please try again.');return;}
   setF(EMPTY);dialog.current?.close();setToast(true);
  }catch{setError('No connection. Please try again.');}finally{setBusy(false);}}
 return <>
  <div className={'rs-cta'+(compact?' is-compact':'')}>
   {showAllLink&&<Link className="rs-all" href="/site/reviews">See All Reviews</Link>}
   <button type="button" className="rs-open" onClick={open}>Submit a Review</button>
  </div>
  {toast&&createPortal(<div className="rs-toast" role="status"><span aria-hidden="true">✓</span>Thank you! Your review has been submitted for approval.</div>,document.body)}
  <dialog ref={dialog} className="rs-dialog" aria-labelledby="rs-title" onClose={()=>setError('')}>
   <form onSubmit={e=>void submit(e)} noValidate>
    <button type="button" className="rs-close" aria-label="Close" onClick={()=>dialog.current?.close()}>✕</button>
    <header className="rs-head"><h3 id="rs-title">Submit Your Review</h3><p>Your feedback motivates us to deliver the best educational support.</p></header>
    <div className="rs-row">
     <div className="rs-field" role="radiogroup" aria-label="Role"><span>ROLE</span><div className="rs-seg">{['Student','Parent'].map(r=><button key={r} type="button" role="radio" aria-checked={f.role===r} className={f.role===r?'is-on':''} onClick={()=>set('role',r)}>{r}</button>)}</div></div>
     <div className="rs-field" role="radiogroup" aria-label="Rating"><span>RATING</span><div className="rs-stars">{[1,2,3,4,5].map(n=><button key={n} type="button" role="radio" aria-checked={f.rating===n} aria-label={`${n} star${n>1?'s':''}`} className={n<=f.rating?'is-on':''} onClick={()=>set('rating',n)}>★</button>)}</div></div>
    </div>
    <label className="rs-field"><span>FULL NAME</span><input value={f.author} maxLength={80} autoComplete="name" placeholder="e.g. Adib Hasan" required onChange={e=>set('author',e.target.value)}/></label>
    <label className="rs-field"><span>REVIEW MESSAGE</span><textarea value={f.body} maxLength={800} rows={4} placeholder="Write your honest review here..." required onChange={e=>set('body',e.target.value)}/><small>{f.body.trim().length<20?`At least 20 characters (${f.body.trim().length}/20)`:`${f.body.length}/800`}</small></label>
    <div className="rs-row">
     <label className="rs-field"><span>BATCH</span><input value={f.batch} maxLength={40} placeholder="e.g. SSC Batch 2027" onChange={e=>set('batch',e.target.value)}/></label>
     <label className="rs-field"><span>ACHIEVEMENT (OPTIONAL)</span><input value={f.achievement} maxLength={38} placeholder="e.g. SSC GPA 5.00 / board A+" onChange={e=>set('achievement',e.target.value)}/></label>
    </div>
    <label className="rs-hp" aria-hidden="true">Website<input tabIndex={-1} autoComplete="off" value={f.website} onChange={e=>set('website',e.target.value)}/></label>
    {error&&<p className="rs-error" role="alert">{error}</p>}
    <button className="rs-primary" disabled={busy}>{busy?'Submitting…':'Submit Review'}</button>
   </form>
  </dialog>
 </>;
}
