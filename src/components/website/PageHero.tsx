import type {CSSProperties,ReactNode} from 'react';
import Link from '@/components/common/ProgressLink';
import type {SiteSection} from '@/server/website/public-site';
import './page-hero.css';
import './bm-hero.css';

const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const str=(v:unknown)=>typeof v==='string'?v:'';
const num=(v:unknown,min:number,max:number,fallback:number)=>typeof v==='number'&&Number.isFinite(v)?Math.min(max,Math.max(min,v)):fallback;
export const HEADER_FIELD_KEYS=['headerShowImage','headerImage','headerImageMobile','headerImageAlt','headerFocalX','headerFocalY','headerOverlay','headerTone','headerAlign','headerCredit'];
const TONES:Record<string,string>={navy:'8,26,46',teal:'6,58,62',ink:'14,16,20',warm:'46,28,10'};

/** A short fact the banner can show from published content (for example "3 courses"). */
export type HeroFact={value:string;label:string};
/**
 * Interior page banner (redesigned 2026-12-17). Every word comes from the page's own banner section in Website Admin:
 * eyebrow, heading with an optional gold highlighted phrase, subtitle, short text and an optional background photograph
 * (desktop + mobile, focal point, overlay). Without a photograph a page-themed illustration is drawn. Facts are counted
 * from the page's published cards, so they never claim anything the page does not show.
 */
export function PageHero({section,slug,title,body,pageTitle,facts=[],children}:{section:SiteSection;slug:string;title:string;body:string;pageTitle?:string;facts?:HeroFact[];children?:ReactNode}){
 const c=section.content??{};
 const desktop=UUID.test(str(c.headerImage))?str(c.headerImage):'';
 const mobile=UUID.test(str(c.headerImageMobile))?str(c.headerImageMobile):'';
 const show=c.headerShowImage!==false&&!!(desktop||mobile);
 const alt=str(c.headerImageAlt);
 const style={'--hero-focal':`${num(c.headerFocalX,0,100,50)}% ${num(c.headerFocalY,0,100,45)}%`,'--hero-overlay':String(num(c.headerOverlay,0,90,show?55:0)/100),
  '--hero-tone':TONES[str(c.headerTone)]??TONES.navy} as CSSProperties;
 const name=(pageTitle||slug.replaceAll('-',' ')).trim();
 const highlight=str(c.highlightedText).trim(),subtitle=str(c.subtitle).trim();
 // The highlighted phrase is gilded where it appears in the heading, or added after it.
 const at=highlight?title.toLowerCase().indexOf(highlight.toLowerCase()):-1;
 const heading=highlight?at>=0?<>{title.slice(0,at)}<em>{title.slice(at,at+highlight.length)}</em>{title.slice(at+highlight.length)}</>:<>{title} <em>{highlight}</em></>:title;
 return <section data-scene={sceneOf(slug)} className={'bm-hero'+(show?' has-photo':' has-scene')+(str(c.headerAlign)==='center'?' is-center':'')} id={`section-${section.id}`} style={style}>
  {show&&<picture className="bm-hero-media">
   {mobile&&desktop&&<source media="(max-width:700px)" srcSet={`/api/v1/public/media/${mobile}`}/>}
   {/* eslint-disable-next-line @next/next/no-img-element -- CMS media route; responsive source per breakpoint */}
   <img src={`/api/v1/public/media/${desktop||mobile}`} alt={alt} aria-hidden={alt?undefined:true} fetchPriority="high" loading="eager" decoding="async"/>
  </picture>}
  <span className="bm-hero-grid" aria-hidden="true"/>
  <div className="bm-hero-inner">
   <div className="bm-hero-copy">
    <nav className="bm-hero-crumbs" aria-label="Breadcrumb"><Link href="/">Home</Link><span aria-hidden="true">›</span><span aria-current="page">{name}</span></nav>
    <span className="bm-hero-eyebrow"><i aria-hidden="true"/>{str(c.eyebrow)||name}</span>
    <h1>{heading}</h1>
    {subtitle&&<p className="bm-hero-subtitle">{subtitle}</p>}
    {body&&<p className="bm-hero-body">{body}</p>}
    {children}
    {facts.length>0&&<ul className="bm-hero-facts" aria-label="At a glance">{facts.slice(0,3).map(f=><li key={f.label}><strong>{f.value}</strong><span>{f.label}</span></li>)}</ul>}
   </div>
   {!show&&<PageHeroScene slug={slug}/>}
  </div>
  {show&&str(c.headerCredit)&&<small className="bm-hero-credit">{str(c.headerCredit)}</small>}
 </section>;
}

