'use client';
import {useEffect,useRef,useState,type ReactNode} from 'react';
import {createPortal} from 'react-dom';
import {scheduleText} from '@/client/management-api';
import {classLabel,examsForClass,type FormData} from './student-form-model';
import './admission-print.css';

/** Owner's printed admission form (2026-12-10 design): teal header/footer waves, class chips, icon rows, photo box. */
export const FORM_ADDRESS='48/2, Ahsan Ahmed Road, Khulna.';
const CLASSES=['Class 7','Class 8','Class 9','Class 10','Class 11','Class 12'];
const I:Record<string,ReactNode>={
 user:<><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-6 8-6s8 2 8 6"/></>,
 users:<><circle cx="9" cy="8" r="3.5"/><path d="M2 20c0-3.5 3-5.5 7-5.5s7 2 7 5.5"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14.8c2.4.6 4 2.3 4 5.2"/></>,
 pin:<><path d="M12 22s7-6.2 7-12a7 7 0 0 0-14 0c0 5.8 7 12 7 12Z"/><circle cx="12" cy="10" r="2.5"/></>,
 phone:<><rect x="6" y="2" width="12" height="20" rx="2.5"/><path d="M11 18h2"/></>,
 bag:<><rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M3 12h18"/></>,
 school:<><path d="M3 21h18M5 21V10l7-5 7 5v11M9 21v-5h6v5M12 8v2M8 13h1M15 13h1"/></>,
 cap:<><path d="m2 9 10-5 10 5-10 5-10-5Z"/><path d="M6 11v5c0 1.5 3 3 6 3s6-1.5 6-3v-5"/></>,
 doc:<><path d="M6 2h9l4 4v16H6z"/><path d="M9 10h7M9 14h7M9 18h4"/></>,
 grid:<><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></>,
 layers:<><path d="m12 3 9 5-9 5-9-5 9-5Z"/><path d="m3 13 9 5 9-5"/></>,
 mail:<><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/></>,
 clip:<><rect x="5" y="4" width="14" height="18" rx="2"/><path d="M9 4V2h6v2M9 11h6M9 15h4"/></>,
 cam:<><path d="M4 8h3l2-3h6l2 3h3v12H4z"/><circle cx="12" cy="13.5" r="3.5"/></>,
};
const Icon=({n}:{n:string})=><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{I[n]}</svg>;
const Box=({v,tall}:{v?:string|number|null;tall?:boolean})=><div className={'af-box'+(tall?' is-tall':'')}>{v===null||v===undefined?'':String(v)}</div>;
const Row=({icon,label,children}:{icon:string;label:string;children:ReactNode})=><div className="af-row"><span className="af-label"><Icon n={icon}/>{label}</span><div className="af-val">{children}</div></div>;
const Check=({on,label}:{on:boolean;label:string})=><span className={'af-check'+(on?' is-on':'')}><i aria-hidden="true">{on?'✓':''}</i>{label}</span>;
/** BM monogram with cap and open book, drawn for a dark background. */
function Mark(){return <svg className="af-mark" viewBox="0 0 120 92" aria-hidden="true">
 <path d="m60 4 30 12-30 12-30-12z" fill="#fff"/><path d="M42 21v8c0 4 8 7 18 7s18-3 18-7v-8l-18 7z" fill="#fff" opacity=".9"/><path d="M88 17v14" stroke="#e9c46a" strokeWidth="2.2"/><circle cx="88" cy="33" r="2.6" fill="#e9c46a"/>
 <text x="60" y="76" textAnchor="middle" fontFamily="Arial Black,Arial,sans-serif" fontWeight={900} fontSize="44" fill="#fff" letterSpacing="-2">BM</text>
 <path d="M14 82c16-6 30-6 46 2 16-8 30-8 46-2" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round"/></svg>;}

export function AdmissionPrintSheet({data,photo,onClose}:{data:FormData;photo:string|null;onClose:()=>void}){
 const [ready,setReady]=useState(false),[scale,setScale]=useState(1);const box=useRef<HTMLDivElement>(null);
 // Phones: shrink the A4 sheet to the screen width (layout box shrinks too, so nothing overflows sideways).
 useEffect(()=>{const fit=()=>setScale(Math.min(1,(window.innerWidth-16)/794));fit();window.addEventListener('resize',fit);return()=>window.removeEventListener('resize',fit);},[]);
 useEffect(()=>{queueMicrotask(()=>setReady(true));const back=document.activeElement instanceof HTMLElement?document.activeElement:null;const key=(e:KeyboardEvent)=>{if(e.key==='Escape')onClose();};
  document.addEventListener('keydown',key);document.body.classList.add('adm-printing');requestAnimationFrame(()=>box.current?.focus());
  return()=>{document.removeEventListener('keydown',key);document.body.classList.remove('adm-printing');back?.focus?.();};},[onClose]);
 if(!ready)return null;
 const f=data.form,cls=f.className,exams=examsForClass(cls),batch=data.office.batches[0];
 const mobiles=[f.guardianMobile,...(f.guardianMobilesExtra??[])].filter(Boolean).join(', ');
 return createPortal(<div className="adm-print-root" role="dialog" aria-modal="true" aria-label="Admission form preview" ref={box} tabIndex={-1}>
  <div className="adm-print-bar"><strong>Admission form</strong><span>A4 · In the print window choose “Save as PDF” to download</span><button type="button" className="portal-primary" onClick={()=>window.print()}>⬇ Download PDF / Print</button><button type="button" className="portal-secondary" onClick={onClose}>Close</button></div>
  <div className="adm-print-scroll"><div className="af-fit" style={scale<1?{width:794*scale,height:1123*scale}:undefined}><article className="af-sheet" style={scale<1?{transform:`scale(${scale})`}:undefined}>
   <header className="af-head">
    <svg className="af-wave af-wave-top" viewBox="0 0 800 140" preserveAspectRatio="none" aria-hidden="true"><path d="M0 0h800v92c-120 30-210-34-360-6S140 120 0 70z" fill="url(#afg)"/><path d="M0 86c160 50 260-26 420-8s250 40 380-8" fill="none" stroke="#ffffff55" strokeWidth="2"/><defs><linearGradient id="afg" x1="0" x2="1"><stop offset="0" stopColor="#0b4f4a"/><stop offset="1" stopColor="#167a70"/></linearGradient></defs></svg>
    <div className="af-brand"><Mark/><div><b>BASIC MATH</b><small>LEARNING CENTRE</small></div></div>
    <p className="af-motto">Stay Positive, Work Hard,<br/>Make It Happen</p>
   </header>
   <div className="af-titlebar">
    <div className="af-chips">{CLASSES.map(c=><span key={c} className={c===classLabel(cls)?'is-on':''}>{c}</span>)}{cls&&!CLASSES.includes(classLabel(cls))&&<span className="is-on">{cls}</span>}</div>
    <h1>ADMISSION FORM</h1>
   </div>
   <div className="af-top">
    <div className="af-rows">
     <Row icon="user" label="Full Name"><Box v={f.fullName}/></Row>
     <Row icon="users" label="Guardian's Name"><div className="af-split"><Box v={f.guardianName}/><span className="af-mini">Relation</span><Box v={f.relationship}/></div></Row>
     <Row icon="pin" label="Present Address"><Box v={f.presentAddress} tall/></Row>
     <Row icon="phone" label="Mobile (Guardian)"><Box v={mobiles}/></Row>
     <Row icon="phone" label="Mobile (Student)"><div className="af-split"><Box v={f.phone}/><span className="af-mini">Email</span><Box v={f.email}/></div></Row>
    </div>
    <div className="af-photo">{/* eslint-disable-next-line @next/next/no-img-element -- private, authenticated photo route printed as-is */}
     {photo?<img src={photo} alt="Student photograph"/>:<><Icon n="cam"/><span>Attach<br/>Photo</span><small>(Passport Size)</small></>}</div>
   </div>
   <div className="af-rows">
    <Row icon="bag" label="Occupation"><div className="af-inline"><Check on={false} label="Self"/><Check on={Boolean(f.guardianOccupation)} label="Guardian"/><Box v={f.guardianOccupation}/></div></Row>
    <Row icon="school" label="School / College"><Box v={f.schoolName}/></Row>
    <Row icon="cap" label="Class"><div className="af-inline af-classes">{CLASSES.map(c=><Check key={c} on={c===classLabel(cls)} label={c}/>)}{cls&&!CLASSES.includes(classLabel(cls))&&<Check on label={cls}/>}</div></Row>
    <div className="af-row af-three"><span className="af-label"><Icon n="doc"/>Roll No (School)</span><Box v={f.schoolRoll}/><span className="af-label af-sub"><Icon n="grid"/>Shift</span><Box v={f.shift}/><span className="af-label af-sub"><Icon n="layers"/>Section</span><Box v={f.section}/></div>
   </div>
   <section className="af-exams"><h2><span className="af-bars" aria-hidden="true"><i/><i/><i/></span>Previous Examination Information</h2>
    {exams.length?<table><thead><tr><th>Exam Name</th><th>Name of Institution</th><th>Board</th><th>Passing Year</th><th>G.P.A</th></tr></thead>
     <tbody>{exams.map(x=>{const e=data.exams.find(r=>r.exam===x);return <tr key={x}><th>{x}</th><td><Box v={e?.institution}/></td><td><Box v={e?.board}/></td><td><Box v={e?.passingYear}/></td><td><Box v={e?.gpa}/></td></tr>;})}</tbody></table>
     :<p className="af-none">{cls?'Not required for this class.':'Select the class to show the required examinations.'}</p>}
   </section>
   <footer className="af-sign">
    <div className="af-sigline"><span/>Guardian&apos;s Signature</div>
    <div className="af-office"><div><span className="af-label"><Icon n="clip"/>Reg No :</span><Box v={data.studentNumber}/></div><div><span className="af-label"><Icon n="layers"/>Class :</span><Box v={classLabel(cls)}/></div>{batch&&<div><span className="af-label"><Icon n="users"/>Batch :</span><Box v={batch.name+(batch.classStartMinute!==null?' · '+scheduleText(batch.scheduleDays??[],batch.classStartMinute,batch.classEndMinute):'')}/></div>}</div>
    <div className="af-sigline"><span/>Receiver&apos;s Signature &amp; Date</div>
   </footer>
   <div className="af-foot">
    <svg className="af-wave af-wave-bottom" viewBox="0 0 800 120" preserveAspectRatio="none" aria-hidden="true"><path d="M0 40c150-40 280 26 420 10S650-10 800 30v90H0z" fill="url(#afg2)"/><defs><linearGradient id="afg2" x1="0" x2="1"><stop offset="0" stopColor="#0b4f4a"/><stop offset="1" stopColor="#167a70"/></linearGradient></defs></svg>
    <p><Icon n="pin"/>{FORM_ADDRESS}</p><i aria-hidden="true"/><span>Admission cannot be cancelled</span>
   </div>
  </article></div></div>
 </div>,document.body);
}
