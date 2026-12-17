'use client';
import {useEffect,useMemo,useRef,useState,type CSSProperties} from 'react';
import {createPortal} from 'react-dom';
import {AnimatePresence,motion,useReducedMotion} from 'motion/react';
import {addDays,batchHue,calendarIcs,dayAgenda,dhakaToday,eventsOn,filterEvents,monthDays,time12,type CalendarEvent,type CalendarFeed,type DayAgenda} from '@/client/academic-calendar.mjs';
import './academic-calendar.css';

const WEEK=['Sat','Sun','Mon','Tue','Wed','Thu','Fri'];
const label=(date:string,options:Intl.DateTimeFormatOptions)=>new Intl.DateTimeFormat('en-GB',{...options,timeZone:'UTC'}).format(new Date(date+'T00:00:00Z'));
const MARK:Record<string,string>={present:'Present',late:'Late',absent:'Absent',excused:'Excused'};
const STATE:Record<DayAgenda['state'],string>={holiday:'Holiday',exam:'Exam day',class:'Class day',off:'Classes off',empty:'No class'};
type FeedScope='public'|'student'|'teacher';

/** Loads routine classes and exams for the visible range. Errors leave the published events in place. */
function useFeed(scope:FeedScope|undefined,from:string,to:string){
 const [state,setState]=useState<{key:string;feed:CalendarFeed|null;failed:boolean}>({key:'',feed:null,failed:false});
 const key=scope?`${scope}:${from}:${to}`:'';
 useEffect(()=>{if(!scope)return;let live=true;
  fetch(`/api/v1/${scope}/calendar-feed?from=${from}&to=${to}`,{credentials:'same-origin',cache:scope==='public'?'default':'no-store'})
   .then(r=>r.ok?r.json():Promise.reject(Error(String(r.status))))
   .then(body=>{if(live)setState({key,feed:body?.data??null,failed:false});})
   .catch(()=>{if(live)setState({key,feed:null,failed:true});});
  return()=>{live=false;};},[scope,from,to,key]);
 return state.key===key?state:{key,feed:null,failed:false,loading:Boolean(scope)};
}

function DayDetail({agenda,feed,onEventOpen,onCreate}:{agenda:DayAgenda;feed:CalendarFeed|null;onEventOpen:(e:CalendarEvent)=>void;onCreate?:()=>void}){
 const {holidays,classes,exams,others}=agenda;
 return <div className="ec-day-detail">
  {holidays.map(h=><button type="button" key={h.id} className="ec-day-holiday" onClick={()=>onEventOpen(h)}><span aria-hidden="true">☾</span><div><strong>{h.title}</strong><small>{h.batchName||'All batches'} · No regular classes</small></div></button>)}
  {classes.length>0&&<section><h4 className="ec-day-h">Classes <em>{agenda.running.length}</em></h4><ol className="ec-day-timeline">{classes.map((c,i)=><li key={c.batchId+c.start+i} className={'is-'+c.status+(c.off?' is-off':'')} style={{'--hue':batchHue(feed,c.batchId)} as CSSProperties}>
   <time>{time12(c.start)}<small>{time12(c.end)}</small></time>
   <div><strong>{c.batchName}</strong><span>{[c.subject,c.room&&'Room '+c.room,c.topic].filter(Boolean).join(' · ')||'Regular class'}</span></div>
   {c.status==='cancelled'?<b className="ec-chip is-cancel">Cancelled</b>:c.off?<b className="ec-chip is-off">Holiday</b>:c.mark?<b className={'ec-chip is-'+c.mark}>{MARK[c.mark]}</b>:c.status==='completed'?<b className="ec-chip is-done">Held</b>:c.changed?<b className="ec-chip is-late">New time</b>:null}
  </li>)}</ol></section>}
  {exams.length>0&&<section><h4 className="ec-day-h">Exams <em>{exams.length}</em></h4>{exams.map(x=><div key={x.id} className="ec-day-exam" style={{'--hue':batchHue(feed,x.batchId)} as CSSProperties}><span aria-hidden="true">✎</span><div><strong>{x.title}{x.draft&&<b className="ec-chip is-off">Draft</b>}</strong><small>{time12(x.start)}{x.end&&' – '+time12(x.end)} · {x.batchName}{x.subject&&' · '+x.subject}</small></div></div>)}</section>}
  {others.length>0&&<section><h4 className="ec-day-h">Events</h4>{others.map(e=><button type="button" key={e.id} className={'ec-cal-sidebar-event is-'+e.kind} onClick={()=>onEventOpen(e)}><small>{e.startTime?time12(e.startTime):'All day'} · {e.kind}</small><strong>{e.title}</strong><span>{e.batchName||'All batches'}</span></button>)}</section>}
  {!holidays.length&&!classes.length&&!exams.length&&!others.length&&<p className="ec-day-empty"><span aria-hidden="true">○</span>No class or event on this day.</p>}
  {onCreate&&<button type="button" className="ec-day-add" onClick={onCreate}>+ Schedule this day</button>}
 </div>;
}

