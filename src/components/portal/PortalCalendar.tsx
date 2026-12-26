'use client';
import {useEffect,useState} from 'react';
import {AcademicCalendar} from '../website/AcademicCalendar';
import {dhakaToday,validEvents,type CalendarEvent} from '@/client/academic-calendar.mjs';

/** Portal calendar: the batch routine/exam feed for this account plus the published holidays and events. */
export function PortalCalendar({scope}:{scope:'student'|'teacher'}){
 const [events,setEvents]=useState<CalendarEvent[]>([]);
 useEffect(()=>{let live=true;
  fetch('/api/v1/public/site-pages/academic-calendar',{cache:'no-store'}).then(r=>r.ok?r.json():null).then(body=>{
   const sections:unknown[]=Array.isArray(body?.data?.sections)?body.data.sections:[];
   const found=sections.flatMap(s=>{const ev=(s as {kind?:string;content?:{events?:unknown}})?.kind==='academic-calendar'?(s as {content?:{events?:unknown}}).content?.events:null;return validEvents(ev)?ev:[];});
   if(live)setEvents(found);}).catch(()=>{});
  return()=>{live=false;};},[]);
 return <div className="portal-calendar"><AcademicCalendar events={events} initialDate={dhakaToday()} heading={scope==='student'?'My class calendar':'ছুটি ও পরীক্ষার তারিখ'} feedScope={scope}/></div>;
}
