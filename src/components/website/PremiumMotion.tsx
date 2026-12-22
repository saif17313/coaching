'use client';
import {useEffect} from 'react';

const TARGETS='.tale-section-title,.tale-card,.tale-trust-strip,.tale-soft-panel,.tale-mentor,.tale-top-student-grid>*,.tale-block .tale-cards>*,.tale-interior-hero>*,.bm-hero-copy>*,.nb-card,.fq-intro,.fq-list>*,.sf-cta,.sf-main>*,.abx [data-rise]';

/**
 * Scroll-reveal with staggered entrances and a gentle hero parallax. Content is visible by default;
 * only elements still below the fold when this runs are hidden and then revealed, so server-rendered
 * content never disappears without JavaScript, and reduced-motion users see no animation at all.
 */
export function PremiumMotion({enabled=true}:{enabled?:boolean}){
 // Header glass firms up once the page has scrolled; independent of motion preferences.
 useEffect(()=>{const site=document.querySelector<HTMLElement>('.tale-site');if(!site)return;let frame=0;
  const update=()=>{frame=0;site.dataset.scrolled=String(window.scrollY>24);};const onScroll=()=>{if(!frame)frame=requestAnimationFrame(update);};
  update();window.addEventListener('scroll',onScroll,{passive:true});return()=>{cancelAnimationFrame(frame);window.removeEventListener('scroll',onScroll);delete site.dataset.scrolled;};},[]);
 useEffect(()=>{
  const site=document.querySelector<HTMLElement>('.tale-site');
  if(!site||!enabled||matchMedia('(prefers-reduced-motion: reduce)').matches||!('IntersectionObserver' in window))return;
  // Geometry comes only from IntersectionObserver (computed in the rendering pipeline): no synchronous layout reads,
  // so sections that content-visibility still skips are never forced to lay out on load.
  const seen=new WeakSet<Element>(),primed=new WeakSet<Element>();
  const observer=new IntersectionObserver(entries=>{
   const reveal:HTMLElement[]=[];
   for(const entry of entries){const el=entry.target as HTMLElement,box=entry.boundingClientRect;
    if(!primed.has(el)){primed.add(el);
     // On screen (or above it): leave exactly as rendered. Below the fold: prepare the entrance.
     if(entry.isIntersecting||box.top<window.innerHeight){observer.unobserve(el);continue;}
     el.classList.add('reveal-pending');continue;}
    if(entry.isIntersecting||box.bottom<0){reveal.push(el);observer.unobserve(el);}}
   reveal.forEach((el,i)=>{el.style.setProperty('--reveal-delay',`${Math.min(i,6)*70}ms`);el.classList.add('is-revealed');});
  },{rootMargin:'0px 0px -8% 0px',threshold:[0,.12]});
  const scan=()=>{for(const el of site.querySelectorAll<HTMLElement>(TARGETS)){if(seen.has(el))continue;seen.add(el);observer.observe(el);}};
  site.classList.add('motion-ready');scan();
  // Published content can re-render (draft refresh, carousels); pick up new cards once per frame.
  let queued=0;const mutation=new MutationObserver(()=>{if(!queued)queued=requestAnimationFrame(()=>{queued=0;scan();});});
  mutation.observe(site,{childList:true,subtree:true});
  const hero=site.querySelector<HTMLElement>('.tale-home-hero,.tale-interior-hero,.bm-hero');let frame=0,heroHeight=0;
  const measure=()=>{heroHeight=hero?.offsetHeight??0;};
  const parallax=()=>{if(frame)return;frame=requestAnimationFrame(()=>{frame=0;if(!hero||!heroHeight)return;const y=Math.min(window.scrollY,heroHeight);hero.style.setProperty('--hero-parallax',`${(y*0.12).toFixed(1)}px`);hero.style.setProperty('--hero-fade',(1-Math.min(.35,y/heroHeight*.45)).toFixed(3));});};
  const onResize=()=>{measure();parallax();};
  // The hero height is read on the first scroll (never during load).
  const firstScroll=()=>{measure();parallax();window.removeEventListener('scroll',firstScroll);window.addEventListener('scroll',parallax,{passive:true});};
  if(hero){window.addEventListener('scroll',firstScroll,{passive:true});window.addEventListener('resize',onResize);}
  return()=>{observer.disconnect();mutation.disconnect();cancelAnimationFrame(queued);cancelAnimationFrame(frame);window.removeEventListener('scroll',firstScroll);window.removeEventListener('scroll',parallax);window.removeEventListener('resize',onResize);site.classList.remove('motion-ready');
   for(const el of site.querySelectorAll('.reveal-pending'))el.classList.remove('reveal-pending');};
 },[enabled]);
 return null;
}
