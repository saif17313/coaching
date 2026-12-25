'use client';
import Link from 'next/link';
import {findSubject} from '@/client/batch-subjects.mjs';
import {OnlinePayPanel} from './OnlinePayPanel';
import {StudentHomeSimple} from './StudentHomeSimple';
import {StudentAlerts} from './StudentAlerts';
import {StudentUpdates} from './StudentUpdates';
import {StudentRoutineHub} from './StudentRoutineHub';
import {StudentProgressPanel} from './StudentPerformanceCharts';
import {PortalScreen} from './PortalScreen';
import {StudentExamHistory} from './StudentAcademicRecord';
import {SyllabusPlanner} from './TeacherAcademicPlanner';
import {chapterIndex,type ChapterInfo} from './chapter-index';
import {StudentWorkflowPanel} from './StudentWorkflowPanel';
import {StudentAdmissionProfile} from './StudentAdmissionProfile';
import {useEffect,useState,type FormEvent,type ReactNode} from 'react';
import {studentRead,studentCommand,type StudentItem} from '@/client/student-experience.mjs';

type Mode='dashboard'|'batches'|'subjects'|'routine'|'assignments'|'exams'|'materials'|'announcements'|'results'|'progress'|'notifications'|'billing'|'dues'|'payments'|'profile'|'calendar';
type RecordData=Record<string,unknown>;
const batchesModes=new Set<Mode>(['subjects','assignments','exams','materials','announcements']);
const sections:{id:Mode;name:string;hint:string;symbol:string}[]=[
 {id:'dashboard',name:'হোম',hint:'আজ এক নজরে',symbol:'✦'},
 {id:'batches',name:'আমার ব্যাচ',hint:'যে ব্যাচে পড়ছ',symbol:'▦'},
 {id:'subjects',name:'বিষয়',hint:'বিষয় আর সিলেবাস',symbol:'◇'},
 {id:'routine',name:'রুটিন',hint:'মাস ধরে প্রতিটা ক্লাস, বকেয়া, সতর্কবার্তা আর নোট',symbol:'◷'},
 {id:'exams',name:'পরীক্ষা',hint:'পরীক্ষার তারিখ আর নম্বর',symbol:'✎'},
 {id:'materials',name:'নোট',hint:'স্যারের দেওয়া নোট',symbol:'▤'},
 {id:'announcements',name:'নোটিশ',hint:'ব্যাচের নোটিশ',symbol:'◎'},
 {id:'results',name:'ফল',hint:'প্রকাশিত ফল',symbol:'★'},
 {id:'progress',name:'কেমন করছি',hint:'পড়ার হিসাব',symbol:'◈'},
 {id:'notifications',name:'বার্তা',hint:'আমার বার্তা',symbol:'◉'},
 {id:'billing',name:'মাস ধরে হিসাব',hint:'প্রতি মাসের হিসাব',symbol:'৳'},
 {id:'dues',name:'ফি ও বকেয়া',hint:'মাসিক ফি',symbol:'◫'},
 {id:'payments',name:'পেমেন্ট',hint:'দেওয়া টাকার রসিদ',symbol:'✓'},
 {id:'profile',name:'আমার প্রোফাইল',hint:'ভর্তি, অভিভাবক, পড়াশোনা আর যোগাযোগের তথ্য',symbol:'☺'},
 {id:'calendar',name:'ছুটি ও তারিখ',hint:'তারিখ ধরে পরীক্ষা',symbol:'▦'}
];
const str=(v:unknown)=>typeof v==='string'?v:'';
const asObject=(v:unknown):RecordData=>v&&typeof v==='object'&&!Array.isArray(v)?v as RecordData:{};
const list=(v:unknown):StudentItem[]=>Array.isArray(v)?v as StudentItem[]:Array.isArray(asObject(v).items)?asObject(v).items as StudentItem[]:[];
/** The subject list entry for an item (an old typed "GM" shows as General Mathematics). */
const subjectOf=(x:StudentItem)=>findSubject(typeof x.title==='string'?x.title:'')??findSubject(typeof x.code==='string'?x.code:'');
function showTime(v:unknown){return typeof v==='string'&&!Number.isNaN(Date.parse(v))?new Date(v).toLocaleString('en-BD',{timeZone:'Asia/Dhaka',dateStyle:'medium',timeStyle:'short'}):'—';}
function minorMoney(v:unknown){if(typeof v!=='string'&&!Number.isSafeInteger(v))return '—';try{const n=BigInt(String(v));return `৳${(n<0n?'-':'')}${((n<0n?-n:n)/100n).toLocaleString('en-BD')}.${String((n<0n?-n:n)%100n).padStart(2,'0')}`;}catch{return '—';}}
function Empty({title,detail}:{title:string;detail:string}){return <div className="student-zero"><span aria-hidden="true">✧</span><h3>{title}</h3><p>{detail}</p></div>;}
function Loading(){return <div className="student-loading"><div className="portal-spinner"/> আসছে…</div>;}
function Tag({children}:{children:ReactNode}){return <span className="student-tag">{children}</span>;}
export function StudentExperience({mode,batchId,batchName,billPeriod,onNavigate,onSelectBatch}:{mode:Mode;batchId:string;batchName:string;billPeriod:string;onNavigate:(next:Mode)=>void;onSelectBatch:(id:string)=>void}){
 const [offset,setOffset]=useState(0),[version,setVersion]=useState(0),[data,setData]=useState<unknown>(null),[loading,setLoading]=useState(true),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const [subject,setSubject]=useState(''),[syllabus,setSyllabus]=useState<StudentItem[]>([]),[syllabusLoading,setSyllabusLoading]=useState(false),[openAssignment,setOpenAssignment]=useState(''),[assignment,setAssignment]=useState<RecordData|null>(null),[own,setOwn]=useState<RecordData|null>(null),[answer,setAnswer]=useState(''),[saving,setSaving]=useState(false);
 const [chapters,setChapters]=useState<Map<string,ChapterInfo>>(new Map());
 const [unread,setUnread]=useState(0);
 useEffect(()=>{let live=true;studentRead('unread','',{}).then(v=>{const n=Number(asObject(v).unreadCount);if(live)setUnread(Number.isSafeInteger(n)&&n>0?n:0);}).catch(()=>{});return()=>{live=false;};},[version,mode]);
 useEffect(()=>{if(mode!=='materials'||!batchId)return;let live=true;chapterIndex(batchId,'student').then(m=>{if(live)setChapters(m);}).catch(()=>{});return()=>{live=false;};},[mode,batchId]);
 const today=new Date();const [from,setFrom]=useState(()=>today.toISOString().slice(0,10)),[to,setTo]=useState(()=>new Date(today.getTime()+14*86400000).toISOString().slice(0,10));
 const spec=sections.find(x=>x.id===mode)||sections[0],requiresBatch=batchesModes.has(mode),hasBatch=!requiresBatch||!!batchId;
 const paged=['batches','subjects','assignments','exams','materials','announcements','results','notifications'].includes(mode);
 useEffect(()=>{let cancelled=false;Promise.resolve().then(()=>{if(!cancelled){setLoading(true);setError('');setData(null);}});
  // The admission/profile view owns its verified reader and lifecycle. Never block it on the legacy profile endpoint.
  if(['profile','billing','dues','payments','routine'].includes(mode)){Promise.resolve().then(()=>{if(!cancelled){setData({});setLoading(false);}});return()=>{cancelled=true;};}
  if(!hasBatch){Promise.resolve().then(()=>{if(!cancelled)setLoading(false);});return()=>{cancelled=true;};}
  studentRead(mode,requiresBatch?batchId:'',{offset,limit:20,billPeriod,from,to}).then(value=>{if(!cancelled){setData(value);}}).catch(err=>{if(!cancelled)setError((err as Error).message);}).finally(()=>{if(!cancelled)setLoading(false);});
  return()=>{cancelled=true;};
 },[mode,batchId,billPeriod,from,to,offset,version,requiresBatch,hasBatch]);
 useEffect(()=>{
  if(!hasBatch||!['announcements','notifications','materials'].includes(mode))return;
  let disposed=false,pending=false,lastAttempt=performance.now();
  async function update(){if(disposed||pending||document.visibilityState!=='visible'||performance.now()-lastAttempt<10000)return;pending=true;lastAttempt=performance.now();try{const next=await studentRead(mode,requiresBatch?batchId:'',{offset,limit:20});if(!disposed){setData(next);setError('');}}catch(e){if(!disposed)setError((e as Error).message);}finally{pending=false;}}
  const timer=window.setInterval(()=>void update(),30000),focus=()=>void update();
  window.addEventListener('focus',focus);document.addEventListener('visibilitychange',focus);
  return()=>{disposed=true;clearInterval(timer);window.removeEventListener('focus',focus);document.removeEventListener('visibilitychange',focus);};
 },[mode,batchId,offset,requiresBatch,hasBatch]);
 useEffect(()=>{let cancelled=false;if(!subject)return;Promise.resolve().then(()=>{if(!cancelled)setSyllabusLoading(true);});studentRead('syllabus',subject,{limit:20}).then(v=>{if(!cancelled)setSyllabus(list(v));}).catch(e=>{if(!cancelled)setError((e as Error).message);}).finally(()=>{if(!cancelled)setSyllabusLoading(false);});return()=>{cancelled=true;};},[subject]);
 function refresh(){setVersion(x=>x+1);}
 async function detail(id:string){setError('');setOpenAssignment(id);setAssignment(null);setOwn(null);setAnswer('');try{const [a,b]=await Promise.all([studentRead('assignment',id),studentRead('ownSubmission',id)]);setAssignment(asObject(a));setOwn(b===null?null:asObject(b));}catch(e){setError((e as Error).message);}}
 async function submit(e:FormEvent){e.preventDefault();if(!openAssignment||saving)return;if(own&&!window.confirm('Resubmit this answer? Existing submitted work may be replaced according to the assignment rules.'))return;setSaving(true);setError('');setNotice('');try{await studentCommand('submit',openAssignment,{answerText:answer});setOwn(asObject(await studentRead('ownSubmission',openAssignment)));setNotice('Your answer was submitted successfully.');setAnswer('');refresh();}catch(err){setError((err as Error).message);}finally{setSaving(false);}}
 async function readNotice(item:StudentItem){if(saving||item.readAt)return;setSaving(true);setError('');try{await studentCommand('notificationRead',item.id,{});setNotice('Notification marked as read.');setVersion(x=>x+1);}catch(e){setError((e as Error).message);}finally{setSaving(false);}}

 const items=list(data),record=asObject(data),total=typeof record.total==='number'?record.total:null;
 return <section className="student-experience" aria-label="Student learning workspace">
  {mode!=='dashboard'&&<div className="student-hero"><div><span className="portal-kicker">ছাত্রের পাতা</span><h2>{spec.name}</h2><p>{spec.hint}. All information is loaded from your own verified account; drafts and other students’ records stay private.</p></div><div className="student-hero-art" aria-hidden="true"><span>✧</span><i></i></div></div>}
  {/* The side menu (five main options) is the one way between pages; no second row of shortcuts here. */}
  {unread>0&&mode!=='notifications'&&mode!=='dashboard'&&<p className="student-unread-note"><button type="button" className="portal-text-button" onClick={()=>onNavigate('notifications')}>{unread>99?'৯৯+':unread}টা নতুন বার্তা →</button></p>}
  {mode!=='dashboard'&&<div className="student-toolbar"><div><span className="portal-kicker">{batchId&&requiresBatch?batchName||'বাছা ব্যাচ':'আমার পাতা'}</span><h3>{spec.name}</h3><p>{spec.hint}</p></div><button className="portal-secondary" disabled={loading||saving} onClick={refresh}>↻ নতুন করে আনো</button></div>}
  {mode==='calendar'&&<div className="student-controls"><label>থেকে<input type="date" value={from} onChange={e=>setFrom(e.target.value)}/></label><label>To<input type="date" value={to} onChange={e=>setTo(e.target.value)}/></label></div>}
  {notice&&<div className="portal-success" role="status">{notice}</div>}{error&&<div className="portal-alert" role="alert">{error}</div>}
  {!hasBatch?<Empty title="ব্যাচ বাছো" detail="উপরে তোমার ব্যাচ বাছো, তখন এখানে দেখাবে।"/>:loading?<Loading/>:error&&!data?<Empty title="তথ্য আনা যায়নি" detail="একটু পরে আবার চেষ্টা করো।"/>:<>
   {mode==='dues'&&<OnlinePayPanel/>}{mode==='billing'&&<StudentUpdates mode="billing"/>}{['billing','dues','payments'].includes(mode)&&<StudentWorkflowPanel role="student" initialTab="finance"/>}
   {mode==='dashboard'&&<StudentHomeSimple record={record} unread={unread} onNavigate={t=>onNavigate(t as Mode)} alerts={<StudentAlerts onNavigate={t=>onNavigate(t as Mode)}/>} more={<><StudentUpdates mode="dashboard" onNavigate={t=>onNavigate(t as Mode)}/><div className="student-metric-grid">{Object.entries(asObject(record.counts)).map(([key,value])=><div key={key} className="student-metric"><span>{key.replace(/([A-Z])/g,' $1')}</span><strong>{String(value)}</strong></div>)}<div className="student-metric featured"><span>মোট বকেয়া</span><strong>{minorMoney(record.outstandingMinor)}</strong></div></div><StudentProgressPanel/><h3 className="student-subhead">সামনে কী আছে</h3>{Array.isArray(record.upcoming)&&record.upcoming.length?<div className="student-items">{(record.upcoming as StudentItem[]).map(x=><article className="student-item" key={x.id}><Tag>{str(x.kind)}</Tag><div><h4>{str(x.title)}</h4><p>{showTime(x.at)}</p></div><button className="portal-secondary" onClick={()=>onNavigate(x.kind==='assignment'?'assignments':'exams')}>দেখো ↗</button></article>)}</div>:<Empty title="সামনে কিছু নেই" detail="স্যার পরীক্ষা দিলে এখানে দেখাবে।"/>}</>}/>}
   {mode==='batches'&&<div className="student-grid">{items.map(x=><article className="student-course" key={x.id}><span className="student-course-icon">▦</span><Tag>{str(x.code)}</Tag><h4>{str(x.name)}</h4><p>এই ব্যাচে পড়ছ</p><button className="portal-primary" onClick={()=>{onSelectBatch(x.id);onNavigate('subjects');}}>খুলুন ↗</button></article>)}</div>}
   {mode==='subjects'&&<>{batchId&&<SyllabusPlanner key={batchId} batchId={batchId} readOnly role="student"/>}<div className="student-grid">{items.map(x=><article className="student-course" key={x.id}><Tag>{subjectOf(x)?.bn??str(x.code)}</Tag><h4>{subjectOf(x)?.title??str(x.title)}</h4><p>বিষয়ের সিলেবাস</p><button className="portal-secondary" onClick={()=>{setSubject(x.id);setSyllabus([]);}}>সিলেবাস দেখো ↗</button></article>)}</div>{subject&&<div className="student-panel"><div className="student-panel-heading"><h3>অধ্যায়গুলো</h3><button className="portal-secondary" onClick={()=>setSubject('')}>বন্ধ ×</button></div>{syllabusLoading?<Loading/>:syllabus.length?syllabus.map(x=><div className="student-syllabus-row" key={x.id}><span>{String(x.position).padStart(2,'0')}</span><strong>{str(x.title)}</strong></div>):<Empty title="এখনও অধ্যায় নেই" detail="স্যার এখনও এই বিষয়ের অধ্যায় দেননি।"/>}</div>}</>}
   {mode==='routine'&&<StudentRoutineHub initialBatch={batchId} onNavigate={p=>onNavigate(p as Mode)}/>}{mode==='materials'&&batchId&&<StudentUpdates mode="materials" batchId={batchId}/>}
   {mode==='assignments'&&<div className="student-grid">{items.map(x=><article className="student-record" key={x.id}><Tag>{str(x.status)}</Tag><h4>{str(x.title)}</h4><p>Deadline: {showTime(x.dueAt)}</p><small>Maximum {String(x.maxPoints)} points</small><button className="portal-secondary" onClick={()=>void detail(x.id)}>খুলুন ↗</button></article>)}</div>}
   {mode==='exams'&&<StudentExamHistory batchId={batchId}/>}
   {mode==='materials'&&<div className="student-grid">{items.map(x=><article className="student-record" key={x.id}><Tag>{str(x.status)}</Tag><h4>{str(x.title)}</h4>{(()=>{const c=chapters.get(str(x.syllabusUnitId));return c?<span className="mat-chapter" data-done={c.completed||undefined}>📘 {c.subject} · {c.label}{c.completed?' · ✓ completed':''}</span>:null;})()}<p>{str(x.description)||'Course study material'}</p><small>{x.releaseAt?`Released ${showTime(x.releaseAt)}`:'Available now'}</small><p><a className="portal-secondary" download href={`/api/v1/student/materials/${x.id}/file`}>PDF নামাও</a></p></article>)}</div>}
   {mode==='announcements'&&<div className="student-items">{items.map(x=><article key={x.id} className="student-item student-notice"><Tag>নোটিশ</Tag><div><h4>{str(x.title)}</h4><p>{str(x.body)}</p><small>{showTime(x.visibleFrom||x.createdAt)}</small></div></article>)}</div>}
   {mode==='notifications'&&<div className="student-items">{items.map(x=><article key={x.id} className={'student-item student-notice '+(!x.readAt?'unread':'')}><span aria-hidden="true" className="student-notification-dot">{x.readAt?'✓':'●'}</span><div><h4>{str(x.title)}</h4><p>{str(x.body)}</p><small>{showTime(x.createdAt)}</small></div>{!x.readAt&&<button disabled={saving} className="portal-secondary" onClick={()=>void readNotice(x)}>পড়েছি</button>}</article>)}</div>}
   {mode==='results'&&<p className="student-unread-note"><Link className="portal-text-button" href="/student/self-exams/results">নিজের অনুশীলনের নম্বর →</Link></p>}
   {mode==='results'&&<div className="student-grid">{items.map(x=><article key={x.id} className="student-result"><Tag>ফল</Tag><h4>{str(x.examTitle)}</h4><p>{showTime(x.scheduledAt)}</p><div><strong>{String(x.marks)} / {String(x.maxMarks)}</strong><span>Rank #{String(x.rank)}</span></div></article>)}</div>}
   {mode==='progress'&&<div className="student-panel"><span className="portal-kicker">প্রকাশিত হিসাব</span><h3>কেমন করছি</h3><div className="student-metric-grid"><div className="student-metric"><span>পরীক্ষার ফল</span><strong>{String(record.publishedExamResults??'—')}</strong></div><div className="student-metric"><span>নম্বর দেওয়া বাড়ির কাজ</span><strong>{String(record.gradedAssignments??'—')}</strong></div></div><p className="student-limited">শুধু প্রকাশিত নম্বর গোনা হয়।</p></div>}
   {mode==='profile'&&<StudentAdmissionProfile role="student"/>}
   {mode==='calendar'&&<div className="student-items">{items.map(x=><article className="student-item" key={x.id}><Tag>{str(x.kind)}</Tag><div><h4>{str(x.title)}</h4><p>{showTime(x.at)}</p></div><button className="portal-secondary" onClick={()=>onNavigate(x.kind==='assignment'?'assignments':'exams')}>দেখো ↗</button></article>)}</div>}
   {paged&&!items.length&&<Empty title="এখনও কিছু নেই" detail="স্যার প্রকাশ করলে এখানে দেখাবে।"/>}
   {paged&&<div className="student-pagebar"><button className="portal-secondary" disabled={offset===0||loading} onClick={()=>setOffset(n=>Math.max(0,n-20))}>← আগের</button><span>{total!==null?`${total} total · `:''}Page {Math.floor(offset/20)+1}</span><button className="portal-secondary" disabled={items.length<20||loading} onClick={()=>setOffset(n=>n+20)}>পরের →</button></div>}
  </>}
  {openAssignment&&<PortalScreen trail={[assignment?str(assignment.title)||'Assignment':'Assignment']} kicker="ASSIGNMENT WORKSPACE" title={assignment?str(assignment.title)||'Assignment':'Loading assignment…'} hideHead onBack={()=>{if(!saving)setOpenAssignment('');}}><section className="teacher-ops-modal student-assignment-dialog" aria-label="Assignment workspace">{!assignment?<Loading/>:<><h3 id="student-assignment-heading">{str(assignment.title)}</h3><p className="student-instructions">{str(assignment.instructions)}</p><p>Due {showTime(assignment.dueAt)} · Maximum {String(assignment.maxPoints)} points</p>{own&&<div className="student-submission"><strong>Submitted {showTime(own.submittedAt)}</strong>{own.gradePublished?<p>Published grade: {String(own.points)} points{own.feedback?` · ${str(own.feedback)}`:''}</p>:<p>Grading pending. Draft marks and feedback are not visible.</p>}</div>}{(!own||assignment.allowResubmit===true)&&<form onSubmit={e=>void submit(e)}><label>Your answer<textarea required rows={7} maxLength={20000} value={answer} onChange={e=>setAnswer(e.target.value)} placeholder="Write your answer here…"/></label><p className="student-limited">Text answers only. File attachments are not supported by this backend contract.</p><button className="portal-primary" disabled={saving||!answer.trim()}>{saving?'Submitting…':own?'Resubmit answer ↗':'Submit assignment ↗'}</button></form>}{own&&assignment.allowResubmit!==true&&<p className="student-limited">Your submitted answer is saved. This assignment does not allow resubmission.</p>}</>}{error&&<div className="portal-alert" role="alert">{error}</div>}</section></PortalScreen>}
 </section>;
}
