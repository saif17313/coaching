/**
 * Restricted math notation shared by the question editor, screen renderer and PDF renderer.
 * Source is a small LaTeX subset (what the visual toolbar inserts); it is parsed into an AST and never
 * evaluated or passed to any external renderer. Unknown commands are errors, so nothing unexpected prints.
 *
 * Node shapes:
 *  {t:'row',c:Node[]}  {t:'id',v} (italic letter)  {t:'num',v}  {t:'op',v,k:'bin'|'rel'|'punct'|'ord'|'large'}
 *  {t:'text',v}  {t:'frac',n,d}  {t:'sqrt',b,i?}  {t:'scripts',b,sup?,sub?}  {t:'delim',open,close,b}
 *  {t:'accent',k:'bar'|'vec'|'hat'|'dot',b}  {t:'space',w}  (w in em)
 */
export const MATH_LIMITS={maxLength:600,maxDepth:8,maxNodes:500};

const SYMBOLS={
 alpha:'α',beta:'β',gamma:'γ',delta:'δ',epsilon:'ε',varepsilon:'ε',zeta:'ζ',eta:'η',theta:'θ',vartheta:'ϑ',iota:'ι',kappa:'κ',lambda:'λ',mu:'μ',nu:'ν',xi:'ξ',
 pi:'π',varpi:'ϖ',rho:'ρ',sigma:'σ',tau:'τ',upsilon:'υ',phi:'φ',varphi:'φ',chi:'χ',psi:'ψ',omega:'ω',
 Gamma:'Γ',Delta:'Δ',Theta:'Θ',Lambda:'Λ',Xi:'Ξ',Pi:'Π',Sigma:'Σ',Phi:'Φ',Psi:'Ψ',Omega:'Ω',
 infty:'∞',partial:'∂',nabla:'∇',degree:'°',angle:'∠',triangle:'△',emptyset:'∅',forall:'∀',exists:'∃',ldots:'…',cdots:'⋯',prime:'′',
 hbar:'ℏ',ell:'ℓ',therefore:'∴',because:'∵',
};
const OPS={
 times:['×','bin'],div:['÷','bin'],pm:['±','bin'],mp:['∓','bin'],cdot:['·','bin'],ast:['∗','bin'],circ:['∘','bin'],cup:['∪','bin'],cap:['∩','bin'],
 le:['≤','rel'],leq:['≤','rel'],ge:['≥','rel'],geq:['≥','rel'],ne:['≠','rel'],neq:['≠','rel'],approx:['≈','rel'],equiv:['≡','rel'],sim:['∼','rel'],simeq:['≃','rel'],
 propto:['∝','rel'],to:['→','rel'],rightarrow:['→','rel'],leftarrow:['←','rel'],Rightarrow:['⇒','rel'],Leftarrow:['⇐','rel'],leftrightarrow:['↔','rel'],
 Leftrightarrow:['⇔','rel'],rightleftharpoons:['⇌','rel'],uparrow:['↑','rel'],downarrow:['↓','rel'],in:['∈','rel'],notin:['∉','rel'],subset:['⊂','rel'],
 subseteq:['⊆','rel'],supset:['⊃','rel'],perp:['⊥','rel'],parallel:['∥','rel'],mid:['∣','rel'],
 sum:['∑','large'],prod:['∏','large'],int:['∫','large'],oint:['∮','large'],
 sin:['sin','fn'],cos:['cos','fn'],tan:['tan','fn'],cot:['cot','fn'],sec:['sec','fn'],csc:['cosec','fn'],cosec:['cosec','fn'],log:['log','fn'],ln:['ln','fn'],
 exp:['exp','fn'],lim:['lim','fn'],max:['max','fn'],min:['min','fn'],
};
const SPACES={',':0.17,':':0.22,';':0.28,quad:1,qquad:2,' ':0.25,'!':-0.17};
const ACCENTS={bar:'bar',overline:'bar',vec:'vec',hat:'hat',dot:'dot'};
const DELIMS={'(':'(',')':')','[':'[',']':']','|':'|','.':'','\\{':'{','\\}':'}','\\langle':'⟨','\\rangle':'⟩','\\|':'‖'};
const BIN='+-−*/',REL='=<>',PUNCT=',;:!?';

export class MathError extends Error{constructor(code,at){super(code);this.code=code;this.at=at;}}

