import Link from '@/components/common/ProgressLink';
import {WEBSITE_ADMISSION_FORM} from '@/shared/website-admission.mjs';
import type {ReactNode} from 'react';
import './site-footer.css';

type FooterLink={label:string;url:string};
const Arrow=()=><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 17 17 7M9 7h8v8" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg>;
const Mail=()=><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="3" fill="none" stroke="currentColor" strokeWidth="1.8"/><path d="m4 7 8 6 8-6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"/></svg>;
const Phone=()=><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 4h3.5l1.6 4.2-2.2 1.4a11 11 0 0 0 5.5 5.5l1.4-2.2L19 14.5V18a2 2 0 0 1-2 2A15 15 0 0 1 3 6a2 2 0 0 1 2-2z" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"/></svg>;
const Up=()=><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V5M6 11l6-6 6 6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg>;

/**
 * Site footer (2026-12-19): a call-to-action card, brand column with verified contact chips, three link columns,
 * an oversized wordmark and a bottom bar. Every fact (name, text, email, phone, links) comes from published settings.
 */
export function SiteFooter({name,mark,description,note,email,phone,explore,pages,copyright,ui}:{name:string;mark:ReactNode;description:string;note?:string;email?:string;phone?:string;explore:FooterLink[];pages:string[];copyright:string;ui:Record<string,string>}){
 const has=(slug:string)=>pages.includes(slug);
 const academics:FooterLink[]=[['academic-calendar','Academic calendar'],['class-routine','Class routine'],['materials','Materials'],['news-events','News & events']].filter(([slug])=>has(slug)).map(([slug,label])=>({label,url:`/site/${slug}`}));
 const primary=has('courses')?{label:ui.ctaPrimary??'Explore courses',url:'/site/courses'}:has('about')?{label:ui.explorePage??'Discover more',url:'/site/about'}:null;
 return <footer id="website-footer" className="sf">
  <div className="sf-glow" aria-hidden="true"/>
  <div className="sf-inner">
   <div className="sf-cta">
    <div className="sf-cta-copy"><span className="sf-eyebrow">✦ {ui.footerCtaEyebrow??'Begin your journey'}</span><h2>{ui.footerCtaTitle??'Ready to learn maths with confidence?'}</h2></div>
    <div className="sf-cta-actions">
     {primary&&<Link className="sf-btn sf-btn-gold" href={primary.url}>{primary.label} <Arrow/></Link>}
     {has('contact')?<Link className="sf-btn sf-btn-ghost" href="/site/contact">{ui.ctaSecondary??'Get in touch'} <Arrow/></Link>:<Link prefetch={false} className="sf-btn sf-btn-ghost" href="/portal">{ui.dashboardButton??'My dashboard'} <Arrow/></Link>}
    </div>
   </div>
   <div className="sf-main">
    <div className="sf-brand">
     <Link href="/" className="sf-logo">{mark}<span>{name}</span></Link>
     <p>{description}</p>
     {note&&<small className="sf-note">{note}</small>}
     {(email||phone)&&<div className="sf-contact">{phone&&<a href={`tel:${phone}`}><Phone/>{phone}</a>}{email&&<a href={`mailto:${email}`}><Mail/>{email}</a>}</div>}
    </div>
    <nav className="sf-col" aria-label={ui.footerExplore??'Explore'}><h3>{ui.footerExplore??'Explore'}</h3><ul>{explore.map(l=><li key={l.url+l.label}><Link href={l.url}>{l.label}<Arrow/></Link></li>)}</ul></nav>
    {academics.length>0&&<nav className="sf-col" aria-label={ui.footerAcademics??'Academics'}><h3>{ui.footerAcademics??'Academics'}</h3><ul>{academics.map(l=><li key={l.url}><Link href={l.url}>{l.label}<Arrow/></Link></li>)}</ul></nav>}
    <div className="sf-col"><h3>{ui.footerContact??'Get in touch'}</h3><ul>
     {has('contact')&&<li><Link href="/site/contact">{ui.footerContactPage??'Contact page'}<Arrow/></Link></li>}
     {has('reviews')&&<li><Link href="/site/reviews">Student reviews<Arrow/></Link></li>}
     {WEBSITE_ADMISSION_FORM&&<li><Link prefetch={false} href="/apply">Apply for admission<Arrow/></Link></li>}
     <li><Link prefetch={false} href="/portal">{ui.portalLink??'Student / Teacher portal'}<Arrow/></Link></li>
    </ul>
     <Link prefetch={false} href="/portal" className="sf-portal-card"><span className="sf-portal-dot" aria-hidden="true"/><span><b>{ui.dashboardButton??'My dashboard'}</b><small>Results, routine and payments</small></span><Arrow/></Link>
    </div>
   </div>
   <p className="sf-wordmark" aria-hidden="true">{name}</p>
   <div className="sf-bottom"><span>© {copyright}</span><a href="#tale-content" className="sf-top">{ui.backToTop??'Back to top'} <span className="sf-top-icon"><Up/></span></a></div>
  </div>
 </footer>;
}
