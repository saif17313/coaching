export function bdMobile(raw:unknown):string;
export function smsParts(text:string):number;
export function smsConfig(env:Record<string,string|undefined>):{provider:string;ready:boolean};
export function sendSms(to:string,text:string,o?:{env?:Record<string,string|undefined>;fetchImpl?:typeof fetch}):Promise<{status:'sent'|'failed'|'skipped';ref:string;error:string;provider:string}>;
export function emailConfig(env:Record<string,string|undefined>):{ready:boolean};
export function sendEmail(to:string,subject:string,text:string,o?:{env?:Record<string,string|undefined>;fetchImpl?:typeof fetch}):Promise<{status:'sent'|'failed'|'skipped';error:string}>;
export const smsText:{login:(a:{number:string;password?:string;origin:string})=>string;guardian:(a:{name:string;origin:string;token:string})=>string;alert:(a:{name:string;title:string})=>string};
export function redact(body:string,secret?:string):string;
