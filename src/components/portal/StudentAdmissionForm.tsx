'use client';
import {GUARDIAN_MOBILE_LABEL,STUDENT_MOBILE_LABEL,EXTRA_MOBILE_LABEL,WHATSAPP_HINT} from './contactLabels';
import {useEffect,useMemo,useRef,useState,type CSSProperties} from 'react';
import {friendlyError,managementCommand,managementRead,scheduleText,taka} from '@/client/management-api';
import {ProfileAvatar} from './ProfileAvatar';
import {AdmissionPrintSheet} from './AdmissionPrintSheet';
import {BUILTIN_CLASSES} from '@/client/batch-classes.mjs';
import {classLabel,examsForClass,type Exam,type FormData,type FormFields} from './student-form-model';
import './student-form.css';

type Form=FormFields;
const KEYS:(keyof Form)[]=['fullName','guardianName','guardianOccupation','relationship','presentAddress','guardianMobile','phone','schoolName','className','schoolRoll','shift','section','email'];
const SHIFTS=['Morning','Day'],RELATIONS=['Father','Mother','Brother','Sister','Uncle','Other'];
const BOARDS=['Dhaka','Rajshahi','Cumilla','Jashore','Chattogram','Barishal','Sylhet','Dinajpur','Mymensingh','Madrasah','Technical'];
const MOBILE=/^\+?[0-9][0-9 -]{5,19}$/;
const thisYear=()=>new Date().getFullYear();
const ERR:Record<string,string>={STAFF_ONLY_FIELD:'Only the office can change admission details. You can add your email.',INVALID_EMAIL:'Check the email address.',INVALID_EXAM:'Check the exam rows: GPA 0–5 (e.g. 4.50) and a valid passing year.',
 INVALID_MOBILE:'Check the extra guardian numbers (digits only, up to 3).',REVISION_CONFLICT:'This form was changed somewhere else. Reload and try again.'};
const filled=(e:Exam)=>Boolean(e.institution.trim()||e.board||e.passingYear!==null||e.gpa);

/**
 * Admission details. Staff (studentId given) enter and edit everything and can print the paper form with signature
 * boxes. A Student sees the same information read-only and may only add an optional email.
 */
