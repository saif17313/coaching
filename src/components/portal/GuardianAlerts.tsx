'use client';
import {useEffect,useState} from 'react';
import {friendlyError,managementCommand,managementRead,taka} from '@/client/management-api';
import {dhakaToday} from './TeacherAttendance';
import './v4-workspace.css';

type Link={id:string;token:string;fields:string[];expiresAt:string;revokedAt:string|null;note:string;views:number;lastViewedAt:string|null;state:'active'|'expired'|'revoked'};
const FIELD_LABEL:Record<string,string>={attendance:'Attendance',results:'Published results',routine:'Next 7 days routine',fees:'Fees due (off by default)'};
const shareUrl=(token:string)=>`${window.location.origin}/share/student/${token}`;
const fmt=(iso:string|null)=>iso?new Date(iso).toLocaleString('en-GB',{timeZone:'Asia/Dhaka',dateStyle:'medium',timeStyle:'short'}):'';

/** S05: read-only, expiring guardian link for one Student (no guardian login). */
export function GuardianSharePanel({studentId,studentName}:{studentId:string;studentName:string}){
 const [links,setLinks]=useState<Link[]|null>(null),[fields,setFields]=useState<string[]>(['attendance','results']),[hours,setHours]=useState(168),[note,setNote]=useState('');
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[fresh,setFresh]=useState<string|null>(null),[version,setVersion]=useState(0);
 useEffect(()=>{let live=true;managementRead<Link[]>('guardian-shares',{studentId}).then(l=>{if(live)setLinks(l);}).catch(e=>{if(live)setError(friendlyError((e as Error).message));});return()=>{live=false;};},[studentId,version]);
 async function create(){setBusy(true);setError('');try{const r=await managementCommand<{token:string}>('guardian-share',{action:'create',studentId,fields,hours,note:note.trim()});setFresh(r.token);setNote('');setVersion(v=>v+1);}
  catch(e){setError(friendlyError((e as Error).message));}finally{setBusy(false);}}
 async function revoke(id:string){if(!window.confirm('Turn this link off now? The guardian will no longer be able to open it.'))return;setBusy(true);
  try{await managementCommand('guardian-share',{action:'revoke',linkId:id,note:'Revoked by staff'});setVersion(v=>v+1);}catch(e){setError(friendlyError((e as Error).message));}finally{setBusy(false);}}
 const message=(token:string)=>`${studentName} — progress link from the coaching centre (read-only, expires automatically): ${shareUrl(token)}\nঅভিভাবকের জন্য শুধু দেখার লিংক। অন্য কাউকে পাঠাবেন না।`;
 return <section className="v4" aria-labelledby="gshare-title">
  <header className="v4-head"><div><span className="portal-kicker">GUARDIAN LINK · অভিভাবক</span><h3 id="gshare-title">Share progress with a guardian</h3>
   <p>Creates a read-only link — no account or password. Anyone with the link can view it until it expires, so share it directly with the guardian.</p></div></header>
  <div className="v4-settings-fields">
   {Object.entries(FIELD_LABEL).map(([k,l])=><label key={k} className="v4-switch"><input type="checkbox" checked={fields.includes(k)} onChange={e=>setFields(f=>e.target.checked?[...f,k]:f.filter(x=>x!==k))}/><span>{l}</span></label>)}
   <label>Link expires after<select value={hours} onChange={e=>setHours(Number(e.target.value))}><option value={24}>1 day</option><option value={72}>3 days</option><option value={168}>7 days</option><option value={720}>30 days</option></select></label>
   <label>Note (for staff)<input maxLength={200} value={note} onChange={e=>setNote(e.target.value)} placeholder="e.g. For father, WhatsApp"/></label>
  </div>
  <div className="v4-idcard-actions"><button type="button" className="portal-primary" disabled={busy||!fields.length} onClick={()=>void create()}>Create link</button></div>
  {fresh&&<div className="portal-success" role="status">Link created. <button type="button" className="portal-secondary" onClick={()=>void navigator.clipboard?.writeText(shareUrl(fresh))}>Copy link</button>
   <a className="portal-secondary" href={`https://wa.me/?text=${encodeURIComponent(message(fresh))}`} target="_blank" rel="noopener noreferrer">Share on WhatsApp</a></div>}
  {error&&<div className="portal-alert" role="alert">{error}</div>}
  {links&&links.length>0&&<ul className="v4-rows">{links.map(l=><li key={l.id} className={'v4-row'+(l.state==='active'?' has-present':' has-absent')}>
   <span className="v4-session-time"><strong>{l.views}</strong><small>views</small></span>
   <span className="v4-row-name"><strong>{l.fields.map(f=>FIELD_LABEL[f]?.split(' (')[0]??f).join(', ')}</strong>
    <small>{l.state==='active'?`Active until ${fmt(l.expiresAt)}`:l.state==='expired'?`Expired ${fmt(l.expiresAt)}`:`Turned off ${fmt(l.revokedAt)}`}{l.note?' · '+l.note:''}{l.lastViewedAt?' · last opened '+fmt(l.lastViewedAt):''}</small></span>
   {l.state==='active'&&<span className="v4-pal"><button type="button" className="portal-secondary" onClick={()=>void navigator.clipboard?.writeText(shareUrl(l.token))}>Copy</button><button type="button" className="portal-secondary" disabled={busy} onClick={()=>void revoke(l.id)}>Turn off</button></span>}
  </li>)}</ul>}
 </section>;
}

