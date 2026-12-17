import type {CSSProperties} from 'react';
import Link from '@/components/common/ProgressLink';
import type {SiteSection} from '@/server/website/public-site';
import './batch-routine.css';

type Labels=Record<string,string>;
const WEEK:[number,string][]=[[6,'Sat'],[0,'Sun'],[1,'Mon'],[2,'Tue'],[3,'Wed'],[4,'Thu'],[5,'Fri']];
const HUES=[172,212,32,276,340,120,46];
const clock=(m:unknown)=>{if(typeof m!=='number'||!Number.isFinite(m))return '';const h=Math.floor(m/60),mm=m%60;return `${((h+11)%12)+1}:${String(mm).padStart(2,'0')} ${h>=12?'PM':'AM'}`;};
const label=(ui:Labels,key:string,fallback:string)=>ui[key]??fallback;

/**
 * Class routine drawn live from the batches shown on the website (Teacher portal → Batches, Website Admin → Courses on
 * website). Nothing here is typed by hand: a new batch, a changed class time or a closed batch shows up by itself.
 */
export function BatchRoutine({section,ui={}}:{section:SiteSection;ui?:Labels}){
 const rows=section.items.slice().sort((a,b)=>a.order-b.order).map((item,i)=>{const m=item.metadata??{};return {id:item.id,name:item.title,detail:item.description,days:Array.isArray(m.days)?(m.days as number[]):[],time:[clock(m.start),clock(m.end)].filter(Boolean).join(' – '),change:typeof m.change==='string'?m.change:'',open:m.open===true,hue:HUES[i%HUES.length]};});
 return <section className="tale-block bm-routine" id={`section-${section.id}`}>
  <div className="tale-section-title"><span className="tale-eyebrow">{label(ui,'routineEyebrow','CLASS ROUTINE')}</span><h2>{section.heading||'Weekly timetable'}</h2>{section.body&&<p>{section.body}</p>}</div>
  {rows.length===0?<p className="bm-routine-empty" role="status"><span aria-hidden="true">🗓</span>{label(ui,'routineEmpty','The class routine will appear here as soon as a batch is published on the website.')}</p>:<>
   <div className="bm-week" role="table" aria-label="Classes by day of the week">
    <div className="bm-week-row bm-week-head" role="row">{WEEK.map(([,d])=><span key={d} role="columnheader">{d}</span>)}</div>
    <div className="bm-week-row" role="row">{WEEK.map(([day,d])=>{const today=rows.filter(r=>r.days.includes(day));return <div key={d} role="cell" className={'bm-week-day'+(today.length?'':' is-free')} aria-label={`${d}: ${today.length?today.map(r=>r.name+(r.time?' '+r.time:'')).join(', '):'no class'}`}>
     {today.map(r=><span key={r.id} className="bm-week-class" style={{'--hue':r.hue} as CSSProperties}><b>{r.name}</b>{r.time&&<small>{r.time}</small>}</span>)}</div>;})}</div>
   </div>
   <div className="bm-routine-cards">{rows.map(r=><article key={r.id} id={`item-${r.id.toLowerCase()}`} className="bm-routine-card" style={{'--hue':r.hue} as CSSProperties}>
    <header><i aria-hidden="true"/><div><h3>{r.name}</h3>{r.detail&&<p>{r.detail}</p>}</div>{r.open&&<span className="bm-routine-open">{label(ui,'admissionOpen','Admission open')}</span>}</header>
    <div className="bm-routine-days" aria-label="Class days">{WEEK.map(([day,d])=><span key={d} className={r.days.includes(day)?'is-on':''}>{d}</span>)}</div>
    {r.time&&<p className="bm-routine-time"><span aria-hidden="true">🕒</span>{r.time}</p>}
    {r.change&&<p className="bm-routine-change">{r.change}</p>}
   </article>)}</div>
   <p className="bm-routine-more"><Link href="/site/academic-calendar">{label(ui,'routineCalendarLink','See every class date in the academic calendar')} <span aria-hidden="true">→</span></Link></p>
  </>}
 </section>;
}
