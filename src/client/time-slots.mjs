// Batch class times (owner 2026-12-23): picked from hourly slots between 8 AM and 8 PM, never typed.
// A class starts on the hour from 8 AM to 7 PM and ends on the hour from 9 AM to 8 PM.
// A time saved earlier that is not on the hour (e.g. 09:30) stays visible and selected on its own record.
const pad=n=>String(n).padStart(2,'0');
const hours=(from,to)=>Array.from({length:to-from+1},(_,i)=>`${pad(from+i)}:00`);
export const START_SLOTS=Object.freeze(hours(8,19));
export const END_SLOTS=Object.freeze(hours(9,20));
/** "13:00" → "1:00 PM". */
export function slotLabel(value){
 const m=/^(\d{2}):(\d{2})$/.exec(String(value??''));if(!m)return String(value??'');
 const h=Number(m[1]),suffix=h<12?'AM':'PM',h12=h%12===0?12:h%12;
 return `${h12}:${m[2]} ${suffix}`;
}
/** Slots for a start or end field, plus the record's own earlier time when it is not one of them. */
export function slotChoices(kind,current=''){
 const list=[...(kind==='end'?END_SLOTS:START_SLOTS)];
 const now=String(current??'').slice(0,5);
 if(/^([01]\d|2[0-3]):[0-5]\d$/.test(now)&&!list.includes(now)){list.push(now);list.sort();}
 return list;
}
/** End time one hour after a start slot ("15:00" → "16:00"), or '' when it would pass 8 PM. */
export function hourAfter(start){
 const m=/^(\d{2}):(\d{2})$/.exec(String(start??''));if(!m)return '';
 const h=Number(m[1])+1;const next=`${pad(h)}:${m[2]}`;return h<=20&&(h<20||m[2]==='00')?next:'';
}
