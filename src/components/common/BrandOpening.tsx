'use client';
import {useEffect,useRef,type CSSProperties} from 'react';
import {currentMilestone,displayPercent,easeProgress,progressTarget,shouldExit,type PreloaderSignals} from '@/client/preloader-progress.mjs';
import {MONOGRAM_CLIP,MONOGRAM_FOLDS,MONOGRAM_PATHS,MONOGRAM_POINT} from './BrandMonogram';
import {InlineScript} from './InlineScript';
import './brand-opening.css';

/**
 * Monogram opening (owner reference: a material-filled monogram that zooms through to the homepage).
 * 1. the "bm" outline draws itself; 2. it fills with mathematics textures (graph paper, formulas, tiling, brand gradient)
 * while the counter follows real page loading; 3. the monogram becomes a window in the ivory cover and grows until the
 * page is revealed. Plays once per visit on computers, skippable (button or Escape); phones and tablets open the page instantly (lite tier),
 * and it never plays for reduced motion, frames or test browsers.
 */
const SEEN_KEY='educentre:intro-seen';
const INTRO_MS=3000,COMPLETE_HOLD_MS=380,ZOOM_MS=1050,MAX_WAIT_MS=6000,FINISH_GRACE_MS=1500,FAILSAFE_MS=11000;
const DECIDE=`(function(){var s=document.currentScript,el=s&&s.parentNode,play=false;if(!el)return;try{play=window.self===window.top&&!navigator.webdriver&&!matchMedia("(prefers-reduced-motion: reduce)").matches&&matchMedia("(min-width: 900px) and (hover: hover) and (pointer: fine)").matches&&!sessionStorage.getItem("${SEEN_KEY}");if(play)sessionStorage.setItem("${SEEN_KEY}",String(Date.now()))}catch(e){play=false}el.setAttribute("data-state",play?"intro":"done");el.setAttribute("data-t0",String(Math.round(performance.now())))})()`;
const LETTERS='BASIC MATH'.split('');
const TEXTURES=['grid','formula','tiles','brand'] as const;
/** Point on the stem (monogram units) the zoom grows from, so a solid stroke fills the screen. */
const ORIGIN={x:46-120,y:120-116};

