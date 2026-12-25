/** The step-by-step "নতুন ব্যাচ" (owner, 2026-12-26): what each step asks and the name and code it suggests (pure, for tests). */
import {subjectsForClass} from '../../client/batch-subjects.mjs';

export const BATCH_STEPS=['শ্রেণি ও বিষয়','ক্লাসের দিন ও সময়','ফি','দেখে নিন'] as const;

/** "Class 8" + "Mathematics" → "Class 8 Mathematics". */
export function suggestBatchName(level:string,subject:string){return [level.trim(),subject.trim()].filter(Boolean).join(' ');}

/** "Class 8" + "Mathematics" → "C8-MATH-A", the next free letter when that code is taken. */
export function suggestBatchCode(level:string,subject:string,taken:readonly string[]=[]){
 const n=level.match(/\d+/)?.[0];
 const cls=n?`C${n}`:(level.replace(/[^A-Za-z0-9]/g,'').slice(0,6).toUpperCase()||'B');
 const s=subjectsForClass(level).find(x=>x.title===subject);
 const subj=s?s.code:subject.includes('&')?'ALL':(subject.replace(/[^A-Za-z0-9]/g,'').slice(0,4).toUpperCase()||'SUB');
 const used=new Set(taken.map(c=>c.toUpperCase()));
 for(const letter of 'ABCDEFGHJKLMNPQRSTUVWXYZ'){const code=`${cls}-${subj}-${letter}`;if(!used.has(code))return code;}
 return `${cls}-${subj}-${Date.now().toString(36).slice(-3).toUpperCase()}`;
}

/** What still stops a step, in Bangla, or null. */
export function batchStepProblem(step:number,form:{academicLevel:string;subject:string;scheduleDays:number[];start:string;end:string;monthlyFee:string;name:string;code:string}):string|null{
 if(step===0){if(!form.academicLevel.trim())return 'শ্রেণি বাছুন।';if(!form.subject.trim())return 'বিষয় বাছুন।';}
 if(step===1){if(!form.scheduleDays.length)return 'কোন কোন দিন ক্লাস, বাছুন।';if(!form.start||!form.end)return 'ক্লাস শুরু আর শেষের সময় বাছুন।';}
 if(step===2){if(form.monthlyFee.trim()&&!/^\d+(\.\d{1,2})?$/.test(form.monthlyFee.trim()))return 'মাসিক ফি শুধু সংখ্যায় লিখুন, যেমন ২০০০ নয়, 2000।';}
 if(step===3){if(!form.name.trim())return 'ব্যাচের নাম লিখুন।';if(!/^[A-Za-z0-9][A-Za-z0-9_-]{1,31}$/.test(form.code.trim()))return 'ব্যাচের কোড ইংরেজি অক্ষর আর সংখ্যায় দিন, যেমন C8-MATH-A।';}
 return null;
}
