export function studentTemporaryPassword(secret:string|undefined,studentId:string,operation:string):string;
export function resolveTemporaryPassword(number:string,options:{root:URL|string;adminKey?:string;fetchImpl?:typeof fetch;typed?:string}):Promise<string>;
