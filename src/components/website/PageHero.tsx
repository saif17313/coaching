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
 return <section className={'tale-interior-hero v4-page-hero'+(show?' has-photo':'')+(str(c.headerAlign)==='center'?' is-center':'')} id={`section-${section.id}`} style={style}>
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
  {!show&&<span className="tale-interior-decoration" aria-hidden="true">✦</span>}
 </section>;
}
