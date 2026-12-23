'use client';
import {useEffect,useState} from 'react';
import {ADMIN_ONLY_TEACHER_PAGES,HIDDEN_TEACHER_PAGES} from './portal-nav-groups';
import {createPortal} from 'react-dom';
import {clock,friendlyError,managementRead} from '@/client/management-api';
import {DASHBOARD_SECTIONS,DEFAULT_PREFS,QUICK_ACTIONS,saveDashboardPrefs,useDashboardPrefs} from '@/client/dashboard-prefs';
import {PortalIcon} from './PortalPrimitives';
import './v4-workspace.css';

type S={id:string;batch:string;subject:string;startMinute:number;endMinute:number;status:string;finalized:boolean;counts?:Record<string,number>;eligible?:number};
const dhakaToday=()=>new Date(Date.now()+6*3600000).toISOString().slice(0,10);
const SHOWN=7; // seven shortcuts + "More" fill a 4 × 2 grid on phones

/** Action-first "Today" block on the Teacher overview: date, pending attendance, quick actions and today's classes. */
export function TodayPanel({onNavigate,staff=false}:{onNavigate:(tab:string)=>void;staff?:boolean}){
 const [sessions,setSessions]=useState<S[]|null>(null),[failed,setFailed]=useState(false),[sheet,setSheet]=useState<null|'more'|'edit'>(null);
 const prefs=useDashboardPrefs();
 useEffect(()=>{const c=new AbortController();managementRead<{sessions:S[]}>('attendance-day',{date:dhakaToday()},'teacher',c.signal).then(d=>{if(!c.signal.aborted)setSessions(d.sessions);}).catch(()=>{if(!c.signal.aborted)setFailed(true);});return()=>c.abort();},[]);
 const [nowMin]=useState(()=>{const d=new Date(Date.now()+6*3600000);return d.getUTCHours()*60+d.getUTCMinutes();});
 const live=(sessions??[]).filter(s=>s.status!=='cancelled');
 const pending=live.filter(s=>!s.finalized&&s.startMinute<=nowMin+30);
 // Pages taken out of the menu (attendance, ID cards, alerts) are not offered as shortcuts either; staff accounts also
 // never get shortcuts to admin-only pages, and cannot change the shared dashboard.
 const allowed=(id:string)=>!HIDDEN_TEACHER_PAGES.includes(id)&&(!staff||!ADMIN_ONLY_TEACHER_PAGES.includes(id));
 const shown=prefs.quickActions.filter(allowed).slice(0,SHOWN);
 const rest=Object.keys(QUICK_ACTIONS).filter(id=>!shown.includes(id)&&allowed(id));
 const go=(id:string)=>{setSheet(null);onNavigate(id);};
 return <section className="v4 today" aria-labelledby="today-title">
  <header className="v4-head"><div><span className="portal-kicker">TODAY · আজ</span><h3 id="today-title">{new Date().toLocaleDateString('en-GB',{weekday:'long',day:'numeric',month:'long',timeZone:'Asia/Dhaka'})}</h3></div></header>
  {pending.length>0&&<button type="button" className="today-alert" onClick={()=>onNavigate('attendance')}>{pending.length===1?'1 class still needs attendance.':`${pending.length} classes still need attendance.`} <span aria-hidden="true">→</span></button>}
  <ul className="today-actions" aria-label="Quick actions">
   {shown.map(id=><li key={id}><button type="button" className="today-action" onClick={()=>onNavigate(id)}><PortalIcon name={QUICK_ACTIONS[id].icon} size={20}/><span>{QUICK_ACTIONS[id].label}</span></button></li>)}
   <li><button type="button" className="today-action is-more" aria-haspopup="dialog" onClick={()=>setSheet('more')}><PortalIcon name="more" size={20}/><span>More</span></button></li>
  </ul>
  {failed?null:sessions===null?<div className="v4-skeleton" aria-busy="true"><span/></div>
   :live.length===0?<p className="studio-hint">No dated classes today. Add them in Routine → Dated classes.</p>
   :<ul className="today-classes">{live.map(s=>{const c=s.counts??{};const marked=(c.present??0)+(c.late??0)+(c.absent??0)+(c.excused??0);
    return <li key={s.id}><button type="button" onClick={()=>onNavigate('attendance')}><b>{clock(s.startMinute)}</b><span>{s.batch}{s.subject?' · '+s.subject:''}</span>
     <small className={s.finalized?'is-done':marked?'is-part':'is-todo'}>{s.finalized?'Attendance done':marked?`${marked}/${s.eligible??0} marked`:'Attendance not taken'}</small></button></li>;})}</ul>}
  <button type="button" className="portal-text-button today-week" onClick={()=>onNavigate('timetable')}>Week timetable of all batches →</button>
  {sheet&&createPortal(<ActionSheet mode={sheet} rest={rest} canEdit={!staff} onGo={go} onMode={setSheet} onClose={()=>setSheet(null)}/>,document.body)}
 </section>;
}

