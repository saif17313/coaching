// Subjects taught (owner 2026-12-23): only Math and Science.
// Class 6–8: Mathematics and Science. Class 9–10: General Mathematics and Higher Mathematics.
// Subjects are picked from this list, never typed. A name saved earlier stays visible on its own record.
const LOWER=Object.freeze([{code:'MATH',title:'Mathematics',bn:'গণিত'},{code:'SCI',title:'Science',bn:'বিজ্ঞান'}]);
const SSC=Object.freeze([{code:'GM',title:'General Mathematics',bn:'সাধারণ গণিত'},{code:'HM',title:'Higher Mathematics',bn:'উচ্চতর গণিত'}]);
export const SUBJECTS_BY_CLASS=Object.freeze({'Class 6':LOWER,'Class 7':LOWER,'Class 8':LOWER,'Class 9':SSC,'Class 10':SSC});
export const ALL_SUBJECTS=Object.freeze([...LOWER,...SSC]);
const squash=v=>String(v??'').replace(/\s+/g,' ').trim();
const key=v=>squash(v).toLowerCase();
/** Subjects for a class ("Class 9" → General and Higher Mathematics); every subject when the class is unknown. */
export function subjectsForClass(level){return SUBJECTS_BY_CLASS[squash(level)]??ALL_SUBJECTS;}
/** The catalog entry with this title or code, or null. */
export function findSubject(value){const k=key(value);return ALL_SUBJECTS.find(s=>key(s.title)===k||key(s.code)===k||key(s.bn)===k)??null;}
/** Batch "Subject" choices: each subject of the class, then both together; plus the record's own older value. */
export function batchSubjectChoices(level,current=''){
 const list=subjectsForClass(level);
 const out=[...list.map(s=>s.title)];
 if(list===ALL_SUBJECTS)out.push(`${LOWER[0].title} & ${LOWER[1].title}`,`${SSC[0].title} & ${SSC[1].title}`);
 else out.push(`${list[0].title} & ${list[1].title}`);
 const now=squash(current);if(now&&!out.some(o=>key(o)===key(now)))out.push(now);
 return out;
}
/** Subjects still free to add to a batch: the class's list minus those already there (by title or code). */
export function addableSubjects(level,existing=[]){
 const taken=new Set(existing.flatMap(s=>[key(s?.title),key(s?.code)]));
 return subjectsForClass(level).filter(s=>!taken.has(key(s.title))&&!taken.has(key(s.code)));
}
