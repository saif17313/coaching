import type {CSSProperties,ReactNode} from 'react';
import Link from '@/components/common/ProgressLink';
import type {SiteSection} from '@/server/website/public-site';
import './page-hero.css';

const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const str=(v:unknown)=>typeof v==='string'?v:'';
const num=(v:unknown,min:number,max:number,fallback:number)=>typeof v==='number'&&Number.isFinite(v)?Math.min(max,Math.max(min,v)):fallback;
export const HEADER_FIELD_KEYS=['headerShowImage','headerImage','headerImageMobile','headerImageAlt','headerFocalX','headerFocalY','headerOverlay','headerTone','headerAlign','headerCredit'];
const TONES:Record<string,string>={navy:'8,26,46',teal:'6,58,62',ink:'14,16,20',warm:'46,28,10'};

/**
 * Interior page header with an optional CMS-managed background photograph (desktop + mobile media, focal point,
 * overlay). The text always sits on an overlay so it stays readable; without an image the existing gradient is used.
 * The image is the page's likely LCP element, so it is requested eagerly with high priority (no lazy loading).
 */
export function PageHero({section,slug,title,body,children}:{section:SiteSection;slug:string;title:string;body:string;children?:ReactNode}){
 const c=section.content??{};
 const desktop=UUID.test(str(c.headerImage))?str(c.headerImage):'';
 const mobile=UUID.test(str(c.headerImageMobile))?str(c.headerImageMobile):'';
 const show=c.headerShowImage!==false&&!!(desktop||mobile);
 const alt=str(c.headerImageAlt);
 const style={'--hero-focal':`${num(c.headerFocalX,0,100,50)}% ${num(c.headerFocalY,0,100,45)}%`,'--hero-overlay':String(num(c.headerOverlay,0,90,show?55:0)/100),
  '--hero-tone':TONES[str(c.headerTone)]??TONES.navy} as CSSProperties;
 const label=slug.replaceAll('-',' ');
 return <section data-scene={show?undefined:sceneOf(slug)} className={'tale-interior-hero v4-page-hero'+(show?' has-photo':' has-scene')+(str(c.headerAlign)==='center'?' is-center':'')} id={`section-${section.id}`} style={style}>
  {show&&<picture className="v4-page-hero-media">
   {mobile&&desktop&&<source media="(max-width:700px)" srcSet={`/api/v1/public/media/${mobile}`}/>}
   {/* eslint-disable-next-line @next/next/no-img-element -- CMS media route; responsive source per breakpoint */}
   <img src={`/api/v1/public/media/${desktop||mobile}`} alt={alt} aria-hidden={alt?undefined:true} fetchPriority="high" loading="eager" decoding="async"/>
  </picture>}
  <div className="v4-page-hero-content">
   <nav className="v4-breadcrumb" aria-label="Breadcrumb"><Link href="/">Home</Link><span aria-hidden="true">/</span><span aria-current="page">{title||label}</span></nav>
   <span className="tale-eyebrow">{str(c.eyebrow)||label.toUpperCase()}</span>
   <h1>{title}</h1>
   {body&&<p>{body}</p>}
   {children}
  </div>
  {show&&str(c.headerCredit)&&<small className="v4-page-hero-credit">{str(c.headerCredit)}</small>}
  {!show&&<PageHeroScene slug={slug}/>}
 </section>;
}

type Scene='learn'|'formula'|'calendar'|'clock'|'gallery'|'star'|'book'|'news'|'quote'|'contact'|'idea';
const SCENES:Record<string,Scene>={about:'learn',courses:'formula','academic-calendar':'calendar','class-routine':'clock',gallery:'gallery',results:'star',materials:'book','news-events':'news',reviews:'quote',contact:'contact',projects:'idea'};
const sceneOf=(slug:string):Scene=>SCENES[slug]??'learn';
const CHIPS:Record<Scene,[string,string,string]>={learn:['Learn','Practise','Reflect'],formula:['a² + b² = c²','F = ma','∫ f(x) dx'],calendar:['Holidays','Exams','Deadlines'],clock:['Sat → Thu','On time','Every class'],
 gallery:['Classroom','Events','Moments'],star:['Effort','Progress','Results'],book:['Notes','Sheets','Practice'],news:['Notices','Events','Updates'],quote:['Voices','Feedback','Stories'],contact:['Call','Visit','Message'],idea:['Build','Explore','Create']};
/** Illustrated, page-themed header art (decorative SVG + floating glass chips). Used when no CMS photo is set. */
function PageHeroScene({slug}:{slug:string}){
 const scene=sceneOf(slug),chips=CHIPS[scene];
 return <div className="phs" aria-hidden="true">
  <span className="phs-orb"/><span className="phs-ring"/>
  <span className="phs-core"><SceneIcon scene={scene}/></span>
  {chips.map((c,i)=><span key={c} className={'phs-chip phs-chip-'+i}>{c}</span>)}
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
