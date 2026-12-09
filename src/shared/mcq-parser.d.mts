export type ParsedQuestion={number:number;stem:string;options:(string|null)[];stimulus:string;lines:number[];answerCandidate:'a'|'b'|'c'|'d'|null;answerCandidateSource:string|null;warnings:string[];extra:string[]};
export type ParseResult={questions:ParsedQuestion[];unassigned:{text:string;reason:string;line:number}[];answerKey:Record<string,{option:string;line:number}>};
export function toAsciiDigits(s:string):string;
export function labelIndex(label:string):number;
export function parseMcqLines(lines:{text:string;conf?:number}[],opts?:{lowConfidence?:number}):ParseResult;
export function parseMcqText(text:string,opts?:{lowConfidence?:number}):ParseResult;
export const PARSE_WARNING_TEXT:Record<string,string>;
