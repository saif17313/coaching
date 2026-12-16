'use client';
import {useCallback,useEffect,useState} from 'react';
import {managementCommand,managementRead} from '@/client/management-api';
import './site-look.css';

/**
 * Website Admin → Courses on website. Courses are created in the Teacher panel (Batches); here the owner only chooses
 * which existing batches the public website shows, which ones are featured on the homepage, and their order.
 * Changes are live immediately (no draft): a batch card only ever shows the batch's own published details.
 */
type Choice={id:string;code:string;name:string;subject:string;level:string;session:string;coverMediaId:string|null;status:string;admissionOpen:boolean;visible:boolean;featured:boolean;order:number};
const STATUS:Record<string,string>={draft:'Draft',open:'Open',running:'Running',completed:'Completed',cancelled:'Cancelled'};

export function WebsiteCoursesPanel({compact=false,onChanged}:{compact?:boolean;onChanged?:()=>void}={}){
 const [rows,setRows]=useState<Choice[]|null>(null),[busy,setBusy]=useState(''),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const load=useCallback(async()=>{try{const data=await managementRead<Choice[]>('website-courses');setRows(Array.isArray(data)?data:[]);setError('');}catch(e){setError(e instanceof Error?e.message:'Could not load your batches.');setRows([]);}},[]);
 useEffect(()=>{void Promise.resolve().then(load);},[load]);
 async function save(row:Choice,patch:Partial<Pick<Choice,'visible'|'featured'|'order'>>){
  const next={...row,...patch};if(!next.visible)next.featured=false;
  setBusy(row.id);setError('');setNotice('');
  try{await managementCommand('batch-website',{batchId:row.id,visible:next.visible,featured:next.featured,order:next.order});
   setRows(rs=>rs?.map(r=>r.id===row.id?next:r)??null);onChanged?.();
   setNotice(next.visible?`"${row.name}" is now shown on the website${next.featured?' and featured on the homepage':''}.`:`"${row.name}" is hidden from the website.`);
  }catch(e){setError(e instanceof Error?e.message.replaceAll('_',' '):'Saving failed.');}
  finally{setBusy('');}
 }
 const shown=(rows??[]).filter(r=>r.visible).sort((a,b)=>a.order-b.order||a.name.localeCompare(b.name));
 async function move(row:Choice,delta:number){
  const list=shown.slice();const i=list.findIndex(r=>r.id===row.id),j=i+delta;if(i<0||j<0||j>=list.length)return;
  [list[i],list[j]]=[list[j],list[i]];
  for(const [index,r] of list.entries())if(r.order!==index)await save(r,{order:index});
 }
 return <section className={'look-studio'+(compact?' is-compact':'')} aria-label="Courses on the website">
  {!compact&&<header className="look-hero">
   <span className="look-hero-mark" aria-hidden="true" style={{fontSize:34}}>📚</span>
   <div><p className="look-eyebrow">WEBSITE ADMIN · COURSES</p><h2>Courses on website <span>ওয়েবসাইটে কোর্স</span></h2><p>Courses are created in the Teacher panel under Batches. Here you only choose which of them the website shows. Switch a batch on and it appears on the Courses page at once, with its cover photo, schedule and fees.</p></div>
   <a className="look-hero-link" href="/site/courses" target="_blank" rel="noopener">Open Courses page ↗</a>
  </header>}
  {error&&<p className="look-alert" role="alert">{error}</p>}
  {notice&&<p className="look-ok" role="status">{notice}</p>}
  {!rows?<div className="look-loading" role="status"><span/>Loading your batches…</div>:rows.length===0?<p className="look-hint">No batches yet. Create one in Teacher Portal → Batches, then come back here.</p>:<>
   <div className="look-group"><div className="look-legend"><span>Shown on the website</span><small>ওয়েবসাইটে দেখানো হচ্ছে ({shown.length})</small></div>
    {shown.length===0?<p className="look-hint">Nothing chosen yet, so the website shows “Courses coming soon”. Switch on a batch below.</p>:
    <ol className="wc-list">{shown.map((r,i)=><li key={r.id} className="wc-row is-on">
     <Cover row={r}/><div className="wc-text"><strong>{r.name}</strong><small>{[r.subject,r.level,r.session].filter(Boolean).join(' · ')||r.code}</small></div>
     <label className={'wc-star'+(r.featured?' is-on':'')} title="Feature on the homepage"><input type="checkbox" checked={r.featured} disabled={busy===r.id} onChange={e=>void save(r,{featured:e.target.checked})}/>★ <span>Home</span></label>
     <span className="wc-move"><button type="button" aria-label={`Move ${r.name} up`} disabled={i===0||Boolean(busy)} onClick={()=>void move(r,-1)}>↑</button><button type="button" aria-label={`Move ${r.name} down`} disabled={i===shown.length-1||Boolean(busy)} onClick={()=>void move(r,1)}>↓</button></span>
     <Switch on label={`Show ${r.name} on the website`} disabled={busy===r.id} onChange={v=>void save(r,{visible:v})}/>
    </li>)}</ol>}
    <p className="look-hint">★ Home: featured batches appear in the homepage course carousel. If none is starred, the homepage shows all of them.</p>
   </div>
   <div className="look-group"><div className="look-legend"><span>Your other batches</span><small>অন্যান্য ব্যাচ</small></div>
    <ul className="wc-list">{rows.filter(r=>!r.visible).map(r=><li key={r.id} className="wc-row">
     <Cover row={r}/><div className="wc-text"><strong>{r.name}</strong><small>{[r.subject,r.level,STATUS[r.status]??r.status].filter(Boolean).join(' · ')}</small></div>
     <Switch on={false} label={`Show ${r.name} on the website`} disabled={busy===r.id||r.status==='cancelled'||r.status==='draft'} onChange={v=>void save(r,{visible:v,order:shown.length})}/>
    </li>)}</ul>
   </div>
  </>}
 </section>;
}
function Cover({row}:{row:Choice}){
 // eslint-disable-next-line @next/next/no-img-element -- signed-in private preview of the batch cover
 return row.coverMediaId?<img className="wc-cover" src={`/api/v1/teacher/website/media/${row.coverMediaId}/preview`} alt="" loading="lazy"/>:<span className="wc-cover wc-cover-empty" aria-hidden="true">{row.name.slice(0,2).toUpperCase()}</span>;
}
function Switch({on,label,disabled,onChange}:{on:boolean;label:string;disabled?:boolean;onChange:(v:boolean)=>void}){
 return <label className={'wc-switch'+(on?' is-on':'')}><input type="checkbox" role="switch" aria-label={label} checked={on} disabled={disabled} onChange={e=>onChange(e.target.checked)}/><i aria-hidden="true"/></label>;
}
