'use client';
import {useEffect,useState} from 'react';
import {managementRead} from '@/client/management-api';
import './student-updates.css';

type Notice={id:string;kind:'class_off'|'batch_off'|'time_change'|'notice';title:string;body:string;from:string;to:string;classesOff:boolean;batches:string[]|null};
type Pause={batchId:string;batchName:string;from:string;to:string|null;keepExamFee:boolean;now:boolean};
type Klass={date:string;batchId:string;batchName:string;subject:string;start:string;end:string;room:string;status:string;changed:boolean;onBreak:boolean};
type Adjust={kind:string;amountMinor:string};
type Bill={id:string;period:string;batchName:string;totalMinor:string;monthlyMinor:string;examMinor:string;admissionMinor:string;otherMinor:string;paidMinor:string;adjustments:Adjust[]};
export type StudentUpdatesData={today:string;notices:Notice[];breaks:Pause[];classes:Klass[];bills:Bill[]};
type Mode='dashboard'|'routine'|'materials'|'billing';

const KIND:Record<Notice['kind'],{icon:string;word:string}>={class_off:{icon:'⦸',word:'ক্লাস বন্ধ'},batch_off:{icon:'⏸',word:'ব্যাচ বন্ধ'},time_change:{icon:'◷',word:'সময় বদল'},notice:{icon:'✉',word:'নোটিশ'}};
const ADJUST:Record<string,string>={discount:'ছাড়',exam_discount:'পরীক্ষার ফি ছাড়',admission_discount:'ভর্তি ফি ছাড়',admission_waived:'ভর্তি ফি মাফ',credit:'ক্রেডিট',break:'বিরতি',break_refund:'বিরতি (ফেরত)',refund:'ফেরত'};
const day=(d:string,o:Intl.DateTimeFormatOptions={day:'numeric',month:'long'})=>new Date(d+'T00:00:00').toLocaleDateString('bn-BD',o);
const month=(p:string)=>new Date(p+'-01T00:00:00').toLocaleDateString('bn-BD',{timeZone:'Asia/Dhaka',month:'long'});
const monthYear=(p:string)=>new Date(p+'-01T00:00:00').toLocaleDateString('bn-BD',{timeZone:'Asia/Dhaka',month:'long',year:'numeric'});
const clock12=(t:string)=>{const [h,m]=t.split(':').map(Number);if(!Number.isFinite(h)||!Number.isFinite(m))return t;return new Date(2000,0,1,h,m).toLocaleTimeString('bn-BD',{timeZone:'Asia/Dhaka',hour:'numeric',minute:'2-digit'});};
const taka=(minor:string)=>{try{const n=BigInt(minor);return '৳'+(n/100n).toLocaleString('bn-BD')+(n%100n?'.'+String(n%100n).padStart(2,'0'):'');}catch{return '—';}};
const big=(v:string)=>{try{return BigInt(v);}catch{return 0n;}};

/** "১৮ মার্চ" or "১৮–২০ মার্চ" or "৩০ মার্চ – ২ এপ্রিল". */
export function dayRange(from:string,to:string){
 if(from===to)return day(from);
 if(from.slice(0,7)===to.slice(0,7))return day(from,{day:'numeric'})+'–'+day(to);
 return day(from)+' – '+day(to);
}
export function monthRange(from:string,to:string|null){return !to?month(from)+' থেকে':from===to?month(from):month(from)+'–'+month(to);}

let cache:{at:number;data:Promise<StudentUpdatesData|null>}|null=null;
function load(){
 if(cache&&Date.now()-cache.at<20000)return cache.data;
 const data=managementRead<StudentUpdatesData>('my-updates',{},'student').then(d=>d&&Array.isArray(d.notices)?d:null).catch(()=>null);
 cache={at:Date.now(),data};return data;
}