type Alert={studentId:string;name:string;studentNumber:string;guardianName:string;guardianMobile:string;kind:'absence'|'low_attendance'|'overdue_fees';detail:Record<string,unknown>;paused:boolean};
type Pause={id:string;studentId:string;name:string;type:string;from:string;to:string|null;reason:string;state:'active'|'scheduled'|'ended'};
const KIND:Record<string,{label:string;bn:string}>={absence:{label:'Absent in the last 2 classes',bn:'পরপর ২ ক্লাসে অনুপস্থিত'},low_attendance:{label:'Attendance below 75%',bn:'উপস্থিতি ৭৫%-এর কম'},overdue_fees:{label:'Fees due from earlier months',bn:'আগের মাসের বেতন বাকি'},all:{label:'All alerts',bn:'সব অ্যালার্ট'}};
/** Bangladesh mobile to wa.me digits (01XXXXXXXXX → 8801XXXXXXXXX); returns '' if it is not a valid number. */
export function waNumber(raw:string){const d=raw.replace(/[০-৯]/g,c=>String('০১২৩৪৫৬৭৮৯'.indexOf(c))).replace(/\D/g,'');if(/^01[3-9]\d{8}$/.test(d))return '88'+d;if(/^8801[3-9]\d{8}$/.test(d))return d;return '';}
function alertMessage(a:Alert){
 const why=a.kind==='absence'?'was absent in the last two classes':a.kind==='low_attendance'?`has attendance of ${String(a.detail.ratePct)}%`:`has fees due from earlier months (${taka(String(a.detail.overdueMinor??'0'))})`;
 const bn=a.kind==='absence'?'পরপর দুটি ক্লাসে অনুপস্থিত ছিল':a.kind==='low_attendance'?`এর উপস্থিতি ${String(a.detail.ratePct)}%`:'এর আগের মাসের বেতন বাকি আছে';
 return `Dear guardian, ${a.name} ${why}. Please contact the coaching centre.\nসম্মানিত অভিভাবক, ${a.name} ${bn}। অনুগ্রহ করে কোচিং সেন্টারে যোগাযোগ করুন।`;
}
/** S04: rule-based alerts (computed when opened) with per-Student pauses; S03 manual WhatsApp (staff sends). */
export function AlertsCenter(){
 const [data,setData]=useState<{alerts:Alert[];pauses:Pause[]}|null>(null),[error,setError]=useState(''),[version,setVersion]=useState(0),[pausing,setPausing]=useState<Alert|null>(null);
 const [form,setForm]=useState({type:'all',from:dhakaToday(),to:'',reason:''}),[busy,setBusy]=useState(false);
 useEffect(()=>{let live=true;managementRead<{alerts:Alert[];pauses:Pause[]}>('alerts').then(d=>{if(live)setData(d);}).catch(e=>{if(live)setError(friendlyError((e as Error).message));});return()=>{live=false;};},[version]);
 async function savePause(){if(!pausing)return;setBusy(true);setError('');
  try{await managementCommand('alert-pause',{action:'create',data:{studentId:pausing.studentId,type:form.type,from:form.from,...(form.to?{to:form.to}:{}),reason:form.reason.trim()}});setPausing(null);setVersion(v=>v+1);}
  catch(e){setError(friendlyError((e as Error).message));}finally{setBusy(false);}}
 async function cancel(id:string){setBusy(true);try{await managementCommand('alert-pause',{action:'cancel',pauseId:id,data:{}});setVersion(v=>v+1);}catch(e){setError(friendlyError((e as Error).message));}finally{setBusy(false);}}
 const open=(data?.alerts??[]).filter(a=>!a.paused),hidden=(data?.alerts??[]).filter(a=>a.paused);
 return <section className="v4" aria-labelledby="alerts-title">
  <header className="v4-head"><div><span className="portal-kicker">ALERTS · সতর্কতা</span><h3 id="alerts-title">Students who may need follow-up</h3>
   <p>Worked out from recorded attendance and fees each time you open this page. Pausing hides an alert for a Student (e.g. illness) without changing any record; alerts come back automatically after the pause ends.</p></div></header>
  {error&&<div className="portal-alert" role="alert">{error}</div>}
  {!data&&!error&&<div className="v4-skeleton" aria-busy="true"><span/><span/></div>}
  {data&&open.length===0&&<div className="portal-empty"><h3>No open alerts</h3><p>Nothing needs follow-up right now.</p></div>}
  <ul className="v4-rows">{open.map(a=>{const wa=waNumber(a.guardianMobile);return <li key={a.studentId+a.kind} className="v4-row has-absent">
   <span className="v4-session-time"><strong aria-hidden="true">!</strong></span>
   <span className="v4-row-name"><strong>{a.name}</strong><small>{KIND[a.kind].label} · {KIND[a.kind].bn}{a.kind==='overdue_fees'?' · '+taka(String(a.detail.overdueMinor??'0')):''} · {a.studentNumber}</small></span>
   <span className="v4-pal">{wa?<a className="portal-secondary" href={`https://wa.me/${wa}?text=${encodeURIComponent(alertMessage(a))}`} target="_blank" rel="noopener noreferrer" title="Opens WhatsApp with a prepared message; you press send">WhatsApp</a>
    :<span className="studio-hint">No guardian mobile</span>}<button type="button" className="portal-secondary" onClick={()=>{setPausing(a);setForm({type:a.kind,from:dhakaToday(),to:'',reason:''});}}>Pause</button></span>
  </li>;})}</ul>
  {hidden.length>0&&<p className="studio-hint">{hidden.length} alert(s) hidden by an active pause.</p>}
  {data&&data.pauses.length>0&&<details className="studio-expansion" open><summary>Pauses ({data.pauses.length})</summary><ul className="v4-rows">{data.pauses.map(p=><li key={p.id} className="v4-row">
   <span className="v4-row-name"><strong>{p.name} — {KIND[p.type]?.label??p.type}</strong><small>{p.from} → {p.to??'until turned off'} · {p.state} · {p.reason}</small></span>
   {p.state!=='ended'&&<span className="v4-pal"><button type="button" className="portal-secondary" disabled={busy} onClick={()=>void cancel(p.id)}>Resume now</button></span>}</li>)}</ul></details>}
  {pausing&&<div className="v4-sheet-backdrop" onClick={()=>!busy&&setPausing(null)}><div className="v4-sheet" role="dialog" aria-modal="true" aria-labelledby="pause-title" onClick={e=>e.stopPropagation()}>
   <h4 id="pause-title">Pause alerts for {pausing.name}</h4><p>Attendance and fees are still recorded normally. Only the alert is hidden.</p>
   <div className="v4-settings-fields">
    <label>Which alerts<select value={form.type} onChange={e=>setForm({...form,type:e.target.value})}>{['all','absence','low_attendance','overdue_fees'].map(k=><option key={k} value={k}>{KIND[k].label}</option>)}</select></label>
    <label>From<input type="date" value={form.from} onChange={e=>setForm({...form,from:e.target.value})}/></label>
    <label>To (empty = until turned off)<input type="date" value={form.to} min={form.from} onChange={e=>setForm({...form,to:e.target.value})}/></label>
    <label>Reason (staff only)<input maxLength={300} value={form.reason} onChange={e=>setForm({...form,reason:e.target.value})} placeholder="e.g. Ill — doctor's note received"/></label>
   </div>
   <div className="teacher-ops-modal-actions"><button type="button" className="portal-secondary" disabled={busy} onClick={()=>setPausing(null)}>Cancel</button>
    <button type="button" className="portal-primary" disabled={busy||form.reason.trim().length<3} onClick={()=>void savePause()}>Pause</button></div>
  </div></div>}
 </section>;
}