type Scene='learn'|'formula'|'calendar'|'clock'|'gallery'|'star'|'book'|'news'|'quote'|'contact'|'idea';
const SCENES:Record<string,Scene>={about:'learn',courses:'formula','academic-calendar':'calendar','class-routine':'clock',gallery:'gallery',results:'star',materials:'book','news-events':'news',reviews:'quote',contact:'contact',projects:'idea'};
const sceneOf=(slug:string):Scene=>SCENES[slug]??'learn';
const CHIPS:Record<Scene,[string,string,string]>={learn:['Learn','Practise','Reflect'],formula:['a² + b² = c²','F = ma','∫ f(x) dx'],calendar:['Class days','Every batch','This month'],clock:['Sat → Thu','On time','Every class'],
 gallery:['Classroom','Events','Moments'],star:['Effort','Progress','Results'],book:['Notes','Sheets','Practice'],news:['Notices','Events','Updates'],quote:['Voices','Feedback','Stories'],contact:['Call','Visit','Message'],idea:['Build','Explore','Create']};
/** Illustrated, page-themed header art (decorative SVG + floating glass chips). Used when no CMS photo is set. */
function PageHeroScene({slug}:{slug:string}){
 const scene=sceneOf(slug),chips=CHIPS[scene];
 return <div className="bm-scene" aria-hidden="true">
  <span className="bm-scene-halo"/><span className="bm-scene-ring bm-scene-ring-a"/><span className="bm-scene-ring bm-scene-ring-b"/>
  <span className="bm-scene-glyph bm-glyph-1">π</span><span className="bm-scene-glyph bm-glyph-2">∑</span><span className="bm-scene-glyph bm-glyph-3">√x</span><span className="bm-scene-glyph bm-glyph-4">∞</span>
  <span className="bm-scene-card"><span className="bm-scene-icon"><SceneIcon scene={scene}/></span><b>{chips[0]}</b><small>{chips[1]} · {chips[2]}</small></span>
  {chips.map((c,i)=><span key={c} className={'bm-scene-chip bm-scene-chip-'+i}>{c}</span>)}
 </div>;
}
function SceneIcon({scene}:{scene:Scene}){
 const common={width:64,height:64,viewBox:'0 0 24 24',fill:'none',stroke:'currentColor',strokeWidth:1.6,strokeLinecap:'round' as const,strokeLinejoin:'round' as const};
 const d:Record<Scene,ReactNode>={
  learn:<><path d="M12 3a6 6 0 0 0-3.5 10.9V17h7v-3.1A6 6 0 0 0 12 3z"/><path d="M9.5 20h5"/></>,
  formula:<><path d="M4 18 9 6l5 12M6 14h6"/><path d="M15 9h5M17.5 6.5v5M15 17h5"/></>,
  calendar:<><rect x="3.5" y="5" width="17" height="15" rx="2.5"/><path d="M8 3v4M16 3v4M3.5 10h17M8 14h2M14 14h2M8 17h2"/></>,
  clock:<><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></>,
  gallery:<><rect x="3.5" y="5" width="17" height="14" rx="2.5"/><circle cx="9" cy="10" r="1.8"/><path d="m4 17 5-4.5 4 3.5 3-2.5 4 3.5"/></>,
  star:<><path d="m12 3.5 2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z"/></>,
  book:<><path d="M4 5.5A1.5 1.5 0 0 1 5.5 4H11v15H5.5A1.5 1.5 0 0 0 4 20.5zM20 5.5A1.5 1.5 0 0 0 18.5 4H13v15h5.5a1.5 1.5 0 0 1 1.5 1.5z"/></>,
  news:<><path d="M4 6h12v13H6a2 2 0 0 1-2-2zM16 9h4v8a2 2 0 0 1-2 2h-2"/><path d="M7 9h6M7 12h6M7 15h4"/></>,
  quote:<><path d="M9.5 7C6.5 7 5 9 5 12v5h5v-5H7.5c0-2 .8-3 2-3zM18.5 7c-3 0-4.5 2-4.5 5v5h5v-5h-2.5c0-2 .8-3 2-3z"/></>,
  contact:<><path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/></>,
  idea:<><circle cx="12" cy="12" r="2"/><ellipse cx="12" cy="12" rx="9" ry="3.6"/><ellipse cx="12" cy="12" rx="9" ry="3.6" transform="rotate(60 12 12)"/><ellipse cx="12" cy="12" rx="9" ry="3.6" transform="rotate(120 12 12)"/></>,
 };
 return <svg {...common}>{d[scene]}</svg>;
}
