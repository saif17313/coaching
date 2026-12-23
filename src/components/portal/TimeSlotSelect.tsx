'use client';
import {END_SLOTS,START_SLOTS,slotChoices,slotLabel} from '@/client/time-slots.mjs';

/** Hourly class-time picker (8 AM to 8 PM). An earlier saved time that is not on the hour stays selectable. */
export function TimeSlotSelect({kind,value,onChange,required=false,saved=''}:{kind:'start'|'end';value:string;onChange:(value:string)=>void;required?:boolean;saved?:string}){
 const base=kind==='end'?END_SLOTS:START_SLOTS;
 const choices=slotChoices(kind,saved||value);
 return <select required={required} value={value} onChange={e=>onChange(e.target.value)}>
  <option value="">{required?'Choose a time':'No time'}</option>
  {choices.map(t=><option key={t} value={t}>{slotLabel(t)}{base.includes(t)?'':' (saved earlier)'}</option>)}
 </select>;
}
