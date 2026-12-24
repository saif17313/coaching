'use client';
import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {friendlyError,managementCommand} from '@/client/management-api';
import {bnNum,joinNames,planQueue,queueHeader,showNumber,waLink,waText,type WaItem} from '@/client/wa-notice.mjs';
import './wa-send-queue.css';

/**
 * WhatsApp send list for one notice (free, no API). Each guardian number opens as a wa.me link with the text filled
 * in (the Student's name put in). The office presses Send in WhatsApp, comes back, and the next number is ready.
 * Batch by batch, with a short break page between batches. Every opened number is saved at once, so closing the
 * page and coming back later (on a phone or a computer) carries on from the next number.
 */
type Queue={notice:{id:string;title:string;body:string;status:'active'|'withdrawn'};started:boolean;
 batches:{id:string;name:string}[];items:WaItem[];counts:{total:number;opened:number;skipped:number;waiting:number;noNumber:number}};
type Phase='intro'|'send'|'break'|'done';
// One named tab for WhatsApp on a computer, so the links do not pile up as new tabs.
const WA_TAB='basicmath-whatsapp';
const BREAK_SECONDS=60;

export function WaSendQueue({noticeId,onClose}:{noticeId:string;onClose:(changed:boolean)=>void}){
 const [queue,setQueue]=useState<Queue|null>(null),[error,setError]=useState(''),[phase,setPhase]=useState<Phase>('intro');
 const [last,setLast]=useState<WaItem|null>(null),[breakFrom,setBreakFrom]=useState<string>(''),[left,setLeft]=useState(0),[showNo,setShowNo]=useState(false);
 const [changed,setChanged]=useState(false),box=useRef<HTMLDivElement>(null);
 const plan=useMemo(()=>planQueue(queue?.items,queue?.batches),[queue]);

 useEffect(()=>{let live=true;
  managementCommand<Queue>('notice-wa-start',{noticeId}).then(q=>{if(!live)return;setQueue(q);setChanged(true);}).catch(e=>{if(live)setError(friendlyError((e as Error).message));});
  return()=>{live=false;};},[noticeId]);
 useEffect(()=>{const old=document.body.style.overflow;document.body.style.overflow='hidden';box.current?.focus();return()=>{document.body.style.overflow=old;};},[]);
 // Nothing left to open: show the summary.
 useEffect(()=>{if(queue&&!plan.next&&phase!=='done')void Promise.resolve().then(()=>setPhase('done'));},[queue,plan.next,phase]);
 useEffect(()=>{if(phase!=='break'||left<=0)return;const t=setTimeout(()=>setLeft(s=>s-1),1000);return()=>clearTimeout(t);},[phase,left]);

 const setStatus=useCallback((id:string,status:WaItem['status'])=>setQueue(q=>q&&{...q,items:q.items.map(i=>i.id===id?{...i,status}:i)}),[]);
 const mark=useCallback(async(item:WaItem,status:'opened'|'skipped'|'waiting')=>{
  const before=item.status;setStatus(item.id,status);setError('');setChanged(true);
  try{await managementCommand('notice-wa-mark',{id:item.id,status});}
  catch(e){setStatus(item.id,before);setError(`${joinNames(item.names)}: ${friendlyError((e as Error).message)}`);}
 },[setStatus]);

 const current=plan.next;
 const group=current?plan.groups[current.group]:null;
 const close=()=>onClose(changed);
 // After an opened or skipped number: the next one, or the break page when the next one is in another batch.
 function after(item:WaItem,groupIndex:number){
  const rest=plan.groups.flatMap((g,gi)=>g.items.map(i=>({i,gi}))).filter(x=>x.i.status==='waiting'&&x.i.id!==item.id);
  if(rest.length&&rest[0].gi!==groupIndex){setBreakFrom(plan.groups[groupIndex].name);setLeft(BREAK_SECONDS);setPhase('break');}
 }
 function opened(item:WaItem,groupIndex:number){setLast(item);void mark(item,'opened');after(item,groupIndex);}
 function skip(item:WaItem,groupIndex:number){setLast(null);void mark(item,'skipped');after(item,groupIndex);}
 function again(item:WaItem){setLast(null);void mark(item,'waiting');setPhase('send');}

 const withdrawn=queue?.notice.status==='withdrawn';
 const noNumberList=plan.noNumber.length>0&&<div className="wq-nonum">
  <button type="button" className="portal-text-button" aria-expanded={showNo} onClick={()=>setShowNo(v=>!v)}>নম্বর নেই: {bnNum(plan.noNumber.length)} জন {showNo?'▲':'▼'}</button>
  {showNo&&<><p className="mgmt-hint">এদের অভিভাবকের সঠিক WhatsApp নম্বর নেই, তাই এরা শুধু পোর্টালে নোটিশ দেখবে। Student-এর ফর্মে নম্বর বসালে পরের নোটিশে আসবে।</p>
   <ul>{plan.noNumber.map(i=><li key={i.id}><span>{joinNames(i.names)}</span><small>{i.batchName}</small></li>)}</ul></>}
 </div>;

 const body=!queue?<div className="wq-card">{error?<p className="portal-alert" role="alert">{error}</p>:<p className="mgmt-hint">তালিকা তৈরি হচ্ছে…</p>}</div>
 :phase==='intro'&&current?<div className="wq-card wq-intro">
   {plan.done>0?<>
    <h4>আগের জায়গা থেকে চালু হবে</h4>
    <p>{bnNum(plan.done)}/{bnNum(plan.total)} নম্বর আগেই হয়ে গেছে। এখন শুরু: <b>{group?.name}</b> (ব্যাচ {bnNum(current.group+1)}/{bnNum(plan.groups.length)})।</p>
   </>:<>
    <h4>{bnNum(plan.total)}টা নম্বরে পাঠাতে হবে, {bnNum(plan.groups.length)}টা ব্যাচ</h4>
    <ol className="wq-steps"><li>সবুজ বোতাম চাপলে WhatsApp খুলবে, লেখা আগে থেকেই বসানো থাকবে।</li>
     <li>WhatsApp-এ <b>Send</b> চাপুন।</li><li>এই পাতায় ফিরে আসুন, পরের অভিভাবক তৈরি থাকবে।</li></ol>
    <p className="mgmt-hint">মাঝপথে থামালেও সমস্যা নেই, পরে এই নোটিশ থেকে আবার চালু করলে যেখানে থেমেছিলেন সেখান থেকে শুরু হবে।</p>
   </>}
   <button type="button" className="portal-primary wq-big" disabled={withdrawn} onClick={()=>setPhase('send')}>{plan.done>0?'চালিয়ে যাও':'শুরু করো'}</button>
   {noNumberList}
  </div>
 :phase==='break'&&current?<div className="wq-card wq-break" role="status">
   <div className="wq-tick" aria-hidden>✓</div>
   <h4>{breakFrom} শেষ</h4>
   <p>পরের ব্যাচ: <b>{group?.name}</b> · {bnNum(group?.items.filter(i=>i.status==='waiting').length??0)}টা নম্বর</p>
   <p className="mgmt-hint">একটানা অনেক মেসেজ গেলে WhatsApp নম্বরটা আটকে দিতে পারে। তাই এক-দুই মিনিট বিরতি নিন।{left>0?` (${bnNum(left)} সেকেন্ড)`:''}</p>
   <button type="button" className="portal-primary wq-big" onClick={()=>setPhase('send')}>পরের ব্যাচ শুরু করো</button>
  </div>
 :phase==='send'&&current&&group?(()=>{
   const item=current.item,text=waText(queue.notice.body,item.names),href=waLink(item.to,text);
   return <div className="wq-card wq-send">
    <div className="wq-batch">{group.name} · {bnNum(current.index+1)}/{bnNum(group.items.length)}</div>
    <h4 className="wq-name">{joinNames(item.names)}<small>-এর অভিভাবক</small></h4>
    <p className="wq-number">{showNumber(item.to)}</p>
    {withdrawn?<p className="portal-alert" role="alert">নোটিশটা তুলে নেওয়া হয়েছে, তাই আর পাঠানো যাবে না।</p>:
     <a className="wq-open" href={href} target={WA_TAB} rel="noopener noreferrer" onClick={()=>opened(item,current.group)}>WhatsApp খোলো</a>}
    <details className="wq-text"><summary>কী লেখা যাবে</summary><p>{text}</p></details>
    <div className="wq-row">
     <button type="button" className="portal-text-button" disabled={withdrawn} onClick={()=>skip(item,current.group)}>এই নম্বর বাদ দাও</button>
    </div>
    {last&&<p className="wq-last">আগেরজন: {joinNames(last.names)}, WhatsApp খোলা হয়েছে। পাঠানো না হলে <button type="button" className="portal-text-button" onClick={()=>again(last)}>আবার খোলো</button></p>}
   </div>;})()
 :<div className="wq-card wq-done">
   <div className="wq-tick" aria-hidden>✓</div>
   <h4>সব নম্বর শেষ</h4>
   <p>{bnNum(plan.opened)}টা নম্বরে WhatsApp খোলা হয়েছে{plan.skipped?`, ${bnNum(plan.skipped)}টা বাদ`:''}।</p>
   {plan.skippedItems.length>0&&<div className="wq-skipped"><strong>বাদ দেওয়া নম্বর</strong>
    <ul>{plan.skippedItems.map(i=><li key={i.id}><span>{joinNames(i.names)} <small>{showNumber(i.to)}</small></span>
     {!withdrawn&&<button type="button" className="portal-text-button" onClick={()=>again(i)}>আবার খোলো</button>}</li>)}</ul></div>}
   {noNumberList}
   <button type="button" className="portal-primary wq-big" onClick={close}>বন্ধ করো</button>
  </div>;

 const head=queue&&plan.total>0?(current&&phase!=='done'?queueHeader(current.group,plan.groups.length,plan.done,plan.total):`${bnNum(plan.done)}/${bnNum(plan.total)}`):'';
 return createPortal(<div className="wq-backdrop"><div className="wq" role="dialog" aria-modal="true" aria-labelledby="wq-title" tabIndex={-1} ref={box}>
  <header className="wq-head">
   <div><span className="portal-kicker">WhatsApp · নিজের ফোন থেকে</span><strong id="wq-title">{queue?.notice.title??'নোটিশ'}</strong></div>
   <button type="button" className="portal-secondary" onClick={close}>{phase==='done'?'বন্ধ':'থামাও'}</button>
  </header>
  {head&&<div className="wq-progress"><span className="wq-count" aria-live="polite">{head}</span>
   <div className="wq-bar" role="progressbar" aria-valuemin={0} aria-valuemax={plan.total} aria-valuenow={plan.done}><i style={{width:`${plan.total?Math.round(plan.done*100/plan.total):0}%`}}/></div></div>}
  {queue&&error&&<p className="portal-alert" role="alert">{error}</p>}
  {queue&&!plan.total&&phase==='done'?<div className="wq-card"><p>এই নোটিশের কোনো অভিভাবকের WhatsApp নম্বর পাওয়া যায়নি।</p>{noNumberList}</div>:body}
 </div></div>,document.body);
}
