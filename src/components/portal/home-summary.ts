/** The simple home's buttons and summary lines (pure, so tests can load them). */
import {minorToBDT} from '../../client/teacher-finance.mjs';

export type Dash={payments:{dues:number;unpaid:number;partial:number;overdue:number;expectedMinor:string;collectedMinor:string};exams:{awaitingResults:number;upcomingCount:number}};

export const HOME_ACTIONS:{id:string;label:string;hint:string;icon:string}[]=[
 {id:'collect',label:'টাকা নিন',hint:'ফি নিয়ে রসিদ দিন',icon:'finance'},
 {id:'admission',label:'নতুন ভর্তি',hint:'এক ফর্মে ভর্তি',icon:'profile'},
 {id:'notices',label:'নোটিশ পাঠান',hint:'ক্লাস বন্ধ বা খবর, WhatsApp-এ',icon:'announcements'},
 {id:'questions',label:'পরীক্ষা নিন',hint:'পরীক্ষা নিন, ফল দিন',icon:'exams'},
 {id:'dues',label:'কার বকেয়া',hint:'কে এখনো টাকা দেয়নি',icon:'notifications'},
 {id:'cashclose',label:'দিন শেষের হিসাব',hint:'আজকের টাকা মিলান',icon:'clock'},
];

const BN='০১২৩৪৫৬৭৮৯';
export const bn=(v:number|string)=>String(v).replace(/\d/g,d=>BN[Number(d)]);
/** 42000.00 → ৪২,০০০ (the ৳ sign goes in the sentence). */
const taka=(minor:string)=>bn(minorToBDT(minor).replace(/[^\d.,]/g,'').replace(/\.00$/,''));
const percent=(part:string,whole:string)=>{try{const w=BigInt(whole);return w>0n?Number(BigInt(part)*100n/w):0;}catch{return 0;}};

/** "শনিবার, ২৬ ডিসেম্বর" in Dhaka time. */
export function todayBangla(now=new Date()){
 return new Intl.DateTimeFormat('bn-BD',{weekday:'long',day:'numeric',month:'long',timeZone:'Asia/Dhaka'}).format(now);
}

/** The lines of the short summary, from the counts the page already has. Money lines only for the admin. */
export function summaryLines({students,batches,dash}:{students:number|null;batches:number|null;dash:Dash|null}):{text:string;go?:string;warn?:boolean}[]{
 const out:{text:string;go?:string;warn?:boolean}[]=[];
 if(dash){
  const p=dash.payments;
  out.push({text:`এই মাসে আদায় ৳${taka(p.collectedMinor)}, মোট ৳${taka(p.expectedMinor)} (${bn(percent(p.collectedMinor,p.expectedMinor))}%)`,go:'collect'});
  const owing=p.unpaid+p.partial;
  if(owing>0)out.push({text:`বকেয়া আছে ${bn(owing)}টা ফি-তে${p.overdue>0?`, ${bn(p.overdue)}টার তারিখ পার হয়েছে`:''}`,go:'dues',warn:p.overdue>0});
  else out.push({text:'এই মাসে কারো বকেয়া নেই',go:'dues'});
  if(dash.exams.awaitingResults>0)out.push({text:`${bn(dash.exams.awaitingResults)}টা পরীক্ষার ফল প্রকাশ বাকি`,go:'questions',warn:true});
  else if(dash.exams.upcomingCount>0)out.push({text:`সামনের ৩০ দিনে ${bn(dash.exams.upcomingCount)}টা পরীক্ষা`,go:'questions'});
 }
 if(students!==null||batches!==null)out.push({text:[students!==null?`ছাত্র ${bn(students)} জন`:'',batches!==null?`চালু ব্যাচ ${bn(batches)}টা`:''].filter(Boolean).join(', '),go:'students'});
 return out;
}

