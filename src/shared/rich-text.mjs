/**
 * Rich text document v1 (stored as JSON, never as HTML). Mirrors public.coaching_rich_doc_schema().
 * {v:1,blocks:[{t:'p',c:[inline]} | {t:'ul'|'ol',items:[[inline]]}]}
 * inline: {t:'text',v,m?:['b'|'i'|'u'|'h'|'sup'|'sub']} | {t:'math',v:<restricted LaTeX>} | {t:'br'}
 */
import {mathError,mathToText,parseMath} from './math.mjs';

export const MARKS=['b','i','u','h','sup','sub'];
export const LIMITS={blocks:40,inlines:200,items:30,text:2000};
export const emptyDoc=()=>({v:1,blocks:[{t:'p',c:[]}]});

const inlinesOf=block=>block.t==='p'?[block.c]:block.items;

/** Structural validation identical to the database schema, plus math syntax. Returns a list of problems. */
export function docProblems(doc){
 const p=[];
 if(!doc||typeof doc!=='object'||Array.isArray(doc)||doc.v!==1||!Array.isArray(doc.blocks))return ['DOC_INVALID'];
 if(Object.keys(doc).some(k=>k!=='v'&&k!=='blocks'))p.push('DOC_INVALID');
 if(doc.blocks.length>LIMITS.blocks)p.push('DOC_TOO_LONG');
 for(const b of doc.blocks){
  if(!b||typeof b!=='object'||!['p','ul','ol'].includes(b.t)){p.push('DOC_INVALID');continue;}
  if(Object.keys(b).some(k=>!['t','c','items'].includes(k)))p.push('DOC_INVALID');
  if(b.t==='p'&&!Array.isArray(b.c)){p.push('DOC_INVALID');continue;}
  if(b.t!=='p'&&(!Array.isArray(b.items)||b.items.length>LIMITS.items||b.items.some(x=>!Array.isArray(x)))){p.push('DOC_INVALID');continue;}
  for(const list of inlinesOf(b)){
   if(list.length>LIMITS.inlines)p.push('DOC_TOO_LONG');
   for(const n of list){
    if(!n||typeof n!=='object'||!['text','math','br'].includes(n.t)||Object.keys(n).some(k=>!['t','v','m'].includes(k))){p.push('DOC_INVALID');continue;}
    if(n.t!=='br'&&(typeof n.v!=='string'||n.v.length>LIMITS.text))p.push('DOC_INVALID');
    if(n.m!==undefined&&(!Array.isArray(n.m)||n.m.length>6||n.m.some(m=>!MARKS.includes(m))))p.push('DOC_INVALID');
    if(n.t==='math'){const e=mathError(n.v);if(e)p.push(e);}
   }
  }
 }
 return [...new Set(p)];
}

export function docPlain(doc){
 if(!doc?.blocks)return '';
 return doc.blocks.map(b=>inlinesOf(b).map(list=>list.map(n=>n.t==='text'?n.v:n.t==='math'?safeMathText(n.v):'\n').join('')).join('\n')).join('\n').trim();
}
const safeMathText=v=>{try{return mathToText(parseMath(v));}catch{return v;}};
export const isDocEmpty=doc=>docPlain(doc).trim()===''&&!(doc?.blocks??[]).some(b=>inlinesOf(b).some(l=>l.some(n=>n.t==='math'&&n.v.trim())));

/** Merges adjacent text runs with identical marks and drops empty runs. */
export function normalizeInlines(list){
 const out=[];
 for(const n of list){
  if(n.t==='text'){if(!n.v)continue;const m=[...new Set(n.m??[])].filter(x=>MARKS.includes(x)).sort();const prev=out[out.length-1];
   if(prev?.t==='text'&&JSON.stringify(prev.m??[])===JSON.stringify(m)){prev.v+=n.v;continue;}out.push(m.length?{t:'text',v:n.v,m}:{t:'text',v:n.v});}
  else if(n.t==='math'){if(n.v.trim())out.push({t:'math',v:n.v.trim()});}
  else out.push({t:'br'});
 }
 while(out[out.length-1]?.t==='br')out.pop();
 return out;
}
export function normalizeDoc(doc){
 const blocks=(doc?.blocks??[]).map(b=>b.t==='p'?{t:'p',c:normalizeInlines(b.c)}:{t:b.t,items:b.items.map(normalizeInlines).filter(x=>x.length)}).filter(b=>b.t==='p'?true:b.items.length);
 const trimmed=blocks.filter((b,i)=>!(b.t==='p'&&b.c.length===0&&(i===0||i===blocks.length-1)&&blocks.length>1));
 return {v:1,blocks:trimmed.length?trimmed:[{t:'p',c:[]}]};
}

