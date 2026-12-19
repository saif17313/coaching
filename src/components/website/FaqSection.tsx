import Link from '@/components/common/ProgressLink';
import type {SiteSection} from '@/server/website/public-site';
import './faq-section.css';

type Faq={id:string;q:string;a:string};
const text=(v:unknown)=>typeof v==='string'?v.trim():'';
/** Questions come from the section's cards and, for typed sections, its "Questions" list. */
function faqsOf(section:SiteSection):Faq[]{
 const cards=section.items.slice().sort((a,b)=>a.order-b.order).map(i=>({id:i.id,q:i.title.trim(),a:i.description.trim()}));
 const typed=Array.isArray(section.content?.faqs)?section.content.faqs.flatMap((row,i)=>{if(!row||typeof row!=='object')return [];const r=row as Record<string,unknown>;return text(r.question)?[{id:`${section.id}-${i}`,q:text(r.question),a:text(r.answer)}]:[];}):[];
 return [...cards,...typed].filter(f=>f.q);
}
const Chevron=()=><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/></svg>;

/** Frequently asked questions: an editorial intro beside a numbered accordion. One answer opens at a time. */
export function FaqSection({section,ui,contactHref}:{section:SiteSection;ui:Record<string,string>;contactHref:string|null}){
 const faqs=faqsOf(section);
 if(!faqs.length&&!section.heading)return null;
 return <section id={`section-${section.id}`} className="tale-block tale-faq fq">
  <div className="fq-intro">
   <span className="tale-eyebrow">{ui.faqEyebrow??'HELPFUL ANSWERS'}</span>
   <h2>{section.heading||'Frequently asked questions'}</h2>
   {section.body&&<p>{section.body}</p>}
   {faqs.length>0&&<p className="fq-count"><b>{faqs.length}</b> {faqs.length===1?'answer':'answers'} ready for you</p>}
   <div className="fq-help">
    <span className="fq-help-icon" aria-hidden="true">?</span>
    <div><strong>{ui.faqHelpTitle??'Still have a question?'}</strong><small>{ui.faqHelpBody??'The coaching team is happy to help.'}</small></div>
    <div className="fq-help-links">{contactHref&&<Link href={contactHref}>{ui.faqContact??'Contact us'} <span aria-hidden="true">→</span></Link>}<Link prefetch={false} href="/portal">{ui.portalLink??'Student / Teacher portal'} <span aria-hidden="true">↗</span></Link></div>
   </div>
  </div>
  <div className="fq-list">{faqs.map((f,i)=><details key={f.id} name={`faq-${section.id}`} open={i===0||undefined}>
   <summary><span className="fq-num" aria-hidden="true">{String(i+1).padStart(2,'0')}</span><span className="fq-q">{f.q}</span><span className="fq-icon"><Chevron/></span></summary>
   {f.a&&<div className="fq-a"><p>{f.a}</p></div>}
  </details>)}</div>
 </section>;
}
