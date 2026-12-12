'use client';
import dynamic from 'next/dynamic';
import {useEffect,useRef,useState,type ComponentProps} from 'react';
import type {AcademicCalendar as Calendar} from './AcademicCalendar';

const AcademicCalendar=dynamic(()=>import('./AcademicCalendar').then(m=>m.AcademicCalendar),{ssr:false,loading:()=><div style={{minHeight:480}}/>});

/** True once the element comes near the viewport (heavy widgets below the fold then load only when needed). */
function useNearViewport(){
 const host=useRef<HTMLDivElement>(null),[near,setNear]=useState(false);
 useEffect(()=>{
  const element=host.current;if(!element||near)return;
  const observer=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting)){setNear(true);observer.disconnect();}},{rootMargin:'600px 0px'});
  observer.observe(element);return()=>observer.disconnect();
 },[near]);
 return [host,near] as const;
}

/** Public academic calendar: its code (with the animation library) loads only when the visitor scrolls near it. */
export function LazyAcademicCalendar(props:ComponentProps<typeof Calendar>){
 const [host,near]=useNearViewport();
 return near?<AcademicCalendar {...props}/>:<div ref={host} style={{minHeight:480}} aria-busy="true" aria-label={props.heading}/>;
}
