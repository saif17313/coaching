'use client';
import {usePathname} from 'next/navigation';
import {useEffect,useRef,useState} from 'react';
import {activePosters,dhakaDay,validatePromotions,type PromotionsConfig} from '@/client/promotions.mjs';
import {PromotionCarousel} from './PromotionCarousel';
type Published={revision:number;config:PromotionsConfig};

/** Homepage only. Drafts are never requested by the public website. */
export function PromotionPopup(){
 const path=usePathname();return path==='/'?<HomepagePromotions/>:null;
}
function HomepagePromotions(){
 const [published,setPublished]=useState<Published|null>(null),[open,setOpen]=useState(false),[now,setNow]=useState(()=>Date.now());
 const shown=useRef(new Set<number>());
 useEffect(()=>{
  const controller=new AbortController();let active=true;
  const refresh=async()=>{try{const response=await fetch('/api/v1/public/promotions',{cache:'no-store',signal:controller.signal});if(!response.ok)return;const body=await response.json();if(!active)return;if(body.success&&body.data&&Number.isSafeInteger(body.data.revision)){const config=validatePromotions(body.data.config,{allowEmpty:true});setPublished({revision:body.data.revision,config});}else if(body.success&&body.data===null)setPublished(null);}catch{/* Optional campaigns must never interrupt the homepage. */}};
  void refresh();const poll=setInterval(()=>void refresh(),30000),tick=setInterval(()=>setNow(Date.now()),1000);
  return()=>{active=false;controller.abort();clearInterval(poll);clearInterval(tick);};
 },[]);
 const posters=published?activePosters(published.config,now):[];
 const revision=posters.length?published?.revision:undefined,delay=published?.config.delaySeconds,frequency=published?.config.frequency;
 useEffect(()=>{
  if(revision===undefined||delay===undefined||shown.current.has(revision))return;
  const key='educentre-offers:'+revision;
  try{if(frequency==='session'&&sessionStorage.getItem(key)||frequency==='day'&&localStorage.getItem(key)===dhakaDay())return;}catch{/* Storage may be disabled. */}
  const timer=setTimeout(()=>{
   shown.current.add(revision);setOpen(true);
   try{if(frequency==='session')sessionStorage.setItem(key,'1');if(frequency==='day')localStorage.setItem(key,dhakaDay());}catch{/* In-memory suppression remains active. */}
  },delay*1000);
  return()=>clearTimeout(timer);
 },[revision,delay,frequency]);
 if(!open||!published||!posters.length)return null;
 return <PromotionCarousel config={published.config} posters={posters} onClose={()=>setOpen(false)}/>;
}
