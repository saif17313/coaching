/** Lines for the student's home cards (owner, 2026-12-26), from the dashboard read. Pure, for tests. */
export type StudentHomeCard={id:'classes'|'exams'|'fees'|'me';title:string;line:string;page:string;tone?:'warn'|'good'};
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
 return [
  {id:'classes',title:'আমার ক্লাস',page:'routine',line:batches?`${bn(batches)}টা ব্যাচ · রুটিন, নোট, নোটিশ`:'রুটিন, নোট, নোটিশ'},
  {id:'exams',title:'পরীক্ষা ও ফল',page:exam?'exams':'results',line:exam?`পরের পরীক্ষা: ${exam.title??''}${when(exam.at)?`, ${when(exam.at)}`:''}`:results?`${bn(results)}টা ফল দেখুন`:'পরীক্ষা আর ফল'},
  {id:'fees',title:'ফি',page:'dues',line:due?`বকেয়া ${due}`:'কোনো বকেয়া নেই',tone:due?'warn':'good'},
  {id:'me',title:'আমার অ্যাকাউন্ট',page:unread?'notifications':'profile',line:unread?`${bn(unread)}টা নতুন বার্তা`:'প্রোফাইল, পাসওয়ার্ড, বার্তা',tone:unread?'warn':undefined},
 ];
}