export function parseMath(src){
 if(typeof src!=='string')throw new MathError('MATH_INVALID',0);
 if(src.length>MATH_LIMITS.maxLength)throw new MathError('MATH_TOO_LONG',0);
 if(/[\x00-\x08\x0b-\x1f\x7f]/.test(src))throw new MathError('MATH_INVALID',0);
 let i=0,nodes=0;
 const count=()=>{if(++nodes>MATH_LIMITS.maxNodes)throw new MathError('MATH_TOO_COMPLEX',i);};
 const peek=()=>src[i];
 const ws=()=>{while(i<src.length&&/\s/.test(src[i]))i++;};
 function command(){ // after backslash
  const start=i;
  if(/[a-zA-Z]/.test(src[i]??'')){while(/[a-zA-Z]/.test(src[i]??''))i++;}else i++;
  return src.slice(start,i);
 }
 function group(depth){ // {...} or single atom
  ws();
  if(peek()==='{'){i++;const r=row(depth+1,'}');if(peek()!=='}')throw new MathError('MATH_UNCLOSED',i);i++;return r;}
  const a=atom(depth+1);if(!a)throw new MathError('MATH_MISSING_ARGUMENT',i);return a;
 }
 function textArg(){ws();if(peek()!=='{')throw new MathError('MATH_MISSING_ARGUMENT',i);i++;const s=i;let lvl=1;
  while(i<src.length&&lvl>0){if(src[i]==='{')lvl++;else if(src[i]==='}')lvl--;if(lvl>0)i++;}
  if(src[i]!=='}')throw new MathError('MATH_UNCLOSED',i);const v=src.slice(s,i);i++;return v;}
 function delimToken(){ws();if(src[i]==='\\'){i++;const c=command();const k='\\'+c;if(!(k in DELIMS))throw new MathError('MATH_UNKNOWN_DELIMITER',i);return DELIMS[k];}
  const ch=src[i++];if(!(ch in DELIMS))throw new MathError('MATH_UNKNOWN_DELIMITER',i);return DELIMS[ch];}
 function atom(depth){
  if(depth>MATH_LIMITS.maxDepth)throw new MathError('MATH_TOO_DEEP',i);
  ws();const ch=peek();if(ch===undefined)return null;
  if(ch==='}'||ch==='^'||ch==='_'||ch==='&')return null;
  count();
  if(ch==='{'){i++;const r=row(depth+1,'}');if(peek()!=='}')throw new MathError('MATH_UNCLOSED',i);i++;return r;}
  if(ch==='\\'){
   i++;const name=command();
   if(name==='frac'||name==='dfrac'||name==='tfrac'){const n=group(depth),d=group(depth);return {t:'frac',n,d};}
   if(name==='sqrt'){ws();let idx;if(peek()==='['){i++;idx=row(depth+1,']');if(peek()!==']')throw new MathError('MATH_UNCLOSED',i);i++;}return {t:'sqrt',b:group(depth),...(idx?{i:idx}:{})};}
   if(name==='text'||name==='mathrm'||name==='textrm')return {t:'text',v:textArg()};
   if(name in ACCENTS)return {t:'accent',k:ACCENTS[name],b:group(depth)};
   if(name==='left'){const open=delimToken();const b=row(depth+1,'\\right');if(!src.startsWith('\\right',i))throw new MathError('MATH_UNCLOSED',i);i+=6;const close=delimToken();return {t:'delim',open,close,b};}
   if(name==='right')throw new MathError('MATH_UNEXPECTED',i);
   if(name in SYMBOLS)return {t:'id',v:SYMBOLS[name],up:/^[A-Z]/.test(name)||!/^[a-z]+$/.test(name)||['infty','partial','nabla','degree','angle','triangle','emptyset','forall','exists','ldots','cdots','prime','therefore','because'].includes(name)};
   if(name in OPS){const [v,k]=OPS[name];return {t:'op',v,k};}
   if(name in SPACES)return {t:'space',w:SPACES[name]};
   if(name==='%'||name==='$'||name==='#'||name==='&'||name==='_')return {t:'op',v:name,k:'ord'};
   if(name==='{'||name==='}')return {t:'op',v:name,k:'ord'};
   throw new MathError('MATH_UNKNOWN_COMMAND:'+name,i);
  }
  i++;
  if(/[0-9.]/.test(ch)){let v=ch;while(/[0-9.]/.test(src[i]??''))v+=src[i++];return {t:'num',v};}
  if(/[০-৯]/.test(ch)){let v=ch;while(/[০-৯.]/.test(src[i]??''))v+=src[i++];return {t:'num',v};}
  if(/[a-zA-Z]/.test(ch))return {t:'id',v:ch};
  if(ch==='-')return {t:'op',v:'−',k:'bin'};
  if(BIN.includes(ch))return {t:'op',v:ch==='*'?'∗':ch,k:'bin'};
  if(REL.includes(ch))return {t:'op',v:ch,k:'rel'};
  if(PUNCT.includes(ch))return {t:'op',v:ch,k:'punct'};
  if('()[]|'.includes(ch))return {t:'op',v:ch,k:'ord'};
  if(ch==="'")return {t:'op',v:'′',k:'ord'};
  if(ch==='~')return {t:'space',w:0.25};
  return {t:'id',v:ch,up:true}; // other Unicode (Bangla letters, symbols typed directly)
 }
 function row(depth,end){
  const c=[];
  for(;;){
   ws();if(i>=src.length)break;
   if(end==='}'&&peek()==='}')break;if(end===']'&&peek()===']')break;if(end==='\\right'&&src.startsWith('\\right',i))break;
   let base=atom(depth);
   if(!base){if(peek()==='^'||peek()==='_')base={t:'row',c:[]};else throw new MathError('MATH_UNEXPECTED',i);}
   let sup,sub;
   for(;;){ws();if(peek()==='^'&&!sup){i++;sup=group(depth);}else if(peek()==='_'&&!sub){i++;sub=group(depth);}else break;}
   c.push(sup||sub?{t:'scripts',b:base,...(sup?{sup}:{}),...(sub?{sub}:{})}:base);
  }
  return {t:'row',c};
 }
 const r=row(0,null);
 if(i<src.length)throw new MathError('MATH_UNEXPECTED',i);
 return r;
}

