'use client';
import {useEffect,useRef,useState,type FormEvent} from 'react';
import {AcademicCalendar} from '../website/AcademicCalendar';
import {dhakaToday,eventError,validEvents,type CalendarEvent} from '@/client/academic-calendar.mjs';
import {cmsFetch} from '@/client/cms-studio.mjs';
import {managementRead} from '@/client/management-api';
import type {CmsPage} from './CmsContextWorkspace';

type Batch={id:string;name:string;code:string};
const empty=(date:string):CalendarEvent=>({id:crypto.randomUUID(),title:'',description:'',startDate:date,endDate:date,kind:'holiday',batchId:'',batchName:'',startTime:'',endTime:''});
export function AcademicCalendarEditor({page,blocked,onSaved,onEditingChange}:{page:CmsPage;blocked:boolean;onSaved:()=>void;onEditingChange:(editing:boolean)=>void}){
 const section=page.sections.find(s=>s.sectionKey==='CALENDAR_CARD')??page.sections.find(s=>s.kind==='academic-calendar'&&!s.sectionKey);
 const stored=section?.content?.events;
 const events=validEvents(stored)?stored:[];
 const [form,setForm]=useState<CalendarEvent|null>(null),[batches,setBatches]=useState<Batch[]>([]),[error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false),[today]=useState(()=>dhakaToday());
 const formRef=useRef<HTMLFormElement>(null);
 useEffect(()=>{const controller=new AbortController();async function load(){const result:Batch[]=[];let offset=0,total=1;while(offset<total){const data=await managementRead<{batches:Batch[];total:number}>('batches',{limit:50,offset},'teacher',controller.signal);result.push(...data.batches);total=data.total;offset+=data.batches.length;if(!data.batches.length)break;}if(!controller.signal.aborted)setBatches(result);}void load().catch(()=>{if(!controller.signal.aborted)setError('Batch list could not load. Refresh before scheduling a batch holiday.');});return()=>controller.abort();},[]);
 const formId=form?.id;
 useEffect(()=>{onEditingChange(Boolean(formId));return()=>onEditingChange(false);},[formId,onEditingChange]);
 useEffect(()=>{if(!formId)return;const warn=(event:BeforeUnloadEvent)=>{event.preventDefault();};window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn);},[formId]);
 useEffect(()=>{if(formId)formRef.current?.scrollIntoView({behavior:'instant',block:'nearest'});},[formId]);
 async function save(next:CalendarEvent[]){
  if(blocked||busy)return;setBusy(true);setError('');setNotice('');
  try{
   if(!validEvents(next))throw Error('Check event dates and details. A calendar supports up to 100 events.');
   // Revisions reject stale writes; never replace another editor's newer changes.
   const fresh=await cmsFetch('page',{pageId:page.id}) as CmsPage;
   if(fresh.draftRevision!==page.draftRevision)throw Error('This page changed. Reload the page before saving your event.');
   let revision=fresh.draftRevision,sectionId=section?.id;
   if(!sectionId){sectionId=crypto.randomUUID();const order=Math.max(-1,...fresh.sections.map(s=>s.order))+1;const result=await cmsFetch('section',{pageId:page.id,sectionId,payload:{kind:'academic-calendar',order,heading:'Academic calendar',body:'',visible:true,expectedRevision:revision}}) as {revision:number};revision=result.revision;}
   await cmsFetch('fields',{pageId:page.id,sectionId,payload:{sectionKey:'CALENDAR_CARD',content:{...(section?.content??{}),events:next},itemId:null,expectedRevision:revision}});
   setForm(null);setNotice('Calendar draft saved. Publish page to update the public calendar.');onSaved();
  }catch(e){setError(e instanceof Error?e.message:'Could not save. Refresh and try again.');}finally{setBusy(false);}
 }
 function submit(e:FormEvent){e.preventDefault();if(!form)return;const cleaned={...form,title:form.title.trim(),description:form.description.trim()},problem=eventError(cleaned);if(problem){setError(problem);return;}void save([...events.filter(e=>e.id!==form.id),cleaned]);}
 const editing=form&&events.some(e=>e.id===form.id);
 return <div className="ec-calendar-editor"><header><div><h2>Calendar &amp; holidays</h2><p>Save events as a draft, then publish this page. Dates and batch names are public.</p></div><span>{events.length} / 100 events</span></header>
  {blocked&&<p className="studio-hint">Save or reset other page edits before changing the calendar.</p>}{error&&<p role="alert" className="portal-alert">{error}</p>}{notice&&<p role="status" className="portal-success">{notice}</p>}
  <AcademicCalendar events={events} initialDate={today} heading="Calendar studio" feedScope="teacher" onCreate={!blocked&&!busy?date=>{setError('');setForm(empty(date));}:undefined} onEdit={!blocked&&!busy?event=>{setError('');setForm({...event});}:undefined}/>
  {form&&<form ref={formRef} className="ec-cal-form" onSubmit={submit}><h3>{editing?'Edit calendar event':'Schedule an event'}</h3><fieldset disabled={busy||blocked} style={{border:0,padding:0,margin:0}}><div className="ec-cal-form-grid">
   <label className="ec-cal-span">Event title<input required minLength={2} maxLength={160} value={form.title} onChange={e=>setForm({...form,title:e.target.value})}/></label>
   <label>Event type<select value={form.kind} onChange={e=>setForm({...form,kind:e.target.value as CalendarEvent['kind']})}><option value="holiday">Holiday</option><option value="exam">Exam</option><option value="event">Event</option><option value="deadline">Deadline</option></select></label>
   <label>Applies to<select value={form.batchId} onChange={e=>{const batch=batches.find(b=>b.id===e.target.value);setForm({...form,batchId:batch?.id??'',batchName:batch?`${batch.name} (${batch.code})`.slice(0,160):''});}}><option value="">All batches / entire centre</option>{form.batchId&&!batches.some(b=>b.id===form.batchId)&&<option value={form.batchId}>{form.batchName}</option>}{batches.map(b=><option key={b.id} value={b.id}>{b.name} ({b.code})</option>)}</select></label>
   <label>Start date<input type="date" required min="2000-01-01" max="2100-12-31" value={form.startDate} onChange={e=>setForm({...form,startDate:e.target.value,endDate:form.endDate<e.target.value?e.target.value:form.endDate})}/></label><label>End date (inclusive)<input type="date" required min={form.startDate} max="2100-12-31" value={form.endDate} onChange={e=>setForm({...form,endDate:e.target.value})}/></label>
   <label>Start time (optional, Dhaka)<input type="time" value={form.startTime} onChange={e=>setForm({...form,startTime:e.target.value})}/></label><label>End time (optional, Dhaka)<input type="time" value={form.endTime} onChange={e=>setForm({...form,endTime:e.target.value})}/></label>
   <label className="ec-cal-span">Details<textarea rows={3} maxLength={2000} value={form.description} onChange={e=>setForm({...form,description:e.target.value})}/></label>
  </div><p className="studio-hint">Leave both times empty for an all-day event. Holiday notices do not change scheduled classes, attendance or fees; update those separately when needed.</p><div className="ec-cal-form-actions"><button className="portal-primary" disabled={busy||blocked}>{busy?'Saving…':'Save calendar draft'}</button><button className="portal-secondary" type="button" onClick={()=>setForm(null)}>Cancel</button>{editing&&<button className="cms-delete-button" type="button" onClick={()=>{if(window.confirm('Remove this event from the draft? Publish the page to remove it publicly.'))void save(events.filter(e=>e.id!==form.id));}}>Delete event</button>}</div></fieldset></form>}
 </div>;
}
