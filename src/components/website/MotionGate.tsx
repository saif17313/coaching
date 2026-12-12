'use client';
import {useEffect} from 'react';

const WAKE=['pointermove','pointerdown','scroll','wheel','keydown','touchstart'] as const;

/**
 * Decorative looping CSS animations (orbits, floats, shimmer) wait for the visitor's first move, scroll, touch or key.
 * Page load then only paints once instead of every frame, which keeps phones responsive (PageSpeed: Total Blocking Time).
 * Entrance animations (finite) are untouched, so no content is ever hidden.
 */
export function MotionGate(){
 useEffect(()=>{
  if(typeof document.getAnimations!=='function')return;
  let awake=false;
  const loops=()=>document.getAnimations().filter(a=>a.effect?.getTiming().iterations===Infinity);
  const pause=()=>{if(awake)return;for(const a of loops()){try{a.pause();}catch{}}};
  const wake=()=>{awake=true;for(const ev of WAKE)removeEventListener(ev,wake);for(const a of loops()){if(a.playState==='paused'){try{a.play();}catch{}}}};
  pause();
  const late=window.setTimeout(pause,1200);
  addEventListener('load',pause,{once:true});
  for(const ev of WAKE)addEventListener(ev,wake,{passive:true});
  return()=>{window.clearTimeout(late);removeEventListener('load',pause);for(const ev of WAKE)removeEventListener(ev,wake);};
 },[]);
 return null;
}
