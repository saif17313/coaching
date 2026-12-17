import type {SiteItem,SitePage} from '@/server/website/public-site';

/** Batches the Website Admin chose to show ("Courses on website"), as course cards. Presentation fields only. */
export type PublicCourse={id:string;name:string;subject:string;level:string;session:string;description:string;coverMediaId:string|null;scheduleDays:number[];classStartMinute:number|null;classEndMinute:number|null;startsOn:string|null;endsOn:string|null;admissionOpen:boolean;status:string;featured:boolean;order:number;monthlyFeeMinor:number|null;admissionFeeMinor:number|null;timeChange?:TimeChange|null};
/** A running or coming class time change of the batch (from the Teacher portal's time change for a date range). */
export type TimeChange={from:string;to:string;startMinute:number;endMinute:number;scheduleDays:number[]|null};
const DAYS=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
const clockText=(m:number)=>{const h=Math.floor(m/60),mm=m%60,ap=h>=12?'PM':'AM';return `${((h+11)%12)+1}:${String(mm).padStart(2,'0')} ${ap}`;};
const monthText=(iso:string|null)=>{if(!iso||!/^\d{4}-\d{2}/.test(iso))return '';const [y,m]=iso.split('-').map(Number);return new Date(Date.UTC(y,m-1,1)).toLocaleString('en-GB',{month:'short',year:'numeric',timeZone:'UTC'});};
const dayText=(iso:string)=>{const [y,m,d]=iso.split('-').map(Number);return new Date(Date.UTC(y,m-1,d)).toLocaleString('en-GB',{day:'numeric',month:'short',timeZone:'UTC'});};
/** "1–31 Mar: 8:30 PM–10:00 PM" (or "28 Feb – 6 Mar: …"). */
export function timeChangeText(t:TimeChange){
 const same=t.from.slice(0,7)===t.to.slice(0,7);
 const range=t.from===t.to?dayText(t.from):same?`${Number(t.from.slice(8))}–${dayText(t.to)}`:`${dayText(t.from)} – ${dayText(t.to)}`;
 const days=t.scheduleDays?.length?' ('+[...t.scheduleDays].sort((a,b)=>((a+1)%7)-((b+1)%7)).map(d=>DAYS[d]).join(', ')+')':'';
 return `New time ${range}: ${clockText(t.startMinute)}–${clockText(t.endMinute)}${days}`;
}
const taka=(minor:number|null)=>minor===null?'':'৳'+Math.round(minor/100).toLocaleString('en-IN');
export function courseItem(c:PublicCourse,order:number):SiteItem{
 const days=[...c.scheduleDays].sort((a,b)=>((a+1)%7)-((b+1)%7)).map(d=>DAYS[d]).join(', ');
 const time=c.classStartMinute!==null&&c.classEndMinute!==null?`${clockText(c.classStartMinute)}–${clockText(c.classEndMinute)}`:'';
 const span=[monthText(c.startsOn),monthText(c.endsOn)].filter(Boolean).join(' – ');
 const features=[c.timeChange?timeChangeText(c.timeChange):'',c.monthlyFeeMinor!==null?`Monthly fee ${taka(c.monthlyFeeMinor)}`:'',c.admissionFeeMinor?`Admission fee ${taka(c.admissionFeeMinor)}`:'',c.session?`Session ${c.session}`:'',c.admissionOpen?'Admission open':'Admission closed'].filter(Boolean);
 const description=c.description.trim()||[c.subject,c.level].filter(Boolean).join(' · ');
 return {id:c.id,order,title:c.name,description,mediaId:c.coverMediaId,url:null,metadata:{target:c.level,examType:c.subject,schedule:[days,time].filter(Boolean).join(' · '),duration:span,features}};
}
/**
 * Courses on the website come only from Teacher portal batches (owner, 2026-12-16). The Courses page and the homepage
 * course sections show the chosen batches; with none chosen they show none ("Courses coming soon"). Cards typed in the
 * Website Admin earlier stay in the page data (hidden, not deleted). courses=null means the database could not say which
 * batches are chosen (for example the batch-website function is not installed yet): then the page is left as it was.
 */
/** One running batch as a routine row: its class days and time come straight from the batch (Teacher portal). */
export function routineItem(c:PublicCourse,order:number):SiteItem{
 return {id:c.id,order,title:c.name,description:[c.subject,c.level].filter(Boolean).join(' · '),mediaId:null,url:null,
  metadata:{days:[...c.scheduleDays].sort((a,b)=>((a+1)%7)-((b+1)%7)),start:c.classStartMinute,end:c.classEndMinute,change:c.timeChange?timeChangeText(c.timeChange):'',open:c.admissionOpen}};
}
/**
 * The Class routine page is drawn from the same batches as the courses (owner, 2026-12-17): its first routine section
 * becomes a live weekly timetable of the batches shown on the website. Typed routine cards stay in the data, unseen.
 */
function applyBatchRoutine(page:SitePage,courses:PublicCourse[]):SitePage{
 const target=page.sections.slice().sort((a,b)=>a.order-b.order).find(s=>s.kind==='routine');
 if(!target)return page;
 const running=courses.filter(c=>c.status!=='completed'&&c.status!=='cancelled');
 return {...page,sections:page.sections.map(s=>s===target?{...s,content:{...(s.content??{}),batchRoutine:true},items:running.map((c,i)=>routineItem(c,i))}:s)};
}
export function applyBatchCourses(page:SitePage,courses:PublicCourse[]|null):SitePage{
 if(courses!==null&&page.slug==='class-routine')return applyBatchRoutine(page,courses);
 if(courses===null||(page.slug!=='courses'&&page.slug!=='home'))return page;
 const all=courses.map((c,i)=>courseItem(c,i));
 const featured=courses.some(c=>c.featured)?courses.filter(c=>c.featured).map(c=>c.id):all.map(c=>c.id);
 const homeItems=all.filter(c=>featured.includes(c.id));
 return {...page,sections:page.sections.map(s=>{
  if(s.sectionKey==='HOME_FEATURED_COURSES')return {...s,content:{...(s.content??{}),selectedCourseIds:featured}};
  if(s.kind!=='courses')return s;
  return {...s,items:page.slug==='home'?homeItems:all};
 })};
}
