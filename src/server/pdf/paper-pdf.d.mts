export type PaperForPdf={title:string;batch?:string;subject?:string;institution?:string;header?:Record<string,unknown>&{settings?:Record<string,unknown>};
 sets:{id:string;label:string;code:string;token:string;items:{n:number;questionId:string;version:number;optionOrder:string[];correctIndex:number;marks:number|string;content:unknown}[]}[]};
export function renderPaperPdf(paper:PaperForPdf,opts:{kind?:'paper'|'key';origin:string;loadImage:(id:string)=>Promise<{bytes:Uint8Array;contentType:string}|null>}):Promise<Uint8Array>;
export function layoutDoc(doc:unknown,width:number,size:number,ctx:unknown,opts?:{indentFirst?:number}):unknown[];
