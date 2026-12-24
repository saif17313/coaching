'use client';
import {useEffect,useMemo,useRef,useState,type ReactNode} from 'react';
import {managementRead} from '@/client/management-api';
import {PortalIcon} from './PortalPrimitives';
import {StudentFace} from './ProfileAvatar';
import './mobile-shell.css';
import './portal-app.css';
import './portal-mobile.css';

type Page={id:string;label:string;category:string};
type Role='teacher'|'student';
/** Primary destinations per role (4 + More). Every other page stays reachable through More and the drawer. */
export const BOTTOM_NAV:Record<Role,{id:string;label:string;bn:string;covers?:readonly string[]}[]>={
 teacher:[{id:'overview',label:'Overview',bn:'সারসংক্ষেপ'},{id:'students',label:'Students',bn:'শিক্ষার্থী'},{id:'batches',label:'Batches',bn:'ব্যাচ'},{id:'exams',label:'Exams',bn:'পরীক্ষা'}],
 // Students: Home and three of the five main options (their hub pages); "My account" is the avatar at the top and in More.
 student:[{id:'dashboard',label:'Home',bn:'হোম'},
  {id:'hub:study',label:'Classes',bn:'ক্লাস',covers:['batches','routine','calendar','subjects','materials','announcements']},
  {id:'hub:exams',label:'Exams',bn:'পরীক্ষা',covers:['exams','results','assignments','progress','selfexams','attendance']},
  {id:'hub:fees',label:'Fees',bn:'ফি',covers:['dues','payments','billing']}],
};
const ICON:Record<string,string>={'hub:study':'batches','hub:exams':'exams','hub:fees':'finance',overview:'overview',dashboard:'dashboard',attendance:'routine',students:'students',ledger:'finance',collect:'finance',batches:'batches',routine:'routine',results:'results',exams:'exams'};

/** Phone app bar actions: notifications (Alerts for staff, Notifications for Students) and the account page. */
export function MobileTopActions({role,tab,onNavigate,avatar}:{role:Role;tab:string;onNavigate:(id:string)=>void;avatar:ReactNode}){
 const bell=role==='teacher'?{id:'alerts',label:'Alerts and follow-up'}:{id:'notifications',label:'Notifications'};
 const me=role==='teacher'?{id:'settings',label:'Account and settings'}:{id:'profile',label:'My profile'};
 return <div className="m-top-actions">
  <button type="button" className={'m-icon-btn'+(tab===bell.id?' is-on':'')} aria-label={bell.label} aria-current={tab===bell.id?'page':undefined} onClick={()=>onNavigate(bell.id)}><PortalIcon name="notifications" size={21}/></button>
  <button type="button" className={'m-avatar-btn'+(tab===me.id?' is-on':'')} aria-label={me.label} aria-current={tab===me.id?'page':undefined} onClick={()=>onNavigate(me.id)}>{avatar}</button>
 </div>;
}

/** Fixed bottom navigation for phones (role-aware, 5 items including More). */
export function MobileBottomNav({role,tab,onNavigate,onMore,moreOpen}:{role:Role;tab:string;onNavigate:(id:string)=>void;onMore:()=>void;moreOpen:boolean}){
 const items=BOTTOM_NAV[role];const on=(i:{id:string;covers?:readonly string[]})=>tab===i.id||!!i.covers?.includes(tab);const inPrimary=items.some(on);
 return <nav className="mnav" aria-label="Main">
  {items.map(i=><button key={i.id} type="button" className={'mnav-item'+(on(i)?' is-on':'')} aria-current={tab===i.id?'page':undefined} onClick={()=>onNavigate(i.id)}>
   <PortalIcon name={ICON[i.id]??i.id} size={22}/><span>{i.label}</span></button>)}
  <button type="button" className={'mnav-item'+(!inPrimary||moreOpen?' is-on':'')} aria-haspopup="dialog" aria-expanded={moreOpen} onClick={onMore}>
   <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg><span>More</span></button>
 </nav>;
}

