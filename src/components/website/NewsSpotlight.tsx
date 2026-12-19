import Link from 'next/link';
import Image from './SiteImage';
import type {SiteItem} from '@/server/website/public-site';
import './news-spotlight.css';

const MEDIA=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SAMPLE=/^\[SAMPLE\]\s*/;
const text=(v:unknown)=>typeof v==='string'?v.trim():'';
/** "2026-07-18" → {day:'18',mon:'JUL'}; free text is shown as it is. */
export function dateBadge(m:Record<string,unknown>){const d=text(m.date);const iso=/^(\d{4})-(\d{2})-(\d{2})$/.exec(d);
 if(iso)return {day:iso[3],mon:new Date(d+'T00:00:00Z').toLocaleString('en-GB',{month:'short',timeZone:'UTC'}).toUpperCase()};
 return d?{day:d.split(/\s+/)[0]??'',mon:(text(m.month)||d.split(/\s+/).slice(1).join(' ')).slice(0,3).toUpperCase()}:null;}
const Pin=()=><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 22s7-6.2 7-12a7 7 0 0 0-14 0c0 5.8 7 12 7 12Z" fill="none" stroke="currentColor" strokeWidth="1.8"/><circle cx="12" cy="10" r="2.5" fill="currentColor"/></svg>;
const Clock=()=><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="1.8"/><path d="M12 7v5l3 2" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/></svg>;

/** News & events on a deep navy stage: one featured story with a side list of updates. All content from the CMS. */
export function NewsSpotlight({items,heading,eyebrow,link,allHref}:{items:SiteItem[];heading:string;eyebrow:string;link:(id:string)=>string|null;allHref:string}){
 if(!items.length)return null;
 const [lead,...rest]=items;const lm=lead.metadata??{};const lb=dateBadge(lm);const leadPhoto=lead.mediaId&&MEDIA.test(lead.mediaId)?lead.mediaId:null;const leadHref=link(lead.id);
 return <section className="nsp" aria-labelledby="nsp-h">
  <div className="nsp-glow" aria-hidden="true"/>
  <div className="nsp-head"><span className="nsp-eyebrow">✦ {eyebrow}</span><h2 id="nsp-h">{heading}</h2></div>
  <div className="nsp-grid">
   <article className="nsp-lead">
    <div className="nsp-lead-media">{leadPhoto?<Image unoptimized src={`/api/v1/public/media/${leadPhoto}`} alt="" width={900} height={560} sizes="(max-width:900px) 92vw,640px"/>:<div className="nsp-placeholder" aria-hidden="true">Σ</div>}
     {text(lm.category)&&<span className="nsp-chip">{text(lm.category)}</span>}{lb&&<span className="nsp-date"><b>{lb.day}</b>{lb.mon}</span>}</div>
    <div className="nsp-lead-body">
     {(text(lm.time)||text(lm.location))&&<p className="nsp-meta">{text(lm.time)&&<span><Clock/>{text(lm.time)}</span>}{text(lm.location)&&<span><Pin/>{text(lm.location)}</span>}</p>}
     <h3>{lead.title.replace(SAMPLE,'')}</h3><p className="nsp-excerpt">{text(lm.excerpt)||lead.description}</p>
     {leadHref&&<Link className="nsp-more" href={leadHref}>Read details <span aria-hidden="true">→</span></Link>}
    </div>
   </article>
   <ul className="nsp-list">{rest.slice(0,4).map(it=>{const m=it.metadata??{},b=dateBadge(m),photo=it.mediaId&&MEDIA.test(it.mediaId)?it.mediaId:null,href=link(it.id);
    return <li key={it.id}><article className="nsp-item">
     <div className="nsp-thumb">{photo?<Image unoptimized src={`/api/v1/public/media/${photo}`} alt="" width={200} height={200}/>:<span aria-hidden="true">Σ</span>}{b&&<span className="nsp-date nsp-date-sm"><b>{b.day}</b>{b.mon}</span>}</div>
     <div>{text(m.category)&&<span className="nsp-chip nsp-chip-sm">{text(m.category)}</span>}<h4>{it.title.replace(SAMPLE,'')}</h4>{href&&<Link className="nsp-more" href={href}>View update <span aria-hidden="true">→</span></Link>}</div>
    </article></li>;})}
    <li><Link className="nsp-all" href={allHref}>All news &amp; events <span aria-hidden="true">→</span></Link></li></ul>
  </div>
 </section>;
}