/** Phase 8: notices, breaks, changed classes and fee lines for the signed-in Student. Shows nothing until the database is ready. */
export function StudentUpdates({mode,batchId='',onNavigate}:{mode:Mode;batchId?:string;onNavigate?:(tab:string)=>void}){
 const [data,setData]=useState<StudentUpdatesData|null>(null);
 const [open,setOpen]=useState('');
 useEffect(()=>{let live=true;load().then(d=>{if(live)setData(d);});return()=>{live=false;};},[]);
 if(!data)return null;
 const myBreaks=batchId?data.breaks.filter(b=>b.batchId===batchId):data.breaks;

 if(mode==='materials'){
  const now=myBreaks.find(b=>b.now);
  if(!now)return null;
  return <div className="su-lock" role="note"><span aria-hidden="true">🔒</span><div><strong>বিরতিতে: {monthRange(now.from,now.to)}</strong><p>বিরতির সময় এই ব্যাচের ম্যাটেরিয়াল বন্ধ থাকে। Resume হলে আবার খুলবে।</p></div></div>;
 }

 if(mode==='billing'){
  if(!data.bills.length)return null;
  return <section className="su-bills" aria-label="Fee lines by month"><h3>মাস ধরে ফি <small>Fee lines by month</small></h3>
   {data.bills.map(b=>{const net=big(b.totalMinor)-b.adjustments.filter(a=>a.kind!=='refund').reduce((s,a)=>s+big(a.amountMinor),0n);
    return <article key={b.id} className="su-bill"><header><strong>{monthYear(b.period)}</strong><span>{b.batchName}</span></header>
     <dl>{big(b.monthlyMinor)>0n&&<div><dt>মাসিক ফি</dt><dd>{taka(b.monthlyMinor)}</dd></div>}
      {big(b.examMinor)>0n&&<div><dt>পরীক্ষার ফি</dt><dd>{taka(b.examMinor)}</dd></div>}
      {big(b.admissionMinor)>0n&&<div><dt>ভর্তি ফি</dt><dd>{taka(b.admissionMinor)}</dd></div>}
      {big(b.otherMinor)>0n&&<div><dt>অন্যান্য</dt><dd>{taka(b.otherMinor)}</dd></div>}
      {b.adjustments.map((a,i)=><div key={i} className={'su-adj is-'+a.kind}><dt>{ADJUST[a.kind]||'ছাড়'}</dt><dd>{a.kind==='refund'?'':'−'}{taka(a.amountMinor)}</dd></div>)}
      <div className="su-total"><dt>মোট</dt><dd>{taka((net<0n?0n:net).toString())}</dd></div>
      {big(b.paidMinor)>0n&&<div><dt>জমা</dt><dd>{taka(b.paidMinor)}</dd></div>}</dl>
     {big(b.totalMinor)===0n||net<=0n?<p className="su-zero">এই মাসের বিল ৳০</p>:null}
    </article>;})}
  </section>;
 }

 const changes=data.classes.filter(c=>(!batchId||c.batchId===batchId)&&(c.status==='cancelled'||c.changed));
 if(mode==='routine'){
  const list=data.classes.filter(c=>c.batchId===batchId);
  if(!list.length&&!myBreaks.length)return null;
  return <section className="su-week" aria-label="Next two weeks">
   {myBreaks.map(b=><p key={b.from} className="su-badge">বিরতিতে: {monthRange(b.from,b.to)}</p>)}
   <h3>পরের ১৪ দিনের ক্লাস <small>Next two weeks</small></h3>
   <ul>{list.map((c,i)=><li key={c.date+c.start+i} className={c.status==='cancelled'?'is-off':c.onBreak?'is-break':c.changed?'is-changed':''}>
    <span className="su-date">{day(c.date,{weekday:'short',day:'numeric',month:'short'})}</span>
    <span className="su-time">{clock12(c.start)} – {clock12(c.end)}</span>
    <em>{c.status==='cancelled'?'বন্ধ':c.onBreak?'বিরতি':c.changed?'নতুন সময়':c.subject||''}</em></li>)}</ul>
  </section>;
 }

 // Dashboard
 if(!data.notices.length&&!data.breaks.length&&!changes.length)return null;
 return <section className="su-dash" aria-label="Notices and class changes">
  {data.notices.map(n=>{const k=KIND[n.kind]||KIND.notice;const showing=open===n.id;
   return <article key={n.id} className={'su-notice is-'+n.kind}><span className="su-icon" aria-hidden="true">{k.icon}</span>
    <div><strong>{n.kind==='notice'?n.title:dayRange(n.from,n.to)+' '+k.word}</strong>
     <small>{n.kind==='notice'?dayRange(n.from,n.to):n.title} · {(n.batches||[]).join(', ')}</small>
     {showing&&<p>{n.body}</p>}</div>
    <button type="button" aria-expanded={showing} onClick={()=>setOpen(showing?'':n.id)}>{showing?'বন্ধ':'পড়ুন'}</button></article>;})}
  {data.breaks.map(b=><article key={b.batchId+b.from} className="su-notice is-break"><span className="su-icon" aria-hidden="true">⏸</span>
   <div><strong>বিরতিতে: {monthRange(b.from,b.to)}</strong><small>{b.batchName}{b.keepExamFee?' · শুধু পরীক্ষার ফি চালু':' · মাসিক ও পরীক্ষার ফি নেই'}</small>
    <p>এই সময় হাজিরা, পরীক্ষা আর ম্যাটেরিয়াল বন্ধ থাকবে। Resume হলে আবার খুলবে।</p></div></article>)}
  {changes.length>0&&<div className="su-changes"><h4>সামনের ক্লাসে বদল</h4><ul>{changes.slice(0,6).map((c,i)=><li key={c.date+c.batchId+i} className={c.status==='cancelled'?'is-off':'is-changed'}>
   <span>{day(c.date,{weekday:'short',day:'numeric',month:'short'})}</span><b>{c.batchName}</b><em>{c.status==='cancelled'?'ক্লাস বন্ধ':'নতুন সময় '+clock12(c.start)}</em></li>)}</ul>
   {onNavigate&&<button type="button" onClick={()=>onNavigate('calendar')}>ক্যালেন্ডার দেখুন</button>}</div>}
 </section>;
}
