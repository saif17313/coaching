'use client';
import {managementRead} from '@/client/management-api';

type Unit={id:string;title:string;status:'planned'|'in_progress'|'completed';topics?:Unit[]};
type Syllabus={subjects:{title:string;chapters:Unit[]}[]};
export type ChapterInfo={id:string;label:string;subject:string;completed:boolean};

/** Chapter and topic labels of a batch's syllabus, keyed by unit id (for tagging study materials). */
export async function chapterIndex(batchId:string,role?:'student'):Promise<Map<string,ChapterInfo>>{
 const s=await managementRead<Syllabus>('syllabus',{batchId},role);const out=new Map<string,ChapterInfo>();
 for(const sub of s.subjects??[])for(const ch of sub.chapters??[]){
  out.set(ch.id,{id:ch.id,label:ch.title,subject:sub.title,completed:ch.status==='completed'});
  for(const t of ch.topics??[])out.set(t.id,{id:t.id,label:`${ch.title} › ${t.title}`,subject:sub.title,completed:t.status==='completed'});
 }
 return out;
}
