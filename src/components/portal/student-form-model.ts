export type Exam={exam:'JSC'|'SSC'|'HSC';institution:string;board:string;passingYear:number|null;gpa:string|null};
export type FormFields={fullName:string;guardianName:string;guardianOccupation:string;relationship:string;presentAddress:string;guardianMobile:string;phone:string;schoolName:string;className:string;schoolRoll:string;shift:string;section:string;email:string};
export type FormData={studentId:string;studentNumber:string;revision:number;form:FormFields&{photoMediaId:string|null;guardianMobilesExtra?:string[]};exams:Exam[];guardianLocked:boolean;staffOnly?:boolean;login:{hasLogin:boolean;idLogin:boolean};
 office:{regNo:string;batches:{name:string;status:string;scheduleDays:number[]|null;classStartMinute:number|null;classEndMinute:number|null;monthlyFeeMinor:string|null}[]};completion:{filled:number;total:number}};
/** Stored values stay as before (Eight…HSC); labels follow the owner's wording. */
export const CLASS_LABEL:Record<string,string>={Eight:'Class 8',Nine:'Class 9',Ten:'Class 10',HSC:'HSC'};
/** Owner rule: Class 8 → no previous result; Class 9/10 → JSC; HSC → JSC and SSC. */
export const examsForClass=(c:string):Exam['exam'][]=>c==='HSC'?['JSC','SSC']:c==='Nine'||c==='Ten'?['JSC']:[];
