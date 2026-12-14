import {useId} from 'react';

/**
 * Basic Math monogram: a lowercase "bm" ligature drawn as one ribbon weight. The tall stem and oval bowl make the "b";
 * the bowl's right side doubles as the first leg of the "m". A gold diamond marks the point (a nod to geometry).
 * Geometry lives in a 240 × 232 box so the opening animation can reuse the same strokes as a mask.
 */
export const MONOGRAM_VIEWBOX='0 0 240 232';
export const MONOGRAM_STROKE=22;
export const MONOGRAM_PATHS=['M46 22V205','M46 156a30 38 0 1 0 60 0a30 38 0 1 0 -60 0','M106 156a22 38 0 0 1 44 0V205','M150 156a22 38 0 0 1 44 0V205'] as const;
export const MONOGRAM_POINT='M90 46l12 12-12 12-12-12z';
/** Nib-like 45° cuts on the stem top and the last leg (point-symmetric), applied as a clip so draw-on animation still works. */
export const MONOGRAM_CLIP='129,-50 290,-50 290,290 289,290 178,179 178,290 -50,290 -50,129';
/** Folds where the m arches leave the bowl and the first leg: short darker overlaps give the ribbon depth. */
export const MONOGRAM_FOLDS=['M106 156a22 38 0 0 1 6 -27','M150 156a22 38 0 0 1 6 -27'] as const;

export function BrandMonogram({size=48,className='',tile=false,tone='brand',title}:{size?:number;className?:string;tile?:boolean;tone?:'brand'|'light';title?:string}){
 const uid='bm'+useId().replace(/[^a-zA-Z0-9_-]/g,'');
 const ink=tone==='light'?`url(#${uid}-l)`:`url(#${uid}-g)`;
 return <svg className={'bm-monogram '+className} width={size} height={size} viewBox={tile?'-28 -26 296 284':MONOGRAM_VIEWBOX} role={title?'img':undefined} aria-label={title} aria-hidden={title?undefined:true}>
  <defs>
   <linearGradient id={`${uid}-g`} gradientUnits="userSpaceOnUse" x1="30" y1="20" x2="215" y2="215"><stop offset="0" stopColor="#0b2c45"/><stop offset=".55" stopColor="#0d5f63"/><stop offset="1" stopColor="#0a8a7d"/></linearGradient>
   <linearGradient id={`${uid}-l`} gradientUnits="userSpaceOnUse" x1="30" y1="20" x2="215" y2="215"><stop offset="0" stopColor="#ffffff"/><stop offset="1" stopColor="#bfe9e1"/></linearGradient>
   <linearGradient id={`${uid}-gold`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#f1d79b"/><stop offset="1" stopColor="#b8873f"/></linearGradient>
   <clipPath id={`${uid}-c`}><polygon points={MONOGRAM_CLIP}/></clipPath>
   <linearGradient id={`${uid}-tile`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fffdf8"/><stop offset="1" stopColor="#f1ece0"/></linearGradient>
  </defs>
  {tile&&<rect x="-24" y="-22" width="288" height="276" rx="74" fill={`url(#${uid}-tile)`} stroke="#c9a15a" strokeOpacity=".5" strokeWidth="4"/>}
  <g fill="none" strokeWidth={MONOGRAM_STROKE} clipPath={`url(#${uid}-c)`}><g stroke={ink}>{MONOGRAM_PATHS.map(d=><path key={d} d={d}/>)}</g><g stroke={tone==='light'?'#0b2c45':'#04131f'} strokeOpacity=".28">{MONOGRAM_FOLDS.map(d=><path key={d} d={d}/>)}</g></g>
  <path d={MONOGRAM_POINT} fill={`url(#${uid}-gold)`}/>
 </svg>;
}
