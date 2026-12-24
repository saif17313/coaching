'use client';
import {useCallback,useEffect,useMemo,useState} from 'react';
import {friendlyError,managementCommand,managementRead} from '@/client/management-api';
import {compareClasses} from '@/client/batch-classes.mjs';
import {readApiJson} from '@/client/api-response.mjs';
import {clearNoticeDraft,readNoticeDraft} from '@/client/notice-draft';
import {NAME_TOKEN,bnNum,waText} from '@/client/wa-notice.mjs';
import {WaSendQueue} from './WaSendQueue';
import './v4-workspace.css';
import './batch-timetable.css';
import './batch-billing.css';
import './batch-notices.css';

/**
 * Notices (plan v3 phase 7): class off, batch break, time change or any notice to one or several batches.
 * Always on the portal. WhatsApp goes from the office's own phone (wa.me links, free, no API, owner 2026-12-24):
 * a send list opens each guardian number with the text filled in, batch by batch, and can stop and carry on later.
 * Notices no longer go by SMS (SMS is for payments only). Students on a break are left out. A class-off notice can
 * cancel those classes. Older notices sent through the WhatsApp/SMS gateway keep their delivery report.
 */
type Kind='class_off'|'batch_off'|'time_change'|'notice';
type Batch={id:string;name:string;code:string;status:string;isArchived:boolean;academicLevel?:string|null};
type Preview={batches:{id:string;name:string;students:number;onBreak:number;classes:number;taken:number}[];students:number;guardianNumbers:number;studentNumbers:number;numbers:number;noNumber:number};
type Counts={total:number;sent:number;failed:number;skipped:number;pending:number};
type Notice={id:string;kind:Kind;from:string;to:string;title:string;body:string;whatsapp:boolean;sms:boolean;includeStudentNumbers:boolean;cancelClasses:boolean;
 status:'active'|'withdrawn';students:number;createdAt:string;batches:{id:string;name:string}[];classesCancelled:number;delivery:{whatsapp:Counts;sms:Counts;noNumber:number}};
type WaProgress={noticeId:string;total:number;opened:number;skipped:number;waiting:number;noNumber:number};
type Delivery={id:string;student:string;channel:'whatsapp'|'sms';recipient:'guardian'|'student';to:string;status:string;error:string};

const KINDS:[Kind,string][]=[['class_off','Class off'],['batch_off','Batch break'],['time_change','Time change'],['notice','Other notice']];
const KIND_LABEL=Object.fromEntries(KINDS) as Record<Kind,string>;
const dhakaToday=()=>new Date(Date.now()+6*3600000).toISOString().slice(0,10);
const bnDate=(d:string)=>new Date(d+'T00:00:00Z').toLocaleDateString('bn-BD',{day:'numeric',month:'long',timeZone:'UTC'});
const enDate=(d:string)=>new Date(d+'T00:00:00Z').toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});
const dates=(a:string,b:string,f:(d:string)=>string)=>a===b?f(a):`${f(a)} – ${f(b)}`;
const daysBetween=(a:string,b:string)=>(Date.parse(b+'T00:00:00Z')-Date.parse(a+'T00:00:00Z'))/86400000;

