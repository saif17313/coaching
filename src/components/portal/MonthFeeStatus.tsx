'use client';
import {useEffect,useState} from 'react';
import {currentPeriod,managementRead,periodLabel,taka} from '@/client/management-api';
import {PortalEmpty,PortalIcon} from './PortalPrimitives';
import {MonthPicker} from './MonthPicker';
import {StudentFace} from './ProfileAvatar';
import {PortalScreen} from './PortalScreen';
import {CollectionCounter} from './OfficeFinance';
import './month-fee-status.css';

type Status='paid'|'partial'|'unpaid'|'not_billed'|'waived'|'break'|'off';
type Row={studentId:string;name:string;studentNumber:string;className:string;hasPhoto:boolean;gender:string;batchId:string;batchName:string;batchCode:string;
 dueId:string|null;amountMinor:string;paidMinor:string;waivedMinor:string;outstandingMinor:string;status:Status;overdue:boolean;dueOn:string|null;lastPaidAt:string|null};
type Result={period:string;rows:Row[];total:number;limit:number;offset:number;summary:{students:number;rows:number;paid:number;partial:number;unpaid:number;notBilled:number;
 waived:number;onBreak:number;off:number;overdue:number;expectedMinor:string;collectedMinor:string;outstandingMinor:string}};
export const MONTH_STATUS:Record<Status,{label:string;bn:string;tone:string}>={
 paid:{label:'Paid',bn:'পরিশোধিত',tone:'paid'},partial:{label:'Partly paid',bn:'আংশিক',tone:'partial'},unpaid:{label:'Not paid',bn:'বাকি',tone:'unpaid'},
 not_billed:{label:'Not billed yet',bn:'বিল হয়নি',tone:'unpaid'},waived:{label:'Waived',bn:'মওকুফ',tone:'muted'},
 break:{label:'On break',bn:'বিরতি',tone:'muted'},off:{label:'No fee this month',bn:'ফি নেই',tone:'muted'}};
const VIEWS=[['due','Not paid','বাকি'],['paid','Paid','পরিশোধিত'],['','Everyone','সবাই']] as const;
function csvCell(value:unknown){const text=String(value??'');return '"'+text.replace(/^[\s\uFEFF]*([=+@\-])/,"'$1").replaceAll('"','""')+'"';}
const plain=(minor:string)=>{const v=BigInt(minor);return (v/100n).toString()+(v%100n?'.'+(v%100n).toString().padStart(2,'0'):'');};

