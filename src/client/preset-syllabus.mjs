// Preset syllabus (owner 2026-12-23): class > book > chapter > topic > subtopic, picked from lists, never typed.
// The list is the shared one in the database (qb_classes > qb_subjects > qb_chapters > qb_topics > qb_subtopics).
// A batch's class and subject say which book its syllabus comes from.
import {chapterPrefix,leadingNumber,numbered,siblingNumbers} from '../shared/topic-numbers.mjs';
const CLASS_LIST={'Class 6':'ষষ্ঠ শ্রেণি','Class 7':'সপ্তম শ্রেণি','Class 8':'অষ্টম শ্রেণি','Class 9':'নবম-দশম (SSC)','Class 10':'নবম-দশম (SSC)'};
const BOOK={math:'গণিত',mathematics:'গণিত','গণিত':'গণিত',sci:'বিজ্ঞান',science:'বিজ্ঞান','বিজ্ঞান':'বিজ্ঞান',
 gm:'সাধারণ গণিত','general mathematics':'সাধারণ গণিত','general math':'সাধারণ গণিত','সাধারণ গণিত':'সাধারণ গণিত',
 hm:'উচ্চতর গণিত','higher mathematics':'উচ্চতর গণিত','higher math':'উচ্চতর গণিত','উচ্চতর গণিত':'উচ্চতর গণিত'};
const squash=v=>String(v??'').replace(/\s+/g,' ').trim();
const key=v=>squash(v).toLowerCase();
const DIGITS='০১২৩৪৫৬৭৮৯';
export const bnNumber=n=>String(n).replace(/\d/g,d=>DIGITS[Number(d)]);
/** The book name for a subject ("Higher Mathematics" or code "HM" → "উচ্চতর গণিত"), or ''. */
export function bookFor(subject){return BOOK[key(subject?.title)]??BOOK[key(subject?.code)]??'';}
/** The list's class for a batch class ("Class 9" → "নবম-দশম (SSC)"), or ''. */
export function listClassFor(level){return CLASS_LIST[squash(level)]??'';}
/** Chapter title as saved in a batch syllabus: "অধ্যায় ৩: পূর্ণসংখ্যা". */
export function chapterTitle(chapter){return chapter.chapterNo?`অধ্যায় ${bnNumber(chapter.chapterNo)}: ${chapter.name}`:chapter.name;}
const byParent=(nodes,id)=>(nodes??[]).filter(n=>n.parentId===id);
/** A chapter's topics with their list labels ("৫.১ name"); subtopics labelled under them ("৫.১.১ name"). Titles stay the plain names. */
function topicsOf(taxonomy,ch){
 const topics=byParent(taxonomy.topics,ch.id),nos=siblingNumbers(chapterPrefix(ch),topics);
 return topics.map(t=>{const no=leadingNumber(t.name)||nos.get(t.id)||'',subs=byParent(taxonomy.subtopics,t.id),sn=siblingNumbers(no,subs);
  return {id:t.id,title:t.name,label:leadingNumber(t.name)?t.name:numbered(no,t.name),subtopics:subs.map(x=>leadingNumber(x.name)?x.name:numbered(sn.get(x.id)??'',x.name))};});
}
/** The book for this batch class and subject from the shared list: chapters with their topics and subtopics; null when there is none. */
export function presetBook(taxonomy,level,subject){
 const cls=listClassFor(level),book=bookFor(subject);if(!taxonomy||!cls||!book)return null;
 const c=(taxonomy.classes??[]).find(x=>x.name===cls);const b=c&&byParent(taxonomy.subjects,c.id).find(x=>x.name===book);if(!b)return null;
 const chapters=byParent(taxonomy.chapters,b.id).map(ch=>({id:ch.id,name:ch.name,chapterNo:ch.chapterNo,title:chapterTitle(ch),
  topics:topicsOf(taxonomy,ch)}));
 return chapters.length?{className:cls,book,chapters}:null;
}
/** The preset chapter a saved chapter stands for (by its title or bare name), or null. */
export function matchChapter(book,title){const k=key(title);return book?.chapters.find(c=>key(c.title)===k||key(c.name)===k)??null;}
/** Preset chapters not yet in the syllabus. */
export function missingChapters(book,saved=[]){const have=new Set(saved.map(s=>key(s.title)));return (book?.chapters??[]).filter(c=>!have.has(key(c.title))&&!have.has(key(c.name)));}
/** Preset topics of a chapter not yet under it. */
export function missingTopics(chapter,saved=[]){const have=new Set(saved.map(s=>key(s.title)));return (chapter?.topics??[]).filter(t=>!have.has(key(t.title)));}
/** How a saved topic reads: its preset label ("৫.১ name") when the book has it, else its title. */
export function topicLabelOf(chapter,topicTitle){const k=key(topicTitle);return chapter?.topics.find(t=>key(t.title)===k)?.label??topicTitle;}
/** Subtopics of a saved topic, from the preset chapter. */
export function subtopicsOf(chapter,topicTitle){const k=key(topicTitle);return chapter?.topics.find(t=>key(t.title)===k)?.subtopics??[];}
