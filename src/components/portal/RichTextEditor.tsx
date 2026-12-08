'use client';
import {useCallback,useEffect,useId,useRef,useState,type KeyboardEvent} from 'react';
import {MATH_SNIPPETS,SYMBOL_PICKER,mathError} from '@/shared/math.mjs';
import {docHtml,mathHtml,esc} from '@/shared/math-html.mjs';
import {emptyDoc,normalizeDoc,issueText} from '@/shared/rich-text.mjs';
import './question-bank.css';

type Mark='b'|'i'|'u'|'h'|'sup'|'sub';
type Inline={t:'text';v:string;m?:Mark[]}|{t:'math';v:string}|{t:'br'};
export type RichDoc={v:1;blocks:({t:'p';c:Inline[]}|{t:'ul'|'ol';items:Inline[][]})[]};

/** Read-only rendering (escaped HTML from the shared generator). */
export function RichView({doc,className}:{doc:RichDoc|null|undefined;className?:string}){
 return <div className={'rt-view '+(className??'')} dangerouslySetInnerHTML={{__html:docHtml(doc??emptyDoc())}}/>;
}
export function MathView({src}:{src:string}){return <span dangerouslySetInnerHTML={{__html:mathHtml(src)}}/>;}

function serialize(root:HTMLElement):RichDoc{
 const blocks:RichDoc['blocks']=[];let loose:Inline[]|null=null;
 const walk=(node:Node,marks:Set<Mark>,out:Inline[])=>{
  if(node.nodeType===Node.TEXT_NODE){const v=(node.nodeValue??'').replace(/ /g,' ').replace(/​/g,'').replace(/ {2,}/g,' ');if(v)out.push({t:'text',v,m:[...marks]});return;}
  if(!(node instanceof HTMLElement))return;
  if(node.classList.contains('rt-math')){out.push({t:'math',v:node.dataset.math??''});return;}
  const tag=node.tagName;if(tag==='BR'){out.push({t:'br'});return;}
  if((tag==='DIV'||tag==='P')&&out.length)out.push({t:'br'});
  const m=new Set(marks),st=node.style;
  if(tag==='B'||tag==='STRONG'||st.fontWeight==='bold'||Number(st.fontWeight)>=600)m.add('b');
  if(tag==='I'||tag==='EM'||st.fontStyle==='italic')m.add('i');
  if(tag==='U'||st.textDecorationLine?.includes('underline')||st.textDecoration?.includes('underline'))m.add('u');
  if(tag==='MARK'||(st.backgroundColor&&!/transparent|rgba\(0, 0, 0, 0\)|^$/.test(st.backgroundColor)))m.add('h');
  if(tag==='SUP'||st.verticalAlign==='super')m.add('sup');if(tag==='SUB'||st.verticalAlign==='sub')m.add('sub');
  node.childNodes.forEach(c=>walk(c,m,out));
 };
 root.childNodes.forEach(child=>{
  if(child instanceof HTMLElement&&(child.tagName==='P'||child.tagName==='DIV')){if(loose){blocks.push({t:'p',c:loose});loose=null;}const c:Inline[]=[];child.childNodes.forEach(n=>walk(n,new Set(),c));blocks.push({t:'p',c});}
  else if(child instanceof HTMLElement&&(child.tagName==='UL'||child.tagName==='OL')){if(loose){blocks.push({t:'p',c:loose});loose=null;}
   blocks.push({t:child.tagName==='UL'?'ul':'ol',items:[...child.querySelectorAll(':scope > li')].map(li=>{const c:Inline[]=[];li.childNodes.forEach(n=>walk(n,new Set(),c));return c;})});}
  else{loose=loose??[];walk(child,new Set(),loose);}
 });
 if(loose)blocks.push({t:'p',c:loose});
 return normalizeDoc({v:1,blocks}) as RichDoc;
}

