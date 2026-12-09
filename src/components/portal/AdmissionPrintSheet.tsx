'use client';
import {useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {scheduleText,taka} from '@/client/management-api';
import {BrandSymbol} from '../common/BrandSymbol';
import {CLASS_LABEL,examsForClass,type FormData} from './student-form-model';
import './admission-print.css';

/**
 * Printable admission form (staff only). A4 sheet with the recorded details, a photo box and two signature boxes
 * (guardian, receiver) that exist only on paper. "Print / Save as PDF" uses the browser's print dialog.
 */
export function AdmissionPrintSheet({data,photo,onClose}:{data:FormData;photo:string|null;onClose:()=>void}){
 const [ready,setReady]=useState(false);const box=useRef<HTMLDivElement>(null);
 useEffect(()=>{queueMicrotask(()=>setReady(true));const back=document.activeElement instanceof HTMLElement?document.activeElement:null;const key=(e:KeyboardEvent)=>{if(e.key==='Escape')onClose();};
  document.addEventListener('keydown',key);document.body.classList.add('adm-printing');requestAnimationFrame(()=>box.current?.focus());
  return()=>{document.removeEventListener('keydown',key);document.body.classList.remove('adm-printing');back?.focus?.();};},[onClose]);
 if(!ready)return null;
 const f=data.form,today=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Dhaka',day:'2-digit',month:'short',year:'numeric'}).format(new Date());
 const exams=examsForClass(f.className);
 const row=(label:string,value:string|number|null|undefined,bn?:string)=><div className="adm-row"><span>{label}{bn&&<small>{bn}</small>}</span><b>{value===null||value===undefined||value===''?'':String(value)}</b></div>;
 return createPortal(<div className="adm-print-root" role="dialog" aria-modal="true" aria-label="Admission form preview" ref={box} tabIndex={-1}>
  <div className="adm-print-bar"><strong>Admission form preview</strong><span>A4 · prints exactly as shown</span><button type="button" className="portal-primary" onClick={()=>window.print()}>🖨 Print / Save as PDF</button><button type="button" className="portal-secondary" onClick={onClose}>Close</button></div>
  <div className="adm-print-scroll"><article className="adm-sheet">
   <header className="adm-head">
    <div className="adm-brand"><BrandSymbol size={58}/><div><h1>Basic Math</h1><p>Mathematics Coaching · গণিত কোচিং</p></div></div>
    <div className="adm-title"><h2>ADMISSION FORM</h2><p>ভর্তি ফরম</p><dl><div><dt>Reg No / Student ID</dt><dd>{data.studentNumber}</dd></div><div><dt>Date</dt><dd>{today}</dd></div></dl></div>
    {/* eslint-disable-next-line @next/next/no-img-element -- private, authenticated photo route; printed as-is */}
    <div className="adm-photo">{photo?<img src={photo} alt="Student photograph"/>:<span>Paste photo<br/>ছবি</span>}</div>
   </header>
   <section><h3>Student information <small>শিক্ষার্থীর তথ্য</small></h3>
    {row("Student's name",f.fullName,'নাম')}
    <div className="adm-grid2">{row('Mobile',f.phone,'মোবাইল')}{row('Email',f.email,'ইমেইল')}</div>
    {row('Present address',f.presentAddress,'বর্তমান ঠিকানা')}
   </section>
   <section><h3>Guardian <small>অভিভাবক</small></h3>
    <div className="adm-grid2">{row("Guardian's name",f.guardianName,'নাম')}{row('Relationship',f.relationship,'সম্পর্ক')}</div>
    <div className="adm-grid2">{row('Occupation',f.guardianOccupation,'পেশা')}{row('Mobile (primary)',f.guardianMobile,'মোবাইল')}</div>
    {(f.guardianMobilesExtra??[]).length>0&&row('Other numbers',(f.guardianMobilesExtra??[]).join(', '),'অন্যান্য নম্বর')}
   </section>
   <section><h3>School / College <small>শিক্ষাপ্রতিষ্ঠান</small></h3>
    {row('Institution',f.schoolName,'প্রতিষ্ঠানের নাম')}
    <div className="adm-grid4">{row('Class',CLASS_LABEL[f.className]??f.className,'শ্রেণি')}{row('Roll',f.schoolRoll,'রোল')}{row('Shift',f.shift,'শিফট')}{row('Section',f.section,'শাখা')}</div>
   </section>
   {exams.length>0&&<section><h3>Previous results <small>পূর্ববর্তী ফলাফল</small></h3>
    <table className="adm-table"><thead><tr><th>Exam</th><th>Name of the institution</th><th>Board</th><th>Passing year</th><th>GPA</th></tr></thead>
     <tbody>{exams.map(x=>{const e=data.exams.find(r=>r.exam===x);return <tr key={x}><td>{x}</td><td>{e?.institution}</td><td>{e?.board}</td><td>{e?.passingYear??''}</td><td>{e?.gpa??''}</td></tr>;})}</tbody></table></section>}
   <section><h3>Batch <small>ব্যাচ</small></h3>
    {data.office.batches.length?data.office.batches.map(b=><div className="adm-grid2" key={b.name}>{row('Batch',b.name+(b.status==='pending'?' (waiting)':''),'ব্যাচ')}{row('Schedule & fee',[scheduleText(b.scheduleDays??[],b.classStartMinute,b.classEndMinute),b.monthlyFeeMinor?taka(b.monthlyFeeMinor)+'/month':''].filter(Boolean).join(' · '),'সময় ও ফি')}</div>):row('Batch','','ব্যাচ')}
   </section>
   <p className="adm-declare">I confirm that the information above is correct and agree to follow the rules of the coaching. · উপরের তথ্য সঠিক এবং কোচিংয়ের নিয়ম মেনে চলতে সম্মত।</p>
   <footer className="adm-signs">
    <div><span/><b>Guardian&apos;s signature</b><small>অভিভাবকের স্বাক্ষর · Date ………………</small></div>
    <div><span/><b>Receiver&apos;s signature</b><small>গ্রহণকারীর স্বাক্ষর · Date ………………</small></div>
   </footer>
   <p className="adm-foot">Basic Math · Student portal login: Student ID · This form is generated from the office record.</p>
  </article></div>
 </div>,document.body);
}
