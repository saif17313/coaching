// Batch class names and batch term.
// Owner (2026-12-23): the centre teaches Class 6–10 only, picked from a list (no typing, no Class 11–12).
// A batch or Student saved earlier with another name (SSC 2027, Class 11…) keeps it and still shows it;
// spelling variants ("9", "class9", " CLASS  9 ") are saved as one name ("Class 9").
export const BUILTIN_CLASSES=Object.freeze(['Class 6','Class 7','Class 8','Class 9','Class 10']);
/** The choices for a class picker: Class 6–10, plus the record's own older value so it is never lost. */
export function classChoices(current=''){
 const saved=normalizeClassName(current);
 return saved&&!BUILTIN_CLASSES.some(c=>classKey(c)===classKey(saved))?[...BUILTIN_CLASSES,saved]:[...BUILTIN_CLASSES];
}
const squash=value=>String(value??'').replace(/\s+/g,' ').trim();
/** Comparison key: case, spaces and punctuation are ignored. */
export const classKey=value=>squash(value).toLowerCase().replace(/[^\p{L}\p{N}]+/gu,'');
const classNumber=value=>{const m=/^(?:class|cls|grade)?\s*0*(\d{1,2})$/i.exec(squash(value).replace(/[-_.]/g,' '));const n=m?Number(m[1]):0;return n>=1&&n<=12?n:0;};
/** The name to save: "9" → "Class 9"; a name matching an existing one is saved exactly as the existing one. */
export function normalizeClassName(value,known=[]){
 const text=squash(value);if(!text)return '';
 const n=classNumber(text);if(n)return `Class ${n}`;
 const key=classKey(text);const match=known.map(squash).find(k=>k&&classKey(k)===key);
 return match??text;
}
const order=value=>{const n=classNumber(value);return n?[0,n,'']:[1,0,squash(value).toLowerCase()];};
export function compareClasses(a,b){const x=order(a),y=order(b);return x[0]-y[0]||x[1]-y[1]||(x[2]<y[2]?-1:x[2]>y[2]?1:0);}
/** Class 6–10 first, then every other name already used, each once, in a stable order. */
export function classOptions(known=[],{builtin=true}={}){
 const seen=new Map();for(const v of [...(builtin?BUILTIN_CLASSES:[]),...known]){const name=normalizeClassName(v,[...seen.values()]);if(name&&!seen.has(classKey(name)))seen.set(classKey(name),name);}
 return [...seen.values()].sort(compareClasses);
}
/** Options where a word starts with what was typed ("ss" → "SSC 2027"; "9" → "Class 9"). */
export function matchClasses(query,options){
 const q=classKey(query);if(!q)return options;const n=classNumber(query);
 return options.filter(o=>n?classNumber(o)===n||classKey(o).startsWith(q):classKey(o).startsWith(q)||squash(o).split(' ').some(word=>classKey(word).startsWith(q)));
}

const pad=n=>String(n).padStart(2,'0');
const ISO=/^(\d{4})-(\d{2})-(\d{2})$/;
const lastDay=(y,m)=>new Date(Date.UTC(y,m,0)).getUTCDate();
/** Last day of the term: a 12-month term starting in Jan 2027 ends on 31 Dec 2027. */
export function termEnd(startsOn,months=12){
 const m=ISO.exec(startsOn??'');if(!m||!Number.isInteger(months)||months<1)return '';
 const total=Number(m[1])*12+Number(m[2])-1+months-1,y=Math.floor(total/12),mo=total%12+1;
 return `${y}-${pad(mo)}-${pad(lastDay(y,mo))}`;
}
/** Term length in months when the end date is the last day of a month after the start month; otherwise null (custom date). */
export function termMonths(startsOn,endsOn){
 const a=ISO.exec(startsOn??''),b=ISO.exec(endsOn??'');if(!a||!b)return null;
 const months=(Number(b[1])*12+Number(b[2]))-(Number(a[1])*12+Number(a[2]))+1;
 return months>=1&&termEnd(startsOn,months)===endsOn?months:null;
}
/** New last day after extending the term by whole months (keeps month ends at month ends). */
export function extendTerm(endsOn,months){
 const m=ISO.exec(endsOn??'');if(!m||!Number.isInteger(months)||months<1)return '';
 const total=Number(m[1])*12+Number(m[2])-1+months,y=Math.floor(total/12),mo=total%12+1;
 return `${y}-${pad(mo)}-${pad(Math.min(Number(m[3])===lastDay(Number(m[1]),Number(m[2]))?99:Number(m[3]),lastDay(y,mo)))}`;
}
/** Where a batch stands in its term on a given day (YYYY-MM-DD, Dhaka). */
export function termState(endsOn,today){
 if(!ISO.test(endsOn??'')||!ISO.test(today??''))return {state:'none',daysLeft:null};
 const days=Math.round((Date.parse(endsOn)-Date.parse(today))/86400000);
 return {state:days<0?'ended':days<=31?'ending':'running',daysLeft:days};
}
const MONTHS=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
/** "Jan 2027 – Dec 2027" (or one side alone). */
export function termLabel(startsOn,endsOn){
 const f=v=>{const m=ISO.exec(v??'');return m?`${MONTHS[Number(m[2])-1]} ${m[1]}`:'';};
 const a=f(startsOn),b=f(endsOn);return a&&b?`${a} – ${b}`:a?`From ${a}`:b?`Until ${b}`:'';
}
