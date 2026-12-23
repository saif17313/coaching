'use client';
import {useId} from 'react';
import {BUILTIN_CLASSES,classChoices,classKey,normalizeClassName} from '@/client/batch-classes.mjs';

/**
 * Class picker (owner 2026-12-23): a dropdown of Class 6–10 only. A batch saved earlier with another name
 * (SSC 2027, Class 11…) keeps it and shows it as "(earlier name)" until someone picks a class from the list.
 */
export function ClassField({value,onChange,label='Class'}:{value:string;known?:readonly string[];onChange:(value:string)=>void;label?:string}){
 const id=useId(),saved=normalizeClassName(value),choices=classChoices(value);
 const current=choices.find(c=>classKey(c)===classKey(saved))??'';
 return <div className="class-field">
  <label htmlFor={id}>{label}</label>
  <select id={id} value={current} onChange={e=>onChange(e.target.value)}>
   <option value="">Choose a class</option>
   {choices.map(c=><option key={c} value={c}>{c}{BUILTIN_CLASSES.includes(c)?'':' (earlier name)'}</option>)}
  </select>
 </div>;
}
