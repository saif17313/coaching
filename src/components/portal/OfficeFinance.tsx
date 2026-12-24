'use client';
import {useCallback,useEffect,useMemo,useRef,useState,type ReactNode} from 'react';
import {createPortal} from 'react-dom';
import {friendlyError,managementCommand,managementRead,taka,toMinor} from '@/client/management-api';
import {cameraErrorText,startScanner,studentTokenFrom,type ScannerError,type ScannerHandle} from '@/client/qr-scanner';
import {allocateOldestFirst} from '@/shared/allocation.mjs';
import {openReceipt} from './TeacherPaymentLedger';
import {dhakaToday} from './TeacherAttendance';
import './v4-workspace.css';
import './office-finance.css';
import {MonthPicker} from './MonthPicker';
import {StudentFace} from './ProfileAvatar';

type Method='cash'|'mobile_banking'|'bank';
const METHODS:{id:Method;label:string;bn:string}[]=[{id:'cash',label:'Cash',bn:'নগদ'},{id:'mobile_banking',label:'bKash / Nagad',bn:'মোবাইল ব্যাংকিং'},{id:'bank',label:'Bank',bn:'ব্যাংক'}];
const METHOD_LABEL:Record<string,string>={cash:'Cash',mobile_banking:'bKash / Nagad / mobile banking',bank:'Bank transfer'};
type Hit={studentId:string;name:string;studentNumber:string;className:string;accountStatus:string;outstandingMinor:string;pendingClaims:number};
type Due={dueId:string;batchName:string;billPeriod:string;label:string;dueOn:string;amountMinor:string;outstandingMinor:string;paidMinor:string;pendingClaimMinor:string;batchArchived:boolean;state:'unpaid'|'partial'|'overdue'|'partial-overdue'};
type StudentFees={studentId:string;name:string;studentNumber:string;className:string;dues:Due[];recent:{paymentId:string;amountMinor:string;method:string;reference:string;createdAt:string;batchName:string;billPeriod:string}[]};
type Posted={groupId:string;totalMinor:string;method:string;payments:{paymentId:string;dueId:string;amountMinor:string;balanceAfterMinor:string}[]};
type GroupReceipt={receipts:{receiptNumber:string;paymentId:string;batchName:string;billPeriod:string;paymentMinor:string;balanceMinor:string}[]};
const STATE:Record<Due['state'],{label:string;tone:string}>={unpaid:{label:'Unpaid',tone:'is-late'},partial:{label:'Partly paid',tone:'is-late'},overdue:{label:'Overdue',tone:'is-absent'},'partial-overdue':{label:'Partly paid · overdue',tone:'is-absent'}};
const monthName=(p:string)=>{const [y,m]=p.split('-').map(Number);return new Date(Date.UTC(y,m-1,1)).toLocaleString('en-GB',{month:'short',year:'numeric',timeZone:'UTC'});};
const when=(iso:string)=>new Date(iso).toLocaleString('en-GB',{timeZone:'Asia/Dhaka',dateStyle:'medium',timeStyle:'short'});
const minorText=(m:number)=>m%100?(m/100).toFixed(2):String(m/100);

/** Bottom sheet rendered into <body> so it always sits above the phone navigation. Escape closes it unless busy. */
function Sheet({labelId,onClose,children}:{labelId:string;onClose:()=>void;children:ReactNode}){
 useEffect(()=>{const key=(e:KeyboardEvent)=>{if(e.key==='Escape')onClose();};document.addEventListener('keydown',key);return()=>document.removeEventListener('keydown',key);},[onClose]);
 return createPortal(<div className="v4-sheet-backdrop of-sheet"><div className="v4-sheet" role="dialog" aria-modal="true" aria-labelledby={labelId}>{children}</div></div>,document.body);
}

