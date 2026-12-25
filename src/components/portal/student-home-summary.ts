/** Lines for the student's home cards (owner, 2026-12-26), from the dashboard read. Pure, for tests. */
export type StudentHomeCard={id:'results'|'dues'|'notices'|'routine';title:string;line:string;page:string;tone?:'warn'|'good'};
const bnDigits='০১২৩৪৫৬৭৮৯';
export const bn=(n:number|string)=>String(n).replace(/\d/g,d=>bnDigits[Number(d)]);
const num=(v:unknown)=>typeof v==='number'&&Number.isFinite(v)?v:0;
function taka(minor:unknown){try{const n=BigInt(String(minor??'0'));if(n<=0n)return '';return '৳'+(n/100n).toLocaleString('en-IN')+(n%100n?'.'+(n%100n).toString().padStart(2,'0'):'');}catch{return '';}}
function when(at:unknown){if(typeof at!=='string'||Number.isNaN(Date.parse(at)))return '';
 return new Date(at).toLocaleDateString('bn-BD',{timeZone:'Asia/Dhaka',day:'numeric',month:'long'});}
export function studentHomeCards(record:Record<string,unknown>,unread:number):StudentHomeCard[]{
 const counts=(record.counts&&typeof record.counts==='object'?record.counts:{}) as Record<string,unknown>;
 const upcoming=Array.isArray(record.upcoming)?record.upcoming as {kind?:string;title?:string;at?:string}[]:[];
 const exam=upcoming.find(u=>u.kind==='exam');
 const due=taka(record.outstandingMinor);
 const batches=num(counts.activeBatches);
 const results=num(counts.publishedResults);
 const unpaid=num(counts.unpaidDues);
 return [
  {id:'results',title:'আমার ফল',page:'results',line:results?`${bn(results)}টা ফল${exam?` · পরের পরীক্ষা ${when(exam.at)||exam.title||''}`:''}`:exam?`পরের পরীক্ষা: ${exam.title??''}${when(exam.at)?`, ${when(exam.at)}`:''}`:'এখনও কোনো ফল নেই'},
  {id:'dues',title:'বাকি টাকা',page:'dues',line:due?`বাকি ${due}`:'কোনো বাকি নেই',tone:due||unpaid?'warn':'good'},
  {id:'notices',title:'নোটিশ',page:'announcements',line:unread?`${bn(unread)}টা নতুন বার্তা`:'ব্যাচের নোটিশ',tone:unread?'warn':undefined},
  {id:'routine',title:'রুটিন',page:'routine',line:batches?`${bn(batches)}টা ব্যাচের ক্লাস`:'সপ্তাহের ক্লাস'},
 ];
}
