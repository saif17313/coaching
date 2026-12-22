export const STAFF_PASSWORD_MIN:12;
export function ownPasswordProblem(role:'teacher'|'student',password:unknown,studentNumbers?:Iterable<string>,fullName?:string):string|null;
export function updateOwnPassword(o:{root:URL;key:string;token:string;userId:string;password:string;fetchImpl?:typeof fetch}):Promise<null|{status:number;code:string}>;
