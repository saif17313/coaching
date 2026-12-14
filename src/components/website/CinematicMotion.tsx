'use client';
import {useEffect} from 'react';

/**
 * Cinematic scroll layer (Website Admin → Look & effects → Scroll effects: cinematic). GSAP + ScrollTrigger and, when
 * switched on, Lenis smooth scrolling are imported only after the page has settled, never for reduced motion.
 * Progressive enhancement: everything already on screen at load stays as rendered; only content below the fold is
 * prepared and revealed. Effects use transform, opacity and clip-path only. Everything is reverted on unmount.
 */
const IMAGE_WIPES='.tale-card-media,.tale-mentor-image,.tale-visual-published,.gallery-album-cover,.tale-block-gallery figure';
const TITLES='.tale-section-title h2,.tale-mentor h2,.tale-banner h2';
const PANELS='.tale-soft-panel,.tale-banner,.tale-video-showcase';

export function CinematicMotion({enabled,smooth}:{enabled:boolean;smooth:boolean}){
 useEffect(()=>{
  // Lite tier: phones and tablets keep native scrolling and CSS-only reveals (no animation library is downloaded).
  if(!enabled||matchMedia('(prefers-reduced-motion: reduce)').matches||!matchMedia('(min-width: 900px) and (hover: hover) and (pointer: fine)').matches)return;
  const site=document.querySelector<HTMLElement>('.tale-site');if(!site)return;
  let cancelled=false,cleanup:(()=>void)|null=null;
  const start=async()=>{
   const [{gsap},{ScrollTrigger}]=await Promise.all([import('gsap'),import('gsap/ScrollTrigger')]);
   if(cancelled)return;
   gsap.registerPlugin(ScrollTrigger);
   const fold=window.innerHeight*.9,below=(el:Element)=>el.getBoundingClientRect().top>fold;
   const fine=matchMedia('(hover: hover) and (pointer: fine)').matches;
   type LenisLike={raf:(t:number)=>void;on:(e:string,f:()=>void)=>void;destroy:()=>void};
   const run:{lenis:LenisLike|null;tick:((t:number)=>void)|null}={lenis:null,tick:null};
   if(smooth){
    const {default:Lenis}=await import('lenis');if(cancelled)return;
    document.documentElement.classList.add('fx-lenis');
    const lenis=new Lenis({lerp:.11,smoothWheel:true,syncTouch:false}) as unknown as LenisLike;run.lenis=lenis;
    lenis.on('scroll',ScrollTrigger.update);run.tick=(t:number)=>lenis.raf(t*1000);gsap.ticker.add(run.tick);gsap.ticker.lagSmoothing(0);
   }
   const ctx=gsap.context(()=>{
    // Scroll progress line under the header.
    const bar=site.querySelector<HTMLElement>('.fx-progress span');
    if(bar)gsap.to(bar,{scaleX:1,ease:'none',scrollTrigger:{trigger:document.documentElement,start:'top top',end:'bottom bottom',scrub:.3}});
    // Headings rise out of a soft mask.
    for(const h of gsap.utils.toArray<HTMLElement>(TITLES).filter(below))
     gsap.fromTo(h,{yPercent:38,clipPath:'inset(0 0 100% 0)'},{yPercent:0,clipPath:'inset(0 0 -20% 0)',duration:.9,ease:'expo.out',clearProps:'clipPath,transform',scrollTrigger:{trigger:h,start:'top 88%',once:true}});
    // Image panel wipes (the reference's panel transitions), with the picture settling from a slight zoom.
    for(const box of gsap.utils.toArray<HTMLElement>(IMAGE_WIPES).filter(below)){
     const img=box.querySelector('img');
     const tl=gsap.timeline({scrollTrigger:{trigger:box,start:'top 90%',once:true}});
     tl.fromTo(box,{clipPath:'inset(100% 0 0 0 round 18px)'},{clipPath:'inset(0% 0 0 0 round 18px)',duration:1.05,ease:'expo.inOut',clearProps:'clipPath'});
     if(img)tl.fromTo(img,{scale:1.18},{scale:1,duration:1.4,ease:'expo.out',clearProps:'transform'},0);
    }
    // Soft panels open like a page being unfolded.
    for(const panel of gsap.utils.toArray<HTMLElement>(PANELS).filter(below))
     gsap.fromTo(panel,{clipPath:'inset(6% 4% 0% 4% round 36px)'},{clipPath:'inset(0% 0% 0% 0% round 0px)',ease:'none',clearProps:'clipPath',scrollTrigger:{trigger:panel,start:'top 95%',end:'top 45%',scrub:.6}});
    // Large outline numerals drift against the scroll.
    for(const n of gsap.utils.toArray<HTMLElement>('.fx-numeral'))
     gsap.fromTo(n,{yPercent:22},{yPercent:-22,ease:'none',scrollTrigger:{trigger:n.parentElement,start:'top bottom',end:'bottom top',scrub:true}});
    // Desktop only: mentor portrait parallax and the marquee leaning with scroll speed.
    if(fine){
     const portrait=site.querySelector<HTMLElement>('.tale-mentor-image img');
     if(portrait)gsap.fromTo(portrait,{yPercent:-6,scale:1.12},{yPercent:6,scale:1.12,ease:'none',scrollTrigger:{trigger:portrait.closest('.tale-mentor'),start:'top bottom',end:'bottom top',scrub:true}});
     const marquee=site.querySelector<HTMLElement>('.fx-marquee');
     if(marquee){const skew=gsap.quickTo(marquee,'skewX',{duration:.4,ease:'power3'});ScrollTrigger.create({onUpdate:self=>skew(gsap.utils.clamp(-8,8,self.getVelocity()/-300))});}
    }
   },site);
   // The hero entrance plays as the opening monogram zooms away (it is fully covered until then).
   const hero=site.querySelector<HTMLElement>('.tale-home-hero');
   const enter=()=>{if(!hero)return;const parts=hero.querySelectorAll('.tale-pill,.tale-home-hero-copy h1,.tale-home-hero-copy>p,.tale-hero-links,.tale-hero-trust');
    gsap.fromTo(parts,{y:34,opacity:0},{y:0,opacity:1,duration:1,stagger:.09,ease:'expo.out',delay:.25,clearProps:'transform,opacity'});
    const visual=hero.querySelector('.tale-hero-visual');if(visual)gsap.fromTo(visual,{scale:.92,opacity:0},{scale:1,opacity:1,duration:1.3,ease:'expo.out',delay:.35,clearProps:'transform,opacity'});};
   const opening=document.querySelector<HTMLElement>('.bm-opening[data-state="intro"]');
   let watcher:MutationObserver|null=null;
   if(opening&&hero){watcher=new MutationObserver(()=>{if(opening.dataset.state!=='intro'){watcher?.disconnect();enter();}});watcher.observe(opening,{attributes:true,attributeFilter:['data-state']});}
   site.classList.add('fx-ready');
   // Late content (carousels, refreshed drafts) changes page height.
   let refreshTimer=0;const resize=new ResizeObserver(()=>{clearTimeout(refreshTimer);refreshTimer=window.setTimeout(()=>ScrollTrigger.refresh(),250);});resize.observe(document.body);
   cleanup=()=>{clearTimeout(refreshTimer);watcher?.disconnect();resize.disconnect();ctx.revert();if(run.tick)gsap.ticker.remove(run.tick);run.lenis?.destroy();document.documentElement.classList.remove('fx-lenis');site.classList.remove('fx-ready');};
  };
  // After first paint and idle, so the LCP and first input are never held up by the animation library.
  const idle=(cb:()=>void)=>(typeof window.requestIdleCallback==='function'?window.requestIdleCallback(cb,{timeout:1500}):globalThis.setTimeout(cb,600) as unknown as number);
  const handle=idle(()=>{void start();});
  return()=>{cancelled=true;if(typeof window.cancelIdleCallback==='function')window.cancelIdleCallback(handle);else clearTimeout(handle);cleanup?.();};
 },[enabled,smooth]);
 return null;
}
