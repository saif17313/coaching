'use client';
import {useId,useState} from 'react';
import {classKey,classOptions,matchClasses,normalizeClassName} from '@/client/batch-classes.mjs';

/**
 * Class picker: Class 7–12 are always there, names used before (SSC 2027, HSC, Admission…) are offered again,
 * and "9" or "class9" is saved as "Class 9", so the same class is never added twice.
 */
export function ClassField({value,known,onChange,label='Class'}:{value:string;known:readonly string[];onChange:(value:string)=>void;label?:string}){
 const [open,setOpen]=useState(false),id=useId();
 const options=classOptions(known),matches=matchClasses(value,options).slice(0,12);
 const saved=normalizeClassName(value,options),isNew=!!saved&&!options.some(o=>classKey(o)===classKey(saved));
 const pick=(next:string)=>{onChange(next);setOpen(false);};
 return <div className="class-field">
  <label htmlFor={id}>{label}</label>
  <input id={id} role="combobox" aria-expanded={open} aria-controls={`${id}-list`} aria-autocomplete="list" maxLength={80} autoComplete="off" value={value} placeholder="Type or pick, e.g. 9 or SSC 2027"
   onFocus={()=>setOpen(true)} onChange={e=>{onChange(e.target.value);setOpen(true);}}
   onBlur={()=>{setTimeout(()=>setOpen(false),150);const next=normalizeClassName(value,options);if(next!==value)onChange(next);}}
   onKeyDown={e=>{if(e.key==='Enter'&&open){e.preventDefault();pick(matches[0]??saved);}else if(e.key==='Escape')setOpen(false);}}/>
  {saved&&saved!==value.trim()&&<small className="class-field-note">Saved as “{saved}”</small>}
  {open&&<div className="class-field-options" id={`${id}-list`} role="listbox" aria-label="Classes">
   {matches.map(o=><button key={o} type="button" role="option" aria-selected={classKey(o)===classKey(saved)} className={classKey(o)===classKey(saved)?'is-on':''} onMouseDown={e=>e.preventDefault()} onClick={()=>pick(o)}>{o}</button>)}
   {isNew&&<button type="button" role="option" aria-selected={false} className="class-field-new" onMouseDown={e=>e.preventDefault()} onClick={()=>pick(saved)}>+ New class: {saved}</button>}
  </div>}
 </div>;
}
