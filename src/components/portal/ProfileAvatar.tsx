'use client';
import Image from 'next/image';
import {useEffect,useState} from 'react';
import {createPortal} from 'react-dom';
import {placeholderFor,teacherPhotoUrl,useStudentFace,type Face} from '@/client/student-faces';
/** Round Student photo; without one, a male / female / neutral placeholder by gender. */
export function ProfileAvatar({src,name,size=96,zoomable=false,caption,gender}:{src:string|null;name:string;size?:number;zoomable?:boolean;caption?:string;gender?:string|null}){
 const [failed,setFailed]=useState(false),[open,setOpen]=useState(false);
 const label=name||'Student',hasPhoto=Boolean(src&&!failed);
 const face=<span className="profile-avatar" style={{width:size,height:size,display:'inline-flex',flexShrink:0,alignItems:'center',justifyContent:'center',borderRadius:'50%',overflow:'hidden',background:'#e0f3e9',color:'#006d66',fontSize:size*.35,fontWeight:750}}>{hasPhoto?<Image unoptimized src={src!} width={size} height={size} alt={`${label} portrait`} style={{width:'100%',height:'100%',objectFit:'cover',objectPosition:'50% 28%'}} onError={()=>setFailed(true)}/>:<Image unoptimized src={placeholderFor(gender)} width={size} height={size} alt={`${label} (no photo yet)`} style={{width:'100%',height:'100%',objectFit:'cover'}}/>}</span>;
 if(!zoomable||!hasPhoto)return face;
 return <><button type="button" className="avatar-zoom" aria-label={`View larger photo of ${label}`} onClick={event=>{event.stopPropagation();setOpen(true);}}>{face}</button>{open&&<PhotoLightbox src={src!} name={label} caption={caption} onClose={()=>setOpen(false)}/>}</>;
}
/** Avatar for a listed Student (staff screens): looks up the photo and gender itself, one request per list.
 * `known` skips the look-up when the list already carries both. */
export function StudentFace({studentId,name,size=40,zoomable=false,caption,known}:{studentId:string;name:string;size?:number;zoomable?:boolean;caption?:string;known?:Face}){
 const looked=useStudentFace(known?null:studentId),face=known??looked;
 return <ProfileAvatar key={studentId+':'+(face?.hasPhoto?'p':'n')} src={face?.hasPhoto?teacherPhotoUrl(studentId):null} name={name} size={size} zoomable={zoomable} caption={caption} gender={face?.gender}/>;
}
/** Enlarged photo floating over the page; a click anywhere, the close button or Escape dismisses it. */
function PhotoLightbox({src,name,caption,onClose}:{src:string;name:string;caption?:string;onClose:()=>void}){
 useEffect(()=>{const key=(event:KeyboardEvent)=>{if(event.key==='Escape')onClose();};document.addEventListener('keydown',key);const overflow=document.body.style.overflow;document.body.style.overflow='hidden';return()=>{document.removeEventListener('keydown',key);document.body.style.overflow=overflow;};},[onClose]);
 return createPortal(<div className="photo-lightbox" role="dialog" aria-modal="true" aria-label={`Photo of ${name}`} onClick={onClose}>
  <button type="button" className="photo-lightbox-close" aria-label="Close photo" onClick={onClose}>✕</button>
  <figure><Image unoptimized src={src} width={560} height={560} alt={`${name} portrait, enlarged`}/><figcaption>{name}{caption&&<small>{caption}</small>}</figcaption></figure>
 </div>,document.body);
}
