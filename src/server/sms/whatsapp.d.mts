export const WA_GAP_MS:number;
export function walandConfig(env:Record<string,string|undefined>):{ready:boolean;key:string;session:string};
export function whatsappConfig(env:Record<string,string|undefined>):{provider:'whatsapp'|'waland';ready:boolean;template:string;lang:string};
export function whatsappParam(text:string):string;
export function sendWhatsApp(to:string,text:string,o?:{env?:Record<string,string|undefined>;fetchImpl?:typeof fetch}):Promise<{status:'sent'|'failed'|'skipped';ref:string;error:string;provider:string}>;