/**
 * Plain text (e.g. from OCR or paste) to a document. Text between $…$ becomes math only when it parses;
 * otherwise the dollar signs stay as literal text, so nothing is silently changed.
 */
export function docFromText(text){
 const paragraphs=String(text??'').replace(/\r\n?/g,'\n').split(/\n{2,}/);
 const blocks=paragraphs.map(par=>{const c=[];const lines=par.split('\n');
  lines.forEach((line,li)=>{
   const parts=line.split(/(\$[^$\n]{1,300}\$)/);
   for(const part of parts){if(!part)continue;
    if(/^\$[^$]+\$$/.test(part)&&!mathError(part.slice(1,-1)))c.push({t:'math',v:part.slice(1,-1).trim()});else c.push({t:'text',v:part.slice(0,LIMITS.text)});}
   if(li<lines.length-1)c.push({t:'br'});
  });
  return {t:'p',c:normalizeInlines(c)};
 }).slice(0,LIMITS.blocks);
 return normalizeDoc({v:1,blocks});
}

/** Question content helpers shared by editor, import review and validation. */
export const OPTION_IDS=['a','b','c','d'];
export const OPTION_LABELS={bn:['ক','খ','গ','ঘ'],en:['A','B','C','D']};
export function emptyQuestion(){return {stem:emptyDoc(),options:OPTION_IDS.map(id=>({id,body:emptyDoc()})),answer:''};}

/** Same rules as public.coaching_question_issues(): an empty list means ready (with a confirmed answer). */
export function questionIssues(content){
 const issues=[];
 if(isDocEmpty(content.stem)&&!(content.stemMedia?.length))issues.push('STEM_EMPTY');
 const ids=(content.options??[]).map(o=>o.id).sort().join();
 if(ids!=='a,b,c,d')issues.push('OPTION_IDS');
 const bodies=(content.options??[]).map(o=>normText(docPlain(o.body))+(o.media?.id??''));
 if(bodies.some(b=>!b))issues.push('OPTION_EMPTY');
 const nonEmpty=bodies.filter(Boolean);if(new Set(nonEmpty).size<nonEmpty.length)issues.push('OPTION_DUPLICATE');
 if(!content.answer)issues.push('ANSWER_UNSET');
 for(const d of [content.stem,content.stimulus,content.explanation,...(content.options??[]).map(o=>o.body)])if(d)for(const e of docProblems(d))if(!issues.includes(e))issues.push(e);
 return issues;
}
export const normText=s=>String(s??'').replace(/[০-৯]/g,d=>String('০১২৩৪৫৬৭৮৯'.indexOf(d))).toLowerCase().replace(/[\s\p{P}।]+/gu,'');
export const ISSUE_TEXT={STEM_EMPTY:'The question text is empty.',OPTION_IDS:'Exactly four options (A–D) are required.',OPTION_EMPTY:'One or more options are empty.',
 OPTION_DUPLICATE:'Two options are the same.',ANSWER_UNSET:'Choose and confirm the correct answer.',DOC_INVALID:'Formatting could not be saved.',DOC_TOO_LONG:'The text is too long.',
 MATH_TOO_LONG:'A formula is too long.',MATH_TOO_COMPLEX:'A formula is too complex.',MATH_TOO_DEEP:'A formula is nested too deeply.',MATH_UNCLOSED:'A formula has an unclosed bracket.',
 MATH_MISSING_ARGUMENT:'A formula is missing a part (e.g. a fraction needs top and bottom).',MATH_UNEXPECTED:'A formula has an unexpected symbol.',MATH_INVALID:'A formula could not be read.'};
export const issueText=code=>ISSUE_TEXT[code]??(code.startsWith('MATH_UNKNOWN_COMMAND')?`Unknown formula command \\${code.split(':')[1]??''}.`:code);
