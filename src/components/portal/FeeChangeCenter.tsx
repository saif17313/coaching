'use client';
import {useEffect,useState} from 'react';
import {managementRead} from '@/client/management-api';
import {FeeAdjustPanel} from './FeeAdjustPanel';
import {BillingCalendar} from './BillingCalendar';
import {StudentFeeGrid} from './StudentFeeGrid';
import './fee-change-center.css';

type Batch={id:string;code:string;name:string;isArchived:boolean;academicLevel?:string};
type Roster={students?:{studentId:string;fullName:string;admissionRoll?:string|null;enrollmentStatus?:string}[]};
const WHAT=[
 {id:'student',title:'One Student’s fee',hint:'Discount, a set fee or no fee for chosen months, for one Student.'},
 {id:'month',title:'A whole batch, some months',hint:'Lower or switch off a month (for example Ramadan or a holiday), the exam fee and admission fee relief.'},
 {id:'calendar',title:'Month by month for a batch',hint:'Each month’s fee, exam fee, break months and bills of a batch.'},
 {id:'usual',title:'The batch’s usual monthly fee',hint:'A new monthly or admission fee from a month onward.'},
 {id:'one-bill',title:'One bill only',hint:'Waive or adjust a single due that is already billed.'},
] as const;
type What=typeof WHAT[number]['id'];

/**
 * Payments → Change fees (owner 2026-12-23): every way to change a fee, in one place. It opens the same tools the
 * batch, Student and dues pages use, so bills, receipts, waived months and credits work exactly as before:
 * a lower fee on a month that is already billed is saved as a waiver, nothing is rewritten.
 */
export function FeeChangeCenter({onNavigate}:{onNavigate:(tab:string)=>void}){
 const [what,setWhat]=useState<What|''>(''),[batches,setBatches]=useState<Batch[]>([]),[batchId,setBatchId]=useState(''),[students,setStudents]=useState<Roster['students']>([]),[studentId,setStudentId]=useState('');
 useEffect(()=>{let live=true;managementRead<{batches:Batch[]}>('batches',{limit:50,offset:0}).then(d=>{if(live)setBatches(d.batches.filter(b=>!b.isArchived));}).catch(()=>{});return()=>{live=false;};},[]);
 useEffect(()=>{if(!batchId)return;let live=true;managementRead<Roster>('batch-roster',{batchId}).then(r=>{if(live)setStudents(r.students??[]);}).catch(()=>{if(live)setStudents([]);});return()=>{live=false;};},[batchId]);
 const pickBatch=(id:string)=>{setBatchId(id);setStudentId('');setStudents([]);};
 const openBatch=()=>{try{if(batchId)sessionStorage.setItem('v4.openBatch',batchId);}catch{}onNavigate('batches');};
 const needsBatch=what==='student'||what==='month'||what==='calendar'||what==='usual';
 return <section className="fcc" aria-labelledby="fcc-title">
  <header className="fcc-head"><h3 id="fcc-title">Change fees · ফি পরিবর্তন</h3>
   <p>Every fee change, in one place. Bills already made are never rewritten: a lower fee on a billed month is saved as a waiver, and receipts stay as they are.</p></header>
  <div className="fcc-what" role="radiogroup" aria-label="What do you want to change?">{WHAT.map(w=><button key={w.id} type="button" role="radio" aria-checked={what===w.id} className={what===w.id?'is-on':''} onClick={()=>setWhat(w.id)}>
   <strong>{w.title}</strong><small>{w.hint}</small></button>)}</div>
  {what==='one-bill'&&<div className="fcc-go"><p>Open <b>ব্যাচ ধরে বকেয়া</b>, find the bill and choose <b>Waive</b> or <b>Adjust</b> on it.</p><button type="button" className="portal-primary" onClick={()=>onNavigate('dues-batch')}>Open Dues</button></div>}
  {needsBatch&&<label className="fcc-pick">Batch<select value={batchId} onChange={e=>pickBatch(e.target.value)}><option value="">Choose a batch</option>{batches.map(b=><option key={b.id} value={b.id}>{b.name}{b.academicLevel?` · ${b.academicLevel}`:''}</option>)}</select></label>}
  {what==='student'&&batchId&&<label className="fcc-pick">Student<select value={studentId} onChange={e=>setStudentId(e.target.value)}><option value="">Choose a Student</option>{(students??[]).filter(s=>s.enrollmentStatus!=='rejected').map(s=><option key={s.studentId} value={s.studentId}>{s.fullName}{s.admissionRoll?` · ${s.admissionRoll}`:''}</option>)}</select></label>}
  {what==='student'&&studentId&&<StudentFeeGrid key={studentId} studentId={studentId}/>}
  {what==='month'&&batchId&&<FeeAdjustPanel key={batchId} batchId={batchId}/>}
  {what==='calendar'&&batchId&&<BillingCalendar key={batchId} batchId={batchId} onHistory={()=>onNavigate('ledger')}/>}
  {what==='usual'&&batchId&&<div className="fcc-go"><p>The usual fee is set on the batch, with the month it starts from. Months already billed keep their fee.</p><button type="button" className="portal-primary" onClick={openBatch}>Open the batch’s fees</button>
   <button type="button" className="portal-secondary" onClick={()=>onNavigate('plans')}>Discount plans</button></div>}
 </section>;
}
