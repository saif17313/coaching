export const ADMIN_ONLY_PAGES:readonly string[];
export function adminOnlyTeacherRequest(method:string,pathname:string):boolean;
export function readTeacherAccess(token:string,options:{root:URL;key:string;fetchImpl?:typeof fetch}):Promise<'admin'|'staff'|null>;
