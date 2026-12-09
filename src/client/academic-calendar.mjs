/** Date-only arithmetic deliberately uses UTC; the calendar's civil timezone is Dhaka. */
export const CALENDAR_KINDS=['holiday','exam','event','deadline'];
export const calendarEventSchema={type:'object',additionalProperties:false,required:['id','title','description','startDate','endDate','kind','batchId','batchName','startTime','endTime'],properties:{
 id:{type:'string',pattern:'^[0-9a-f-]{36}$',maxLength:36},title:{type:'string',minLength:2,maxLength:160},description:{type:'string',maxLength:2000},
 startDate:{type:'string',pattern:'^\\d{4}-\\d{2}-\\d{2}$',maxLength:10},endDate:{type:'string',pattern:'^\\d{4}-\\d{2}-\\d{2}$',maxLength:10},
 kind:{type:'string',enum:CALENDAR_KINDS},batchId:{type:'string',pattern:'^$|^[0-9a-f-]{36}$',maxLength:36},batchName:{type:'string',maxLength:160},
 startTime:{type:'string',pattern:'^$|^([01][0-9]|2[0-3]):[0-5][0-9]$',maxLength:5},endTime:{type:'string',pattern:'^$|^([01][0-9]|2[0-3]):[0-5][0-9]$',maxLength:5}
}};
export function validDate(value){return typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value&&value>='2000-01-01'&&value<='2100-12-31';}
export function addDays(date,n){return new Date(Date.parse(date+'T00:00:00Z')+n*86400000).toISOString().slice(0,10);}
export function dhakaToday(now=new Date()){return new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Dhaka',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);}
export function eventError(e){
 if(e&&[e.title,e.description,e.batchName].some(s=>typeof s==='string'&&/[\u0000-\u0008\u000b-\u001f\u007f]/.test(s)))return 'Remove unsupported control characters.';
 if(!e||typeof e!=='object'||!CALENDAR_KINDS.includes(e.kind))return 'Choose an event type.';
 if(typeof e.title!=='string'||e.title.trim().length<2||e.title.length>160)return 'Enter a title between 2 and 160 characters.';
 if(typeof e.description!=='string'||e.description.length>2000)return 'Keep the description within 2,000 characters.';
 if(!validDate(e.startDate)||!validDate(e.endDate)||e.endDate<e.startDate)return 'Choose a valid date range (2000–2100).';
 if(Date.parse(e.endDate)-Date.parse(e.startDate)>366*86400000)return 'An event can span at most one year.';
 if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(e.id))return 'Invalid event ID.';
 if(typeof e.batchId!=='string'||e.batchId&&!/^[0-9a-f-]{36}$/i.test(e.batchId)||typeof e.batchName!=='string'||e.batchName.length>160||Boolean(e.batchId)!==Boolean(e.batchName.trim()))return 'Choose a batch or all batches.';
 if(![e.startTime,e.endTime].every(t=>typeof t==='string'&&/^(|([01][0-9]|2[0-3]):[0-5][0-9])$/.test(t))||Boolean(e.startTime)!==Boolean(e.endTime))return 'Set both times or leave both empty for an all-day event.';
 if(e.startDate===e.endDate&&e.startTime&&e.endTime<=e.startTime)return 'End time must be later than start time.';
 return null;
}
export function validEvents(events){return Array.isArray(events)&&events.length<=100&&new Set(events.map(e=>e?.id)).size===events.length&&events.every(e=>!eventError(e)&&Object.keys(e).length===10);}
export function eventsOn(events,date){return events.filter(e=>e.startDate<=date&&e.endDate>=date).sort((a,b)=>a.startTime.localeCompare(b.startTime)||a.title.localeCompare(b.title));}
export function monthDays(date){const first=date.slice(0,7)+'-01',offset=(new Date(first+'T00:00:00Z').getUTCDay()+1)%7;return Array.from({length:42},(_,i)=>addDays(first,i-offset));}
export function filterEvents(events,batch='',query=''){const q=query.trim().toLowerCase();return events.filter(e=>(!batch||!e.batchId||e.batchId===batch)&&(!q||(e.title+' '+e.description+' '+e.batchName).toLowerCase().includes(q)));}
const escapeIcs=s=>s.replaceAll('\\','\\\\').replace(/\r?\n/g,'\\n').replaceAll(';','\\;').replaceAll(',','\\,');
export function calendarIcs(events,now=new Date()){
 const stamp=now.toISOString().replace(/[-:]/g,'').replace(/\.\d+Z$/,'Z');
 const lines=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Basic Math//Academic Calendar//EN','CALSCALE:GREGORIAN','METHOD:PUBLISH'];
 for(const e of events){if(eventError(e))continue;lines.push('BEGIN:VEVENT','UID:'+e.id+'@educentre','DTSTAMP:'+stamp,'SUMMARY:'+escapeIcs(e.title),'DESCRIPTION:'+escapeIcs([e.description,e.batchName||'All batches'].filter(Boolean).join('\n')));
  if(e.startTime){const utc=(d,t)=>new Date(d+'T'+t+':00+06:00').toISOString().replace(/[-:]/g,'').replace('.000','');lines.push('DTSTART:'+utc(e.startDate,e.startTime),'DTEND:'+utc(e.endDate,e.endTime));}
  else lines.push('DTSTART;VALUE=DATE:'+e.startDate.replaceAll('-',''),'DTEND;VALUE=DATE:'+addDays(e.endDate,1).replaceAll('-',''));
  lines.push('END:VEVENT');
 }lines.push('END:VCALENDAR');
 // RFC 5545: fold by UTF-8 octets without splitting a code point.
 return lines.map(line=>{let result='',bytes=0;for(const c of line){const size=new TextEncoder().encode(c).length;if(bytes+size>73){result+='\r\n ';bytes=1;}result+=c;bytes+=size;}return result;}).join('\r\n')+'\r\n';
}

