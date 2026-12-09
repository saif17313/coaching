'use client';
import {useEffect,useState} from 'react';
import {managementRead} from '@/client/management-api';
import {alertText} from '@/shared/alert-text.mjs';
import './student-alerts.css';

type Alert={kind:string}&Record<string,unknown>;
/** Student dashboard: current alerts from the office thresholds (absence, missed exams, results, attendance, fees). */
export function StudentAlerts({onNavigate}:{onNavigate?:(tab:string)=>void}){
 const [alerts,setAlerts]=useState<Alert[]|null>(null);
 useEffect(()=>{let live=true;managementRead<{alerts:Alert[]}>('my-alerts',{},'student').then(d=>{if(live)setAlerts(Array.isArray(d?.alerts)?d.alerts:[]);}).catch(()=>{if(live)setAlerts([]);});return()=>{live=false;};},[]);
 if(!alerts?.length)return null;
 const go:Record<string,string>={overdue_fees:'dues',absence:'attendance',low_attendance:'attendance',missed_exam:'results',low_result:'results'};
 return <section className="st-alerts" aria-label="Alerts">
  {alerts.map((a,i)=>{const t=alertText(a);return <article key={a.kind+i} className={'st-alert is-'+t.tone}>
   <span className="st-alert-icon" aria-hidden="true">{a.kind==='overdue_fees'?'৳':a.kind==='absence'||a.kind==='low_attendance'?'!':'✎'}</span>
   <div><strong>{t.title}</strong><small lang="bn">{t.bn}</small>{t.detail&&<em>{t.detail}</em>}</div>
   {onNavigate&&go[a.kind]&&<button type="button" onClick={()=>onNavigate(go[a.kind])}>{a.kind==='overdue_fees'?'Pay':'View'}</button>}
  </article>;})}
 </section>;
}