/** Student picker: name / Student number / phone search, or scan the ID card QR. */
function StudentPicker({onPick}:{onPick:(id:string)=>void}){
 const [q,setQ]=useState(''),[hits,setHits]=useState<Hit[]>([]),[busy,setBusy]=useState(false),[error,setError]=useState(''),[searched,setSearched]=useState('');
 const [running,setRunning]=useState(false),video=useRef<HTMLVideoElement>(null),handle=useRef<ScannerHandle|null>(null),resolving=useRef(false);
 useEffect(()=>{const term=q.trim();if(term.length<2){const t=window.setTimeout(()=>setHits([]),0);return()=>window.clearTimeout(t);}
  const c=new AbortController();const t=window.setTimeout(()=>{setBusy(true);managementRead<Hit[]>('collection-search',{q:term},'teacher',c.signal)
   .then(h=>{if(!c.signal.aborted){setHits(h);setError('');setSearched(term);}}).catch(e=>{if(!c.signal.aborted)setError(friendlyError((e as Error).message));}).finally(()=>{if(!c.signal.aborted)setBusy(false);});},250);
  return()=>{c.abort();window.clearTimeout(t);};},[q]);
 const resolve=useCallback(async(value:string)=>{const token=studentTokenFrom(value);if(!token||resolving.current)return;resolving.current=true;
  try{const r=await managementRead<{studentId:string}>('resolve-token',{token});handle.current?.stop();setRunning(false);onPick(r.studentId);}
  catch(e){setError(friendlyError((e as Error).message));}finally{resolving.current=false;}},[onPick]);
 const start=async()=>{if(!video.current)return;setError('');handle.current?.stop();
  handle.current=await startScanner(video.current,v=>void resolve(v),code=>{setError(cameraErrorText(code as ScannerError));setRunning(false);});setRunning(true);};
 useEffect(()=>()=>{handle.current?.stop();},[]);
 return <div className="of-picker">
  <label className="v4-search"><span className="of-label">Find Student · শিক্ষার্থী খুঁজুন</span>
   <input type="search" value={q} onChange={e=>setQ(e.target.value)} placeholder="Name, Student number or phone" autoComplete="off" enterKeyHint="search"/></label>
  <div className={'v4-camera of-camera'+(running?' is-live':'')}><video ref={video} muted playsInline aria-label="Camera preview"/>{running&&<div className="v4-camera-frame" aria-hidden="true"/>}
   {!running&&<div className="v4-camera-idle"><button type="button" className="portal-secondary" onClick={()=>void start()}>Scan ID card QR</button></div>}</div>
  {running&&<button type="button" className="portal-secondary" onClick={()=>{handle.current?.stop();setRunning(false);}}>Stop camera</button>}
  {error&&<div className="portal-alert" role="alert">{error}</div>}
  {busy&&<div className="v4-skeleton" aria-hidden="true"/>}
  {!busy&&q.trim().length>=2&&searched===q.trim()&&hits.length===0&&!error&&<p className="v4-empty">No Student found. Try the Student number or a phone number.</p>}
  <ul className="v4-rows" aria-label="Search results">{hits.map(h=><li key={h.studentId}><button type="button" className="v4-row v4-row-button of-hit" onClick={()=>onPick(h.studentId)}>
   <StudentFace studentId={h.studentId} name={h.name} size={40}/>
   <span className="v4-row-name"><strong>{h.name}</strong><small>{h.studentNumber||'No number'}{h.className?' · '+h.className:''}{h.accountStatus!=='active'?' · '+h.accountStatus:''}</small></span>
   <span className="of-due">{BigInt(h.outstandingMinor)>0n?<><b>{taka(h.outstandingMinor)}</b><small>due</small></>:<small>No dues</small>}{h.pendingClaims>0&&<small className="of-warn">{h.pendingClaims} report{h.pendingClaims>1?'s':''} waiting</small>}</span>
  </button></li>)}</ul>
 </div>;
}

