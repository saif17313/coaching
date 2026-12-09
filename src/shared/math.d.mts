export type MathNode={t:'row';c:MathNode[]}|{t:'id';v:string;up?:boolean}|{t:'num';v:string}|{t:'op';v:string;k:'bin'|'rel'|'punct'|'ord'|'large'|'fn'}
 |{t:'text';v:string}|{t:'frac';n:MathNode;d:MathNode}|{t:'sqrt';b:MathNode;i?:MathNode}|{t:'scripts';b:MathNode;sup?:MathNode;sub?:MathNode}
 |{t:'delim';open:string;close:string;b:MathNode}|{t:'accent';k:'bar'|'vec'|'hat'|'dot';b:MathNode}|{t:'space';w:number};
export const MATH_LIMITS:{maxLength:number;maxDepth:number;maxNodes:number};
export class MathError extends Error{code:string;at:number;constructor(code:string,at:number);}
export function parseMath(src:string):MathNode;
export function mathError(src:string):string|null;
export function mathToText(node:MathNode):string;
export const MATH_SNIPPETS:{label:string;title:string;insert:string}[];
export const SYMBOL_PICKER:string[];
