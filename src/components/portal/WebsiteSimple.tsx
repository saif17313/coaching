'use client';
import {useState} from 'react';
import {PortalIcon} from './PortalPrimitives';
import {PortalScreen} from './PortalScreen';
import {NewsForm,PhotoForm,ReviewForm,ReviewInbox,StudentForm} from './WebsiteQuickContent';
import {WEBSITE_TASKS,FULL_EDITOR_TARGET,type WebsiteTaskId} from './website-tasks';
import './v4-workspace.css';
import './website-quick.css';

/** Website home: four big jobs, each a short form on its own page; the full editor under "উন্নত" for the admin only. */
export function WebsiteSimple({admin,onOpenEditor}:{admin:boolean;onOpenEditor:(target:string)=>void}){
 const [open,setOpen]=useState<WebsiteTaskId|null>(null),[pending,setPending]=useState<number|null>(null);
 const task=WEBSITE_TASKS.find(t=>t.id===open);
 const changed=()=>{window.dispatchEvent(new Event('educentre:cms-changed'));};
 return <section className="web-simple" aria-label="ওয়েবসাইট">
  <p className="web-lead">কোন কাজ করবেন? প্রতিটা ছোট একটা ফর্ম; জমা দিলেই ওয়েবসাইটে দেখায়।</p>
  <div className="web-grid">{WEBSITE_TASKS.map(t=><button key={t.id} type="button" className="web-card" onClick={()=>setOpen(t.id)}>
   <span className="web-icon" aria-hidden="true"><PortalIcon name={t.icon} size={24}/></span><strong>{t.title}</strong><small>{t.id==='reviews'&&pending?`${pending}টা অনুমোদনের অপেক্ষায়`:t.hint}</small></button>)}</div>
  <p className="web-view"><a href="/" target="_blank" rel="noreferrer">ওয়েবসাইট দেখুন ↗</a></p>
  {admin&&<details className="web-more"><summary>উন্নত <small>(শুধু admin: পুরো ডিজাইন এডিটর)</small></summary>
   <p>পাতার অংশ, কার্ড, সংখ্যা, রং, ফুটার আর সব পাতার সব লেখা এখানে বদলানো যায়।</p>
   <button type="button" className="portal-secondary" onClick={()=>onOpenEditor(FULL_EDITOR_TARGET)}>পুরো এডিটর খুলুন</button></details>}
  {task&&<PortalScreen trail={['ওয়েবসাইট',task.title]} kicker="ওয়েবসাইট" title={task.title} subtitle={task.hint} onBack={()=>setOpen(null)} backLabel="ওয়েবসাইটের কাজে ফিরুন">
   <div className="wq">{open==='photos'&&<PhotoForm onDone={changed}/>}{open==='notice'&&<NewsForm onDone={changed}/>}{open==='results'&&<StudentForm onDone={changed}/>}
    {open==='reviews'&&<><ReviewInbox onCount={setPending}/><details className="web-more"><summary>নিজে পাওয়া রিভিউ যোগ করুন</summary><ReviewForm onDone={changed}/></details></>}</div>
  </PortalScreen>}
 </section>;
}