export function MathDialog({initial,onDone,onCancel}:{initial:string;onDone:(src:string)=>void;onCancel:()=>void}){
 const [src,setSrc]=useState(initial),ref=useRef<HTMLTextAreaElement>(null),err=src.trim()?mathError(src):'MATH_MISSING_ARGUMENT';
 useEffect(()=>{ref.current?.focus();},[]);
 const insert=(text:string)=>{const el=ref.current;if(!el){setSrc(s=>s+text);return;}const a=el.selectionStart,b=el.selectionEnd;const next=src.slice(0,a)+text+src.slice(b);setSrc(next);
  requestAnimationFrame(()=>{el.focus();const ph=text.search(/[ab]\}|x\}|\{n\}|\{v\}/);const pos=ph>=0?a+ph:a+text.length;el.setSelectionRange(pos,pos+(ph>=0?1:0));});};
 return <div className="v4-sheet-backdrop" onClick={onCancel}><div className="v4-sheet qb-math-sheet" role="dialog" aria-modal="true" aria-labelledby="math-title" onClick={e=>e.stopPropagation()} onKeyDown={e=>{if(e.key==='Escape')onCancel();}}>
  <h4 id="math-title">Insert formula · সূত্র</h4>
  <div className="qb-math-buttons" role="toolbar" aria-label="Formula templates">{MATH_SNIPPETS.map(s=><button key={s.title} type="button" title={s.title} aria-label={s.title} onClick={()=>insert(s.insert)}>{s.label}</button>)}</div>
  <div className="qb-math-buttons qb-symbols" role="toolbar" aria-label="Symbols">{SYMBOL_PICKER.map(s=><button key={s} type="button" aria-label={`Insert ${s}`} onClick={()=>insert(s)}>{s}</button>)}</div>
  <label className="qb-math-src">Formula (tap a button above, then replace a, b, x with your values)<textarea ref={ref} rows={2} value={src} spellCheck={false} onChange={e=>setSrc(e.target.value)}
   onKeyDown={e=>{if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)&&!err){e.preventDefault();onDone(src.trim());}}}/></label>
  <div className="qb-math-preview" aria-live="polite">{src.trim()?<span dangerouslySetInnerHTML={{__html:mathHtml(src)}}/>:<em>Preview appears here</em>}</div>
  {err&&src.trim()&&<p className="qb-warn" role="alert">{issueText(err)}</p>}
  <div className="teacher-ops-modal-actions"><button type="button" className="portal-secondary" onClick={onCancel}>Cancel</button><button type="button" className="portal-primary" disabled={!!err} onClick={()=>onDone(src.trim())}>Insert</button></div>
 </div></div>;
}

const TOOLS:{cmd:string;label:string;title:string;mark?:Mark}[]=[
 {cmd:'bold',label:'B',title:'Bold (Ctrl+B)',mark:'b'},{cmd:'italic',label:'I',title:'Italic (Ctrl+I)',mark:'i'},{cmd:'underline',label:'U',title:'Underline (Ctrl+U)',mark:'u'},
 {cmd:'hiliteColor',label:'▇',title:'Highlight',mark:'h'},{cmd:'superscript',label:'x²',title:'Superscript',mark:'sup'},{cmd:'subscript',label:'x₂',title:'Subscript',mark:'sub'},
 {cmd:'insertUnorderedList',label:'•',title:'Bulleted list'},{cmd:'insertOrderedList',label:'1.',title:'Numbered list'},
];

