'use client';
import {useEffect,useRef,useState,type FormEvent} from 'react';
import {readApiJson} from '@/client/api-response.mjs';

type Batch={id:string;name:string;level:string;subject:string};
const CLASSES=['Class 6','Class 7','Class 8','Class 9','Class 10'];
const RELATIONS:[string,string][]=[['Father','Father · বাবা'],['Mother','Mother · মা'],['Brother','Brother · ভাই'],['Sister','Sister · বোন'],['Other','Other · অন্য']];
const MESSAGES:Record<string,string>={TOO_MANY_APPLICATIONS:'Too many applications were sent from this connection today. Please call the office.',
 APPLICATIONS_CLOSED:'The centre is not taking applications on the website right now. Please call the office.',APPLICATION_QUEUE_FULL:'Many applications are waiting. Please call the office.',
 BATCH_NOT_ACCEPTING:'That batch is not taking new Students now. Please choose another batch.',ALREADY_APPLIED:'This Student has already applied for this batch. The office will call you.',
 INVALID_APPLICATION:'Please check the form: names, class, batch and an 11-digit guardian mobile number. Links are not allowed.'};
const EMPTY={studentName:'',gender:'',className:'',schoolName:'',studentPhone:'',guardianName:'',relationship:'Father',guardianMobile:'',batchId:'',note:'',website:''};
const mobileOk=(v:string)=>/^(?:\+?88)?01[3-9]\d{8}$/.test(v.replace(/[\s-]/g,''));

/** The guardian's application. It waits in the office's list; the office calls back and admits the Student there. */
export function AdmissionApplyForm({batches,initialBatch='',unavailable=false}:{batches:Batch[];initialBatch?:string;unavailable?:boolean}){
 const started=useRef(0);
 useEffect(()=>{started.current=Date.now();},[]);
 const first=batches.find(b=>b.id===initialBatch)?.level??'';
 const [f,setF]=useState({...EMPTY,batchId:initialBatch,className:CLASSES.includes(first)?first:''});
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[done,setDone]=useState(false);
 const set=(k:keyof typeof EMPTY,v:string)=>setF(x=>({...x,[k]:v}));
 const shown=batches.filter(b=>!f.className||!b.level||b.level===f.className||b.id===f.batchId);
 const missing=[f.studentName.trim().length<2&&'Student name',!f.gender&&'Gender',!f.className&&'Class',!f.batchId&&'Batch',f.guardianName.trim().length<2&&'Guardian name',
  !mobileOk(f.guardianMobile)&&'Guardian mobile (11 digits)',f.studentPhone&&!mobileOk(f.studentPhone)&&'Student mobile (11 digits)'].filter(Boolean) as string[];
 async function submit(e:FormEvent){e.preventDefault();if(busy)return;if(missing.length){setError('Please fill: '+missing.join(', ')+'.');return;}setBusy(true);setError('');
  try{const r=await fetch('/api/v1/public/admission-apply',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json','x-musa-ui':'1'},
    body:JSON.stringify({studentName:f.studentName,gender:f.gender,className:f.className,schoolName:f.schoolName,studentPhone:f.studentPhone,guardianName:f.guardianName,
     relationship:f.relationship,guardianMobile:f.guardianMobile,batchId:f.batchId,note:f.note,website:f.website,startedAt:started.current})});
   const j=await readApiJson(r,{rejectHttpErrors:false}) as {success?:boolean;error?:{code?:string}}|null;
   if(!r.ok||!j?.success){setError(MESSAGES[j?.error?.code??'']??'The application could not be sent. Please try again or call the office.');return;}
   setDone(true);
  }catch{setError('No connection. Please try again.');}finally{setBusy(false);}}
 if(done)return <div className="aa-done" role="status"><span aria-hidden="true">✓</span><h2>Application sent</h2><p>Thank you. The office will call {f.guardianMobile.replace(/[\s-]/g,'')} to confirm the admission. আবেদন জমা হয়েছে, অফিস থেকে ফোন করা হবে।</p></div>;
 if(unavailable)return <p className="aa-error" role="alert">The form cannot load right now. Please try again later or call the office.</p>;
 if(!batches.length)return <p className="aa-note">No batch is taking new Students on the website right now. Please call the office.</p>;
 return <form className="aa-form" onSubmit={e=>void submit(e)} noValidate>
  <fieldset><legend>Student · শিক্ষার্থী</legend>
   <label className="aa-field"><span>Student name</span><input value={f.studentName} maxLength={120} autoComplete="off" required onChange={e=>set('studentName',e.target.value)}/></label>
   <div className="aa-field"><span id="aa-gender">Gender</span><div className="aa-chips" role="radiogroup" aria-labelledby="aa-gender">{[['male','Male'],['female','Female'],['other','Other']].map(([v,l])=><button key={v} type="button" role="radio" aria-checked={f.gender===v} className={f.gender===v?'is-on':''} onClick={()=>set('gender',v)}>{l}</button>)}</div></div>
   <div className="aa-field"><span id="aa-class">Class</span><div className="aa-chips" role="radiogroup" aria-labelledby="aa-class">{CLASSES.map(c=><button key={c} type="button" role="radio" aria-checked={f.className===c} className={f.className===c?'is-on':''} onClick={()=>setF(x=>({...x,className:c,batchId:batches.find(b=>b.id===x.batchId)?.level&&batches.find(b=>b.id===x.batchId)!.level!==c?'':x.batchId}))}>{c}</button>)}</div></div>
   <label className="aa-field"><span>Batch</span><select value={f.batchId} required onChange={e=>set('batchId',e.target.value)}><option value="">Choose a batch</option>{shown.map(b=><option key={b.id} value={b.id}>{[b.name,b.subject].filter(Boolean).join(' · ')}</option>)}</select></label>
   <label className="aa-field"><span>School (optional)</span><input value={f.schoolName} maxLength={160} onChange={e=>set('schoolName',e.target.value)}/></label>
   <label className="aa-field"><span>Student mobile (optional)</span><input value={f.studentPhone} inputMode="tel" maxLength={20} placeholder="01XXXXXXXXX" onChange={e=>set('studentPhone',e.target.value)}/></label>
  </fieldset>
  <fieldset><legend>Guardian · অভিভাবক</legend>
   <label className="aa-field"><span>Guardian name</span><input value={f.guardianName} maxLength={120} autoComplete="name" required onChange={e=>set('guardianName',e.target.value)}/></label>
   <label className="aa-field"><span>Relationship</span><select value={f.relationship} onChange={e=>set('relationship',e.target.value)}>{RELATIONS.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>
   <label className="aa-field"><span>Guardian mobile</span><input value={f.guardianMobile} inputMode="tel" maxLength={20} autoComplete="tel" placeholder="01XXXXXXXXX" required onChange={e=>set('guardianMobile',e.target.value)}/></label>
   <label className="aa-field"><span>Anything we should know (optional)</span><textarea value={f.note} maxLength={500} rows={3} onChange={e=>set('note',e.target.value)}/></label>
  </fieldset>
  <label className="aa-hp" aria-hidden="true">Website<input tabIndex={-1} autoComplete="off" value={f.website} onChange={e=>set('website',e.target.value)}/></label>
  {error&&<p className="aa-error" role="alert">{error}</p>}
  <button className="aa-primary" disabled={busy}>{busy?'Sending…':'Send application'}</button>
  <p className="aa-note">The office keeps these details only for the admission. Admission is final only after the office confirms it.</p>
 </form>;
}