function ActionSheet({mode,rest,canEdit,onGo,onMode,onClose}:{mode:'more'|'edit';rest:string[];canEdit:boolean;onGo:(id:string)=>void;onMode:(m:'more'|'edit')=>void;onClose:()=>void}){
 const prefs=useDashboardPrefs();
 useEffect(()=>{const key=(e:KeyboardEvent)=>{if(e.key==='Escape')onClose();};document.addEventListener('keydown',key);const o=document.body.style.overflow;document.body.style.overflow='hidden';return()=>{document.removeEventListener('keydown',key);document.body.style.overflow=o;};},[onClose]);
 return <div className="msheet-backdrop today-sheet-backdrop" onClick={onClose}><div className="msheet today-sheet" role="dialog" aria-modal="true" aria-labelledby="today-sheet-title" onClick={e=>e.stopPropagation()}>
  <div className="msheet-grip" aria-hidden="true"/>
  {mode==='more'?<>
   <h4 className="today-sheet-title" id="today-sheet-title">More actions</h4>
   <ul className="msheet-grid">{rest.map(id=><li key={id}><button type="button" onClick={()=>onGo(id)}><PortalIcon name={QUICK_ACTIONS[id].icon} size={20}/><span>{QUICK_ACTIONS[id].label}</span></button></li>)}</ul>
   <div className="msheet-actions">{!canEdit?null:prefs.editable?<button type="button" className="portal-secondary" onClick={()=>onMode('edit')}>Customize dashboard</button>
    :<p className="studio-hint">Shortcut order can be changed after the dashboard settings update is installed.</p>}
    <button type="button" className="portal-secondary" onClick={onClose}>Close</button></div>
  </>:canEdit?<EditPrefs onDone={onClose}/>:null}
 </div></div>;
}

/** Choose and order the shortcuts (first seven show on the dashboard) and hide Overview sections. Saved for every staff member. */
function EditPrefs({onDone}:{onDone:()=>void}){
 const prefs=useDashboardPrefs();
 const [list,setList]=useState(()=>[...prefs.quickActions]),[hidden,setHidden]=useState(()=>[...prefs.hiddenSections]),[busy,setBusy]=useState(false),[err,setErr]=useState('');
 const move=(i:number,d:number)=>setList(l=>{const n=[...l];const j=i+d;if(j<0||j>=n.length)return l;[n[i],n[j]]=[n[j],n[i]];return n;});
 const toggle=(id:string)=>setList(l=>l.includes(id)?(l.length>1?l.filter(x=>x!==id):l):[...l,id]);
 async function save(){setBusy(true);setErr('');try{await saveDashboardPrefs({quickActions:list,hiddenSections:hidden});onDone();}catch(e){setErr(friendlyError((e as Error).message));}finally{setBusy(false);}}
 return <div className="today-edit">
  <h4 className="today-sheet-title" id="today-sheet-title">Customize dashboard</h4>
  <p className="studio-hint">The first {SHOWN} ticked shortcuts appear on the dashboard; the rest stay under More. This applies to every staff account.</p>
  <ol className="today-edit-list">{list.map((id,i)=><li key={id}><span className="today-edit-pos">{i+1}</span><PortalIcon name={QUICK_ACTIONS[id].icon} size={18}/><span className="today-edit-name">{QUICK_ACTIONS[id].label}{i>=SHOWN&&<small> · under More</small>}</span>
   <button type="button" className="m-icon-btn" aria-label={`Move ${QUICK_ACTIONS[id].label} up`} disabled={i===0} onClick={()=>move(i,-1)}>↑</button>
   <button type="button" className="m-icon-btn" aria-label={`Move ${QUICK_ACTIONS[id].label} down`} disabled={i===list.length-1} onClick={()=>move(i,1)}>↓</button>
   <button type="button" className="m-icon-btn" aria-label={`Remove ${QUICK_ACTIONS[id].label}`} disabled={list.length===1} onClick={()=>toggle(id)}>×</button></li>)}</ol>
  {Object.keys(QUICK_ACTIONS).some(id=>!list.includes(id))&&<><h5 className="msheet-h">Add a shortcut</h5><div className="today-edit-add">{Object.keys(QUICK_ACTIONS).filter(id=>!list.includes(id)).map(id=><button type="button" key={id} className="portal-secondary" onClick={()=>toggle(id)}>+ {QUICK_ACTIONS[id].label}</button>)}</div></>}
  <h5 className="msheet-h">Overview sections</h5>
  <div className="today-edit-sections">{Object.entries(DASHBOARD_SECTIONS).map(([id,label])=><label key={id} className="v4-switch"><input type="checkbox" role="switch" checked={!hidden.includes(id)} onChange={e=>setHidden(h=>e.target.checked?h.filter(x=>x!==id):[...h,id])}/><span>{label}</span></label>)}</div>
  {err&&<div className="portal-alert" role="alert">{err}</div>}
  <div className="msheet-actions"><button type="button" className="portal-secondary" disabled={busy} onClick={()=>{setList([...DEFAULT_PREFS.quickActions]);setHidden([]);}}>Reset to default</button>
   <button type="button" className="portal-primary" disabled={busy} onClick={()=>void save()}>{busy?'Saving…':'Save'}</button></div>
 </div>;
}