type Hit={id:string;name:string;roll:string;photo:string|null};
/** "More" sheet: global search (pages + Students for staff), every page grouped, workspace switch and sign-out. */
export function MoreSheet({role,pages,groupOf,tab,onNavigate,onWebsite,onLogout,onClose,onOpenStudent}:{role:Role;pages:Page[];groupOf:(p:Page)=>string;tab:string;onNavigate:(id:string)=>void;onWebsite?:()=>void;onLogout:()=>void;onClose:()=>void;onOpenStudent?:(id:string)=>void}){
 const [q,setQ]=useState(''),[hits,setHits]=useState<Hit[]>([]),input=useRef<HTMLInputElement>(null);
 useEffect(()=>{const key=(e:KeyboardEvent)=>{if(e.key==='Escape')onClose();};document.addEventListener('keydown',key);const o=document.body.style.overflow;document.body.style.overflow='hidden';return()=>{document.removeEventListener('keydown',key);document.body.style.overflow=o;};},[onClose]);
 useEffect(()=>{if(role!=='teacher'||q.trim().length<2){const t=window.setTimeout(()=>setHits([]),0);return()=>window.clearTimeout(t);}
  const c=new AbortController();const t=window.setTimeout(()=>{managementRead<{students:{id:string;fullName:string;admissionRoll:string;photoMediaId:string|null}[]}>('students',{q:q.trim(),limit:6,offset:0},'teacher',c.signal)
   .then(d=>{if(!c.signal.aborted)setHits(d.students.map(s=>({id:s.id,name:s.fullName,roll:s.admissionRoll,photo:s.photoMediaId?`/api/v1/teacher/students/${s.id}/photo`:null})));}).catch(()=>{});},250);
  return()=>{c.abort();window.clearTimeout(t);};},[q,role]);
 const term=q.trim().toLowerCase();
 const shown=useMemo(()=>pages.filter(p=>!term||p.label.toLowerCase().includes(term)||p.category.toLowerCase().includes(term)),[pages,term]);
 const groups=[...new Set(shown.map(groupOf))];
 return <div className="msheet-backdrop" onClick={onClose}><div className="msheet" role="dialog" aria-modal="true" aria-label="All pages and search" onClick={e=>e.stopPropagation()}>
  <div className="msheet-grip" aria-hidden="true"/>
  <label className="msheet-search"><span className="sr-only">Search pages{role==='teacher'?' and Students':''}</span>
   <input ref={input} type="search" inputMode="search" placeholder={role==='teacher'?'Search pages, Student name, ID or phone':'Search pages'} value={q} onChange={e=>setQ(e.target.value)}/></label>
  {hits.length>0&&<section aria-label="Students"><h4 className="msheet-h">Students</h4><ul className="msheet-list">{hits.map(h=><li key={h.id}><button type="button" onClick={()=>{onOpenStudent?.(h.id);onClose();}}>
   <StudentFace studentId={h.id} name={h.name} size={32}/><span><b>{h.name||'Student'}</b><small>{h.roll}</small></span></button></li>)}</ul></section>}
  {groups.map(g=><section key={g} aria-label={g}><h4 className="msheet-h">{g}</h4><ul className="msheet-grid">{shown.filter(p=>groupOf(p)===g).map(p=><li key={p.id}>
   <button type="button" className={tab===p.id?'is-on':''} aria-current={tab===p.id?'page':undefined} onClick={()=>{onNavigate(p.id);onClose();}}><PortalIcon name={p.id} size={20}/><span>{p.label}</span></button></li>)}</ul></section>)}
  {!shown.length&&!hits.length&&<p className="studio-hint">Nothing matches “{q}”.</p>}
  <div className="msheet-actions">
   {onWebsite&&<button type="button" className="portal-secondary" onClick={()=>{onWebsite();onClose();}}>Website Admin</button>}
   <a className="portal-secondary" href="/" target="_blank" rel="noopener">Public website ↗</a>
   <button type="button" className="portal-secondary msheet-logout" onClick={onLogout}>Sign out</button>
  </div>
 </div></div>;
}
