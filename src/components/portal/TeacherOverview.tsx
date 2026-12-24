'use client';
import {readApiJson} from '@/client/api-response.mjs';
import {ManagementFinanceSummary} from './ManagementFinanceSummary';
import {FinanceTrendChart} from './FinanceTrendChart';
import {TeacherDashboardAnalytics} from './TeacherDashboardAnalytics';
import {useEffect,useState,useSyncExternalStore,type ReactNode} from 'react';
import {useDashboardPrefs} from '@/client/dashboard-prefs';
import {academicList,type AcademicItem} from '@/client/teacher-academics.mjs';
import {financeList,minorToBDT} from '@/client/teacher-finance.mjs';
import {readTeacherList,normalizeTeacherList,type TeacherRow} from '@/client/teacher-management.mjs';
import {PortalEmpty,PortalIcon,PortalMetric} from './PortalPrimitives';
type Activity={id:string;action:string;occurredAt:string;entityId:string|null;actorName?:string|null;entityName?:string|null};
type Session=AcademicItem&{batchId:string;batchName:string};
async function items(path:string){const response=await fetch(path,{cache:'no-store'}),body=await readApiJson(response);if(!response.ok||!body.success||!Array.isArray(body.data?.items))throw Error('Related records are unavailable.');return body.data.items;}
const clock=(value:unknown)=>Number.isInteger(value)?`${String(Math.floor(Number(value)/60)).padStart(2,'0')}:${String(Number(value)%60).padStart(2,'0')}`:'Time unavailable';
const actionLabel=(value:string)=>value.replaceAll('.',' ').replaceAll('_',' ').replace(/^\w/,character=>character.toUpperCase());
const PHONE='(max-width:900px)';
const subscribePhone=(l:()=>void)=>{const m=window.matchMedia(PHONE);m.addEventListener('change',l);return()=>m.removeEventListener('change',l);};
/** On phones a detailed report folds away and only loads when opened; on wider screens it renders as before. */
function Fold({title,hint,children}:{title:string;hint:string;children:ReactNode}){
 const phone=useSyncExternalStore(subscribePhone,()=>window.matchMedia(PHONE).matches,()=>false);
 const [open,setOpen]=useState(false);
 if(!phone)return <>{children}</>;
 return <details className="m-fold" onToggle={e=>setOpen(e.currentTarget.open)}><summary><span><strong>{title}</strong><small>{hint}</small></span></summary>{open&&children}</details>;
}
/** Overview sections a staff account does not see: money summaries and the audit-based activity feed are admin-only. */
const STAFF_HIDDEN_SECTIONS=['analytics','admissions','trend','activity','cashflow'];
export function TeacherOverview({counts,loading,error,version,onNavigate,onSelectBatch,staff=false}:{counts:unknown;loading:boolean;error:string;version:number;onNavigate:(page:string)=>void;onSelectBatch:(id:string)=>void;staff?:boolean}){
 const summary=(counts&&typeof counts==='object'?counts:{}) as Record<string,unknown>;
 const [batches,setBatches]=useState<TeacherRow[]>([]),[activity,setActivity]=useState<Activity[]>([]),[sessions,setSessions]=useState<Session[]>([]),[notices,setNotices]=useState<AcademicItem[]>([]),[relatedError,setRelatedError]=useState(''),[batch,setBatch]=useState(''),[period,setPeriod]=useState(()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Dhaka',year:'numeric',month:'2-digit'}).format(new Date())),[cash,setCash]=useState<Record<string,unknown>|null>(null),[cashError,setCashError]=useState('');
 useEffect(()=>{let active=true;void Promise.allSettled([readTeacherList('batches',{offset:0}),staff?Promise.resolve([]):items('/api/v1/teacher/audit-logs?limit=20&offset=0')]).then(async([batchResult,activityResult])=>{
  if(!active)return;const failures=[];
  if(activityResult.status==='fulfilled')setActivity(activityResult.value);else failures.push('activity');
  if(batchResult.status==='fulfilled'){
   const current=normalizeTeacherList('batches',batchResult.value).filter(value=>!value.archived);setBatches(current);setBatch(value=>value||current[0]?.id||'');
   const sources=current.slice(0,5),results=await Promise.allSettled(sources.map(async source=>{const [routine,announcements]=await Promise.all([academicList('routine',source.id,{limit:20}),items(`/api/v1/teacher/batches/${source.id}/announcements?limit=20&offset=0`)]);return {routine:routine.items.map(item=>({...item,batchId:source.id,batchName:source.name??source.code??'Batch'})),announcements};}));
   if(!active)return;setSessions(results.flatMap(result=>result.status==='fulfilled'?result.value.routine:[]));setNotices(results.flatMap(result=>result.status==='fulfilled'?result.value.announcements:[]).filter(item=>item.status==='published').slice(0,3));if(results.some(result=>result.status==='rejected'))failures.push('some batch schedules/notices');
  }else failures.push('batches');
  if(active)setRelatedError(failures.length?'Could not load '+failures.join(', ')+'. Open that section to retry.':'');
 }).catch(()=>{if(active)setRelatedError('Some dashboard records could not be loaded. Refresh the page or open the relevant section to try again.');});return()=>{active=false;};},[version,staff]);
 useEffect(()=>{if(!batch||staff)return;let active=true;void financeList('finance',batch,{billPeriod:period}).then(value=>{if(active){setCash(value);setCashError('');}}).catch(()=>{if(active){setCash(null);setCashError('The selected statement is unavailable.');}});return()=>{active=false;};},[batch,period,version,staff]);
 const prefs=useDashboardPrefs(),hide=(id:string)=>prefs.hiddenSections.includes(id)||(staff&&STAFF_HIDDEN_SECTIONS.includes(id));
 const navigateBatch=(page:string,id:string)=>{onSelectBatch(id);onNavigate(page);};
 const metrics=[['Total students','studentsTotal','students','All registered Student accounts'],['Active batches','batchesOpen','batches','Open learning spaces'],['Active enrollments','enrollmentsActive','enrollments','Approved batch memberships'],['Enrollment requests','enrollmentsPending','profile','Awaiting Teacher review']];
 const cashValue=(key:string)=>cash?.[key]===undefined?'—':minorToBDT(String(cash[key]));
 const gross=Number(cash?.grossCollectionsMinor??0),refunds=Number(cash?.refundsMinor??0),expenses=Number(cash?.grossExpensesMinor??0),movement=gross+refunds+expenses;
 return <div className="premium-dashboard">
  <nav className="premium-dashboard-nav" aria-label="Teacher shortcuts">{[['overview','Overview'],['students','Students'],['batches','Batches'],['enrollments','Batch requests'],['assignments','Assignments'],['exams','Examinations'],...(staff?[]:[['finance','Finance']])].map(([page,label])=><button className={page==='overview'?'portal-primary':'portal-secondary'} key={page} onClick={()=>onNavigate(page)}><PortalIcon name={page} size={17}/>{label}</button>)}</nav>
  {error&&<p className="premium-error" role="alert">{error}</p>}
  <div className="premium-metrics">{metrics.map(([label,key,icon,detail])=><PortalMetric key={key} label={label} icon={icon} value={loading?'…':Number.isSafeInteger(summary[key])?String(summary[key]):'—'} detail={detail}/>)}</div>
  {!hide('analytics')&&<TeacherDashboardAnalytics onNavigate={onNavigate} onOpenBatch={navigateBatch} version={version}/>}
  {!hide('admissions')&&<Fold title="Admissions & collections" hint="Charges, receipts and balances by batch"><ManagementFinanceSummary onOpenBatch={id=>navigateBatch('finance',id)} onOpenStudents={()=>onNavigate('students')}/></Fold>}
  {!hide('trend')&&<Fold title="12-month finance trend" hint="Billed, collected and expenses per month"><FinanceTrendChart/></Fold>}
  {relatedError&&<p className="premium-error" role="status">{relatedError}</p>}
  <div className="premium-dashboard-grid"><section className="premium-surface ov-activity" hidden={hide('activity')}><div className="premium-section-title"><h3>Recent activity</h3><button className="portal-text-button" onClick={()=>onNavigate('audit')}>View all ↗</button></div>{activity.length?<ul className="premium-mini-list">{activity.slice(0,6).map(item=><li key={item.id}><span className="premium-avatar"><PortalIcon name={item.action.startsWith('student')?'students':'assignments'} size={18}/></span><div><strong>{actionLabel(item.action)}{item.entityName?` · ${item.entityName}`:''}</strong><small>{item.actorName?`${item.actorName} · `:''}{new Date(item.occurredAt).toLocaleString('en-BD',{timeZone:'Asia/Dhaka',dateStyle:'medium',timeStyle:'short'})}</small></div></li>)}</ul>:<PortalEmpty title="No activity to display" detail="Recorded changes will appear in your audit history."/>}</section>
   <section className="premium-surface ov-schedule" hidden={hide('schedule')}><div className="premium-section-title"><h3>Class schedule</h3><button className="portal-text-button" onClick={()=>onNavigate('routine')}>View routine ↗</button></div><p className="premium-sidebar-note">Weekly classes · first {Math.min(batches.length,5)} open batches</p>{sessions.length?<ul className="premium-mini-list">{sessions.slice(0,5).map(item=><li key={item.id}><span className="premium-date-tile">{['SUN','MON','TUE','WED','THU','FRI','SAT'][Number(item.dayOfWeek)]||'CLASS'}</span><button onClick={()=>navigateBatch('routine',item.batchId)}><strong>{item.batchName}</strong><small><PortalIcon name="clock" size={11}/>{clock(item.startMinute)}–{clock(item.endMinute)}{typeof item.room==='string'&&item.room?' · '+item.room:''}</small></button></li>)}</ul>:<PortalEmpty icon="calendar" title="No classes scheduled" detail="Published batch routines will appear here."/>}</section>
   <aside className="premium-side-stack"><section className="premium-surface ov-quick"><h3>Quick actions</h3><div className="premium-quick-actions">{[['students','Student admission','profile'],['batches','Manage batches','batches'],['assignments','Assignments','assignments'],['exams','Examinations','exams']].map(([page,label,icon])=><button key={page} onClick={()=>onNavigate(page)}><PortalIcon name={icon}/>{label}</button>)}</div></section><section className="premium-surface ov-notices" hidden={hide('announcements')}><div className="premium-section-title"><h3>Announcements</h3><button className="portal-text-button" onClick={()=>onNavigate('announcements')}>View all ↗</button></div>{notices.length?<ul className="premium-mini-list">{notices.map(notice=><li key={notice.id}><span className="premium-avatar"><PortalIcon name="notifications" size={17}/></span><div><strong>{String(notice.title)}</strong><small>{String(notice.body).slice(0,130)}</small></div></li>)}</ul>:<p className="premium-sidebar-note">No published announcements in the selected batch overview.</p>}</section></aside>
   {!hide('cashflow')&&<Fold title="Income & expense summary" hint="One batch, one month"><section className="premium-surface premium-cash-summary"><div className="premium-section-title"><h3>Income & expense summary</h3><label><span className="sr-only">Statement month</span><input aria-label="Statement month" type="month" value={period} onChange={event=>setPeriod(event.target.value)}/></label></div><label className="premium-statement-batch">Batch<select aria-label="Cashflow batch" value={batch} onChange={event=>setBatch(event.target.value)}><option value="">Choose a batch</option>{batches.map(value=><option key={value.id} value={value.id}>{value.name}</option>)}</select></label>{cashError?<p className="premium-sidebar-note">{cashError}</p>:cash?<div className="premium-cash-body"><div className="premium-ring" style={{background:movement?`conic-gradient(#008d7d ${gross/movement*100}%,#a4e9d9 0 ${(gross+refunds)/movement*100}%,#e2b27c 0)`:'#e5f2ed'}}><span>{cashValue('netCashFlowMinor')}<small>Balance after expenses</small></span></div><dl><div><dt>Collections</dt><dd>{cashValue('grossCollectionsMinor')}</dd></div><div><dt>Refunds</dt><dd>{cashValue('refundsMinor')}</dd></div><div><dt>Expenses</dt><dd>{cashValue('grossExpensesMinor')}</dd></div></dl></div>:<p className="premium-sidebar-note">Choose an available batch to view its posted financial records.</p>}<p className="premium-sidebar-note">Posted payments and expenses · {cash?.basis==='posted_dhaka'?'Bangladesh time':'months counted in UTC'}</p></section></Fold>}
   <section className="premium-surface premium-dashboard-banner"><span className="portal-kicker">GROW TOGETHER</span><h3>Empower students.<br/>Build brighter futures.</h3><p>Manage learning spaces, connect students and keep their progress in view.</p><button className="portal-primary" onClick={()=>onNavigate('batches')}>Manage your batches <PortalIcon name="arrow" size={16}/></button></section>
  </div>
 </div>;
}