/** U09 + A10: quick collection counter. One interaction can pay several dues (any batches) in one atomic posting. */
export function CollectionCounter({initialStudentId,preselectDueId,onDone}:{initialStudentId?:string;preselectDueId?:string;onDone?:()=>void}={}){
 const [studentId,setStudentId]=useState<string|null>(initialStudentId??null),[fees,setFees]=useState<StudentFees|null>(null),[error,setError]=useState(''),[loading,setLoading]=useState(false),[version,setVersion]=useState(0);
 const [received,setReceived]=useState(''),[alloc,setAlloc]=useState<Record<string,string>>({}),[method,setMethod]=useState<Method>('cash'),[reference,setReference]=useState(''),[note,setNote]=useState('');
 const [review,setReview]=useState(false),[posting,setPosting]=useState(false),[posted,setPosted]=useState<Posted|null>(null),[receipt,setReceipt]=useState<GroupReceipt|null>(null);
 // One operation id per exact payment: a retry after a network error replays safely; any change gets a new id.
 const opId=useRef<{key:string;id:string}|null>(null);
 useEffect(()=>{if(!studentId)return;let live=true;Promise.resolve().then(()=>{if(live){setLoading(true);setError('');}});
  managementRead<StudentFees>('collection-student',{studentId}).then(f=>{if(live){setFees(f);const pre=preselectDueId?f.dues.find(d=>d.dueId===preselectDueId):undefined;
   // Opened from a month in Payment history: that month is ticked with its full balance (change it for a partial payment).
   if(pre){setAlloc({[pre.dueId]:minorText(Number(pre.outstandingMinor))});setReceived(minorText(Number(pre.outstandingMinor)));}else{setAlloc({});setReceived('');}}}).catch(e=>{if(live)setError(friendlyError((e as Error).message));}).finally(()=>{if(live)setLoading(false);});
  return()=>{live=false;};},[studentId,version,preselectDueId]);
 const open=useMemo(()=>(fees?.dues??[]).filter(d=>!d.batchArchived),[fees]);
 const lines=useMemo(()=>open.map(d=>({due:d,minor:alloc[d.dueId]?toMinor(alloc[d.dueId]):0})).filter(l=>l.minor!==0),[open,alloc]);
 const total=lines.reduce((n,l)=>n+(l.minor??0),0),receivedMinor=toMinor(received);
 const invalid=lines.some(l=>l.minor===null||(l.minor??0)>Number(l.due.outstandingMinor));
 const mismatch=receivedMinor!==null&&receivedMinor!==total;
 const refOk=method==='cash'||reference.trim().length>=3;
 const canReview=lines.length>0&&!invalid&&total>0&&!mismatch&&refOk&&receivedMinor!==null;
 function fill(){const m=toMinor(received);if(m===null){setError('Enter the amount received first, e.g. 1500.');return;}setError('');
  const plan=allocateOldestFirst(open.map(d=>({id:d.dueId,outstanding:Number(d.outstandingMinor)})),m);
  setAlloc(Object.fromEntries(plan.allocations.map(a=>[a.id,minorText(a.amount)])));
  if(plan.unallocated>0)setError(`৳${minorText(plan.unallocated)} is more than all dues together. Collect only the amount due — advance payments are not recorded here.`);}
 function sync(next:Record<string,string>){const sum=Object.values(next).reduce((n,v)=>n+(toMinor(v)??0),0);setReceived(sum?minorText(sum):'');}
 function toggle(d:Due,on:boolean){setAlloc(a=>{const n={...a};if(on)n[d.dueId]=minorText(Number(d.outstandingMinor));else delete n[d.dueId];sync(n);return n;});}
 async function post(){if(!fees||posting)return;setPosting(true);setError('');
  const body={studentId:fees.studentId,allocations:lines.map(l=>({dueId:l.due.dueId,amountMinor:l.minor as number})),totalMinor:total,method,reference:reference.trim(),...(note.trim()?{note:note.trim()}:{})};
  const key=JSON.stringify(body);if(opId.current?.key!==key)opId.current={key,id:crypto.randomUUID()};
  try{const r=await managementCommand<Posted>('collect-payment',body,opId.current.id);
   setPosted(r);setReview(false);opId.current=null;
   managementRead<GroupReceipt>('collection-receipt',{groupId:r.groupId}).then(setReceipt).catch(()=>setReceipt(null));
  }catch(e){setError(friendlyError((e as Error).message));}
  finally{setPosting(false);}}
 function reset(keepStudent:boolean){setPosted(null);setReceipt(null);setReview(false);setReference('');setNote('');setMethod('cash');setReceived('');setAlloc({});opId.current=null;
  if(keepStudent)setVersion(v=>v+1);else{setStudentId(null);setFees(null);}}

 if(!studentId)return <section className="v4 of" aria-labelledby="of-title"><header className="v4-head"><div><span className="portal-kicker">COLLECT FEES · বেতন আদায়</span><h3 id="of-title">Collect a payment</h3>
  <p>Find the Student, choose the fees being paid, then post once. A receipt is issued for every fee paid.</p></div></header><StudentPicker onPick={setStudentId}/></section>;
 if(posted)return <section className="v4 of" aria-labelledby="of-done"><div className="of-done" role="status">
  <span className="of-done-mark" aria-hidden="true">✓</span><h3 id="of-done">{taka(posted.totalMinor)} received from {fees?.name}</h3>
  <p>{METHOD_LABEL[posted.method]} · {posted.payments.length} fee{posted.payments.length>1?'s':''} paid. Recorded in the ledger.</p></div>
  <ul className="v4-rows">{(receipt?.receipts??[]).map(r=><li key={r.paymentId} className="v4-row has-present of-receipt"><span className="v4-row-name"><strong>{r.batchName} · {monthName(r.billPeriod)}</strong>
   <small>{r.receiptNumber} · paid {taka(r.paymentMinor)} · {BigInt(r.balanceMinor)>0n?`still due ${taka(r.balanceMinor)}`:'fully paid'}</small></span>
   <button type="button" className="portal-secondary" onClick={()=>void openReceipt(r.paymentId).catch(e=>setError((e as Error).message))}>Receipt PDF</button></li>)}</ul>
  {!receipt&&<p className="v4-empty">Preparing receipts…</p>}
  {error&&<div className="portal-alert" role="alert">{error}</div>}
  <div className="v4-idcard-actions"><button type="button" className="portal-primary" onClick={()=>onDone?onDone():reset(false)}>{onDone?'Continue':'Next Student'}</button><button type="button" className="portal-secondary" onClick={()=>reset(true)}>Same Student again</button></div>
 </section>;
 return <section className="v4 of" aria-labelledby="of-student">
  <header className="v4-head of-student-head"><div><span className="portal-kicker">COLLECT FEES</span><h3 id="of-student">{fees?.name??'Loading…'}</h3>
   {fees&&<p>{fees.studentNumber}{fees.className?' · '+fees.className:''}</p>}</div>{!initialStudentId&&<button type="button" className="portal-secondary" onClick={()=>reset(false)}>Change Student</button>}</header>
  {loading&&<div className="v4-skeleton" aria-hidden="true"/>}
  {fees&&open.length===0&&<p className="v4-empty">No unpaid fees for this Student. Monthly fees appear here after they are generated in Operations → Monthly fee setup.</p>}
  {fees&&open.length>0&&<>
   <label className="of-received"><span className="of-label">Amount received (৳) · প্রাপ্ত টাকা</span>
    <span className="of-received-row"><input inputMode="decimal" value={received} onChange={e=>setReceived(e.target.value)} placeholder="e.g. 2500" aria-describedby="of-received-help"/>
     <button type="button" className="portal-secondary" onClick={fill}>Fill oldest first</button></span>
    <small id="of-received-help">Oldest fees are paid first. You can change each amount below.</small></label>
   <ul className="v4-rows of-dues" aria-label="Unpaid fees">{open.map(d=>{const on=d.dueId in alloc,m=on?toMinor(alloc[d.dueId]):0,over=m!==null&&(m??0)>Number(d.outstandingMinor);
    return <li key={d.dueId} className={'v4-row of-due-row'+(on?' has-present':'')}>
     <input type="checkbox" checked={on} onChange={e=>toggle(d,e.target.checked)} aria-label={`Pay ${d.batchName} ${monthName(d.billPeriod)}`}/>
     <span className="v4-row-name"><strong>{d.batchName} · {monthName(d.billPeriod)}</strong>
      <small><span className={'v4-chip '+STATE[d.state].tone}>{STATE[d.state].label}</span>{d.label} · due {taka(d.outstandingMinor)} of {taka(d.amountMinor)}</small>
      {BigInt(d.pendingClaimMinor)>0n&&<small className="of-warn">Student reported paying {taka(d.pendingClaimMinor)} for this fee — check Payment verification first.</small>}</span>
     {on&&<label className="of-line"><span className="sr-only">Amount for {d.batchName} {monthName(d.billPeriod)}</span><input inputMode="decimal" value={alloc[d.dueId]} aria-invalid={over||m===null}
      onChange={e=>setAlloc(a=>{const n={...a,[d.dueId]:e.target.value};sync(n);return n;})}/>{over&&<small className="of-warn">More than due</small>}</label>}
    </li>;})}</ul>
   <BillMonth studentId={fees.studentId} onBilled={()=>setVersion(v=>v+1)}/>
   <div className="of-method"><span className="of-label">Method</span><div className="v4-segment of-seg" role="radiogroup" aria-label="Payment method">{METHODS.map(m=><button key={m.id} type="button" role="radio" aria-checked={method===m.id} className={method===m.id?'is-on':''} onClick={()=>setMethod(m.id)}>{m.label}<small>{m.bn}</small></button>)}</div></div>
   {method!=='cash'&&<label className="v4-reason">Transaction ID / reference (required)<input value={reference} maxLength={120} onChange={e=>setReference(e.target.value)} placeholder="e.g. 8N7A6B5C4D" autoComplete="off"/></label>}
   <label className="v4-reason">Note (optional)<input value={note} maxLength={300} onChange={e=>setNote(e.target.value)} placeholder="e.g. Paid by father"/></label>
   {error&&<div className="portal-alert" role="alert">{error}</div>}
   <div className="v4-sticky-actions of-total"><span><small>Total for selected fees</small><strong>{taka(total)}</strong>
    {mismatch&&<small className="of-warn">Received {taka(receivedMinor??0)} — amounts must match</small>}{!refOk&&<small className="of-warn">Add the transaction ID</small>}</span>
    <button type="button" className="portal-primary" disabled={!canReview} onClick={()=>{setError('');setReview(true);}}>Review {taka(total)}</button></div>
  </>}
  {review&&fees&&<Sheet labelId="of-review" onClose={()=>{if(!posting)setReview(false);}}>
   <h4 id="of-review">Confirm payment · নিশ্চিত করুন</h4>
   <p><strong>{fees.name}</strong> paid <strong>{taka(total)}</strong> by {METHOD_LABEL[method]}{reference.trim()?` (${reference.trim()})`:''}.</p>
   <ul className="of-review-list">{lines.map(l=><li key={l.due.dueId}><span>{l.due.batchName} · {monthName(l.due.billPeriod)}</span><b>{taka(l.minor??0)}</b>
    <small>{Number(l.due.outstandingMinor)-(l.minor??0)>0?`${taka(Number(l.due.outstandingMinor)-(l.minor??0))} will still be due`:'fully paid'}</small></li>)}</ul>
   {method==='cash'&&<p className="of-warn">Post only after the cash is in your hand.</p>}
   {error&&<div className="portal-alert" role="alert">{error}</div>}
   <div className="v4-idcard-actions"><button type="button" className="portal-secondary" disabled={posting} onClick={()=>setReview(false)}>Back</button>
    <button type="button" className="portal-primary" disabled={posting} onClick={()=>void post()}>{posting?'Posting…':`Post ${taka(total)}`}</button></div>
  </Sheet>}
  {fees&&fees.recent.length>0&&<details className="of-recent"><summary>Recent payments</summary><ul>{fees.recent.map(p=><li key={p.paymentId}><span>{when(p.createdAt)} · {p.batchName} {monthName(p.billPeriod)}</span><b>{taka(p.amountMinor)}</b><small>{METHOD_LABEL[p.method]}{p.reference?' · '+p.reference:''}</small></li>)}</ul></details>}
 </section>;
}

