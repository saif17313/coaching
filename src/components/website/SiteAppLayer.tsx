'use client';
import {useEffect} from 'react';
import {usePathname} from 'next/navigation';
import Link from 'next/link';
import './site-app.css';

const DOCK=[
 {href:'/',label:'Home',bn:'হোম',icon:'M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z'},
 {href:'/site/courses',label:'Courses',bn:'কোর্স',icon:'M4 5.5A1.5 1.5 0 0 1 5.5 4H11v15H5.5A1.5 1.5 0 0 0 4 20.5zM20 5.5A1.5 1.5 0 0 0 18.5 4H13v15h5.5a1.5 1.5 0 0 1 1.5 1.5z'},
 {href:'/site/academic-calendar',label:'Calendar',bn:'ক্যালেন্ডার',icon:'M7 3v3M17 3v3M4 8h16M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zm3 7h2m4 0h2m-8 4h2'},
 {href:'/site/contact',label:'Contact',bn:'যোগাযোগ',icon:'M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a1 1 0 0 1-1 1A16 16 0 0 1 4 5a1 1 0 0 1 1-1z'},
 {href:'/portal',label:'Portal',bn:'পোর্টাল',icon:'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm-7 9a7 7 0 0 1 14 0'},
];

/** App-like layer for the public site: phone bottom dock, pointer tilt on cards, magnetic buttons. Structure is unchanged. */
export function SiteAppLayer({motion=true}:{motion?:boolean}){
 const path=usePathname()||'/';
 useEffect(()=>{
  if(!motion||matchMedia('(prefers-reduced-motion: reduce)').matches||!matchMedia('(hover:hover) and (pointer:fine)').matches)return;
  const cards='.tale-card,.tale-top-student-grid>*,.tale-block .tale-cards>*,.ec-cal-up',magnets='.tale-home-hero a,.tale-primary,.tale-button';
  let frame=0,target:HTMLElement|null=null,ev:PointerEvent|null=null;
  const apply=()=>{frame=0;if(!target||!ev)return;const r=target.getBoundingClientRect(),x=(ev.clientX-r.left)/r.width-.5,y=(ev.clientY-r.top)/r.height-.5;
   if(target.matches(cards)){target.style.setProperty('--tilt-x',(-y*5).toFixed(2)+'deg');target.style.setProperty('--tilt-y',(x*6).toFixed(2)+'deg');target.style.setProperty('--glare-x',((x+.5)*100).toFixed(1)+'%');target.style.setProperty('--glare-y',((y+.5)*100).toFixed(1)+'%');target.dataset.tilt='on';}
   else{target.style.setProperty('--mag-x',(x*8).toFixed(1)+'px');target.style.setProperty('--mag-y',(y*6).toFixed(1)+'px');target.dataset.magnet='on';}};
  // Ease back to flat, then clear, so the existing scroll-reveal transitions are never overridden.
  const reset=(el:HTMLElement)=>{if(el.dataset.tilt==='on')el.dataset.tilt='out';if(el.dataset.magnet)el.dataset.magnet='out';
   setTimeout(()=>{if(el.dataset.tilt==='out')delete el.dataset.tilt;if(el.dataset.magnet==='out')delete el.dataset.magnet;for(const k of ['--tilt-x','--tilt-y','--glare-x','--glare-y','--mag-x','--mag-y'])if(!el.dataset.tilt&&!el.dataset.magnet)el.style.removeProperty(k);},460);};
  const move=(e:PointerEvent)=>{const el=(e.target as Element|null)?.closest<HTMLElement>(cards+','+magnets)??null;
   if(target&&target!==el)reset(target);target=el;ev=e;if(el&&!frame)frame=requestAnimationFrame(apply);};
  const leave=()=>{if(target)reset(target);target=null;};
  document.addEventListener('pointermove',move,{passive:true});document.addEventListener('pointerleave',leave);
  return()=>{cancelAnimationFrame(frame);document.removeEventListener('pointermove',move);document.removeEventListener('pointerleave',leave);if(target)reset(target);};
 },[motion]);
 const active=(href:string)=>href==='/'?path==='/':path.startsWith(href);
 return <nav className="site-dock" aria-label="Quick navigation">
  {DOCK.map(d=><Link key={d.href} href={d.href} prefetch={d.href==='/portal'?false:undefined} className={'site-dock-item'+(active(d.href)?' is-on':'')} aria-current={active(d.href)?'page':undefined}>
   <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={d.icon}/></svg>
   <span>{d.label}</span></Link>)}
 </nav>;
}
