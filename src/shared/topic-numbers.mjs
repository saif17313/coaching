// Owner 2026-12-24: topics are listed by chapter number, e.g. chapter 5 → ৫.১, ৫.২, ৫.৩ …, in every chapter;
// subtopics carry their topic's number (৫.১.১, ৫.১.২ …). Display only: names in the database stay as they are.
const DIGITS='০১২৩৪৫৬৭৮৯';
const bn=n=>String(n).replace(/\d/g,d=>DIGITS[Number(d)]);
/** A name that already starts with a book number such as "১.৩ " or "5.2 ". */
const LEADING=/^\s*([0-9০-৯]+(?:\.[0-9০-৯]+)+)\.?\s+/;
/** The book number a name already carries ("১.৩ গ.সা.গু." → "১.৩"), or ''. */
export function leadingNumber(name){return LEADING.exec(String(name??''))?.[1]??'';}
/**
 * Numbers for one list of siblings (the topics of a chapter, or the subtopics of a topic), in list order:
 * prefix "৫" → ৫.১, ৫.২ … When the prefix is empty, or any sibling already carries its book number,
 * nothing is numbered here, so the book's own numbers are never mixed with counted ones.
 * Returns a Map from id to number.
 */
export function siblingNumbers(prefix,siblings){
 const out=new Map();const list=siblings??[];
 if(!prefix||list.some(s=>leadingNumber(s.name)))return out;
 list.forEach((s,i)=>out.set(s.id,`${prefix}.${bn(i+1)}`));return out;
}
/** "৫.১ name" when a number is known, else the name as it is. */
export function numbered(number,name){return number?`${number} ${name}`:name;}
/** The chapter's prefix: its chapter number in Bangla digits, or '' when it has none. */
export function chapterPrefix(chapter){return chapter&&chapter.chapterNo!=null&&chapter.chapterNo!==''?bn(chapter.chapterNo):'';}
/** Number of a topic in a taxonomy list ({chapters, topics}): "৫.২", the book's own "১.৩", or ''. */
export function topicNumber(taxonomy,topic){
 if(!topic)return '';const own=leadingNumber(topic.name);if(own)return own;
 const chapter=(taxonomy?.chapters??[]).find(c=>c.id===topic.parentId);
 return siblingNumbers(chapterPrefix(chapter),(taxonomy?.topics??[]).filter(t=>t.parentId===topic.parentId)).get(topic.id)??'';
}
/** Topic label for a list: "৫.২ name" (or the name when it already carries its number). */
export function topicLabel(taxonomy,topic){if(!topic)return '';const no=topicNumber(taxonomy,topic);return leadingNumber(topic.name)?topic.name:numbered(no,topic.name);}
/** Subtopic label: "৫.২.১ name", numbered under its topic. */
export function subtopicLabel(taxonomy,sub){
 if(!sub)return '';if(leadingNumber(sub.name))return sub.name;
 const topic=(taxonomy?.topics??[]).find(t=>t.id===sub.parentId);
 const no=siblingNumbers(topicNumber(taxonomy,topic),(taxonomy?.subtopics??[]).filter(s=>s.parentId===sub.parentId)).get(sub.id)??'';
 return numbered(no,sub.name);
}
