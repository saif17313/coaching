import {MONOGRAM_CLIP,MONOGRAM_PATHS,MONOGRAM_POINT,MONOGRAM_VIEWBOX} from './BrandMonogram';
import './brand.css';
/** Route-level loading state for genuine waits (streaming, slow navigations). It matches the first frame of the monogram
 * opening (ivory page, the bm outline drawing itself), so a first visit flows straight into the opening. */
export function BrandedLoading({label='Preparing your learning space'}:{label?:string}){
 return <div className="brand-loading bm-loading" role="status" aria-live="polite">
  <svg className="bm-loading-mark" viewBox={MONOGRAM_VIEWBOX} width="150" height="145" aria-hidden="true">
   <defs><clipPath id="bm-loading-clip"><polygon points={MONOGRAM_CLIP}/></clipPath></defs>
   <g clipPath="url(#bm-loading-clip)" fill="none" stroke="#0d5f63" strokeWidth="1.6">{MONOGRAM_PATHS.map((d,i)=><path key={d} d={d} pathLength={1} style={{animationDelay:`${i*.14}s`}}/>)}</g>
   <path d={MONOGRAM_POINT} fill="#d6b46f" opacity=".7"/>
  </svg>
  <p>{label}</p><div className="brand-loading-track" aria-hidden="true"><i/></div>
 </div>;
}