/** Payments → Paid / not paid: every Student for one month, across all batches or one batch, paid ones and the rest. */
export function MonthFeeStatus({batches,initialBatch='',onOpenStudent}:{batches:{id:string;name:string}[];initialBatch?:string;onOpenStudent?:(id:string)=>void}){
 const [period,setPeriod]=useState(currentPeriod()),[batchId,setBatchId]=useState(initialBatch),[view,setView]=useState<string>('due'),[search,setSearch]=useState(''),[query,setQuery]=useState(''),[offset,setOffset]=useState(0);
 const [data,setData]=useState<Result|null>(null),[loading,setLoading]=useState(true),[error,setError]=useState(''),[reload,setReload]=useState(0),[collect,setCollect]=useState<Row|null>(null),[busy,setBusy]=useState(false);
 const limit=100;
 useEffect(()=>{const t=setTimeout(()=>{setQuery(search.trim());setOffset(0);},250);return()=>clearTimeout(t);},[search]);
 useEffect(()=>{const c=new AbortController();void Promise.resolve().then(()=>{if(!c.signal.aborted){setLoading(true);setError('');}});
  managementRead<Result>('month-fee-status',{period,batchId,status:view,q:query,limit,offset},'teacher',c.signal).then(d=>{if(!c.signal.aborted)setData(d);})
   .catch(e=>{if(!c.signal.aborted)setError((e as Error).message);}).finally(()=>{if(!c.signal.aborted)setLoading(false);});
  return()=>c.abort();},[period,batchId,view,query,offset,reload]);
 const s=data?.summary,notPaid=s?s.unpaid+s.partial+s.notBilled:0,billedPeople=s?s.paid+notPaid:0,rate=s&&billedPeople?Math.round(s.paid*100/billedPeople):0;
 const showBatch=!batchId;
 async function download(){setBusy(true);setError('');try{const rows:Row[]=[];for(let off=0;;off+=200){const d=await managementRead<Result>('month-fee-status',{period,batchId,status:view,q:query,limit:200,offset:off});rows.push(...d.rows);if(off+200>=d.total)break;}
  const lines=[['Month','Student ID','Student','Class','Batch','Status','Fee BDT','Paid BDT','Still due BDT'],...rows.map(r=>[periodLabel(period),r.studentNumber,r.name,r.className,r.batchName,MONTH_STATUS[r.status].label,plain(r.amountMinor),plain(r.paidMinor),plain(r.outstandingMinor)])];
  const blob=new Blob(['\uFEFF'+lines.map(l=>l.map(csvCell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}),url=URL.createObjectURL(blob),a=document.createElement('a');
  a.href=url;a.download=`fees-${period}${batchId?'-'+(batches.find(b=>b.id===batchId)?.name??'batch').replace(/[^\w-]+/g,'-'):''}-${view||'all'}.csv`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
  catch(e){setError((e as Error).message);}finally{setBusy(false);}}
 return <section className="mfs" aria-label="Paid and not paid Students by month">
  <div className="premium-filterbar mfs-filters">
   <label className="mgmt-filter" title="Month"><span className="sr-only">Month</span><MonthPicker label="Month" value={period} onChange={v=>{if(v){setPeriod(v);setOffset(0);}}}/></label>
   <select aria-label="Batch" value={batchId} onChange={e=>{setBatchId(e.target.value);setOffset(0);}}><option value="">All batches</option>{batches.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select>
   <label className="premium-search"><span className="sr-only">Search Students</span><PortalIcon name="search"/><input value={search} maxLength={100} onChange={e=>setSearch(e.target.value)} placeholder="Name, Student ID, phone or batch…"/></label>
  </div>
  {s&&<div className="mfs-summary" aria-live="polite">
   <div className="mfs-big is-good"><small>Paid · পরিশোধিত</small><strong>{s.paid}</strong><span>{rate}% of {billedPeople} {billedPeople===1?'Student':'Students'}</span></div>
   <div className="mfs-big is-bad"><small>Not paid · বাকি</small><strong>{notPaid}</strong><span>{s.partial} partly paid{s.notBilled?` · ${s.notBilled} not billed yet`:''}</span></div>
   <div className="mfs-big"><small>Collected · {periodLabel(period)}</small><strong>{taka(s.collectedMinor)}</strong><span>of {taka(s.expectedMinor)} billed</span></div>
   <div className="mfs-big is-bad"><small>Still due</small><strong>{taka(s.outstandingMinor)}</strong><span>{s.overdue} past the payment day</span></div>
  </div>}
  <div className="mfs-bar">
   <div className="of-tabs mfs-tabs" role="tablist" aria-label="Show">{VIEWS.map(([key,label,bn])=><button key={key} type="button" role="tab" aria-selected={view===key} className={view===key?'is-on':''} onClick={()=>{setView(key);setOffset(0);}}>
    {label} <span className="mfs-bn">{bn}</span><b>{s?key==='due'?notPaid:key==='paid'?s.paid:s.rows:'·'}</b></button>)}</div>
   <button type="button" className="portal-secondary" disabled={busy||!data?.total} onClick={()=>void download()}>{busy?'Preparing…':'Download list (CSV)'}</button>
  </div>
  {s&&(s.onBreak>0||s.off>0||s.waived>0)&&view===''&&<p className="mgmt-hint">{[s.onBreak&&`${s.onBreak} on break`,s.off&&`${s.off} in a month with billing off`,s.waived&&`${s.waived} waived`].filter(Boolean).join(' · ')} — they owe nothing this month.</p>}
  {s&&s.notBilled>0&&<p className="mgmt-hint">“Not billed yet”: in the batch, but this month’s fee is not on their bill yet. Collect adds it while you take the money (or bill the month from the batch).</p>}
  {error&&<div className="premium-error" role="alert">{error} <button className="portal-secondary" onClick={()=>setReload(v=>v+1)}>Retry</button></div>}
  <div className="premium-surface" aria-busy={loading}>
   {loading&&!data?<div className="portal-loading" role="status"><span className="portal-spinner"/>Loading…</div>
   :data?.rows.length?<ul className="mfs-list">{data.rows.map(r=>{const st=MONTH_STATUS[r.status];return <li key={r.studentId+r.batchId} className={'mfs-row is-'+st.tone}>
    <StudentFace studentId={r.studentId} name={r.name} size={44} zoomable caption={r.studentNumber} known={{hasPhoto:r.hasPhoto,gender:r.gender}}/>
    <div className="mfs-who">{onOpenStudent?<button type="button" className="mfs-name" onClick={()=>onOpenStudent(r.studentId)}>{r.name}</button>:<strong className="mfs-name">{r.name}</strong>}
     <small>{r.studentNumber||'No ID'}{r.className?` · ${r.className}`:''}</small>{showBatch&&<small className="mfs-batch">{r.batchName}</small>}</div>
    <div className="mfs-money">{r.status==='paid'?<><strong>{taka(r.paidMinor)}</strong><small>{r.lastPaidAt?'paid '+new Date(r.lastPaidAt).toLocaleDateString('en-GB',{timeZone:'Asia/Dhaka'}):'paid'}</small></>
     :r.status==='unpaid'||r.status==='partial'?<><strong>{taka(r.outstandingMinor)}</strong><small>{r.status==='partial'?`due · ${taka(r.paidMinor)} paid`:'due'}{r.overdue?' · overdue':''}</small></>
     :r.status==='not_billed'?<><strong>—</strong><small>no bill yet</small></>:<small>nothing due</small>}</div>
    <span className="mfs-badge" data-tone={st.tone} title={st.bn}>{st.label}</span>
    <div className="mfs-act">{(r.status==='unpaid'||r.status==='partial'||r.status==='not_billed')&&<button type="button" className="portal-primary" onClick={()=>setCollect(r)}>Collect</button>}</div>
   </li>;})}</ul>
   :!error&&<PortalEmpty icon="finance" title={view==='due'?'Everyone has paid':'No Students here'} detail={view==='due'?`No unpaid fees for ${periodLabel(period)}${batchId?' in this batch':''}.`:'Try another month, batch or search.'}/>}
   {data&&data.total>limit&&<div className="premium-pagination"><span>Showing {data.offset+1}–{Math.min(data.offset+limit,data.total)} of {data.total}</span><div><button className="portal-secondary" disabled={offset===0} onClick={()=>setOffset(v=>Math.max(0,v-limit))}>‹</button><button className="portal-secondary" disabled={offset+limit>=data.total} onClick={()=>setOffset(v=>v+limit)}>›</button></div></div>}
  </div>
  {collect&&<PortalScreen trail={[collect.name,'Collect']} kicker="COLLECT FEES" title="Collect fees" subtitle={<>{collect.name}{collect.studentNumber?` · ${collect.studentNumber}`:''} · {collect.batchName} · {periodLabel(period)}</>} onBack={()=>setCollect(null)}>
   <CollectionCounter initialStudentId={collect.studentId} preselectDueId={collect.dueId??undefined} onDone={()=>{setCollect(null);setReload(v=>v+1);}}/>
  </PortalScreen>}
 </section>;
}
