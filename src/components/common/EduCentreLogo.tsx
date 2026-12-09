import {useId,type CSSProperties} from 'react';
import {EDUCENTRE_EMBLEM as P,EDUCENTRE_LOGO_VIEWBOX} from './educentre-logo-paths';

const NAVY='#071d42';

/**
 * Vector Basic Math logo: traced cap and book from the brand master, Σ monogram and wordmark set in type. Parts are grouped (book, monogram, cap, tassel, wordmark)
 * so the preloader can choreograph them; on its own it renders as the static logo.
 * `sweep` adds a light band clipped to the logo shapes, used only by the animated intro.
 */
export function EduCentreLogo({className='',title='Basic Math',sweep=false}:{className?:string;title?:string;sweep?:boolean}){
 const uid='ec'+useId().replace(/[^a-zA-Z0-9_-]/g,'');
 const sheen=`url(#${uid}-sheen)`,word=`url(#${uid}-word)`;
 const part=(n:string)=>sweep?`${uid}-${n}`:undefined;
 return <svg className={'ec-logo '+className} viewBox={EDUCENTRE_LOGO_VIEWBOX} fillRule="evenodd" role="img" aria-label={title}>
  <defs>
   <linearGradient id={`${uid}-sheen`} gradientUnits="userSpaceOnUse" x1="250" y1="0" x2="850" y2="0"><stop offset="0" stopColor="#b08341"/><stop offset=".32" stopColor="#d4ae68"/><stop offset=".5" stopColor="#ebd29b"/><stop offset=".68" stopColor="#d5b06a"/><stop offset="1" stopColor="#ad8040"/></linearGradient>
   <linearGradient id={`${uid}-word`} gradientUnits="userSpaceOnUse" x1="400" y1="660" x2="1090" y2="835"><stop offset="0" stopColor="#c9a25c"/><stop offset=".55" stopColor="#be9550"/><stop offset="1" stopColor="#a97f3f"/></linearGradient>
  </defs>
  <g className="ec-logo-emblem">
   <g className="ec-logo-book">
    <path id={part('base')} d={P.bookBase} fill={NAVY} pathLength={1}/>
    <g className="ec-logo-page ec-logo-page-l"><path id={part('pl')} d={P.pageLeft} fill={sheen} pathLength={1}/></g>
    <g className="ec-logo-page ec-logo-page-r"><path id={part('pr')} d={P.pageRight} fill={sheen} pathLength={1}/></g>
   </g>
   <g className="ec-logo-mono"><text id={part('mono')} x="556" y="530" textAnchor="middle" fontFamily="Georgia,'Times New Roman',serif" fontWeight={700} fontSize={430} fill={NAVY}>Σ</text></g>
   <g className="ec-logo-cap">
    <path id={part('board')} d={P.capBoard} fill={NAVY} pathLength={1}/>
    <path id={part('band')} d={P.capBand} fill={sheen} pathLength={1}/>
    <g className="ec-logo-tassel"><path id={part('tassel')} d={P.tassel} fill={sheen} pathLength={1}/></g>
   </g>
  </g>
  <g className="ec-logo-word"><text id={part('w0')} x="545" y="795" textAnchor="middle" fontFamily="Georgia,'Times New Roman',serif" fontWeight={700} fontSize={150} letterSpacing="2"><tspan fill={NAVY} style={{'--i':0} as CSSProperties}>Basic </tspan><tspan fill={word} style={{'--i':6} as CSSProperties}>Math</tspan></text></g>
  {sweep&&<>
   <clipPath id={`${uid}-clip`} clipRule="evenodd">{['base','pl','pr','mono','board','band','tassel','w0'].map(n=><use key={n} href={`#${uid}-${n}`}/>)}</clipPath>
   <linearGradient id={`${uid}-light`} x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#fff8e6" stopOpacity="0"/><stop offset=".5" stopColor="#fff6dc" stopOpacity=".78"/><stop offset="1" stopColor="#fff8e6" stopOpacity="0"/></linearGradient>
   <g clipPath={`url(#${uid}-clip)`} aria-hidden="true"><rect className="ec-logo-sweep" x="-320" y="-40" width="230" height="920" fill={`url(#${uid}-light)`}/></g>
  </>}
 </svg>;
}
