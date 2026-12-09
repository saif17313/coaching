'use client';
import {useEffect,useMemo,useRef,useState,type CSSProperties} from 'react';
import {friendlyError,managementCommand,managementRead,scheduleText,taka} from '@/client/management-api';
import {ProfileAvatar} from './ProfileAvatar';
import './student-form.css';

type Exam={exam:'JSC'|'SSC'|'HSC';institution:string;board:string;passingYear:number|null;gpa:string|null};
type Form={fullName:string;guardianName:string;guardianOccupation:string;relationship:string;presentAddress:string;guardianMobile:string;phone:string;schoolName:string;className:string;schoolRoll:string;shift:string;section:string;email:string};
type Data={studentId:string;studentNumber:string;revision:number;form:Form&{photoMediaId:string|null};exams:Exam[];guardianLocked:boolean;login:{hasLogin:boolean;idLogin:boolean};
 office:{regNo:string;batches:{name:string;status:string;scheduleDays:number[]|null;classStartMinute:number|null;classEndMinute:number|null;monthlyFeeMinor:string|null}[]};completion:{filled:number;total:number}};
const KEYS:(keyof Form)[]=['fullName','guardianName','guardianOccupation','relationship','presentAddress','guardianMobile','phone','schoolName','className','schoolRoll','shift','section','email'];
const CLASSES=['Eight','Nine','Ten','HSC'],SHIFTS=['Morning','Day'],EXAMS:Exam['exam'][]=['JSC','SSC','HSC'];
const BOARDS=['Dhaka','Rajshahi','Cumilla','Jashore','Chattogram','Barishal','Sylhet','Dinajpur','Mymensingh','Madrasah','Technical'];
const thisYear=()=>new Date().getFullYear();
const ERR:Record<string,string>={GUARDIAN_LOCKED:'Guardian name and mobile are already saved. Ask the office to change them.',INVALID_EMAIL:'Check the email address.',INVALID_EXAM:'Check the exam rows: GPA 0–5 (e.g. 4.50) and a valid passing year.',
 REVISION_CONFLICT:'This form was changed somewhere else. Reload and try again.'};