export function BrandOpening({words,title='Basic Math',tagline}:{words:string[];title?:string;tagline?:{text:string;accent?:string}}){
 const rootRef=useRef<HTMLDivElement>(null),zoomRef=useRef<SVGGElement>(null),markZoomRef=useRef<SVGGElement>(null),countRef=useRef<HTMLSpanElement>(null),barRef=useRef<HTMLDivElement>(null),statusRef=useRef<HTMLSpanElement>(null),skipRef=useRef<HTMLButtonElement>(null);
 useEffect(()=>{
  const el=rootRef.current,zoom=zoomRef.current,markZoom=markZoomRef.current,count=countRef.current,bar=barRef.current,status=statusRef.current,skip=skipRef.current;
  if(!el||!zoom||!markZoom||!count||!bar||!status||!skip)return;
  if(el.dataset.state!=='intro'){el.dataset.state='done';return;}
  const started=performance.now(),t0=Number(el.dataset.t0)||0;
  if(started-t0>FAILSAFE_MS-400){el.dataset.state='done';return;}
  el.dataset.live='';
  const introUntil=t0+INTRO_MS,deadline=Math.max(started+MAX_WAIT_MS,introUntil);
  const signals:PreloaderSignals={document:document.readyState!=='loading',interface:true,typography:!document.fonts,resources:document.readyState==='complete',media:{done:0,total:0}};
  let alive=true,frame=0,display=0,last=started,sampled=0,shown=-1,label='',completeAt=0,exitTimer=0;
  const fontsReady=()=>{if(alive)signals.typography=true;};
  document.fonts?.ready.then(fontsReady,fontsReady);
  const onReady=()=>{signals.document=true;},onLoad=()=>{signals.document=true;signals.resources=true;};
  document.addEventListener('DOMContentLoaded',onReady);window.addEventListener('load',onLoad);
  const sampleMedia=()=>{let done=0,total=0;const h=window.innerHeight;for(const img of Array.from(document.images)){if(el.contains(img))continue;const r=img.getBoundingClientRect();if(!r.width||!r.height||r.bottom<0||r.top>h)continue;total++;if(img.complete)done++;}signals.media={done,total};};
  // Zoom-through: the hole in the cover (same strokes as the mark) grows exponentially from a point on the stem.
  const k=matchMedia('(max-width: 640px)').matches?.62:1,ox=ORIGIN.x*k,oy=ORIGIN.y*k;
  const cover=el.querySelector<SVGGElement>('.bm-op-cover');
  const zoomTo=(scale:number)=>{const t=`translate(${ox.toFixed(2)} ${oy.toFixed(2)}) scale(${scale.toFixed(4)}) translate(${(-ox).toFixed(2)} ${(-oy).toFixed(2)})`;zoom.setAttribute('transform',t);markZoom.setAttribute('transform',t);cover?.setAttribute('mask','url(#bm-op-hole)');};
  const exit=()=>{
   if(!alive||el.dataset.state!=='intro')return;
   cancelAnimationFrame(frame);
   if(el.contains(document.activeElement))(document.activeElement as HTMLElement).blur();
   el.dataset.state='exit';
   const from=performance.now(),max=Math.log(Math.max(window.innerWidth,window.innerHeight)*0.55);
   const grow=(now:number)=>{const p=Math.min(1,(now-from)/ZOOM_MS),e=p<.5?8*p*p*p*p:1-Math.pow(-2*p+2,4)/2;zoomTo(Math.exp(max*e));if(p<1&&alive)frame=requestAnimationFrame(grow);};
   frame=requestAnimationFrame(grow);
   exitTimer=window.setTimeout(()=>{el.dataset.state='done';},ZOOM_MS+120);
  };
  const step=(now:number)=>{
   if(!alive)return;
   try{
    if(now-sampled>150){sampled=now;sampleMedia();}
    const target=progressTarget(signals);
    display=easeProgress(display,target,now-last);last=now;
    el.style.setProperty('--bm-p',display.toFixed(4));
    const pct=displayPercent(display),text=currentMilestone(signals)?.label??(pct===100?'Ready':'Finishing up');
    if(pct!==shown){shown=pct;count.textContent=String(pct).padStart(3,'0');bar.setAttribute('aria-valuenow',String(pct));bar.setAttribute('aria-valuetext',`${pct}%`);}
    if(text!==label){label=text;status.textContent=text;}
    if(display>=1&&!completeAt){completeAt=now;el.dataset.complete='';}
    if(shouldExit({now,introUntil,deadline,completeAt,holdMs:COMPLETE_HOLD_MS,target})){exit();return;}
   }catch{exit();return;}
   frame=requestAnimationFrame(step);
  };
  frame=requestAnimationFrame(step);
  const guard=window.setTimeout(exit,deadline-started+COMPLETE_HOLD_MS+FINISH_GRACE_MS);
  const block=(e:Event)=>e.preventDefault();
  const onKey=(e:KeyboardEvent)=>{if(e.key==='Escape')exit();};
  el.addEventListener('wheel',block,{passive:false});el.addEventListener('touchmove',block,{passive:false});
  window.addEventListener('keydown',onKey);skip.addEventListener('click',exit);
  return()=>{
   alive=false;cancelAnimationFrame(frame);clearTimeout(guard);clearTimeout(exitTimer);
   document.removeEventListener('DOMContentLoaded',onReady);window.removeEventListener('load',onLoad);
   el.removeEventListener('wheel',block);el.removeEventListener('touchmove',block);
   window.removeEventListener('keydown',onKey);skip.removeEventListener('click',exit);
  };
 },[]);
 const shown=words.slice(0,6),slot=1.9/Math.max(1,shown.length);
 return <div ref={rootRef} className="bm-opening" data-state="intro" data-t0="" suppressHydrationWarning>
  <InlineScript html={DECIDE}/>
  <noscript><style>{'.bm-opening{display:none!important}'}</style></noscript>
  <svg className="bm-op-svg" width="100%" height="100%" aria-hidden="true">
   <defs>
    <pattern id="bm-tex-grid" patternUnits="userSpaceOnUse" width="12" height="12"><rect width="12" height="12" fill="#e8f6f1"/><path d="M12 0H0V12" fill="none" stroke="#0d8a7d" strokeOpacity=".55" strokeWidth="1"/><path d="M6 0V12M0 6H12" stroke="#0d8a7d" strokeOpacity=".2" strokeWidth=".6"/></pattern>
    <pattern id="bm-tex-formula" patternUnits="userSpaceOnUse" width="74" height="30"><rect width="74" height="30" fill="#0b2c45"/><text x="2" y="12" fontSize="10" fill="#9fe3d6" fontFamily="Georgia,serif" fontStyle="italic">∑ x² + π</text><text x="20" y="27" fontSize="10" fill="#f1d79b" fontFamily="Georgia,serif" fontStyle="italic">√2 ∫ dy</text></pattern>
    <pattern id="bm-tex-tiles" patternUnits="userSpaceOnUse" width="24" height="21"><rect width="24" height="21" fill="#0d5f63"/><path d="M0 21 12 0 24 21Z" fill="#11807a"/><path d="M12 0 24 21 24 0Z" fill="#0b4d55"/><path d="M8 21 12 14 16 21Z" fill="#f1d79b" fillOpacity=".8"/></pattern>
    <linearGradient id="bm-tex-brand" gradientUnits="userSpaceOnUse" x1="30" y1="20" x2="215" y2="215"><stop offset="0" stopColor="#0b2c45"/><stop offset=".55" stopColor="#0d5f63"/><stop offset="1" stopColor="#0a8a7d"/></linearGradient>
    <linearGradient id="bm-op-gold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#f1d79b"/><stop offset="1" stopColor="#b8873f"/></linearGradient>
    <pattern id="bm-op-paper" patternUnits="userSpaceOnUse" width="56" height="56"><path d="M56 0H0V56" fill="none" stroke="#0b2c45" strokeOpacity=".05" strokeWidth="1"/></pattern>
    <clipPath id="bm-op-clip"><polygon points={MONOGRAM_CLIP}/></clipPath>
    <mask id="bm-op-hole" maskUnits="userSpaceOnUse" x="0" y="0" width="100%" height="100%">
     <rect width="100%" height="100%" fill="#fff"/>
     <g className="bm-op-center"><g ref={zoomRef}><g className="bm-op-k"><g clipPath="url(#bm-op-clip)" className="bm-op-hole" fill="none" stroke="#000">{MONOGRAM_PATHS.map(d=><path key={d} d={d}/>)}</g></g></g></g>
    </mask>
   </defs>
   <g className="bm-op-cover" mask="url(#bm-op-hole)"><rect width="100%" height="100%" fill="#f6f2ea"/><rect width="100%" height="100%" fill="url(#bm-op-paper)"/></g>
   <g className="bm-op-center"><g ref={markZoomRef}><g className="bm-op-k"><g className="bm-op-mark">
    <g clipPath="url(#bm-op-clip)" fill="none">
     <g className="bm-op-outline" stroke="#0d5f63" strokeWidth="1.6">{MONOGRAM_PATHS.map((d,i)=><path key={d} d={d} pathLength={1} style={{'--i':i} as CSSProperties}/>)}</g>
     {TEXTURES.map((t,n)=><g key={t} className={`bm-op-fill bm-op-fill-${n}`} stroke={t==='brand'?'url(#bm-tex-brand)':`url(#bm-tex-${t})`} strokeWidth="22">{MONOGRAM_PATHS.map((d,i)=><path key={d} d={d} pathLength={1} style={{'--i':i} as CSSProperties}/>)}</g>)}
     <g className="bm-op-folds" stroke="#04131f" strokeOpacity=".28" strokeWidth="22">{MONOGRAM_FOLDS.map(d=><path key={d} d={d}/>)}</g>
    </g>
    <path className="bm-op-point" d={MONOGRAM_POINT} fill="url(#bm-op-gold)"/>
   </g></g></g></g>
  </svg>
  <div className="bm-op-hud">
   <p className="bm-op-corner bm-op-corner-l">{title} <span>Learning studio</span></p>
   <p className="bm-op-corner bm-op-corner-r">Mathematics coaching</p>
   <div className="bm-op-word" aria-hidden="true">{LETTERS.map((ch,i)=><span key={i} style={{'--i':i} as CSSProperties}>{ch===' '?' ':ch}</span>)}</div>
   {tagline?.text&&<p className="bm-op-tagline">{tagline.text}{tagline.accent&&<> <em>{tagline.accent}</em></>}</p>}
   <div className="bm-op-foot">
    <div className="bm-op-topics" aria-hidden="true"><span className="bm-op-topics-label">Preparing</span><span className="bm-op-topic-stack">{shown.map((w,i)=><span key={w+i} style={{'--d':`${(.8+i*slot).toFixed(2)}s`,'--len':`${slot.toFixed(2)}s`,'--last':i===shown.length-1?1:0} as CSSProperties} data-last={i===shown.length-1||undefined}>{w}</span>)}</span></div>
    <div ref={barRef} className="bm-op-track" role="progressbar" aria-label={`Loading ${title}`} aria-valuemin={0} aria-valuemax={100}><span className="bm-op-fillbar"/>{shown.map((w,i)=><i key={w+i} style={{'--at':(i+1)/(shown.length+1)} as CSSProperties}/>)}</div>
    <span ref={statusRef} className="bm-op-status" aria-hidden="true">Connecting</span>
   </div>
   <span className="bm-op-count" aria-hidden="true"><span ref={countRef}>000</span></span>
  </div>
  <button ref={skipRef} type="button" className="bm-op-skip">Skip intro <span aria-hidden="true">→</span></button>
 </div>;
}
