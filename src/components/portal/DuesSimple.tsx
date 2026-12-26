'use client';
import {useEffect,useState} from 'react';
import {currentPeriod,managementRead} from '@/client/management-api';
import {PortalIcon} from './PortalPrimitives';
import {PortalScreen} from './PortalScreen';
import {CollectionCounter} from './OfficeFinance';
import {bn,banglaMonth,duesLine,takaBn,type DueRow} from './dues-simple-text';
import './v4-workspace.css';

type Result={rows:DueRow[];total:number;summary:{unpaid:number;partial:number;notBilled:number;overdue:number;outstandingMinor:string}};

/**
 * Payments → "কার বকেয়া" for non-technical staff (owner, 2026-12-26): one list, every batch, of who has not paid this
 * month, with the amount and one "টাকা নিন" button that opens the payment for that Student and that fee. The old
 * per-batch dues page (record a payment, waive a fee) is still there as "ব্যাচ ধরে বকেয়া" under Payments → আরও.
 */
export function DuesSimple({batches}:{batches:{id:string;name:string}[]}){
 const [period,setPeriod]=useState(currentPeriod()),[batchId,setBatchId]=useState(''),[search,setSearch]=useState(''),[query,setQuery]=useState('');
 const [data,setData]=useState<Result|null>(null),[error,setError]=useState(''),[reload,setReload]=useState(0),[collect,setCollect]=useState<DueRow|null>(null);
 useEffect(()=>{const t=setTimeout(()=>setQuery(search.trim()),250);return()=>clearTimeout(t);},[search]);
 useEffect(()=>{const c=new AbortController();
  managementRead<Result>('month-fee-status',{period,batchId,status:'due',q:query,limit:100,offset:0},'teacher',c.signal)
   .then(d=>{if(!c.signal.aborted){setData(d);setError('');}}).catch(()=>{if(!c.signal.aborted)setError('তালিকা আনা গেল না। একটু পরে আবার চেষ্টা করুন।');});
  return()=>c.abort();},[period,batchId,query,reload]);
 const months=[0,1,2].map(back=>{const [y,m]=currentPeriod().split('-').map(Number);const d=new Date(Date.UTC(y,m-1-back,1));return d.toISOString().slice(0,7);});
 const s=data?.summary;
 return <section className="v4 dues-simple" aria-label="কার বকেয়া">
  {collect&&<PortalScreen trail={[collect.name,'টাকা নিন']} kicker="টাকা নিন" title={collect.name} subtitle={<>{collect.studentNumber} · {collect.batchName} · {banglaMonth(period)}</>} onBack={()=>setCollect(null)} backLabel="তালিকায় ফিরুন">
   <CollectionCounter initialStudentId={collect.studentId} preselectDueId={collect.dueId??undefined} onDone={()=>{setCollect(null);setReload(v=>v+1);}}/>
  </PortalScreen>}
  <div className="dues-months" role="group" aria-label="মাস">{months.map(m=><button key={m} type="button" aria-pressed={m===period} className={m===period?'is-on':''} onClick={()=>setPeriod(m)}>{banglaMonth(m)}</button>)}</div>
  {s&&<p className="dues-total" aria-live="polite">{duesLine(s)}</p>}
  <label className="dues-search"><span className="sr-only">নাম বা ID দিয়ে খুঁজুন</span><PortalIcon name="search"/><input value={search} maxLength={100} onChange={e=>setSearch(e.target.value)} placeholder="নাম বা ID দিয়ে খুঁজুন"/></label>
  {batches.length>1&&<details className="dues-more-filter"><summary>ব্যাচ বাছুন{batchId?`: ${batches.find(b=>b.id===batchId)?.name??''}`:''}</summary>
   <div className="dues-batches"><button type="button" className={!batchId?'is-on':''} onClick={()=>setBatchId('')}>সব ব্যাচ</button>{batches.map(b=><button key={b.id} type="button" className={batchId===b.id?'is-on':''} onClick={()=>setBatchId(b.id)}>{b.name}</button>)}</div></details>}
  {error&&<p className="portal-alert" role="alert">{error}</p>}
  {data===null&&!error?<div className="v4-skeleton" aria-busy="true"><span/></div>
   :data&&data.rows.length===0?<p className="dues-empty">{query?'এই নামে কারো বকেয়া নেই।':'এই মাসে কারো বকেয়া নেই।'}</p>
   :<ul className="dues-list">{data?.rows.map(r=><li key={(r.dueId??'')+r.studentId+r.batchId}>
    <div><strong>{r.name}</strong><small>{r.studentNumber} · {r.batchName}</small>
     <span className={r.overdue?'dues-amt is-late':'dues-amt'}>বকেয়া {takaBn(r.outstandingMinor)}{r.status==='partial'?' (কিছু দিয়েছে)':''}{r.status==='not_billed'?' (বিল হয়নি)':''}{r.overdue?' · তারিখ পার':''}</span></div>
    <button type="button" className="portal-primary" onClick={()=>setCollect(r)}>টাকা নিন</button></li>)}</ul>}
  {data&&data.total>data.rows.length&&<p className="dues-empty">আরও {bn(data.total-data.rows.length)} জন আছে। নাম লিখে খুঁজুন বা ব্যাচ বাছুন।</p>}
 </section>;
}