/** Returns null when valid, otherwise an error code (for editor warnings and server validation). */
export function mathError(src){try{parseMath(src);return null;}catch(e){return e instanceof MathError?e.code:'MATH_INVALID';}}

/** Readable plain-text form (for search, alt text and duplicate checks). */
export function mathToText(node){
 switch(node.t){
  case 'row':return node.c.map(mathToText).join('');
  case 'id':case 'num':case 'op':case 'text':return node.v;
  case 'frac':return `(${mathToText(node.n)})/(${mathToText(node.d)})`;
  case 'sqrt':return node.i?`root${mathToText(node.i)}(${mathToText(node.b)})`:`√(${mathToText(node.b)})`;
  case 'scripts':return mathToText(node.b)+(node.sub?`_${mathToText(node.sub)}`:'')+(node.sup?`^${mathToText(node.sup)}`:'');
  case 'delim':return node.open+mathToText(node.b)+node.close;
  case 'accent':return mathToText(node.b);
  case 'space':return ' ';
  default:return '';
 }
}

/** Toolbar snippets: what the visual math buttons insert (teachers never need to type LaTeX). */
export const MATH_SNIPPETS=[
 {label:'a/b',title:'Fraction',insert:'\\frac{a}{b}'},{label:'x²',title:'Power',insert:'x^{2}'},{label:'x₁',title:'Subscript',insert:'x_{1}'},
 {label:'√',title:'Square root',insert:'\\sqrt{x}'},{label:'∛',title:'n-th root',insert:'\\sqrt[3]{x}'},{label:'( )',title:'Brackets',insert:'\\left( x \\right)'},
 {label:'x̄',title:'Bar',insert:'\\bar{x}'},{label:'v⃗',title:'Vector',insert:'\\vec{v}'},{label:'°',title:'Degree',insert:'\\degree'},
 {label:'Σ',title:'Sum',insert:'\\sum_{i=1}^{n}'},{label:'∫',title:'Integral',insert:'\\int_{a}^{b}'},{label:'lim',title:'Limit',insert:'\\lim_{x\\to 0}'},
 {label:'sin',title:'sin',insert:'\\sin'},{label:'log',title:'log',insert:'\\log'},{label:'×10ⁿ',title:'Scientific notation',insert:'\\times 10^{n}'},
];
export const SYMBOL_PICKER=['π','√','∑','∫','≤','≥','≠','≈','±','°','×','÷','α','β','γ','θ','λ','μ','Δ','Ω','∞','→','⇌','∠','⊥','∥','∴','∵','∈','∪','∩','′'];
