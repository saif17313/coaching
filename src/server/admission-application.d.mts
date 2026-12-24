export const APPLY_GENDERS:readonly string[];
export const APPLY_RELATIONS:readonly string[];
export type Application={studentName:string;gender:string;className:string;schoolName:string;studentPhone:string;guardianName:string;relationship:string;guardianMobile:string;batchId:string;note:string};
export function bdMobile(v:unknown):string|null;
export function parseApplication(input:unknown,now?:number):Application|'BOT'|null;
