export type Exam={exam:'JSC'|'SSC'|'HSC';institution:string;board:string;passingYear:number|null;gpa:string|null};
export type FormFields={fullName:string;guardianName:string;guardianOccupation:string;relationship:string;presentAddress:string;guardianMobile:string;phone:string;schoolName:string;className:string;schoolRoll:string;shift:string;section:string;email:string};
export type FormData={studentId:string;studentNumber:string;revision:number;form:FormFields&{photoMediaId:string|null;guardianMobilesExtra?:string[]};exams:Exam[];guardianLocked:boolean;staffOnly?:boolean;login:{hasLogin:boolean;idLogin:boolean};
 office:{regNo:string;batches:{name:string;status:string;scheduleDays:number[]|null;classStartMinute:number|null;classEndMinute:number|null;monthlyFeeMinor:string|null}[]};completion:{filled:number;total:number}};
/** Older records keep Eight…Ten; new ones are saved as Class 7–12 or a typed name (SSC 2027, HSC…). */
export const CLASS_LABEL:Record<string,string>={Eight:'Class 8',Nine:'Class 9',Ten:'Class 10',HSC:'HSC'};
export const classLabel=(c:string)=>CLASS_LABEL[c]??c;
/** Owner rule: up to Class 8 → no previous result; Class 9/10 (SSC) → JSC; Class 11/12 (HSC) → JSC and SSC. */
export const examsForClass=(c:string):Exam['exam'][]=>{
 const v=classLabel(c).trim().toLowerCase(),n=Number(/^class\s*(\d{1,2})$/.exec(v)?.[1]??0);
 if(n>=11||/^hsc\b/.test(v))return ['JSC','SSC'];
 if(n===9||n===10||/^ssc\b/.test(v))return ['JSC'];
 return [];
};
