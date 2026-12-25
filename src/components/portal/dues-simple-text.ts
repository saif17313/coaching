/** Words and numbers for the simple dues page, in Bangla (pure, so tests can load them). */

export type DueRow={studentId:string;name:string;studentNumber:string;batchId:string;batchName:string;dueId:string|null;
 outstandingMinor:string;status:string;overdue:boolean};

const BN='০১২৩৪৫৬৭৮৯';
export const bn=(v:number|string)=>String(v).replace(/\d/g,d=>BN[Number(d)]);

const MONTHS=['জানুয়ারি','ফেব্রুয়ারি','মার্চ','এপ্রিল','মে','জুন','জুলাই','আগস্ট','সেপ্টেম্বর','অক্টোবর','নভেম্বর','ডিসেম্বর'];
/** 2026-12 → ডিসেম্বর ২০২৬ */
export const banglaMonth=(period:string)=>{const [y,m]=period.split('-').map(Number);return `${MONTHS[m-1]} ${bn(y)}`;};

/** 210000 paisa → ৳২,১০০ (৳২,১০০.৫০ when there are paisa). */
export function takaBn(minor:string|number){
 let v:bigint;try{v=BigInt(minor);}catch{return '৳০';}
 const neg=v<0n;if(neg)v=-v;
 const whole=(v/100n).toString().replace(/\B(?=(\d{3})+(?!\d))/g,','),paisa=v%100n;
 return (neg?'-':'')+'৳'+bn(whole+(paisa?'.'+paisa.toString().padStart(2,'0'):''));
}

/** "২০ জনের বকেয়া ৳৪২,০০০, ২০ জনের তারিখ পার" */
export function duesLine(s:{unpaid:number;partial:number;notBilled:number;overdue:number;outstandingMinor:string}){
 const people=s.unpaid+s.partial+s.notBilled;
 if(people===0)return 'এই মাসে কারো বকেয়া নেই।';
 return `${bn(people)} জনের বকেয়া ${takaBn(s.outstandingMinor)}`+(s.overdue>0?`, ${bn(s.overdue)} জনের তারিখ পার`:'');
}
