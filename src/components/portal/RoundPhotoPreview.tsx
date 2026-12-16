'use client';
import Image from 'next/image';
import {useEffect,useState} from 'react';
import {createPortal} from 'react-dom';

/**
 * Shows a chosen photo the way the portal will show it (round, no crop) before it is saved.
 * The file itself is not changed: the operator only confirms it or picks another one.
 */
export function RoundPhotoPreview({file,name,onUse,onCancel}:{file:File;name?:string;onUse:(file:File)=>void;onCancel:()=>void}){
 const [current,setCurrent]=useState(file),[url,setUrl]=useState(()=>URL.createObjectURL(file));
 const pick=(next:File)=>{setCurrent(next);setUrl(old=>{URL.revokeObjectURL(old);return URL.createObjectURL(next);});};
 useEffect(()=>{const key=(event:KeyboardEvent)=>{if(event.key==='Escape')onCancel();};document.addEventListener('keydown',key);return()=>document.removeEventListener('keydown',key);},[onCancel]);
 const label=name?.trim()||'Student';
 return createPortal(<div className="round-preview-backdrop" role="dialog" aria-modal="true" aria-labelledby="round-preview-title" onClick={onCancel}>
  <div className="round-preview-sheet" onClick={event=>event.stopPropagation()}>
   <h3 id="round-preview-title">Photo preview</h3>
   <p className="round-preview-hint">This is how the photo will look in the profile, lists and the ID card. The photo is saved as it is, without cropping.</p>
   <div className="round-preview-faces">
    <Image unoptimized className="round-preview-large" src={url} width={180} height={180} alt={`${label} photo, large preview`}/>
    <figure><Image unoptimized className="round-preview-small" src={url} width={58} height={58} alt={`${label} photo, ID card size`}/><figcaption>ID card size</figcaption></figure>
   </div>
   <div className="round-preview-actions">
    <label className="portal-secondary round-preview-pick">Choose another<input type="file" accept="image/jpeg,image/png,image/webp,image/avif" onChange={event=>{const next=event.target.files?.[0];if(next)pick(next);event.target.value='';}}/></label>
    <button type="button" className="portal-secondary" onClick={onCancel}>Cancel</button>
    <button type="button" className="portal-primary" onClick={()=>onUse(current)}>Use this photo</button>
   </div>
  </div>
 </div>,document.body);
}
