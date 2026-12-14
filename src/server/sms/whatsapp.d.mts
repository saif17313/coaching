export function whatsappConfig(env:Record<string,string|undefined>):{provider:'whatsapp';ready:boolean;template:string;lang:string};
export function whatsappParam(text:string):string;
export function sendWhatsApp(to:string,text:string,o?:{env?:Record<string,string|undefined>;fetchImpl?:typeof fetch}):Promise<{status:'sent'|'failed'|'skipped';ref:string;error:string;provider:string}>;
