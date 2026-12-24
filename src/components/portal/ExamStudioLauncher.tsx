'use client';
import {useState} from 'react';
import Link from 'next/link';
import {QuestionBankWorkspace} from './QuestionBankWorkspace';
import './portal-nav-hub.css';

const TEACHER_LINKS=[
 {href:'/portal/exam-studio?tab=bank',title:'প্রশ্ন ব্যাংক',hint:'প্রশ্নপত্রের ছবি বা PDF থেকে প্রশ্ন কেটে রাখুন, শ্রেণি, অধ্যায় আর টপিক দিয়ে সাজান।',icon:'▤'},
 {href:'/portal/exam-studio?tab=generate',title:'প্রশ্নপত্র বানান',hint:'ব্যাংক থেকে প্রশ্ন বেছে সেট A, B, C… সহ প্রশ্নপত্র আর OMR একসাথে।',icon:'✎'},
 {href:'/portal/exam-studio/exams',title:'পরীক্ষা ও OMR',hint:'পরীক্ষা বানান, OMR শিট আর CQ স্ট্রিপ বসান, নম্বর তুলে ফল প্রকাশ আর প্রিন্ট করুন।',icon:'◎'},
 {href:'/portal/exam-studio/scanner',title:'স্ক্যানার অ্যাপ',hint:'ফোনের OMR Scanner অ্যাপ যুক্ত করুন, যে শিট মেলেনি তা দেখুন।',icon:'⌁'},
 {href:'/portal/exam-studio?tab=practice',title:'প্র্যাকটিস ও সেলফ পরীক্ষা',hint:'ব্যাচে প্র্যাকটিস PDF বা সেলফ পরীক্ষা পাঠান, কে কত পেল দেখুন।',icon:'☰'},
 {href:'/portal/exam-studio/guide',title:'পুরো সিস্টেম কীভাবে চলে',hint:'প্রশ্ন তোলা থেকে ছাত্রের নম্বর পর্যন্ত ধাপে ধাপে গাইড।',icon:'?'},
];
const STUDENT_LINKS=[
 {href:'/student/self-exams',title:'সেলফ পরীক্ষা',hint:'স্যারের পাঠানো পরীক্ষা দাও, শিট স্ক্যান করে সাথে সাথে নম্বর দেখো।',icon:'✎'},
 {href:'/student/practice',title:'প্র্যাকটিস PDF',hint:'ব্যাচে আসা প্রশ্নের PDF ফোনে পড়ো বা নামিয়ে রাখো।',icon:'☰'},
];

/** The exam system's entry from the portal menu: cards that open its full-page screens. */
export function ExamStudioLauncher({role,batches}:{role:'teacher'|'student';batches?:{id:string;name:string}[]}){
 const [legacy,setLegacy]=useState(false);
 const links=role==='teacher'?TEACHER_LINKS:STUDENT_LINKS;
 if(legacy&&role==='teacher')return <div style={{display:'grid',gap:12}}>
  <button type="button" className="portal-secondary" style={{justifySelf:'start'}} onClick={()=>setLegacy(false)}>← নতুন পরীক্ষা ব্যবস্থায় ফিরুন</button>
  <QuestionBankWorkspace batches={batches??[]}/>
 </div>;
 return <section className="nav-hub" aria-labelledby="xs-hub-title" lang="bn">
  <header><h2 id="xs-hub-title">{role==='teacher'?'প্রশ্ন ব্যাংক, OMR ও পরীক্ষা':'সেলফ পরীক্ষা ও প্র্যাকটিস'}</h2>
   <p>{role==='teacher'?'প্রশ্ন কেটে রাখা থেকে OMR স্ক্যান করে নম্বর বসানো পর্যন্ত সব এক জায়গায়। ফোনেও একইভাবে চলে।':'ফোনে বা কম্পিউটারে, যেখানে সুবিধা।'}</p></header>
  <div className="nav-hub-grid">{links.map(l=><Link key={l.href} href={l.href} className="nav-hub-card" style={{textDecoration:'none'}}>
   <span className="nav-hub-icon" aria-hidden="true">{l.icon}</span><strong>{l.title}</strong><small>{l.hint}</small><span className="nav-hub-go" aria-hidden="true">খুলুন →</span></Link>)}</div>
  {role==='teacher'&&<p style={{margin:0,fontSize:'.85rem',color:'#5d7480'}}>আগের প্রশ্ন ব্যাংক দরকার হলে <button type="button" onClick={()=>setLegacy(true)} style={{border:0,background:'none',padding:0,color:'#0b796d',fontWeight:700,cursor:'pointer',textDecoration:'underline'}}>এখানে খুলুন</button>। সেখানকার প্রশ্ন মুছে যায়নি।</p>}
 </section>;
}
