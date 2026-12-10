import type {CSSProperties} from 'react';
import './math-orbit.css';

const RING_A=['π','Σ','√','∫'],RING_B=['∞','Δ','θ','x²'];
/** Decorative orbit of mathematics symbols around the mentor portrait (CSS only; still when reduced motion is set). */
export function MathOrbit(){
 return <div className="mo" aria-hidden="true">
  <div className="mo-ring mo-ring-a">{RING_A.map((g,i)=><span key={g} style={{'--i':i} as CSSProperties}><b>{g}</b></span>)}</div>
  <div className="mo-ring mo-ring-b">{RING_B.map((g,i)=><span key={g} style={{'--i':i} as CSSProperties}><b>{g}</b></span>)}</div>
  <i className="mo-cube"><em/><em/><em/><em/><em/><em/></i>
  <i className="mo-dot mo-dot-1"/><i className="mo-dot mo-dot-2"/><i className="mo-dot mo-dot-3"/>
 </div>;
}
