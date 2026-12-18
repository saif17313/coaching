'use client';
import {useEffect,useState} from 'react';
import {managementRead} from './management-api';

/** Whether a Student has a photo on file and their gender (from the admission form), for avatars and ID cards.
 * Requests made in the same moment are sent together (one call for a whole list) and kept for the page visit. */
export type Face={hasPhoto:boolean;gender:string};
const known=new Map<string,Face>(),waiting=new Map<string,((face:Face|null)=>void)[]>();
let queued=new Set<string>(),timer:ReturnType<typeof setTimeout>|null=null;

function flush(){
 const ids=[...queued];queued=new Set();timer=null;
 for(let i=0;i<ids.length;i+=100){const part=ids.slice(i,i+100);
  managementRead<Record<string,Face>>('student-faces',{ids:part.join(',')}).then(map=>{for(const id of part){const face=map[id]??null;if(face)known.set(id,face);for(const done of waiting.get(id)??[])done(face);waiting.delete(id);}})
   .catch(()=>{for(const id of part){for(const done of waiting.get(id)??[])done(null);waiting.delete(id);}});}
}
export function loadFace(studentId:string):Promise<Face|null>{
 const hit=known.get(studentId);if(hit)return Promise.resolve(hit);
 return new Promise(resolve=>{const list=waiting.get(studentId);if(list){list.push(resolve);return;}
  waiting.set(studentId,[resolve]);queued.add(studentId);timer??=setTimeout(flush,30);});
}
/** Forget a Student's face after their photo or gender changes. */
export const forgetFace=(studentId:string)=>{known.delete(studentId);};
export function useStudentFace(studentId:string|null|undefined):Face|null{
 const [face,setFace]=useState<Face|null>(()=>studentId?known.get(studentId)??null:null);
 useEffect(()=>{if(!studentId)return;let live=true;void loadFace(studentId).then(f=>{if(live)setFace(f);});return()=>{live=false;};},[studentId]);
 return studentId?face:null;
}
/** The signed-in Student's own face (for their ID card). */
export function useMyFace(enabled=true):Face|null{
 const [face,setFace]=useState<Face|null>(null);
 useEffect(()=>{if(!enabled)return;let live=true;managementRead<Record<string,Face>>('my-face',{},'student').then(m=>{if(live)setFace(Object.values(m)[0]??null);}).catch(()=>{});return()=>{live=false;};},[enabled]);
 return face;
}
/** Placeholder picture by gender: male / female figure, otherwise the neutral one. */
export const placeholderFor=(gender?:string|null)=>gender==='male'?'/brand/student-male.svg':gender==='female'?'/brand/student-female.svg':'/brand/student-placeholder.svg';
export const teacherPhotoUrl=(studentId:string)=>`/api/v1/teacher/students/${studentId}/photo`;