/** The owner's paper admission form, filled by the Student (own record) or by staff. Every value comes from the database. */
export function StudentAdmissionForm({studentId}:{studentId?:string}){
 const staff=!!studentId;
 const [data,setData]=useState<Data|null>(null),[form,setForm]=useState<Form|null>(null),[exams,setExams]=useState<Exam[]>([]),[error,setError]=useState(''),[saving,setSaving]=useState(false),[saved,setSaved]=useState(false),[version,setVersion]=useState(0);
 const op=useRef<{key:string;id:string}|null>(null);
 useEffect(()=>{let live=true;(staff?managementRead<Data>('student-form',{studentId}):(async()=>{const r=await fetch('/api/v1/student/admission-form',{cache:'no-store',credentials:'same-origin'});const j=await r.json().catch(()=>null) as {success?:boolean;data?:Data;error?:{code?:string}}|null;if(!r.ok||!j?.success||!j.data)throw new Error(j?.error?.code??'SERVICE_UNAVAILABLE');return j.data;})()).then(d=>{if(!live)return;setData(d);
   setForm(Object.fromEntries(KEYS.map(k=>[k,d.form[k]??'']))as Form);setExams(d.exams);setError('');}).catch(e=>{if(live)setError(friendlyError((e as Error).message));});return()=>{live=false;};},[staff,studentId,version]);
 const changes=useMemo(()=>{if(!data||!form)return {};const c:Record<string,unknown>={};for(const k of KEYS)if((form[k]??'')!==(data.form[k]??''))c[k]=form[k];
  if(JSON.stringify(exams)!==JSON.stringify(data.exams))c.exams=exams.map(e=>({exam:e.exam,institution:e.institution,board:e.board,passingYear:e.passingYear,gpa:e.gpa||null}));return c;},[data,form,exams]);
 const dirty=Object.keys(changes).length>0;
 const set=(k:keyof Form,v:string)=>{setSaved(false);setForm(f=>f?{...f,[k]:v}:f);};
 const setExam=(exam:Exam['exam'],patch:Partial<Exam>|null)=>{setSaved(false);setExams(list=>{const rest=list.filter(e=>e.exam!==exam);if(patch===null)return rest;const cur=list.find(e=>e.exam===exam)??{exam,institution:'',board:'',passingYear:null,gpa:null};
  return [...rest,{...cur,...patch}].sort((a,b)=>EXAMS.indexOf(a.exam)-EXAMS.indexOf(b.exam));});};
 const invalid=!!form&&(form.fullName.trim().length<2||(!!form.email.trim()&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim()))||exams.some(e=>(e.gpa&&!/^[0-5](\.\d{1,2})?$/.test(e.gpa))||(e.gpa&&Number(e.gpa)>5)||(e.passingYear!==null&&(e.passingYear<1990||e.passingYear>thisYear()))));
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
 const field=(k:keyof Form,label:string,o:{type?:string;mode?:'tel'|'email'|'text'|'numeric';ph?:string;max?:number;locked?:boolean;hint?:string}={})=><label className="sf-field">
  <span>{label}{o.locked&&<em> · locked</em>}</span><input value={form[k]} type={o.type??'text'} inputMode={o.mode} maxLength={o.max??160} placeholder={o.ph} readOnly={o.locked} aria-readonly={o.locked} autoComplete="off" onChange={e=>set(k,e.target.value)}/>{o.hint&&<small>{o.hint}</small>}</label>;
 const chips=(k:keyof Form,options:string[])=><div className="sf-chips" role="radiogroup">{options.map(v=><button key={v} type="button" role="radio" aria-checked={form[k]===v} className={form[k]===v?'is-on':''} onClick={()=>set(k,v)}>{v}</button>)}</div>;
 const locked=data.guardianLocked;
 return <section className="sf" aria-labelledby="sf-title">
  <header className="sf-hero">
   <ProfileAvatar src={data.form.photoMediaId?(staff?`/api/v1/teacher/students/${data.studentId}/photo`:'/api/v1/student/profile-photo'):null} name={form.fullName||'Student'} size={64}/>
   <div className="sf-hero-text"><span className="sf-kicker">ADMISSION FORM · ভর্তি ফরম</span><h2 id="sf-title">{form.fullName||'Your name'}</h2><p>Student ID / Reg No <b>{data.studentNumber}</b></p></div>
   <div className="sf-ring" style={{'--p':pct} as CSSProperties} role="img" aria-label={`${pct}% complete`}><span>{pct}%</span></div>
  </header>
  {!staff&&pct<100&&<p className="sf-note">Fill in every part so the office has your correct details. Your Student ID never changes.</p>}

  <fieldset className="sf-card"><legend>Student · শিক্ষার্থী</legend>
   {field('fullName','Name')}
   {field('phone','Mobile (self)',{type:'tel',mode:'tel',max:30,ph:'01XXXXXXXXX'})}
   {field('email','Email (optional)',{type:'email',mode:'email',max:254,ph:'name@example.com',hint:'For notices only. You still sign in with your Student ID.'})}
  </fieldset>

  <fieldset className="sf-card"><legend>Guardian · অভিভাবক</legend>
   {field('guardianName',"Guardian's name",{locked:!staff&&locked})}
   <div className="sf-two">{field('relationship','Relationship',{max:80,ph:'Father / Mother'})}{field('guardianOccupation','Occupation',{max:100})}</div>
   {field('guardianMobile','Guardian mobile',{type:'tel',mode:'tel',max:30,ph:'01XXXXXXXXX',locked:!staff&&locked,hint:!staff&&locked?'Saved. Ask the office if it changes — alerts go to this number.':undefined})}
   <label className="sf-field"><span>Present address</span><textarea rows={2} maxLength={1000} value={form.presentAddress} onChange={e=>set('presentAddress',e.target.value)}/></label>
  </fieldset>

  <fieldset className="sf-card"><legend>School · বিদ্যালয়</legend>
   {field('schoolName','School name',{max:200})}
   <div className="sf-field"><span>Class</span>{chips('className',CLASSES)}</div>
   <div className="sf-three">{field('schoolRoll','Roll no. (school)',{max:30,mode:'numeric'})}<div className="sf-field"><span>Shift</span>{chips('shift',SHIFTS)}</div>{field('section','Section',{max:30})}</div>
  </fieldset>

  <fieldset className="sf-card"><legend>Previous exams · পূর্ববর্তী পরীক্ষা</legend>
   {EXAMS.map(x=>{const row=exams.find(e=>e.exam===x);return <div key={x} className={'sf-exam'+(row?' is-on':'')}>
    <label className="sf-exam-toggle"><input type="checkbox" checked={!!row} onChange={e=>setExam(x,e.target.checked?{}:null)}/><b>{x}</b>{!row&&<small>Not taken / add</small>}</label>
    {row&&<div className="sf-exam-grid">
     <label className="sf-field sf-wide"><span>Institution</span><input value={row.institution} maxLength={200} onChange={e=>setExam(x,{institution:e.target.value})}/></label>
     <label className="sf-field"><span>Board</span><select value={row.board} onChange={e=>setExam(x,{board:e.target.value})}><option value="">—</option>{BOARDS.map(b=><option key={b}>{b}</option>)}</select></label>
     <label className="sf-field"><span>Passing year</span><input inputMode="numeric" maxLength={4} value={row.passingYear??''} onChange={e=>{const v=e.target.value.replace(/\D/g,'');setExam(x,{passingYear:v?Number(v):null});}}/></label>
     <label className="sf-field"><span>GPA</span><input inputMode="decimal" maxLength={4} placeholder="5.00" value={row.gpa??''} onChange={e=>setExam(x,{gpa:e.target.value.replace(/[^\d.]/g,'')||null})}/></label>
    </div>}</div>;})}
  </fieldset>

  <section className="sf-card sf-office" aria-label="For office use only"><h3>For office use · অফিস</h3>
   <dl><div><dt>Reg No</dt><dd>{data.office.regNo}</dd></div>
    {data.office.batches.length?data.office.batches.map(b=><div key={b.name}><dt>{b.name}{b.status==='pending'?' (waiting)':''}</dt><dd>{scheduleText(b.scheduleDays??[],b.classStartMinute,b.classEndMinute)}{b.monthlyFeeMinor?` · ${taka(b.monthlyFeeMinor)}/month`:''}</dd></div>)
     :<div><dt>Batch</dt><dd>Not enrolled yet</dd></div>}</dl></section>

  {error&&<div className="portal-alert" role="alert">{error}</div>}
  <div className={'sf-savebar'+(dirty?' is-dirty':'')}><span>{saved&&!dirty?'Saved ✓':dirty?'Unsaved changes':'All changes saved'}</span>
   <button type="button" className="portal-primary" disabled={!dirty||saving||invalid} onClick={()=>void save()}>{saving?'Saving…':'Save form'}</button></div>
 </section>;
}
