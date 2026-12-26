'use client';
import type {ReactNode} from 'react';
import {PortalIcon} from './PortalPrimitives';
import {studentHomeCards} from './student-home-summary';
import './v4-workspace.css';

const ICON={results:'results',dues:'finance',notices:'announcements',routine:'routine'} as const;

/** The student's home (owner's brief, পর্ব ৪.৩): আমার ফল, বাকি টাকা, নোটিশ, রুটিন; the old overview folded under "আরও". */
export function StudentHomeSimple({record,unread,alerts,more,onNavigate}:{record:Record<string,unknown>;unread:number;alerts:ReactNode;more:ReactNode;onNavigate:(page:string)=>void}){
 const name=(typeof record.fullName==='string'?record.fullName:'').split(' ')[0];
 return <section className="sthome" aria-label="হোম">
  <h2 className="sthome-hi">{name?`স্বাগতম, ${name}`:'স্বাগতম'}</h2>
  {alerts}
  <div className="sthome-grid">{studentHomeCards(record,unread).map(c=><button key={c.id} type="button" className="sthome-card" data-tone={c.tone} onClick={()=>onNavigate(c.page)}>
   <span className="sthome-icon" aria-hidden="true"><PortalIcon name={ICON[c.id]} size={24}/></span><strong>{c.title}</strong><small>{c.line}</small></button>)}</div>
  <details className="sthome-more"><summary>আরও: আমার পড়ার হিসাব, সামনে কী আছে</summary>{more}</details>
 </section>;
}