type Claim={claimId:string;studentId:string;studentName:string;studentNumber:string;batchName:string;billPeriod:string;label:string;amountMinor:string;method:string;reference:string;paidOn:string;status:string;submittedAt:string;
 reviewReason:string;reviewedAt:string|null;reviewerName:string;chargeMinor:string;outstandingMinor:string;otherPendingMinor:string;exceedsBalance:boolean;referenceInLedger:boolean;referenceOnOtherClaims:boolean};
type Inbox={counts:{pending:number;verified:number;rejected:number};items:Claim[]};
/** U10: one inbox for every Student's "I paid" reports. Approve posts through the existing ledger guards; reject needs a reason. */
export function PaymentInbox(){
 const [status,setStatus]=useState<'pending'|'verified'|'rejected'>('pending'),[methodF,setMethodF]=useState(''),[q,setQ]=useState(''),[data,setData]=useState<Inbox|null>(null),[error,setError]=useState('');
 const [version,setVersion]=useState(0),[deciding,setDeciding]=useState<{claim:Claim;decision:'verify'|'reject'}|null>(null),[reason,setReason]=useState(''),[busy,setBusy]=useState(false),[offset,setOffset]=useState(0);
 useEffect(()=>{const c=new AbortController();const t=window.setTimeout(()=>{managementRead<Inbox>('claims-inbox',{status,method:methodF,q:q.trim(),limit:20,offset},'teacher',c.signal)
  .then(d=>{if(!c.signal.aborted){setData(d);setError('');}}).catch(e=>{if(!c.signal.aborted)setError(friendlyError((e as Error).message));});},q?250:0);
  return()=>{c.abort();window.clearTimeout(t);};},[status,methodF,q,offset,version]);
 async function decide(){if(!deciding)return;setBusy(true);setError('');
  try{await managementCommand('claim-review',{studentId:deciding.claim.studentId,claimId:deciding.claim.claimId,decision:deciding.decision,reason:reason.trim()});setDeciding(null);setReason('');setVersion(v=>v+1);}
  catch(e){setError(friendlyError((e as Error).message));}finally{setBusy(false);}}
 return <section className="v4 of" aria-labelledby="inbox-title">
  <header className="v4-head"><div><span className="portal-kicker">PAYMENT VERIFICATION · যাচাই</span><h3 id="inbox-title">Payments reported by Students</h3>
   <p>Check each transaction in your bKash/Nagad/bank statement before approving. Nothing is verified automatically.</p></div></header>
  <div className="of-tabs" role="tablist" aria-label="Status">{(['pending','verified','rejected'] as const).map(s=><button key={s} type="button" role="tab" aria-selected={status===s} className={status===s?'is-on':''} onClick={()=>{setStatus(s);setOffset(0);}}>
   {s==='pending'?'Waiting':s==='verified'?'Approved':'Rejected'}<b>{data?.counts[s]??'·'}</b></button>)}</div>
  <div className="v4-roster-tools"><label className="v4-search"><span className="sr-only">Search</span><input type="search" value={q} onChange={e=>{setQ(e.target.value);setOffset(0);}} placeholder="Name, Student number or transaction ID"/></label>
   <select aria-label="Method" value={methodF} onChange={e=>{setMethodF(e.target.value);setOffset(0);}} className="of-select"><option value="">All methods</option><option value="mobile_banking">bKash / Nagad</option><option value="bank">Bank</option><option value="cash">Cash</option></select></div>
  {error&&!deciding&&<div className="portal-alert" role="alert">{error}</div>}
  {!data&&!error&&<div className="v4-skeleton" aria-hidden="true"/>}
  {data&&data.items.length===0&&<p className="v4-empty">{status==='pending'?'Nothing waiting. New reports from Students appear here.':'No reports here yet.'}</p>}
  <ul className="v4-rows">{data?.items.map(c=><li key={c.claimId} className={'v4-row of-claim'+(c.referenceInLedger||c.exceedsBalance?' has-absent':status==='verified'?' has-present':'')}>
   <span className="v4-session-time"><strong>{taka(c.amountMinor)}</strong><small>{METHOD_LABEL[c.method]?.split(' ')[0]}</small></span>
   <span className="v4-row-name"><strong>{c.studentName} <small>{c.studentNumber}</small></strong>
    <small>{c.batchName} · {monthName(c.billPeriod)} · paid on {new Date(c.paidOn+'T00:00:00Z').toLocaleDateString('en-GB',{timeZone:'UTC'})}{c.reference?<> · ID <code>{c.reference}</code></>:null}</small>
    <small>Fee {taka(c.chargeMinor)} · still due {taka(c.outstandingMinor)}{BigInt(c.otherPendingMinor)>0n?` · other reports ${taka(c.otherPendingMinor)}`:''}</small>
    {c.referenceInLedger&&<small className="of-warn">This transaction ID is already recorded as a payment — likely a duplicate.</small>}
    {c.referenceOnOtherClaims&&!c.referenceInLedger&&<small className="of-warn">The same transaction ID appears on another report.</small>}
    {c.exceedsBalance&&<small className="of-warn">More than the amount still due — cannot be approved as is.</small>}
    {status!=='pending'&&<small>{status==='verified'?'Approved':'Rejected'} by {c.reviewerName||'staff'}{c.reviewedAt?' · '+when(c.reviewedAt):''}{c.reviewReason?' · '+c.reviewReason:''}</small>}</span>
   {status==='pending'&&<span className="v4-pal of-decide"><button type="button" className="portal-primary" disabled={busy||c.exceedsBalance} onClick={()=>{setReason('');setDeciding({claim:c,decision:'verify'});}}>Approve</button>
    <button type="button" className="portal-secondary" disabled={busy} onClick={()=>{setReason('');setDeciding({claim:c,decision:'reject'});}}>Reject</button></span>}
  </li>)}</ul>
  {data&&(offset>0||data.items.length===20)&&<div className="teacher-ops-pagination"><button className="portal-secondary" disabled={offset===0} onClick={()=>setOffset(n=>Math.max(0,n-20))}>← Previous</button><button className="portal-secondary" disabled={data.items.length<20} onClick={()=>setOffset(n=>n+20)}>Next →</button></div>}
  {deciding&&<Sheet labelId="decide-title" onClose={()=>{if(!busy)setDeciding(null);}}>
   <h4 id="decide-title">{deciding.decision==='verify'?'Approve this payment?':'Reject this report?'}</h4>
   <p>{deciding.claim.studentName} · {taka(deciding.claim.amountMinor)} · {METHOD_LABEL[deciding.claim.method]}{deciding.claim.reference?` · ${deciding.claim.reference}`:''}</p>
   {deciding.decision==='verify'?<p>Approving posts the payment to the ledger and the Student sees it as paid. Only approve after you have found this transaction in your statement.</p>
    :<p>The Student sees the reason, so be clear (e.g. “Transaction ID not found in bKash statement”).</p>}
   <label className="v4-reason">{deciding.decision==='verify'?'Note (optional)':'Reason (required)'}<input value={reason} maxLength={500} onChange={e=>setReason(e.target.value)}/></label>
   {error&&<div className="portal-alert" role="alert">{error}</div>}
   <div className="v4-idcard-actions"><button type="button" className="portal-secondary" disabled={busy} onClick={()=>setDeciding(null)}>Cancel</button>
    <button type="button" className="portal-primary" disabled={busy||(deciding.decision==='reject'&&reason.trim().length<5)} onClick={()=>void decide()}>{busy?'Saving…':deciding.decision==='verify'?'Approve and post':'Reject'}</button></div>
  </Sheet>}
 </section>;
}