// ---- Routine/exam feed (coaching_calendar_feed) merged with published calendar events ----
export const BATCH_HUES=[212,158,24,276,340,190,46,120,300,0];
/** Stable colour per batch, in feed order. */
export function batchHue(feed,batchId){const i=(feed?.batches??[]).findIndex(b=>b.id===batchId);return BATCH_HUES[(i<0?0:i)%BATCH_HUES.length];}
/** Everything happening on one date. A holiday for all batches (or for a class's batch) marks that class as off. */
export function dayAgenda(feed,events,date,batch=''){
 const holidays=events.filter(e=>e.kind==='holiday'&&e.startDate<=date&&e.endDate>=date&&(!batch||!e.batchId||e.batchId===batch));
 const off=id=>holidays.some(h=>!h.batchId||h.batchId===id);
 const classes=(feed?.classes??[]).filter(c=>c.date===date&&(!batch||c.batchId===batch)).map(c=>({...c,off:c.status!=='cancelled'&&off(c.batchId)}));
 const exams=(feed?.exams??[]).filter(x=>x.date===date&&(!batch||x.batchId===batch));
 const others=events.filter(e=>e.kind!=='holiday'&&e.startDate<=date&&e.endDate>=date&&(!batch||!e.batchId||e.batchId===batch));
 const running=classes.filter(c=>c.status!=='cancelled'&&!c.off);
 const state=holidays.length&&!running.length?'holiday':exams.length||others.some(e=>e.kind==='exam')?'exam':running.length?'class':classes.length?'off':'empty';
 return {date,holidays,classes,exams,others,running,state};
}
/** 12-hour label for HH:MM (Bangladesh audiences read 4:30 PM more easily than 16:30). */
export function time12(t){if(!t)return '';const [h,m]=t.split(':').map(Number);return `${(h%12)||12}:${String(m).padStart(2,'0')} ${h<12?'AM':'PM'}`;}
