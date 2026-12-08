/**
 * Renders the shared math AST and rich-text documents to HTML strings for screen preview and the editor.
 * Every text node is escaped; markup comes only from this generator (no user HTML is ever passed through).
 */
import {parseMath} from './math.mjs';

export const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

export function mathNodeHtml(node){
 switch(node.t){
  case 'row':return node.c.map((c,i)=>{const h=mathNodeHtml(c);
   if(c.t==='op'&&c.k==='bin'){const unary=i===0||(node.c[i-1]?.t==='op'&&node.c[i-1].k!=='ord');return unary?h:`<span class="mx-bin">${h}</span>`;}
   if(c.t==='op'&&c.k==='rel')return `<span class="mx-rel">${h}</span>`;return h;}).join('');
  case 'id':return !node.up&&/^[A-Za-zα-ω]$/.test(node.v)?`<i class="mx-id">${esc(node.v)}</i>`:`<span class="mx-sym">${esc(node.v)}</span>`;
  case 'num':return `<span class="mx-num">${esc(node.v)}</span>`;
  case 'op':return node.k==='large'?`<span class="mx-large">${esc(node.v)}</span>`:node.k==='fn'?`<span class="mx-fn">${esc(node.v)}</span>`:`<span class="mx-op">${esc(node.v)}</span>`;
  case 'text':return `<span class="mx-text">${esc(node.v)}</span>`;
  case 'space':return `<span class="mx-space" style="margin-left:${Math.max(-0.2,Math.min(2,node.w))}em"></span>`;
  case 'frac':return `<span class="mx-frac"><span class="mx-n">${mathNodeHtml(node.n)}</span><span class="mx-d">${mathNodeHtml(node.d)}</span></span>`;
  case 'sqrt':return `<span class="mx-sqrt">${node.i?`<sup class="mx-root-i">${mathNodeHtml(node.i)}</sup>`:''}<span class="mx-radical">√</span><span class="mx-radicand">${mathNodeHtml(node.b)}</span></span>`;
  case 'scripts':{const deg=node.sup&&node.sup.t==='row'&&node.sup.c.length===1&&node.sup.c[0].t==='op'&&node.sup.c[0].v==='∘';
   return `${mathNodeHtml(node.b)}${node.sub?`<sub>${mathNodeHtml(node.sub)}</sub>`:''}${node.sup?`<sup>${deg?'°':mathNodeHtml(node.sup)}</sup>`:''}`;}
  case 'delim':return `<span class="mx-delim"><span class="mx-open">${esc(node.open)}</span>${mathNodeHtml(node.b)}<span class="mx-close">${esc(node.close)}</span></span>`;
  case 'accent':return `<span class="mx-accent mx-${node.k}">${mathNodeHtml(node.b)}</span>`;
  default:return '';
 }
}
export function mathHtml(src){
 try{return `<span class="mx" role="math" aria-label="${esc(src)}">${mathNodeHtml(parseMath(src))}</span>`;}
 catch{return `<span class="mx mx-error" title="Formula needs fixing">${esc(src)}</span>`;}
}
const MARK_TAG={b:'strong',i:'em',u:'u',h:'mark',sup:'sup',sub:'sub'};
export function inlineHtml(list,{editable=false}={}){
 return list.map(n=>{
  if(n.t==='br')return '<br>';
  if(n.t==='math')return editable?`<span class="rt-math" contenteditable="false" data-math="${esc(n.v)}" tabindex="0" role="button" aria-label="Formula ${esc(n.v)} (press Enter to edit)">${mathHtml(n.v)}</span>`:mathHtml(n.v);
  let h=esc(n.v);for(const m of n.m??[])h=`<${MARK_TAG[m]}>${h}</${MARK_TAG[m]}>`;return h;
 }).join('');
}
export function docHtml(doc,opts){
 if(!doc?.blocks)return '';
 return doc.blocks.map(b=>b.t==='p'?`<p>${inlineHtml(b.c,opts)||(opts?.editable?'<br>':'')}</p>`:`<${b.t}>${b.items.map(it=>`<li>${inlineHtml(it,opts)}</li>`).join('')}</${b.t}>`).join('');
}
