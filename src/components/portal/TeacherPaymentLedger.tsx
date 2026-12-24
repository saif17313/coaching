'use client';
import {readApiJson} from '@/client/api-response.mjs';
import {Fragment,useEffect,useState} from 'react';
import {PortalEmpty,PortalIcon,PortalMetric} from './PortalPrimitives';
import {currentPeriod,managementRead,periodLabel,taka} from '@/client/management-api';
import {PortalScreen} from './PortalScreen';
import {CollectionCounter} from './OfficeFinance';
import {MonthPicker} from './MonthPicker';
import {MonthFeeStatus} from './MonthFeeStatus';
import {StudentFace} from './ProfileAvatar';

type Payment={id:string;amountMinor:string;method:'cash'|'bank'|'mobile_banking';reference:string;createdAt:string;receiptNumber:string|null};
type Row={dueId:string;period:string;dueOn:string;label:string;batchId:string;batchName:string;batchCode:string;studentId:string;studentName:string;admissionRoll:string|null;amountMinor:string;paidMinor:string;waivedMinor:string;refundedMinor:string;correctedMinor:string;outstandingMinor:string;status:'paid'|'partial'|'unpaid'|'waived';overdue:boolean;payments:Payment[]};
type Ledger={rows:Row[];total:number;limit:number;offset:number;summary:{expectedMinor:string;collectedMinor:string;waivedMinor:string;outstandingMinor:string;paid:number;partial:number;unpaid:number;waived:number;overdue:number;methods:{cash:string;bank:string;mobileBanking:string}}};
const STATUS:Record<Row['status'],{label:string;tone:string}>={paid:{label:'Paid',tone:'active'},partial:{label:'Partially paid',tone:'pending'},unpaid:{label:'Unpaid',tone:'rejected'},waived:{label:'Waived',tone:'completed'}};
const METHOD:Record<Payment['method'],string>={cash:'Cash',bank:'Bank transfer',mobile_banking:'bKash / Nagad / other mobile banking'};

export async function openReceipt(paymentId:string){
 const endpoint=`/api/v1/teacher/payments/${paymentId}/receipt`;
 const issued=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json','x-musa-ui':'1'},body:'{}'});
 if(!issued.ok){const body=await readApiJson(issued).catch(()=>null);throw new Error(body?.error?.code??'Receipt could not be issued.');}
 const response=await fetch(endpoint,{cache:'no-store'});
 if(!response.ok||!response.headers.get('content-type')?.startsWith('application/pdf'))throw new Error('Receipt PDF could not be downloaded.');
 const url=URL.createObjectURL(await response.blob());window.open(url,'_blank','noopener');setTimeout(()=>URL.revokeObjectURL(url),60000);
}

type LedgerProps={studentId?:string;batchId?:string;initialBatch?:string;batches?:{id:string;name:string}[];compact?:boolean;onOpenStudent?:(id:string)=>void};
/** Payments page: "Paid / not paid" for a month (every Student, all batches or one) and the full payment history.
 * One Student's or one batch's embedded ledger shows the history only. */
export function TeacherPaymentLedger(props:LedgerProps){
 const [view,setView]=useState<'month'|'history'>('month');
 if(props.studentId||props.batchId||props.compact)return <PaymentHistory {...props}/>;
 return <div className="mfs-page">
  <div className="v4-segment mfs-switch" role="tablist" aria-label="Payments view">
   <button type="button" role="tab" aria-selected={view==='month'} className={view==='month'?'is-on':''} onClick={()=>setView('month')}>Paid / not paid by month · মাসিক</button>
   <button type="button" role="tab" aria-selected={view==='history'} className={view==='history'?'is-on':''} onClick={()=>setView('history')}>Payment history & receipts</button>
  </div>
  {view==='month'?<MonthFeeStatus batches={props.batches??[]} initialBatch={props.initialBatch} onOpenStudent={props.onOpenStudent}/>:<PaymentHistory {...props}/>}
 </div>;
}

