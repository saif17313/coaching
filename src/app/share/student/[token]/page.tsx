import type {Metadata} from 'next';
import {alertText} from '@/shared/alert-text.mjs';
import {headers} from 'next/headers';
import {publicVerify,rateLimited} from '@/server/public-verify';
import '../../../verify/verify.css';
import '../../share.css';
export const dynamic='force-dynamic';
export const metadata:Metadata={title:'Student progress (shared)',robots:{index:false,follow:false,nocache:true},referrer:'no-referrer'};
type Row=Record<string,unknown>;
const s=(v:unknown)=>typeof v==='string'?v:typeof v==='number'?String(v):'';
const arr=(v:unknown)=>Array.isArray(v)?v as Row[]:[];
const taka=(minor:unknown)=>{const n=Number(minor);return Number.isFinite(n)?'৳'+(n/100).toLocaleString('en-IN',{maximumFractionDigits:2}):'—';};
const clock=(m:unknown)=>{const n=Number(m);return Number.isFinite(n)?`${String(Math.floor(n/60)).padStart(2,'0')}:${String(n%60).padStart(2,'0')}`:'';};
const STATUS:Record<string,string>={present:'Present · উপস্থিত',late:'Late · দেরি',absent:'Absent · অনুপস্থিত',excused:'Excused · ছুটি'};
/** Guardian read-only view of one Student. No login; only the sections chosen by the institution for this link. */
export default async function GuardianShare({params}:{params:Promise<{token:string}>}){
 const {token}=await params;const h=await headers();const ip=(h.get('x-forwarded-for')??'').split(',')[0].trim()||'local';
 const d=rateLimited('share:'+ip,40)?null:await publicVerify('coaching_public_guardian_view',token);
 const status=s(d?.status)||'unavailable';
 if(status!=='valid')return <main className="verify-page"><section className="verify-card verify-bad"><p className="verify-kicker">{s(d?.institution)||'Student progress'}</p>
  <div className="verify-badge" aria-hidden="true">!</div><h1>{status==='expired'?'This link has expired':status==='revoked'?'This link was turned off':status==='invalid'?'Link not found':'Temporarily unavailable'}
  <small lang="bn">{status==='expired'?'লিংকের মেয়াদ শেষ হয়েছে':status==='revoked'?'লিংকটি বন্ধ করা হয়েছে':'লিংকটি পাওয়া যায়নি'}</small></h1><p className="verify-foot">Please ask the coaching centre for a new link.</p></section></main>;
 const att=d?.attendance as Row|undefined,fees=d?.fees as Row|undefined;
 return <main className="share-page">
  <header className="share-head"><p className="verify-kicker">{s(d?.institution)} · Guardian view · অভিভাবকের জন্য</p><h1>{s(d?.name)}</h1>
   <p>{[s(d?.className),arr(d?.batches).map(String).join(', ')].filter(Boolean).join(' · ')}</p>
   <p className="share-expiry">Link valid until {new Date(s(d?.expiresAt)).toLocaleString('en-GB',{timeZone:'Asia/Dhaka',dateStyle:'medium',timeStyle:'short'})} (Bangladesh time). Read-only.</p></header>
  {arr(d?.alerts).length>0&&<section className="share-card share-alerts" aria-label="Alerts"><h2>Needs attention · সতর্কবার্তা</h2><ul>{arr(d?.alerts).map((a,i)=>{const t=alertText(a);return <li key={i} className={'is-'+t.tone}><b>{t.title}</b><span lang="bn">{t.bn}</span>{t.detail&&<small>{t.detail}</small>}</li>;})}</ul></section>}
  {att&&<section className="share-card"><h2>Attendance · উপস্থিতি</h2>
   <ul className="share-rates">{arr(att.batches).map((b,i)=><li key={i}><b>{s(b.batch)}</b><span>{b.rate===null?'—':`${s(b.rate)}%`}</span><small>Present {s(b.present)} · Late {s(b.late)} · Absent {s(b.absent)} · Excused {s(b.excused)}</small></li>)}</ul>
   {arr(att.recent).length>0&&<table className="share-table"><caption>Recent classes</caption><thead><tr><th>Date</th><th>Batch</th><th>Status</th></tr></thead><tbody>{arr(att.recent).map((r,i)=><tr key={i}><td>{s(r.date)}</td><td>{s(r.batch)}</td><td>{STATUS[s(r.status)]??s(r.status)}</td></tr>)}</tbody></table>}</section>}
  {d?.results!==undefined&&<section className="share-card"><h2>Published results · ফলাফল</h2>{arr(d.results).length===0?<p>No published results yet.</p>:
   <table className="share-table"><thead><tr><th>Exam</th><th>Date</th><th>Marks</th></tr></thead><tbody>{arr(d.results).map((r,i)=><tr key={i}><td>{s(r.exam)}</td><td>{s(r.date)}</td><td>{r.absent?'Absent':`${s(r.marks)} / ${s(r.maxMarks)}`}</td></tr>)}</tbody></table>}</section>}
  {d?.routine!==undefined&&<section className="share-card"><h2>Next 7 days · রুটিন</h2>{arr(d.routine).length===0?<p>No classes scheduled in the next 7 days.</p>:
   <ul className="share-list">{arr(d.routine).map((r,i)=><li key={i}><b>{s(r.date)} {clock(r.startMinute)}</b> {s(r.batch)}{s(r.subject)?' · '+s(r.subject):''}{s(r.status)==='cancelled'?' (cancelled)':''}</li>)}</ul>}</section>}
  {fees&&<section className="share-card"><h2>Fees · বেতন</h2><p>Outstanding: <b>{taka(fees.totalMinor)}</b>{Number(fees.overdueMinor)>0?<> · from earlier months: <b>{taka(fees.overdueMinor)}</b></>:null}</p></section>}
  <p className="verify-foot">This page is a read-only link shared by the coaching centre. Anyone with the link can see it until it expires, so please do not forward it.
   <br/><span lang="bn">এই লিংক যার কাছে থাকবে সে মেয়াদ শেষ না হওয়া পর্যন্ত দেখতে পারবে — অনুগ্রহ করে অন্য কাউকে পাঠাবেন না।</span></p>
 </main>;
}