export function StudentAdmissionForm({studentId}:{studentId?:string}){
 const staff=!!studentId;
 const [data,setData]=useState<FormData|null>(null),[form,setForm]=useState<Form|null>(null),[exams,setExams]=useState<Exam[]>([]),[extra,setExtra]=useState<string[]>([]),[error,setError]=useState(''),[saving,setSaving]=useState(false),[saved,setSaved]=useState(false),[version,setVersion]=useState(0),[printing,setPrinting]=useState(false);
 const op=useRef<{key:string;id:string}|null>(null);
 useEffect(()=>{let live=true;(staff?managementRead<FormData>('student-form',{studentId}):(async()=>{const r=await fetch('/api/v1/student/admission-form',{cache:'no-store',credentials:'same-origin'});const j=await r.json().catch(()=>null) as {success?:boolean;data?:FormData;error?:{code?:string}}|null;if(!r.ok||!j?.success||!j.data)throw new Error(j?.error?.code??'SERVICE_UNAVAILABLE');return j.data;})()).then(d=>{if(!live)return;setData(d);
   setForm(Object.fromEntries(KEYS.map(k=>[k,d.form[k]??'']))as Form);setExams(d.exams);setExtra(d.form.guardianMobilesExtra??[]);setError('');}).catch(e=>{if(live)setError(friendlyError((e as Error).message));});return()=>{live=false;};},[staff,studentId,version]);
 const relevant=examsForClass(form?.className??'');
 const [otherClass,setOtherClass]=useState(false);
 const typedClass=otherClass||(!!form?.className&&!(BUILTIN_CLASSES as readonly string[]).includes(classLabel(form.className)));
 const effectiveExams=useMemo(()=>exams.filter(e=>relevant.includes(e.exam)&&filled(e)),[exams,relevant]);
 const changes=useMemo(()=>{if(!data||!form)return {};const c:Record<string,unknown>={};
  for(const k of KEYS)if((form[k]??'')!==(data.form[k]??''))c[k]=form[k];
  if(!staff)return Object.fromEntries(Object.entries(c).filter(([k])=>k==='email'));
  const cleanExtra=extra.map(m=>m.trim()).filter(Boolean);if(JSON.stringify(cleanExtra)!==JSON.stringify(data.form.guardianMobilesExtra??[]))c.guardianMobilesExtra=cleanExtra;
  const norm=(l:Exam[])=>JSON.stringify(l.map(e=>({exam:e.exam,institution:e.institution,board:e.board,passingYear:e.passingYear,gpa:e.gpa||null})));
  if(norm(effectiveExams)!==norm(data.exams))c.exams=JSON.parse(norm(effectiveExams));return c;},[data,form,extra,effectiveExams,staff]);
 const dirty=Object.keys(changes).length>0;
 const set=(k:keyof Form,v:string)=>{setSaved(false);setForm(f=>f?{...f,[k]:v}:f);};
 const setExam=(exam:Exam['exam'],patch:Partial<Exam>)=>{setSaved(false);setExams(list=>{const rest=list.filter(e=>e.exam!==exam);const cur=list.find(e=>e.exam===exam)??{exam,institution:'',board:'',passingYear:null,gpa:null};
  return [...rest,{...cur,...patch}].sort((a,b)=>a.exam.localeCompare(b.exam));});};
 const invalid=!!form&&(form.fullName.trim().length<2||(!!form.email.trim()&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim()))||extra.some(m=>m.trim()&&!MOBILE.test(m.trim()))
  ||effectiveExams.some(e=>(e.gpa&&!/^[0-5](\.\d{1,2})?$/.test(e.gpa))||(e.gpa&&Number(e.gpa)>5)||(e.passingYear!==null&&(e.passingYear<1990||e.passingYear>thisYear()))));
 async function save(){if(!data||!dirty||saving)return;setSaving(true);setError('');
  const body=staff?{studentId,data:changes,expectedRevision:data.revision}:{data:changes,expectedRevision:data.revision};const key=JSON.stringify(body);if(op.current?.key!==key)op.current={key,id:crypto.randomUUID()};
  try{if(staff)await managementCommand('student-form',body,op.current.id);
   else{const r=await fetch('/api/v1/student/admission-form',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json','x-musa-ui':'1','Idempotency-Key':op.current.id},body:key});
    const j=await r.json().catch(()=>null) as {success?:boolean;error?:{code?:string}}|null;if(!r.ok||!j?.success)throw new Error(j?.error?.code??'SERVICE_UNAVAILABLE');}
   op.current=null;setSaved(true);setVersion(v=>v+1);}
  catch(e){const c=(e as Error).message;setError(ERR[c]??friendlyError(c));}finally{setSaving(false);}}
 if(error&&!data)return <div className="portal-alert" role="alert">{error}</div>;
 if(!data||!form)return <div className="sf-skeleton" aria-hidden="true"><span/><span/><span/></div>;
 const pct=Math.round(data.completion.filled/data.completion.total*100);
 const ro=!staff;
 const field=(k:keyof Form,label:string,o:{type?:string;mode?:'tel'|'email'|'text'|'numeric';ph?:string;max?:number;hint?:string;editable?:boolean}={})=>{const locked=ro&&!o.editable;return <label className={'sf-field'+(locked?' is-ro':'')}>
  <span>{label}</span>{locked?<output>{form[k]||'—'}</output>:<input value={form[k]} type={o.type??'text'} inputMode={o.mode} maxLength={o.max??160} placeholder={o.ph} autoComplete="off" onChange={e=>set(k,e.target.value)}/>}{o.hint&&<small>{o.hint}</small>}</label>;};
 const chips=(k:keyof Form,options:string[],labels?:Record<string,string>)=>ro?<output className="sf-ro-value">{(labels?.[form[k]]??form[k])||'—'}</output>:<div className="sf-chips" role="radiogroup">{options.map(v=><button key={v} type="button" role="radio" aria-checked={form[k]===v} className={form[k]===v?'is-on':''} onClick={()=>set(k,v)}>{labels?.[v]??v}</button>)}</div>;
 const photo=data.form.photoMediaId?(staff?`/api/v1/teacher/website/media/${data.form.photoMediaId}/preview`:'/api/v1/student/profile-photo'):null;
 return <section className="sf" aria-labelledby="sf-title">
  <header className="sf-hero">
   <ProfileAvatar src={photo} name={form.fullName||'Student'} size={64}/>
   <div className="sf-hero-text"><span className="sf-kicker">{staff?'ADMISSION FORM · ভর্তি ফরম':'MY INFORMATION · আমার তথ্য'}</span><h2 id="sf-title">{form.fullName||'Your name'}</h2><p>Student ID / Reg No <b>{data.studentNumber}</b></p></div>
   <div className="sf-ring" style={{'--p':pct} as CSSProperties} role="img" aria-label={`${pct}% complete`}><span>{pct}%</span></div>
  </header>
  {staff?<div className="sf-actions"><button type="button" className="portal-secondary" onClick={()=>setPrinting(true)} disabled={dirty} title={dirty?'Save first, then print':undefined}>🖨 Preview &amp; print form</button>{dirty&&<small>Save the changes first to print them.</small>}</div>
   :<p className="sf-note">This is the information the office recorded at admission. To correct anything, tell the office. You may add your email.</p>}

  <fieldset className="sf-card"><legend>Student · শিক্ষার্থী</legend>
   {field('fullName','Name')}
   <div className="sf-two">{field('phone',STUDENT_MOBILE_LABEL,{type:'tel',mode:'tel',max:30,ph:'01XXXXXXXXX'})}
   {field('email','Email (optional)',{type:'email',mode:'email',max:254,ph:'name@example.com',editable:true,hint:'Login details are also emailed here if given.'})}</div>
  </fieldset>

  <fieldset className="sf-card"><legend>Guardian · অভিভাবক</legend>
   {field('guardianName',"Guardian's name")}
   <div className="sf-two"><div className="sf-field"><span>Relationship</span>{ro?<output className="sf-ro-value">{form.relationship||'—'}</output>:<><div className="sf-chips" role="radiogroup">{RELATIONS.map(r=><button key={r} type="button" role="radio" aria-checked={form.relationship===r} className={form.relationship===r?'is-on':''} onClick={()=>set('relationship',r)}>{r}</button>)}</div></>}</div>
    {field('guardianOccupation','Occupation',{max:100})}</div>
   {field('guardianMobile',GUARDIAN_MOBILE_LABEL,{type:'tel',mode:'tel',max:30,ph:'01XXXXXXXXX',hint:WHATSAPP_HINT})}
   {(staff||extra.length>0)&&<div className="sf-field"><span>{EXTRA_MOBILE_LABEL}</span>
    {ro?<output className="sf-ro-value">{extra.join(', ')||'—'}</output>:<div className="sf-mobiles">{extra.map((m,i)=><div key={i} className="sf-mobile-row"><input type="tel" inputMode="tel" maxLength={20} value={m} placeholder="01XXXXXXXXX" aria-label={`Guardian number ${i+2}`} aria-invalid={!!m.trim()&&!MOBILE.test(m.trim())} onChange={e=>{setSaved(false);const v=e.target.value;setExtra(l=>l.map((x,j)=>j===i?v:x));}}/><button type="button" className="sf-icon-btn" aria-label={`Remove number ${i+2}`} onClick={()=>{setSaved(false);setExtra(l=>l.filter((_,j)=>j!==i));}}>×</button></div>)}
     {extra.length<3&&<button type="button" className="sf-add" onClick={()=>{setSaved(false);setExtra(l=>[...l,'']);}}>+ Add another number</button>}</div>}</div>}
   {ro?<div className="sf-field is-ro"><span>Present address</span><output>{form.presentAddress||'—'}</output></div>:<label className="sf-field"><span>Present address (student)</span><textarea rows={2} maxLength={1000} value={form.presentAddress} onChange={e=>set('presentAddress',e.target.value)}/></label>}
  </fieldset>

  <fieldset className="sf-card"><legend>School / College · শিক্ষাপ্রতিষ্ঠান</legend>
   {field('schoolName','School / College name',{max:200})}
   <div className="sf-field"><span>Class</span>{ro?<output className="sf-ro-value">{form.className?classLabel(form.className):'—'}</output>
    :<><div className="sf-chips" role="radiogroup">{BUILTIN_CLASSES.map(v=>{const on=classLabel(form.className)===v;return <button key={v} type="button" role="radio" aria-checked={on} className={on?'is-on':''} onClick={()=>{setOtherClass(false);set('className',v);}}>{v}</button>;})}
     <button type="button" role="radio" aria-checked={typedClass} className={typedClass?'is-on':''} onClick={()=>{setOtherClass(true);if(!typedClass)set('className','');}}>Other</button></div>
     {typedClass&&<input className="sf-other" aria-label="Class name" maxLength={80} value={form.className} placeholder="e.g. SSC 2027, HSC, Admission" onChange={e=>set('className',e.target.value)}/>}</>}</div>
   <div className="sf-three">{field('schoolRoll','Roll no.',{max:30,mode:'numeric'})}<div className="sf-field"><span>Shift</span>{chips('shift',SHIFTS)}</div>{field('section','Section',{max:30})}</div>
  </fieldset>

  <fieldset className="sf-card"><legend>Previous results · পূর্ববর্তী ফলাফল</legend>
   {!form.className&&<p className="sf-hint">Choose the class first.</p>}
   {form.className&&!relevant.length&&<p className="sf-hint">Not needed for this class.</p>}
   {relevant.map(x=>{const row=exams.find(e=>e.exam===x)??{exam:x,institution:'',board:'',passingYear:null,gpa:null};return <div key={x} className="sf-exam is-on">
    <div className="sf-exam-toggle"><b>{x}</b><small>Exam name</small></div>
    {ro?<dl className="sf-ro-grid"><div><dt>Institution</dt><dd>{row.institution||'—'}</dd></div><div><dt>Board</dt><dd>{row.board||'—'}</dd></div><div><dt>Passing year</dt><dd>{row.passingYear??'—'}</dd></div><div><dt>GPA</dt><dd>{row.gpa??'—'}</dd></div></dl>
    :<div className="sf-exam-grid">
     <label className="sf-field sf-wide"><span>Name of the institution</span><input value={row.institution} maxLength={200} onChange={e=>setExam(x,{institution:e.target.value})}/></label>
     <label className="sf-field"><span>Board</span><select value={row.board} onChange={e=>setExam(x,{board:e.target.value})}><option value="">—</option>{BOARDS.map(b=><option key={b}>{b}</option>)}</select></label>
     <label className="sf-field"><span>Passing year</span><input inputMode="numeric" maxLength={4} value={row.passingYear??''} onChange={e=>{const v=e.target.value.replace(/\D/g,'');setExam(x,{passingYear:v?Number(v):null});}}/></label>
     <label className="sf-field"><span>GPA</span><input inputMode="decimal" maxLength={4} placeholder="5.00" value={row.gpa??''} onChange={e=>setExam(x,{gpa:e.target.value.replace(/[^\d.]/g,'')||null})}/></label>
    </div>}</div>;})}
  </fieldset>

  <section className="sf-card sf-office" aria-label={staff?'For office use only':'Batch'}><h3>{staff?'For office use · অফিস':'Batch · ব্যাচ'}</h3>
   <dl><div><dt>Reg No / Student ID</dt><dd>{data.office.regNo}</dd></div>
    {data.office.batches.length?data.office.batches.map(b=><div key={b.name}><dt>{b.name}{b.status==='pending'?' (waiting)':''}</dt><dd>{scheduleText(b.scheduleDays??[],b.classStartMinute,b.classEndMinute)}{b.monthlyFeeMinor?` · ${taka(b.monthlyFeeMinor)}/month`:''}</dd></div>)
     :<div><dt>Batch</dt><dd>Not enrolled yet</dd></div>}</dl></section>

  {error&&<div className="portal-alert" role="alert">{error}</div>}
  {(staff||dirty)&&<div className={'sf-savebar'+(dirty?' is-dirty':'')}><span>{saved&&!dirty?'Saved ✓':dirty?'Unsaved changes':'All changes saved'}</span>
   <button type="button" className="portal-primary" disabled={!dirty||saving||invalid} onClick={()=>void save()}>{saving?'Saving…':staff?'Save form':'Save email'}</button></div>}
  {printing&&staff&&<AdmissionPrintSheet data={data} photo={photo} onClose={()=>setPrinting(false)}/>}
 </section>;
}