function template(kind:Kind,from:string,to:string,names:string){
 const when=dates(from,to,bnDate),who=names||'আপনার';
 if(kind==='class_off')return {title:`Class off: ${dates(from,to,enDate)}`,body:`${who} ব্যাচের ${when} তারিখের ক্লাস বন্ধ থাকবে।`};
 if(kind==='batch_off')return {title:`Batch break: ${dates(from,to,enDate)}`,body:`${who} ব্যাচ ${when} বিরতিতে থাকবে। এই সময়ে ক্লাস হবে না।`};
 if(kind==='time_change')return {title:`Class time changed: ${dates(from,to,enDate)}`,body:`${who} ব্যাচের ${when} তারিখের ক্লাসের সময় বদলেছে। নতুন সময় পোর্টালে দেখুন।`};
 return {title:'',body:''};
}
const word=(c:Counts)=>!c.total?'':[c.sent&&`${c.sent} sent`,c.failed&&`${c.failed} failed`,c.skipped&&`${c.skipped} not sent`,c.pending&&`${c.pending} waiting`].filter(Boolean).join(' · ');
const STATUS:Record<string,string>={sent:'Sent',failed:'Failed',skipped:'Not sent',pending:'Waiting',sending:'Sending',no_number:'No number'};
const ERR:Record<string,string>={SMS_NOT_CONFIGURED:'SMS gateway not set up',WHATSAPP_NOT_CONFIGURED:'WhatsApp not set up',WITHDRAWN:'Notice withdrawn',INVALID_NUMBER:'Wrong number',LOG_ONLY:'Test mode, logged only'};