/** Teacher-wide (or one Student's) tuition ledger: every monthly due with its separate payments and receipts. */
function PaymentHistory({studentId,batchId:fixedBatch,initialBatch,batches=[],compact=false}:LedgerProps){
 const [period,setPeriod]=useState(studentId?'':currentPeriod()),[batchId,setBatchId]=useState(fixedBatch??initialBatch??''),[status,setStatus]=useState(''),[method,setMethod]=useState(''),[search,setSearch]=useState(''),[query,setQuery]=useState(''),[offset,setOffset]=useState(0);
 const [data,setData]=useState<Ledger|null>(null),[loading,setLoading]=useState(true),[error,setError]=useState(''),[reload,setReload]=useState(0),[open,setOpen]=useState(''),[paying,setPaying]=useState<Row|null>(null),[notice,setNotice]=useState('');
 const limit=compact?20:50;
 useEffect(()=>{const timer=setTimeout(()=>{setQuery(search.trim());setOffset(0);},250);return()=>clearTimeout(timer);},[search]);
 useEffect(()=>{const controller=new AbortController();void Promise.resolve().then(()=>{if(!controller.signal.aborted){setLoading(true);setError('');}});
  managementRead<Ledger>('payment-ledger',{period,batchId,status,method,q:query,studentId,limit,offset},'teacher',controller.signal).then(next=>{if(!controller.signal.aborted)setData(next);}).catch(e=>{if(!controller.signal.aborted)setError(e.message);}).finally(()=>{if(!controller.signal.aborted)setLoading(false);});
  return()=>controller.abort();},[period,batchId,status,method,query,studentId,offset,limit,reload]);
 const s=data?.summary,collectedRate=s&&BigInt(s.expectedMinor)>0n?Number(BigInt(s.collectedMinor)*100n/BigInt(s.expectedMinor)):0;
 async function receipt(id:string){setError('');try{await openReceipt(id);}catch(e){setError((e as Error).message);}}
 return <section className={'mgmt-ledger'+(compact?' is-compact':'')} aria-label={studentId?'Student payment history':'Tuition fees & payments'}>
  <div className="premium-filterbar">
   {!studentId&&<label className="premium-search"><span className="sr-only">Search payment history</span><PortalIcon name="search"/><input value={search} maxLength={100} onChange={e=>setSearch(e.target.value)} placeholder="Search name, Student ID or batch…"/></label>}
   <label className="mgmt-filter" title="Billing month"><span className="sr-only">Billing month</span><MonthPicker label="Billing month" optional placeholder="All months" value={period} onChange={v=>{setPeriod(v);setOffset(0);}}/></label>
   {period&&<button className="portal-text-button" onClick={()=>{setPeriod('');setOffset(0);}}>All months</button>}
   {!fixedBatch&&batches.length>0&&<select aria-label="Batch filter" value={batchId} onChange={e=>{setBatchId(e.target.value);setOffset(0);}}><option value="">All batches</option>{batches.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select>}
   <select aria-label="Payment status filter" value={status} onChange={e=>{setStatus(e.target.value);setOffset(0);}}><option value="">All statuses</option><option value="paid">Paid</option><option value="partial">Partially paid</option><option value="unpaid">Unpaid</option><option value="overdue">Overdue</option><option value="waived">Waived</option><option value="refunded">Refunded</option></select>
   {!compact&&<select aria-label="Payment method filter" value={method} onChange={e=>{setMethod(e.target.value);setOffset(0);}}><option value="">All methods</option><option value="cash">Cash</option><option value="bank">Bank transfer</option><option value="mobile_banking">bKash / Nagad / other mobile banking</option></select>}
  </div>
  {s&&<div className="premium-metrics"><PortalMetric icon="finance" label={period?`Total fees · ${periodLabel(period)}`:'Total fees'} value={taka(s.expectedMinor)} detail={`${data!.total} billing record(s)`}/><PortalMetric icon="results" label="Collected" value={taka(s.collectedMinor)} detail={`${collectedRate}% collection rate`}/><PortalMetric icon="clock" label="Remaining fees due" value={taka(s.outstandingMinor)} detail={`${s.overdue} overdue · ${taka(s.waivedMinor)} waived`}/><PortalMetric icon="students" label="Payment status" value={`${s.paid} paid`} detail={`${s.partial} partial · ${s.unpaid} unpaid`}/></div>}
  {s&&!compact&&<p className="mgmt-hint">By method: cash {taka(s.methods.cash)} · bank {taka(s.methods.bank)} · mobile banking {taka(s.methods.mobileBanking)}</p>}
  {notice&&<div className="mgmt-notice" role="status">{notice}<button className="portal-text-button" onClick={()=>setNotice('')} aria-label="Dismiss">✕</button></div>}
  {error&&<div className="premium-error" role="alert">{error} <button className="portal-secondary" onClick={()=>setReload(v=>v+1)}>Retry</button></div>}
  <div className="premium-surface premium-directory-surface" aria-busy={loading}>
   {loading&&!data?<div className="portal-loading" role="status"><span className="portal-spinner"/>Loading payment history…</div>:data?.rows.length?<div className="premium-table-wrap" tabIndex={0} role="region" aria-label="Payment records"><table className="premium-table mgmt-ledger-table"><thead><tr>{!studentId&&<th>Student</th>}<th>Month / batch</th><th>Total fees</th><th>Paid</th><th>Remaining due</th><th>Status</th><th>Actions</th></tr></thead>
    <tbody>{data.rows.map(r=><Fragment key={r.dueId}><tr>{!studentId&&<td><div className="mfs-ledger-who"><StudentFace studentId={r.studentId} name={r.studentName} size={34}/><div><strong>{r.studentName}</strong><small>{r.admissionRoll??'Student ID unavailable'}</small></div></div></td>}<td>{periodLabel(r.period)}<small>{r.batchName} · due {r.dueOn}</small></td><td>{taka(r.amountMinor)}{r.waivedMinor!=='0'&&<small>waived {taka(r.waivedMinor)}</small>}</td><td>{taka(r.paidMinor)}<small>{r.payments.length} payment(s)</small></td><td><strong>{taka(r.outstandingMinor)}</strong></td>
     <td><span className="premium-badge" data-status={STATUS[r.status].tone}>{STATUS[r.status].label}</span>{r.overdue&&<small className="mgmt-overdue">Overdue</small>}</td>
     <td><div className="premium-table-actions">{r.status!=='paid'&&r.status!=='waived'&&<button className="portal-primary" onClick={()=>setPaying(r)}>Record payment</button>}<button className="portal-secondary" aria-expanded={open===r.dueId} onClick={()=>setOpen(open===r.dueId?'':r.dueId)}>{open===r.dueId?'Hide':'Payments'}</button></div></td></tr>
     {open===r.dueId&&<tr className="mgmt-ledger-detail"><td colSpan={studentId?6:7}>{r.payments.length?<ol>{r.payments.map((p,i)=><li key={p.id}><span>#{i+1} · {new Date(p.createdAt).toLocaleDateString('en-GB',{timeZone:'Asia/Dhaka'})} · {METHOD[p.method]}{p.reference?` · ${p.reference}`:''}</span><strong>{taka(p.amountMinor)}</strong><button className="portal-text-button" onClick={()=>void receipt(p.id)}>{p.receiptNumber?`Receipt ${p.receiptNumber}`:'Issue receipt'} ↗</button></li>)}</ol>:<p className="portal-muted">No payments yet for this month.</p>}{r.refundedMinor!=='0'&&<p className="mgmt-hint">Refunded {taka(r.refundedMinor)}</p>}</td></tr>}</Fragment>)}</tbody></table></div>
    :!error&&<PortalEmpty icon="finance" title="No billing records" detail={studentId?'This Student has no monthly dues yet.':'Generate a month from a batch (Batches → Manage → Monthly billing) or adjust the filters.'}/>}
   {data&&data.total>limit&&<div className="premium-pagination"><span>Showing {data.offset+1}–{Math.min(data.offset+limit,data.total)} of {data.total}</span><div><button className="portal-secondary" disabled={offset===0} onClick={()=>setOffset(v=>Math.max(0,v-limit))}>‹</button><button className="portal-secondary" disabled={offset+limit>=data.total} onClick={()=>setOffset(v=>v+limit)}>›</button></div></div>}
  </div>
  {paying&&<PaymentDialog row={paying} onClose={()=>setPaying(null)} onSaved={amount=>{setPaying(null);setNotice(`Payment of ${amount} recorded for ${paying.studentName}. Each payment keeps its own receipt.`);setOpen(paying.dueId);setReload(v=>v+1);}}/>}
 </section>;
}

/** Record payment: the Collect fees counter for this Student, with the clicked month already ticked. The office can
 * change the amount (partial payment), tick more months (several at once, including a part-paid earlier month) or bill a
 * month that is not billed yet. One posting, one receipt per month. */
function PaymentDialog({row,onClose,onSaved}:{row:Row;onClose:()=>void;onSaved:(amount:string)=>void}){
 return <PortalScreen trail={[row.studentName,'Record payment']} kicker="RECORD OFFLINE PAYMENT" title="Record payment" subtitle={<>{row.studentName}{row.admissionRoll?` · ${row.admissionRoll}`:''} · {row.batchName} · {periodLabel(row.period)}</>} onBack={onClose}>
  <CollectionCounter initialStudentId={row.studentId} preselectDueId={row.dueId} onDone={()=>onSaved('the selected fees')}/>
 </PortalScreen>;
}
