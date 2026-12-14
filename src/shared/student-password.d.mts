export function nameKey(fullName:string):string;
export function firstLoginPassword(fullName:string,studentNumber:string):string;
export function matchesFirstLogin(typed:unknown,fullName:string,studentNumber:string):boolean;
export const STUDENT_PASSWORD_MIN:8;
export function studentNewPasswordProblem(password:unknown,o?:{fullName?:string;studentNumber?:string}):null|'INVALID_INPUT'|'PASSWORD_TOO_LONG'|'PASSWORD_TOO_SHORT'|'SAME_AS_OLD_PASSWORD';