/** Sends a notice's WhatsApp/SMS in rounds of 40 until nothing is waiting. */
async function sendAll(noticeId:string,retry:boolean,onProgress:(sent:number,failed:number)=>void){
 let sent=0,failed=0,first=true;let ready={sms:true,whatsapp:true};
 for(let round=0;round<60;round++){
  const r=await fetch(`/api/v1/teacher/notices/${noticeId}/send`,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json','x-musa-ui':'1'},body:JSON.stringify({retry:retry&&first})});
  const b=await readApiJson(r);first=false;
  if(!r.ok||!b?.success)throw Error(b?.error?.code??'SEND_FAILED');
  const d=b.data as {tried:number;sent:number;failed:number;skipped:number;remaining:number;smsReady:boolean;whatsappReady:boolean};
  sent+=d.sent;failed+=d.failed+d.skipped;ready={sms:d.smsReady,whatsapp:d.whatsappReady};onProgress(sent,failed);
  if(!d.remaining||!d.tried)break;
 }
 return {sent,failed,ready};
}

function NoticeRow({n,wa,onChanged,onWhatsApp}:{n:Notice;wa?:WaProgress;onChanged:(msg:string)=>void;onWhatsApp:(id:string)=>void}){
 const [open,setOpen]=useState(false),[items,setItems]=useState<Delivery[]|null>(null),[busy,setBusy]=useState(''),[error,setError]=useState('');
 const load=useCallback(()=>managementRead<{items:Delivery[]}>('notice-deliveries',{noticeId:n.id}).then(d=>setItems(d.items)).catch(e=>setError((e as Error).message)),[n.id]);
 useEffect(()=>{if(open)void Promise.resolve().then(load);},[open,load]);
 const d=n.delivery,again=d.whatsapp.failed+d.whatsapp.skipped+d.sms.failed+d.sms.skipped,waiting=d.whatsapp.pending+d.sms.pending;
 async function resend(retry:boolean){setBusy('send');setError('');
  try{const r=await sendAll(n.id,retry,()=>{});onChanged(`${n.title}: ${r.sent} sent${r.failed?`, ${r.failed} not sent`:''}.`);}catch(e){setError(friendlyError((e as Error).message));}finally{setBusy('');}}
 async function withdraw(){
  if(!window.confirm(`Withdraw "${n.title}"?${n.classesCancelled?' The classes it cancelled come back.':''} Messages already sent cannot be taken back.`))return;
  setBusy('withdraw');setError('');
  try{const r=await managementCommand<{restored:number}>('notice-withdraw',{id:n.id});onChanged(`Withdrawn.${r.restored?` ${r.restored} class${r.restored===1?'':'es'} back on the timetable.`:''}`);}
  catch(e){setError(friendlyError((e as Error).message));}finally{setBusy('');}
 }
 return <li className="nt-item" data-status={n.status}>
  <div className="nt-item-head">
   <div><strong>{n.title}</strong><small>{KIND_LABEL[n.kind]} · {dates(n.from,n.to,enDate)} · {n.batches.map(b=>b.name).join(', ')}</small></div>
   {n.status==='withdrawn'&&<span className="tt-tag" data-tone="off">Withdrawn</span>}
  </div>
  <p className="nt-body">{n.body}</p>
  <p className="nt-counts">
   <span>Portal: {n.students} Student{n.students===1?'':'s'}</span>
   {wa&&<span>WhatsApp (নিজের ফোন): {bnNum(wa.opened)}/{bnNum(wa.total)}{wa.skipped?` · ${bnNum(wa.skipped)} বাদ`:''}</span>}
   {wa&&wa.noNumber>0&&<span data-tone="warn">নম্বর নেই: {bnNum(wa.noNumber)} জন</span>}
   {n.whatsapp&&<span>WhatsApp: {word(d.whatsapp)||'none'}</span>}
   {n.sms&&<span>SMS: {word(d.sms)||'none'}</span>}
   {d.noNumber>0&&<span data-tone="warn">{d.noNumber} without a number</span>}
   {n.classesCancelled>0&&<span>{n.classesCancelled} class{n.classesCancelled===1?'':'es'} cancelled</span>}
  </p>
  <div className="nt-actions">
   {n.status==='active'&&!wa&&<button type="button" className="portal-secondary" onClick={()=>onWhatsApp(n.id)}>WhatsApp-এ পাঠাও</button>}
   {wa&&(n.status==='active'&&wa.waiting>0
    ?<button type="button" className="portal-primary" onClick={()=>onWhatsApp(n.id)}>পাঠানো চালিয়ে যাও ({bnNum(wa.waiting)} বাকি)</button>
    :<button type="button" className="portal-text-button" onClick={()=>onWhatsApp(n.id)}>WhatsApp তালিকা</button>)}
   {(n.whatsapp||n.sms)&&<button type="button" className="portal-text-button" aria-expanded={open} onClick={()=>setOpen(o=>!o)}>{open?'Hide report':'Delivery report'}</button>}
   {n.status==='active'&&waiting>0&&<button type="button" className="portal-secondary" disabled={!!busy} onClick={()=>void resend(false)}>{busy==='send'?'Sending…':`Send ${waiting} waiting`}</button>}
   {n.status==='active'&&again>0&&<button type="button" className="portal-secondary" disabled={!!busy} onClick={()=>void resend(true)}>{busy==='send'?'Sending…':`Send again (${again})`}</button>}
   {n.status==='active'&&<button type="button" className="portal-text-button nt-danger" disabled={!!busy} onClick={()=>void withdraw()}>{busy==='withdraw'?'Withdrawing…':'Withdraw'}</button>}
  </div>
  {error&&<p className="portal-alert" role="alert">{error}</p>}
  {open&&(items===null?<p className="mgmt-hint">Loading…</p>:<ul className="nt-report">{items.map(i=><li key={i.id} data-status={i.status}>
   <span>{i.student}</span><small>{i.channel==='whatsapp'?'WhatsApp':'SMS'} · {i.recipient==='guardian'?'Guardian':'Student'}{i.to?` ·••${i.to}`:''}</small>
   <b>{STATUS[i.status]??i.status}{i.error&&i.status!=='sent'?<small> ({ERR[i.error]??i.error})</small>:null}</b></li>)}</ul>)}
 </li>;
}

export function BatchNotices(){
 const today=dhakaToday();
 const [batches,setBatches]=useState<Batch[]|null>(null),[list,setList]=useState<Notice[]|null>(null),[loadError,setLoadError]=useState(''),[v,setV]=useState(0);
 const [draft]=useState(()=>typeof window==='undefined'?null:readNoticeDraft());
 useEffect(()=>{clearNoticeDraft();},[]);
 const [kind,setKind]=useState<Kind>(draft?.kind??'class_off'),[from,setFrom]=useState(draft?.from??today),[to,setTo]=useState(draft?.to??today);
 const [picked,setPicked]=useState<string[]>(draft?.batchIds??[]),[cls,setCls]=useState('');
 const [title,setTitle]=useState(''),[body,setBody]=useState(''),[edited,setEdited]=useState(false);
 const [wa,setWa]=useState(true),[cancel,setCancel]=useState(true);
 const [progress,setProgress]=useState<Map<string,WaProgress>>(new Map()),[queueId,setQueueId]=useState('');
 const [preview,setPreview]=useState<Preview|null>(null),[busy,setBusy]=useState(''),[error,setError]=useState(''),[msg,setMsg]=useState('');
 useEffect(()=>{let live=true;
  managementRead<{batches:Batch[]}>('batches',{limit:50,offset:0}).then(d=>{if(live)setBatches(d.batches.filter(b=>!b.isArchived&&['open','running'].includes(b.status)));}).catch(e=>{if(live)setLoadError((e as Error).message);});
  return()=>{live=false;};},[]);
 useEffect(()=>{let live=true;managementRead<{items:Notice[]}>('notices').then(d=>{if(live){setList(d.items);setLoadError('');}}).catch(e=>{if(live)setLoadError((e as Error).message);});
  // WhatsApp send lists (a missing database update only hides the progress, the notices still show).
  managementRead<{items:WaProgress[]}>('notice-wa-progress').then(d=>{if(live)setProgress(new Map(d.items.map(x=>[x.noticeId,x])));}).catch(()=>{});
  return()=>{live=false;};},[v]);
 const names=useMemo(()=>(batches??[]).filter(b=>picked.includes(b.id)).map(b=>b.name).join(', '),[batches,picked]);
 // The message follows the kind, dates and batches until it is edited by hand.
 useEffect(()=>{if(edited)return;const t=template(kind,from,to<from?from:to,names);void Promise.resolve().then(()=>{setTitle(t.title);setBody(t.body);});},[kind,from,to,names,edited]);
 useEffect(()=>{void Promise.resolve().then(()=>setPreview(null));},[kind,from,to,picked,cancel,wa]);
 const classes=useMemo(()=>[...new Set((batches??[]).map(b=>b.academicLevel??'').filter(Boolean))].sort(compareClasses),[batches]);
 const shown=(batches??[]).filter(b=>!cls||b.academicLevel===cls);
 const canCancel=kind==='class_off'||kind==='batch_off';
 const span=daysBetween(from,to);
 const sample=useMemo(()=>body.trim()?waText(body,['রাফি']):'',[body]);
 function putName(){setBody(b=>b.includes(NAME_TOKEN)?b:`${NAME_TOKEN}-এর ${b}`.slice(0,700));setEdited(true);}

 if(loadError&&/migration not applied/i.test(loadError))return <section className="v4 nt"><header className="v4-head"><div><span className="portal-kicker">NOTICES · নোটিশ</span><h3>Notices</h3></div></header>
  <p className="mgmt-hint">Notices to batches by portal, WhatsApp and SMS are being set up. This page works after the database update.</p></section>;

 function check(){
  if(!picked.length)return 'Pick at least one batch.';
  if(!/^\d{4}-\d{2}-\d{2}$/.test(from)||!/^\d{4}-\d{2}-\d{2}$/.test(to)||span<0)return 'Check the dates: the last day cannot be before the first.';
  if(span>92)return 'One notice can cover up to 3 months.';
  if(title.trim().length<2)return 'Write a short title.';
  if(body.trim().length<2)return 'Write the message.';
  return '';
 }
 async function doPreview(){const bad=check();if(bad){setError(bad);return;}
  setBusy('preview');setError('');setMsg('');
  try{setPreview(await managementCommand<Preview>('notice-preview',{batchIds:picked,from,to,includeStudents:false,cancelClasses:canCancel&&cancel}));}
  catch(e){setError(friendlyError((e as Error).message));}finally{setBusy('');}}
 async function doSend(){if(!preview)return;
  if(!window.confirm(`Post "${title.trim()}" on the portal for ${preview.students} Student${preview.students===1?'':'s'}${wa?' and start sending it by WhatsApp from this phone or computer':''}?`))return;
  setBusy('send');setError('');setMsg('');
  try{
   // Portal only on the server; WhatsApp goes from the office's own WhatsApp through the send list.
   const n=await managementCommand<Notice&{kept:number}>('notice-create',{batchIds:picked,kind,from,to,title:title.trim(),body:body.trim(),whatsapp:false,sms:false,includeStudents:false,cancelClasses:canCancel&&cancel});
   let line=`Posted on the portal for ${n.students} Student${n.students===1?'':'s'}.`;
   if(n.classesCancelled)line+=` ${n.classesCancelled} class${n.classesCancelled===1?'':'es'} marked off.`;
   if(n.kept)line+=` ${n.kept} class${n.kept===1?' was':'es were'} already taken and kept.`;
   setMsg(line);setPreview(null);setEdited(false);setPicked([]);setV(x=>x+1);
   if(wa)setQueueId(n.id);
  }catch(e){setError(friendlyError((e as Error).message));}finally{setBusy('');}
 }

 return <section className="v4 nt" aria-labelledby="nt-title">
  <header className="v4-head"><div><span className="portal-kicker">NOTICES · নোটিশ</span><h3 id="nt-title">Notices</h3>
   <p>Class off, batch break, time change or any notice. Always on the portal; by WhatsApp from your own phone when ticked (free). Students on a break are left out.</p></div></header>

  <div className="nt-form">
   <div className="nt-step"><span className="nt-label">What</span>
    <div className="tt-chips" role="group" aria-label="Kind of notice">{KINDS.map(([k,l])=><button key={k} type="button" aria-pressed={kind===k} onClick={()=>setKind(k)}>{l}</button>)}</div></div>
   <div className="nt-step nt-dates"><label>From<input type="date" value={from} onChange={e=>{setFrom(e.target.value);if(to<e.target.value)setTo(e.target.value);}}/></label>
    <label>To<input type="date" min={from} value={to} onChange={e=>setTo(e.target.value)}/></label></div>
   <div className="nt-step"><span className="nt-label">Batches {picked.length?<b>{picked.length} picked</b>:null}</span>
    {classes.length>1&&<div className="tt-chips" role="group" aria-label="Class"><button type="button" aria-pressed={!cls} onClick={()=>setCls('')}>All classes</button>{classes.map(c=><button key={c} type="button" aria-pressed={cls===c} onClick={()=>setCls(c)}>{c}</button>)}</div>}
    {batches===null?<p className="mgmt-hint">Loading batches…</p>:!batches.length?<p className="mgmt-hint">No open or running batch.</p>:<>
     <label className="sb-all"><input type="checkbox" checked={shown.length>0&&shown.every(b=>picked.includes(b.id))} onChange={e=>setPicked(p=>e.target.checked?[...new Set([...p,...shown.map(b=>b.id)])]:p.filter(id=>!shown.some(b=>b.id===id)))}/>{cls?` সব ${cls} ব্যাচ`:' সব ব্যাচ'} ({shown.length})</label>
     <div className="nt-batches">{shown.map(b=><label key={b.id} className="sb-check"><input type="checkbox" checked={picked.includes(b.id)} onChange={e=>setPicked(p=>e.target.checked?[...p,b.id]:p.filter(x=>x!==b.id))}/><span>{b.name}{b.academicLevel?<small> · {b.academicLevel}</small>:null}</span></label>)}</div></>}
   </div>
   <div className="nt-step"><label>Title<input value={title} maxLength={120} onChange={e=>{setTitle(e.target.value);setEdited(true);}} placeholder="Short title for the portal"/></label>
    <label>Message<textarea rows={3} maxLength={700} value={body} onChange={e=>{setBody(e.target.value);setEdited(true);}} placeholder="এখানে নোটিশ লিখুন"/></label>
    <div className="nt-actions">{!body.includes(NAME_TOKEN)&&<button type="button" className="portal-text-button" onClick={putName}>ছাত্রের নাম বসাও ({NAME_TOKEN})</button>}
     {edited&&kind!=='notice'&&<button type="button" className="portal-text-button" onClick={()=>setEdited(false)}>Use the ready-made text again</button>}</div></div>
   {canCancel&&<label className="sb-check"><input type="checkbox" checked={cancel} onChange={e=>setCancel(e.target.checked)}/> Mark the classes on these days as off (classes already taken stay)</label>}
   <div className="nt-step"><span className="nt-label">Send by</span>
    <div className="nt-channels"><label className="sb-check"><input type="checkbox" checked disabled/> Portal</label>
     <label className="sb-check"><input type="checkbox" checked={wa} onChange={e=>setWa(e.target.checked)}/> WhatsApp (নিজের ফোন থেকে, ফ্রি)</label></div>
    {wa&&<p className="mgmt-hint">প্রত্যেক অভিভাবকের নম্বর একটা একটা করে WhatsApp-এ খুলবে, লেখা বসানো থাকবে, আপনি শুধু Send চাপবেন। লেখায় {NAME_TOKEN} থাকলে সেখানে ছাত্রের নাম বসবে, না থাকলে শুরুতে &ldquo;প্রিয় …-এর অভিভাবক,&rdquo; বসবে।</p>}
    {wa&&sample&&<details className="nt-sample"><summary>অভিভাবক যা পাবেন (নমুনা)</summary><p>{sample}</p></details>}
   </div>
   {preview&&<div className="nt-preview" role="status">
    <strong>{preview.students} Student{preview.students===1?'':'s'} get this notice</strong>
    <ul>{preview.batches.map(b=><li key={b.id}><span>{b.name}</span><small>{b.students} Student{b.students===1?'':'s'}{b.onBreak?` · ${b.onBreak} on a break left out`:''}{canCancel&&cancel?` · ${b.classes} class${b.classes===1?'':'es'} off${b.taken?` · ${b.taken} already taken, kept`:''}`:''}</small></li>)}</ul>
    {wa&&<p>WhatsApp: অভিভাবকের {bnNum(preview.guardianNumbers)}টা নম্বর (কারও বাড়তি নম্বর থাকলে সেগুলোও তালিকায় আসবে, একই নম্বর একবারই)।</p>}
    {wa&&preview.noNumber>0&&<p data-tone="warn">{bnNum(preview.noNumber)} জনের অভিভাবকের নম্বর নেই, তারা শুধু পোর্টালে দেখবে। পাঠানো শেষে তালিকা দেখাবে।</p>}
   </div>}
   {error&&<p className="portal-alert" role="alert">{error}</p>}{msg&&<p className="mgmt-notice" role="status">{msg}</p>}
   <div className="nt-actions">
    <button type="button" className="portal-secondary" disabled={!!busy} onClick={()=>void doPreview()}>{busy==='preview'?'Checking…':'Check who gets it'}</button>
    <button type="button" className="portal-primary" disabled={!!busy||!preview} onClick={()=>void doSend()}>{busy==='send'?'Saving…':wa?'পাঠানো শুরু করো':'Post notice'}</button>
   </div>
  </div>

  <div className="nt-list"><h4>Sent notices</h4>
   {loadError?<p className="portal-alert" role="alert">{friendlyError(loadError)}</p>:list===null?<p className="mgmt-hint">Loading…</p>:!list.length?<p className="mgmt-hint">No notice yet.</p>:
   <ul>{list.map(n=><NoticeRow key={n.id+n.status+n.delivery.whatsapp.sent+n.delivery.sms.sent+n.delivery.whatsapp.failed+n.delivery.sms.failed} n={n} wa={progress.get(n.id)}
    onChanged={m=>{setMsg(m);setV(x=>x+1);}} onWhatsApp={setQueueId}/>)}</ul>}
  </div>
  {queueId&&<WaSendQueue key={queueId} noticeId={queueId} onClose={changed=>{setQueueId('');if(changed)setV(x=>x+1);}}/>}
 </section>;
}