type Figures={cashPaymentsMinor:string;cashPaymentCount:number;cashExpenseReversalsMinor:string;cashExpensesMinor:string;cashExpenseCount:number;cashRefundsMinor:string;cashInMinor:string;cashOutMinor:string;bankInMinor:string;mobileInMinor:string;digitalInMinor:string;digitalOutMinor:string;digitalCount:number};
type CashDay={businessDate:string;today:string;figures:Figures;suggestedOpeningMinor:string;openingSource:'none'|'previous-close';previousCloseDate:string|null;liveExpectedMinor:string;
 closing:null|{status:'closed'|'reopened';openingMinor:string;cashInMinor:string;cashOutMinor:string;expectedMinor:string;countedMinor:string;discrepancyMinor:string;digitalInMinor:string;reason:string;revision:number;closedAt:string;closedBy:string;changedSinceClose:boolean};
 events:{action:string;reason:string;at:string;by:string;countedMinor:string;discrepancyMinor:string}[];recentClosings:{businessDate:string;status:string;countedMinor:string;discrepancyMinor:string}[]};
/** U13: daily cash closing from the existing ledger (payments, refunds, expenses). Digital money is shown separately. */
export function CashClose(){
 const [date,setDate]=useState(dhakaToday()),[day,setDay]=useState<CashDay|null>(null),[error,setError]=useState(''),[version,setVersion]=useState(0);
 const [opening,setOpening]=useState(''),[counted,setCounted]=useState(''),[reason,setReason]=useState(''),[busy,setBusy]=useState(false),[reopening,setReopening]=useState(false);
 useEffect(()=>{let live=true;managementRead<CashDay>('cash-day',{date}).then(d=>{if(!live)return;setDay(d);setError('');
   setOpening(minorText(Number(d.closing?.openingMinor??d.suggestedOpeningMinor)));setCounted('');setReason('');}).catch(e=>{if(live)setError(friendlyError((e as Error).message));});
  return()=>{live=false;};},[date,version]);
 const f=day?.figures,openM=toMinor(opening)??(opening.trim()==='0'?0:null),countM=counted.trim()===''?null:(toMinor(counted)??(counted.trim()==='0'?0:null));
 const expected=f&&openM!==null?openM+Number(f.cashInMinor)-Number(f.cashOutMinor):null,diff=expected!==null&&countM!==null?countM-expected:null;
 const openingChanged=day?.openingSource==='previous-close'&&openM!==null&&openM!==Number(day.suggestedOpeningMinor);
 const needReason=(diff!==null&&diff!==0)||openingChanged;
 const closed=day?.closing?.status==='closed';
 async function act(action:'close'|'reopen'){if(!day)return;setBusy(true);setError('');
  try{await managementCommand('cash-close',action==='close'?{action,date,openingMinor:openM,countedMinor:countM,reason:reason.trim(),expectedRevision:day.closing?.revision??0}
   :{action,date,reason:reason.trim(),expectedRevision:day.closing?.revision??0});setReopening(false);setVersion(v=>v+1);}
  catch(e){setError(friendlyError((e as Error).message));}finally{setBusy(false);}}
 const row=(label:string,value:string|number,sign='',sub?:string)=><li><span>{label}{sub&&<small>{sub}</small>}</span><b>{sign}{taka(value)}</b></li>;
 return <section className="v4 of" aria-labelledby="cash-title">
  <header className="v4-head"><div><span className="portal-kicker">DAILY CASH CLOSE · দিনের হিসাব</span><h3 id="cash-title">Cash in the drawer</h3>
   <p>Counts entries by the time they were recorded (Bangladesh time). bKash/Nagad and bank money is listed separately and is not part of the drawer.</p></div>
   <label className="of-date">Day<input type="date" value={date} max={day?.today??dhakaToday()} onChange={e=>e.target.value&&setDate(e.target.value)}/></label></header>
  {error&&!reopening&&<div className="portal-alert" role="alert">{error}</div>}
  {!day&&!error&&<div className="v4-skeleton" aria-hidden="true"/>}
  {day&&f&&<>
   {closed&&<div className={'of-closed'+(day.closing?.changedSinceClose?' is-changed':'')} role="status"><strong>Closed by {day.closing?.closedBy} · {when(day.closing!.closedAt)}</strong>
    <span>Counted {taka(day.closing!.countedMinor)} · expected {taka(day.closing!.expectedMinor)} · {Number(day.closing!.discrepancyMinor)===0?'no difference':`difference ${taka(day.closing!.discrepancyMinor)}`}{day.closing!.reason?` · ${day.closing!.reason}`:''}</span>
    {day.closing?.changedSinceClose&&<span className="of-warn">New entries were recorded after closing. Reopen and close again so the count matches.</span>}</div>}
   <div className="of-cash-grid">
    <ul className="of-ledger" aria-label="Cash">
     <li className="of-ledger-head"><span>Cash · নগদ</span></li>
     <li><span>Opening cash{day.openingSource==='previous-close'?<small>from the count on {day.previousCloseDate}</small>:<small>no earlier close found</small>}</span>
      {closed?<b>{taka(day.closing!.openingMinor)}</b>:<input inputMode="decimal" aria-label="Opening cash" value={opening} onChange={e=>setOpening(e.target.value)}/>}</li>
     {row('Cash payments received',f.cashPaymentsMinor,'+ ',`${f.cashPaymentCount} payment${f.cashPaymentCount===1?'':'s'}`)}
     {Number(f.cashExpenseReversalsMinor)>0&&row('Cancelled cash expenses',f.cashExpenseReversalsMinor,'+ ')}
     {row('Cash expenses',f.cashExpensesMinor,'− ',`${f.cashExpenseCount} expense${f.cashExpenseCount===1?'':'s'}`)}
     {Number(f.cashRefundsMinor)>0&&row('Cash refunds',f.cashRefundsMinor,'− ')}
     <li className="of-ledger-total"><span>Expected in drawer</span><b>{expected===null?'—':taka(expected)}</b></li>
    </ul>
    <ul className="of-ledger is-digital" aria-label="Digital">
     <li className="of-ledger-head"><span>Digital · ডিজিটাল (not in drawer)</span></li>
     {row('bKash / Nagad / mobile banking',f.mobileInMinor,'+ ')}{row('Bank',f.bankInMinor,'+ ')}
     {Number(f.digitalOutMinor)>0&&row('Digital expenses and refunds',f.digitalOutMinor,'− ')}
     <li className="of-ledger-total"><span>Digital received</span><b>{taka(f.digitalInMinor)}</b></li>
    </ul>
   </div>
   {!closed&&<div className="of-count">
    <label className="of-received"><span className="of-label">Cash counted now (৳) · গুনে পাওয়া টাকা</span><input inputMode="decimal" value={counted} onChange={e=>setCounted(e.target.value)} placeholder="Count the drawer"/></label>
    {diff!==null&&<p className={'of-diff'+(diff===0?' is-ok':' is-off')} role="status">{diff===0?'Matches the expected amount.':diff<0?`Short by ${taka(-diff)}`:`Over by ${taka(diff)}`}</p>}
    {needReason&&<label className="v4-reason">Reason (required){openingChanged?' — opening differs from the last count':''}<input value={reason} maxLength={500} onChange={e=>setReason(e.target.value)} placeholder="e.g. ৳100 given as change, not recorded"/></label>}
    <div className="v4-sticky-actions"><button type="button" className="portal-primary" disabled={busy||countM===null||openM===null||(needReason&&reason.trim().length<5)} onClick={()=>void act('close')}>{busy?'Saving…':'Close the day'}</button></div>
   </div>}
   {closed&&<div className="v4-idcard-actions"><button type="button" className="portal-secondary" onClick={()=>{setReason('');setReopening(true);}}>Reopen this day</button></div>}
   {reopening&&<Sheet labelId="reopen-title" onClose={()=>{if(!busy)setReopening(false);}}><h4 id="reopen-title">Reopen {date}?</h4>
    <p>The earlier count stays in the history. Close the day again after correcting.</p>
    <label className="v4-reason">Reason (required)<input value={reason} maxLength={500} onChange={e=>setReason(e.target.value)}/></label>
    {error&&<div className="portal-alert" role="alert">{error}</div>}
    <div className="v4-idcard-actions"><button type="button" className="portal-secondary" disabled={busy} onClick={()=>setReopening(false)}>Cancel</button><button type="button" className="portal-primary" disabled={busy||reason.trim().length<5} onClick={()=>void act('reopen')}>Reopen</button></div></Sheet>}
   {day.events.length>0&&<details className="of-recent"><summary>History for this day</summary><ul>{day.events.map((e,i)=><li key={i}><span>{when(e.at)} · {e.action==='close'?'Closed':'Reopened'} by {e.by}</span>{e.countedMinor&&<b>{taka(e.countedMinor)}</b>}<small>{e.reason}</small></li>)}</ul></details>}
   {day.recentClosings.length>0&&<details className="of-recent"><summary>Recent days</summary><ul>{day.recentClosings.map(r=><li key={r.businessDate}><button type="button" className="of-link" onClick={()=>setDate(r.businessDate)}>{r.businessDate}</button>
    <b>{taka(r.countedMinor)}</b><small>{r.status==='closed'?(Number(r.discrepancyMinor)===0?'no difference':`difference ${taka(r.discrepancyMinor)}`):'reopened'}</small></li>)}</ul></details>}
  </>}
 </section>;
}

