'use client';
import './v4-workspace.css';

/** Tabs that join pages sharing one menu entry (রুটিন: week, one batch, calendar; নোটিশ: notices, announcements). */
export function SectionTabs({tabs,active,onPick}:{tabs:{ids:readonly string[];labels:readonly string[]};active:string;onPick:(id:string)=>void}){
 return <nav className="section-tabs" aria-label="এই পাতার ভাগ"><ul role="tablist">{tabs.ids.map((id,i)=><li key={id}>
  <button type="button" role="tab" aria-selected={active===id} className={active===id?'is-on':''} onClick={()=>{if(active!==id)onPick(id);}}>{tabs.labels[i]}</button></li>)}</ul></nav>;
}
