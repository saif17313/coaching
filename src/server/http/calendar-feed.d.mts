export function validFeed(data:unknown,from:string,to:string):boolean;
export function createCalendarFeedRoute(ports:{scope:'public'|'student'|'teacher';verify?:(token:string)=>Promise<{role:string}>;call:(token:string,args:Record<string,unknown>)=>Promise<unknown>}):(request:Request)=>Promise<Response>;