/** Bill a month that is not billed yet (e.g. next month paid in advance) for this Student only. */
function BillMonth({studentId,onBilled}:{studentId:string;onBilled:()=>void}){
 const [open,setOpen]=useState(false),[batches,setBatches]=useState<{batchId:string;name:string}[]>([]),[batch,setBatch]=useState(''),[month,setMonth]=useState(''),[busy,setBusy]=useState(false),[msg,setMsg]=useState('');
 useEffect(()=>{if(!open||batches.length)return;let live=true;managementRead<{batches:{batchId:string;name:string;enrollmentStatus:string}[]}>('student-overview',{studentId}).then(o=>{if(!live)return;const b=o.batches.filter(x=>x.enrollmentStatus==='active'||x.enrollmentStatus==='pending');setBatches(b);if(b[0])setBatch(b[0].batchId);}).catch(()=>{});return()=>{live=false;};},[open,studentId,batches.length]);
 async function bill(){if(!batch||!/^\d{4}-\d{2}$/.test(month))return;setBusy(true);setMsg('');
  try{await managementCommand('admission-charge',{studentId,batchId:batch,period:month,includeAdmission:false},crypto.randomUUID());setMsg('Month added. Tick it above to collect.');setOpen(false);onBilled();}
  catch(e){setMsg(friendlyError((e as Error).message));}finally{setBusy(false);}}
 if(!open)return <div className="of-billmonth"><button type="button" className="portal-text-button" onClick={()=>setOpen(true)}>+ Collect for another month (not billed yet)</button>{msg&&<small role="status">{msg}</small>}</div>;
 return <div className="of-billmonth is-open"><label>Batch<select value={batch} onChange={e=>setBatch(e.target.value)}>{batches.map(b=><option key={b.batchId} value={b.batchId}>{b.name}</option>)}</select></label>
  <div className="mgmt-field"><span>Month</span><MonthPicker label="Month" value={month} onChange={setMonth}/></div>
  <button type="button" className="portal-secondary" disabled={busy||!batch||!month} onClick={()=>void bill()}>{busy?'Adding…':'Add month'}</button><button type="button" className="portal-text-button" onClick={()=>setOpen(false)}>Cancel</button>{msg&&<small role="alert">{msg}</small>}</div>;
}