/** Compact rich-text field with formula support. Uncontrolled: pass key to reset from outside. */
export function RichTextEditor({value,onChange,label,placeholder,minRows=2,compact=false,autoFocus=false}:{value:RichDoc|null|undefined;onChange:(doc:RichDoc)=>void;label:string;placeholder?:string;minRows?:number;compact?:boolean;autoFocus?:boolean}){
 const ref=useRef<HTMLDivElement>(null),saved=useRef<Range|null>(null),id=useId();
 const [math,setMath]=useState<{src:string}|null>(null),mathEl=useRef<HTMLElement|null>(null),[symbols,setSymbols]=useState(false),[active,setActive]=useState<Record<string,boolean>>({});
 const emit=useCallback(()=>{if(ref.current)onChange(serialize(ref.current));},[onChange]);
 useEffect(()=>{if(ref.current){ref.current.innerHTML=docHtml(value??emptyDoc(),{editable:true});if(autoFocus)ref.current.focus();}// eslint-disable-next-line react-hooks/exhaustive-deps
 },[]);
 const keep=()=>{const sel=window.getSelection();if(sel&&sel.rangeCount&&ref.current?.contains(sel.anchorNode))saved.current=sel.getRangeAt(0).cloneRange();};
 const restore=()=>{ref.current?.focus();const sel=window.getSelection();if(saved.current&&sel){sel.removeAllRanges();sel.addRange(saved.current);}};
 const refresh=()=>{try{setActive(Object.fromEntries(TOOLS.filter(t=>t.mark).map(t=>[t.cmd,t.cmd==='hiliteColor'?false:document.queryCommandState(t.cmd)])));}catch{}};
 const run=(cmd:string)=>{restore();document.execCommand('styleWithCSS',false,cmd==='hiliteColor'?'true':'false');
  if(cmd==='hiliteColor'){const sel=window.getSelection();const inMark=sel?.anchorNode?.parentElement?.closest('mark,[style*="background"]');document.execCommand('hiliteColor',false,inMark?'transparent':'#fff1a6');}
  else document.execCommand(cmd);emit();refresh();};
 const insertMath=(src:string)=>{
  const el=mathEl.current;mathEl.current=null;
  if(el){el.dataset.math=src;el.innerHTML=mathHtml(src);el.setAttribute('aria-label',`Formula ${src} (press Enter to edit)`);setMath(null);emit();return;}
  // Insert with the Range API (execCommand('insertHTML') can split the paragraph around a non-editable span).
  restore();const root=ref.current;if(!root)return;
  const span=document.createElement('span');span.className='rt-math';span.contentEditable='false';span.dataset.math=src;span.tabIndex=0;span.setAttribute('role','button');
  span.setAttribute('aria-label',`Formula ${src} (press Enter to edit)`);span.innerHTML=mathHtml(src);
  const space=document.createTextNode(' ');const sel=window.getSelection();
  let range=sel&&sel.rangeCount&&root.contains(sel.getRangeAt(0).startContainer)?sel.getRangeAt(0):null;
  if(!range){range=document.createRange();const last=root.lastElementChild??root;range.selectNodeContents(last);range.collapse(false);}
  range.deleteContents();
  const host=range.startContainer===root?(root.lastElementChild&&root.lastElementChild.tagName==='P'?root.lastElementChild:null):null;
  if(host){range.selectNodeContents(host);range.collapse(false);}
  const br=range.startContainer instanceof HTMLElement?range.startContainer.querySelector(':scope > br:only-child'):null;if(br)br.remove();
  range.insertNode(space);range.insertNode(span);
  const after=document.createRange();after.setStartAfter(space);after.collapse(true);sel?.removeAllRanges();sel?.addRange(after);
  void esc;setMath(null);emit();};
 const onKey=(e:KeyboardEvent<HTMLDivElement>)=>{
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='m'){e.preventDefault();keep();mathEl.current=null;setMath({src:''});}
  const t=e.target as HTMLElement;if(e.key==='Enter'&&t.classList?.contains('rt-math')){e.preventDefault();mathEl.current=t;setMath({src:t.dataset.math??''});}
 };
 return <div className={'rt'+(compact?' rt-compact':'')}>
  <div className="rt-label" id={id+'-l'}>{label}</div>
  <div className="rt-toolbar" role="toolbar" aria-label={`${label} formatting`} onMouseDown={e=>{if((e.target as HTMLElement).closest('button'))e.preventDefault();}}>
   {TOOLS.map(t=><button key={t.cmd} type="button" className={'rt-tool rt-'+t.cmd} title={t.title} aria-label={t.title} aria-pressed={t.mark?!!active[t.cmd]:undefined} onClick={()=>run(t.cmd)}>{t.label}</button>)}
   <button type="button" className="rt-tool rt-math-btn" title="Insert formula (Ctrl+M)" aria-label="Insert formula" onClick={()=>{keep();mathEl.current=null;setMath({src:''});}}>∑ <span>Math</span></button>
   <button type="button" className="rt-tool" title="Symbols" aria-label="Symbols" aria-expanded={symbols} onClick={()=>{keep();setSymbols(s=>!s);}}>Ω</button>
   <button type="button" className="rt-tool" title="Undo (Ctrl+Z)" aria-label="Undo" onClick={()=>{restore();document.execCommand('undo');emit();}}>↶</button>
   <button type="button" className="rt-tool" title="Redo (Ctrl+Y)" aria-label="Redo" onClick={()=>{restore();document.execCommand('redo');emit();}}>↷</button>
  </div>
  {symbols&&<div className="qb-math-buttons qb-symbols rt-symbols" role="toolbar" aria-label="Symbols" onMouseDown={e=>e.preventDefault()}>{SYMBOL_PICKER.map(s=><button key={s} type="button" aria-label={`Insert ${s}`} onClick={()=>{restore();document.execCommand('insertText',false,s);emit();}}>{s}</button>)}</div>}
  <div ref={ref} className="rt-editable" contentEditable suppressContentEditableWarning role="textbox" aria-multiline="true" aria-labelledby={id+'-l'} data-placeholder={placeholder??''}
   style={{minHeight:`${minRows*1.6+0.9}em`}} spellCheck lang="bn"
   onInput={emit} onBlur={()=>{keep();emit();}} onKeyUp={()=>{keep();refresh();}} onMouseUp={()=>{keep();refresh();}} onKeyDown={onKey}
   onClick={e=>{const el=(e.target as HTMLElement).closest('.rt-math') as HTMLElement|null;if(el){mathEl.current=el;setMath({src:el.dataset.math??''});}}}
   onPaste={e=>{e.preventDefault();const text=e.clipboardData.getData('text/plain').slice(0,4000);document.execCommand('insertText',false,text);emit();}}
   onDrop={e=>e.preventDefault()}/>
  {math&&<MathDialog initial={math.src} onCancel={()=>{mathEl.current=null;setMath(null);}} onDone={insertMath}/>}
 </div>;
}
