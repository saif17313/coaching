import type {MathNode} from './math.mjs';
export function esc(s:unknown):string;
export function mathNodeHtml(node:MathNode):string;
export function mathHtml(src:string):string;
export function inlineHtml(list:unknown[],opts?:{editable?:boolean}):string;
export function docHtml(doc:unknown,opts?:{editable?:boolean}):string;