/**
 * classesOnly (public website, owner 2026-12-17): only the current batches' class days and times are shown. No holidays,
 * off days, cancelled classes, exams or notices: a day without a class is simply empty.
 */
export function AcademicCalendar({events:allEvents,initialDate,onCreate,onEdit,heading='Academic calendar',feedScope,classesOnly=false}:{events:CalendarEvent[];initialDate:string;onCreate?:(date:string)=>void;onEdit?:(event:CalendarEvent)=>void;heading?:string;feedScope?:FeedScope;classesOnly?:boolean}){
 const events=useMemo(()=>classesOnly?[]:allEvents,[classesOnly,allEvents]);
 const [date,setDate]=useState(initialDate),[today,setToday]=useState(initialDate),[view,setView]=useState<'month'|'week'|'agenda'>('month'),[batch,setBatch]=useState(''),[query,setQuery]=useState(''),[selected,setSelected]=useState(initialDate),[clock,setClock]=useState(''),[detailSelection,setDetail]=useState<CalendarEvent|null>(null),[floating,setFloating]=useState<string|null>(null);
 const reduce=useReducedMotion();const floatRef=useRef<HTMLDivElement>(null);const isOpen=Boolean(floating);const [portalReady,setPortalReady]=useState(false);
 useEffect(()=>{queueMicrotask(()=>setPortalReady(true));},[]);
 useEffect(()=>{const tick=()=>{setToday(dhakaToday());setClock(new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Dhaka',hour:'2-digit',minute:'2-digit'}).format(new Date()));};tick();const timer=setInterval(tick,60000);return()=>clearInterval(timer);},[]);
 const filtered=useMemo(()=>filterEvents(events,batch,query),[events,batch,query]);
 const detail=detailSelection?filtered.find(event=>event.id===detailSelection.id)??null:null;
 const days=view==='week'?Array.from({length:7},(_,i)=>addDays(date,i-((new Date(date+'T00:00:00Z').getUTCDay()+1)%7))):monthDays(date);
 const grid=monthDays(date);const range=view==='week'?{from:days[0],to:days[6]}:{from:grid[0],to:grid[41]};
 const {feed:rawFeed,failed,loading}=useFeed(feedScope,range.from,range.to) as {feed:CalendarFeed|null;failed:boolean;loading?:boolean};
 const feed=useMemo<CalendarFeed|null>(()=>rawFeed&&classesOnly?{...rawFeed,classes:rawFeed.classes.filter(c=>c.status!=='cancelled'),exams:[]}:rawFeed,[rawFeed,classesOnly]);
 const q=query.trim().toLowerCase();
 const shownFeed=useMemo<CalendarFeed|null>(()=>feed&&q?{...feed,classes:feed.classes.filter(c=>(c.batchName+' '+c.subject+' '+c.topic).toLowerCase().includes(q)),exams:feed.exams.filter(x=>(x.title+' '+x.batchName+' '+x.subject).toLowerCase().includes(q))}:feed,[feed,q]);
 const batches=useMemo(()=>Array.from(new Map([...(feed?.batches??[]).map(b=>[b.id,b.name] as const),...events.filter(e=>e.batchId).map(e=>[e.batchId,e.batchName] as const)]).entries()),[events,feed]);
 const monthStart=date.slice(0,7)+'-01',monthEnd=addDays(monthStart,new Date(Number(date.slice(0,4)),Number(date.slice(5,7)),0).getDate()-1);
 const agenda=filtered.filter(e=>e.endDate>=monthStart&&e.startDate<=monthEnd).sort((a,b)=>a.startDate.localeCompare(b.startDate));
 const agendaDays=useMemo(()=>{const out:DayAgenda[]=[];for(let d=monthStart;d<=monthEnd;d=addDays(d,1)){const a=dayAgenda(shownFeed,filtered,d,batch);if(a.classes.length||a.exams.length||a.holidays.length||a.others.length)out.push(a);}return out;},[shownFeed,filtered,batch,monthStart,monthEnd]);
 const selectedAgenda=dayAgenda(shownFeed,filtered,selected,batch);
 const upcoming=filtered.filter(e=>e.endDate>=today).sort((a,b)=>a.startDate.localeCompare(b.startDate)).slice(0,4);
 const nextExams=(shownFeed?.exams??[]).filter(x=>x.date>=today&&(!batch||x.batchId===batch)).slice(0,3);
 const daysUntil=(d:string)=>Math.round((Date.parse(d+'T00:00:00Z')-Date.parse(today+'T00:00:00Z'))/86400000);
 const when=(d:string)=>{const n=daysUntil(d);return d<=today?'Today / ongoing':n===1?'Tomorrow':`In ${n} days`;};
 const monthStats=useMemo(()=>{let classDays=0,holidays=0,exams=0;for(let d=monthStart;d<=monthEnd;d=addDays(d,1)){const a=dayAgenda(shownFeed,filtered,d,batch);if(a.running.length)classDays++;if(a.state==='holiday')holidays++;exams+=a.exams.length;}return {classDays,holidays,exams};},[shownFeed,filtered,batch,monthStart,monthEnd]);
 const [touch,setTouch]=useState<number|null>(null);
 useEffect(()=>{if(window.matchMedia('(max-width:640px)').matches)queueMicrotask(()=>setView(v=>v==='month'?'agenda':v));},[]);
 useEffect(()=>{if(!isOpen)return;const back=document.activeElement instanceof HTMLElement?document.activeElement:null;const key=(e:KeyboardEvent)=>{if(e.key==='Escape')setFloating(null);};document.addEventListener('keydown',key);requestAnimationFrame(()=>floatRef.current?.focus());return()=>{document.removeEventListener('keydown',key);back?.focus?.();};},[isOpen]);
 function move(n:number){if(view==='week')setDate(addDays(date,n*7));else {const d=new Date(date.slice(0,7)+'-01T00:00:00Z');d.setUTCMonth(d.getUTCMonth()+n);setDate(d.toISOString().slice(0,10));}}
 function openDay(day:string){setSelected(day);setDetail(null);setFloating(day);}
 // Class days become calendar entries (stable IDs from the batch, date and start time) when only classes are shown.
 const exportable=classesOnly?(shownFeed?.classes??[]).filter(c=>!batch||c.batchId===batch).map(c=>({id:c.batchId.slice(0,24)+c.date.replaceAll('-','')+c.start.replace(':',''),title:c.batchName.length>=2?c.batchName:'Class '+c.batchName,description:[c.subject,c.room&&'Room '+c.room].filter(Boolean).join(' · '),startDate:c.date,endDate:c.date,kind:'event' as const,batchId:c.batchId,batchName:c.batchName,startTime:c.start,endTime:c.end>c.start?c.end:c.start})):filtered;
 function download(){const url=URL.createObjectURL(new Blob([calendarIcs(exportable)],{type:'text/calendar;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download='basic-math-calendar.ics';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
 const floatAgenda=floating?dayAgenda(shownFeed,filtered,floating,batch):null;
 return <section className="ec-calendar" aria-label={heading}>
  <div className="ec-cal-bindings" aria-hidden="true"><i/><i/><i/><i/></div>
  <header className="ec-cal-header"><div className="ec-cal-badge" aria-hidden="true"><small>{label(today,{month:'short'})}</small><strong>{today.slice(-2)}</strong></div><div><h2>{heading}</h2><p>{feedScope?'Class days come straight from each batch routine; exams from the exam schedule.':'Plan your learning, one day at a time.'}</p></div><span className="ec-cal-clock"><i/>{clock?`${clock} · Dhaka`:'Asia/Dhaka'}</span></header>
  <div className="ec-cal-tools"><div className="ec-cal-navigation"><button type="button" onClick={()=>{setDate(today);setSelected(today);}}>Today</button><button type="button" aria-label="Previous period" onClick={()=>move(-1)}>‹</button><button type="button" aria-label="Next period" onClick={()=>move(1)}>›</button><h3 aria-live="polite">{label(date,{month:'long',year:'numeric'})}</h3></div><div className="ec-cal-views" aria-label="Calendar view">{(['month','week','agenda'] as const).map(v=><button type="button" key={v} aria-pressed={v===view} onClick={()=>setView(v)}>{v[0].toUpperCase()+v.slice(1)}</button>)}</div></div>
  <div className="ec-cal-filters"><label><span className="sr-only">Search calendar</span><input value={query} onChange={e=>setQuery(e.target.value)} placeholder={classesOnly?'Search batch or subject…':'Search batch, subject, exam or holiday…'}/></label><label><span className="sr-only">Jump to month</span><input type="month" min="2000-01" max="2100-12" value={date.slice(0,7)} onChange={e=>{if(/^\d{4}-\d{2}$/.test(e.target.value)){setDate(e.target.value+'-01');setSelected(e.target.value+'-01');setDetail(null);}}}/></label><label><span className="sr-only">Filter calendar by batch</span><select value={batch} onChange={e=>{setBatch(e.target.value);setDetail(null);}}><option value="">All batches</option>{batches.map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label><button type="button" onClick={download} disabled={!exportable.length} title={exportable.length?'Add these dates to Google Calendar or Outlook':'Nothing to export in this month'}>Export .ics</button>{onCreate&&<button className="ec-cal-primary" type="button" onClick={()=>onCreate(selected)}>+ Add event</button>}</div>
  {feedScope&&<div className="ec-cal-stats" aria-label="This month"><span className="is-class"><b>{monthStats.classDays}</b>class days</span>{!classesOnly&&<><span className="is-holiday"><b>{monthStats.holidays}</b>holidays</span><span className="is-exam"><b>{monthStats.exams}</b>exams</span></>}{(feed?.batches??[]).filter(b=>!batch||b.id===batch).slice(0,6).map(b=><span key={b.id} className="ec-cal-batchkey" style={{'--hue':batchHue(feed,b.id)} as CSSProperties}><i/>{b.name}</span>)}{failed&&feedScope!=='public'&&<span className="ec-cal-feed-off">Routine is unavailable right now — showing published dates only.</span>}</div>}
  {loading&&<p className="ec-cal-loading" role="status"><span aria-hidden="true"/>Loading class days…</p>}
  {!classesOnly&&<div className="ec-cal-upcoming" aria-label="Upcoming">{nextExams.map(x=><button type="button" key={x.id} className="ec-cal-up is-exam" onClick={()=>{setDate(x.date);openDay(x.date);}}><span className="ec-cal-up-date"><b>{x.date.slice(-2)}</b>{label(x.date,{month:'short'})}</span><span className="ec-cal-up-text"><strong>{x.title}</strong><small>{when(x.date)} · {time12(x.start)} · {x.batchName}</small></span></button>)}{upcoming.map(e=><button type="button" key={e.id} className={'ec-cal-up is-'+e.kind} onClick={()=>{setDetail(e);setSelected(e.startDate);setDate(e.startDate);}}>
   <span className="ec-cal-up-date"><b>{e.startDate.slice(-2)}</b>{label(e.startDate,{month:'short'})}</span><span className="ec-cal-up-text"><strong>{e.title}</strong><small>{when(e.startDate)}{e.batchName?' · '+e.batchName:''}</small></span></button>)}
   {!upcoming.length&&!nextExams.length&&<p className="ec-cal-up-empty">No upcoming exams or holidays yet — they will appear here as soon as they are scheduled.</p>}</div>}
  <div className="ec-cal-layout"><div className="ec-cal-board" onTouchStart={e=>setTouch(e.touches[0].clientX)} onTouchEnd={e=>{if(touch===null)return;const dx=e.changedTouches[0].clientX-touch;setTouch(null);if(Math.abs(dx)>60)move(dx<0?1:-1);}}>
   <AnimatePresence initial={false} mode="wait"><motion.div key={date.slice(0,7)+view+(view==='week'?date:'')} initial={reduce?false:{opacity:0,y:5}} animate={{opacity:1,y:0}} exit={{opacity:0}} transition={{duration:reduce?0:.12}}>
    {view==='agenda'?<div className="ec-cal-agenda">{feedScope?(agendaDays.length?agendaDays.map(a=><button type="button" className={'ec-cal-agenda-day is-'+a.state+(a.date===today?' is-today':'')} key={a.date} onClick={()=>openDay(a.date)}>
      <span className="ec-cal-agenda-date"><b>{a.date.slice(-2)}</b>{label(a.date,{weekday:'short'})}</span>
      <div><strong>{a.state==='holiday'?a.holidays[0]?.title:a.exams[0]?.title||(a.running.length?`${a.running.length} class${a.running.length>1?'es':''}`:a.others[0]?.title||STATE[a.state])}</strong>
       <small>{a.running.slice(0,3).map(c=>`${time12(c.start)} ${c.batchName}`).join(' · ')||(a.holidays[0]?.batchName||'')}</small></div>
      <span className="ec-cal-agenda-pips" aria-hidden="true">{a.running.slice(0,4).map((c,i)=><i key={i} style={{'--hue':batchHue(feed,c.batchId)} as CSSProperties}/>)}</span></button>)
     :<p className="ec-cal-empty">{classesOnly?(loading?'Loading class days…':'No classes this month.'):'No classes, exams or holidays this month.'}</p>)
     :agenda.length?agenda.map(e=><button className={'ec-cal-agenda-event is-'+e.kind} key={e.id} onClick={()=>setDetail(e)}><span><b>{e.startDate.slice(-2)}</b>{label(e.startDate,{month:'short'})}</span><div><strong>{e.title}</strong><small>{e.startDate} {e.endDate!==e.startDate?'— '+e.endDate:''} · {e.batchName||'All batches'} · {e.startTime||'All day'}</small></div><em>{e.kind}</em></button>):<p className="ec-cal-empty">No matching events this month.</p>}</div>
    :<><div className="ec-cal-weekdays">{WEEK.map(d=><span key={d}>{d}</span>)}</div><div className={'ec-cal-grid '+(view==='week'?'is-week':'')} role="group" aria-label={view+' calendar'}>{days.map(day=>{const a=dayAgenda(shownFeed,filtered,day,batch);const entries=eventsOn(filtered,day).filter(e=>e.kind!=='holiday');const limit=view==='week'?8:2;
     return <div key={day} className={'ec-cal-day is-'+a.state+(day.slice(0,7)!==date.slice(0,7)?' is-outside':'')+(day===today?' is-today':'')+(day===selected?' is-selected':'')}>
      <button className="ec-cal-date" type="button" aria-label={`${label(day,{weekday:'long',day:'numeric',month:'long'})}: ${STATE[a.state]}${a.running.length?`, ${a.running.length} classes`:''}${a.exams.length?`, ${a.exams.length} exams`:''}`} aria-pressed={day===selected} onClick={()=>openDay(day)}>{Number(day.slice(-2))}</button>
      {a.state==='holiday'&&<span className="ec-cal-holiday-tag" title={a.holidays[0]?.title}>{a.holidays[0]?.title||'Holiday'}</span>}
      {a.running.length>0&&<button type="button" className="ec-cal-classes" onClick={()=>openDay(day)}><span className="ec-cal-pips" aria-hidden="true">{a.running.slice(0,5).map((c,i)=><i key={i} style={{'--hue':batchHue(feed,c.batchId)} as CSSProperties}/>)}</span><span className="ec-cal-classes-text">{view==='week'?a.running.map(c=>time12(c.start)+' '+c.batchName).join('\n'):`${a.running.length} class${a.running.length>1?'es':''}`}</span></button>}
      {a.exams.slice(0,limit).map(x=><button type="button" key={x.id} className="ec-cal-event is-exam" onClick={()=>openDay(day)} title={x.title+' · '+x.batchName}><i/>{x.title}</button>)}
      {entries.slice(0,limit).map(e=><button type="button" className={'ec-cal-event is-'+e.kind} key={e.id} onClick={()=>{setSelected(day);setDetail(e);}} title={e.title+' · '+(e.batchName||'All batches')}><i/>{e.title}</button>)}
      {entries.length+a.exams.length>limit&&<button type="button" className="ec-cal-more" onClick={()=>openDay(day)}>+{entries.length+a.exams.length-limit} more</button>}</div>;})}</div></>}
   </motion.div></AnimatePresence>
  </div><aside className="ec-cal-sidebar"><h3>{detail?'Event details':label(selected,{weekday:'long',day:'numeric',month:'long'})}</h3>{detail?<article className={'ec-cal-detail is-'+detail.kind}><span className="ec-cal-type">{detail.kind}</span><h4>{detail.title}</h4><p>{detail.description}</p><dl><dt>When</dt><dd>{detail.startDate}{detail.startDate!==detail.endDate?' — '+detail.endDate:''}<br/>{detail.startTime?`${detail.startTime}–${detail.endTime} (Dhaka)`:'All day'}</dd><dt>Applies to</dt><dd>{detail.batchName||'All batches'}</dd></dl>{onEdit&&<button type="button" onClick={()=>onEdit(detail)}>Edit event</button>}<button type="button" onClick={()=>setDetail(null)}>Back to day</button></article>
   :<DayDetail agenda={selectedAgenda} feed={feed} onEventOpen={setDetail} onCreate={onCreate?()=>onCreate(selected):undefined}/>}
   <div className="ec-cal-legend">{feedScope&&<span className="is-class"><i/>Class</span>}{!classesOnly&&['holiday','exam','event','deadline'].map(k=><span className={'is-'+k} key={k}><i/>{k[0].toUpperCase()+k.slice(1)}</span>)}{feedScope&&!classesOnly&&<span className="is-empty"><i/>No class</span>}</div><p className="ec-cal-footnote">{classesOnly?'Class days of the current batches, in Bangladesh time. Choose a batch to see only its classes, or export them to Google Calendar or Outlook.':'All times in Bangladesh time. Batch filters also include centre-wide events. Export to Google Calendar or Outlook.'}</p>
  </aside></div>
  {portalReady&&createPortal(<div className="ec-float-root"><AnimatePresence>{floating&&floatAgenda&&<motion.div className="ec-float-scrim" key="scrim" initial={reduce?false:{opacity:0}} animate={{opacity:1}} exit={{opacity:0}} transition={{duration:reduce?0:.18}} onClick={()=>setFloating(null)}>
   <motion.div ref={floatRef} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="ec-float-title" className={'ec-float is-'+floatAgenda.state} onClick={e=>e.stopPropagation()}
    initial={reduce?false:{opacity:0,y:28,rotateX:14,scale:.96}} animate={{opacity:1,y:0,rotateX:0,scale:1}} exit={reduce?{opacity:0}:{opacity:0,y:18,rotateX:8,scale:.97}} transition={{duration:reduce?0:.32,ease:[.16,1,.3,1]}}>
    <header className="ec-float-head"><div className="ec-float-date"><small>{label(floating,{month:'short'})}</small><b>{Number(floating.slice(-2))}</b></div><div><span className={'ec-float-state is-'+floatAgenda.state}>{STATE[floatAgenda.state]}</span><h3 id="ec-float-title">{label(floating,{weekday:'long',day:'numeric',month:'long',year:'numeric'})}</h3><p>{floatAgenda.running.length?`${floatAgenda.running.length} class${floatAgenda.running.length>1?'es':''}`:'No regular class'}{floatAgenda.exams.length?` · ${floatAgenda.exams.length} exam${floatAgenda.exams.length>1?'s':''}`:''}{floating===today?' · Today':''}</p></div>
     <button type="button" className="ec-float-close" aria-label="Close day details" onClick={()=>setFloating(null)}>×</button></header>
    <div className="ec-float-body"><DayDetail agenda={floatAgenda} feed={feed} onEventOpen={e=>{setFloating(null);setDetail(e);}} onCreate={onCreate?()=>{setFloating(null);onCreate(floating);}:undefined}/></div>
    <footer className="ec-float-foot"><button type="button" onClick={()=>{const d=addDays(floating,-1);setSelected(d);setFloating(d);}} aria-label="Previous day">‹ Prev</button><button type="button" onClick={()=>{const d=addDays(floating,1);setSelected(d);setFloating(d);}} aria-label="Next day">Next ›</button></footer>
   </motion.div></motion.div>}</AnimatePresence></div>,document.body)}
 </section>;
}
