export function qrMatrix(text:string,level?:'L'|'M'|'Q'|'H'):boolean[][];
export function qrSvgPath(text:string,level?:'L'|'M'|'Q'|'H'):{path:string;size:number};
export function qrSvg(text:string,options?:{level?:'L'|'M'|'Q'|'H';label?:string}):string;
