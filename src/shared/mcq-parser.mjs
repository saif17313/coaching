/**
 * Deterministic MCQ parser for Smart Scan & Import (no AI, no guessing).
 * Input: recognized lines in reading order [{text, conf?, box?, page?}]. Output: candidate questions with stem,
 * up to four options mapped to stable ids a–d, optional shared stimulus, printed answer-key *candidates* and
 * warnings. Nothing is invented: missing options stay missing, unknown answers stay unset, and every line that
 * could not be placed is returned in `unassigned` for the teacher to review.
 */
const BN='০১২৩৪৫৬৭৮৯';
export const toAsciiDigits=s=>String(s).replace(/[০-৯]/g,d=>String(BN.indexOf(d)));
const BN_LABELS=['ক','খ','গ','ঘ'],EN_UP=['A','B','C','D'],EN_LO=['a','b','c','d'];
const EXTRA_LABELS=['ঙ','E','e'];
const IDS=['a','b','c','d'];
export function labelIndex(label){
 for(const set of [BN_LABELS,EN_UP,EN_LO]){const i=set.indexOf(label);if(i>=0)return i;}
 return EXTRA_LABELS.includes(label)?4:-1;
}
// Question number at line start: "১।" "১)" "1." "1)" "প্রশ্ন ১" "Q1." — not decimals like "2.5".
const Q_START=/^\s*(?:(?:প্রশ্ন|Question|Q)\s*[-:.]?\s*)?([0-9০-৯]{1,3})\s*(?:[.।):]|\s*-\s)(?![0-9০-৯])\s*/i;
// Option marker: optional bubble glyph, optional "(", label, then ")" "." "।" ":" — label must be a single letter.
const OPT_MARK='(?:[○◯〇●□]\\s*)?[(\\[]?\\s*([কখগঘঙA-Ea-e])\\s*[).।:\\]]';
const OPT_AT_START=new RegExp('^\\s*'+OPT_MARK+'\\s*');
const OPT_ANY=new RegExp('(^|\\s)'+OPT_MARK+'(?=\\s|$|[^\\sA-Za-z])','g');
const HEADING=/^(?:বহুনির্বাচনি|বহুনির্বাচনী|MCQ|Multiple\s*Choice|সময়|সময়|পূর্ণমান|Full\s*marks|Time|বিষয়|বিষয়|Subject|শ্রেণি|Class|সেট|Set)(?=\s|$|[:：।])/i;
const STIMULUS=/(উদ্দীপক|অনুচ্ছেদ|নিচের\s*(?:তথ্য|চিত্র|অনুচ্ছেদ|উদ্দীপক)|Read\s+the\s+(?:passage|following)|Study\s+the\s+following|Answer\s+(?:questions\s+)?[0-9]+\s*(?:-|to|and))/i;
const KEY_HEADER=/^\s*(?:উত্তর(?:মালা)?|সঠিক\s*উত্তর|Answers?(?:\s*key)?|Ans\.?)\s*[:：\-]?/i;
const KEY_PAIR=/([0-9০-৯]{1,3})\s*[.\-:)।]?\s*\(?([কখগঘA-Da-d])\)?(?![A-Za-zঀ-৿])/g;
const MATHY=/[\\^√∑∫π≤≥±×÷=]|\d\s*\/\s*\d|[a-z]\s*[\^²³]|\b[a-z]\d\b|[₀-₉⁰-⁹]/i;

/** Ranges like "১ ও ২", "1-3", "১–৩ নং" referenced by a stimulus instruction. */
function referencedRange(text){
 const t=toAsciiDigits(text);
 const m=/(\d{1,3})\s*(?:-|–|—|to|থেকে|ও|and|,)\s*(\d{1,3})/.exec(t);
 if(m){const a=+m[1],b=+m[2];if(b>=a&&b-a<=10)return [a,b];}
 return null;
}

// Printed answer bubbles are often read by OCR as 0, 00, O, 0), (), ©, ® before the label.
const BUBBLE=String.raw`(?:[○◯〇●□◌]|[0Oo০]{1,2}\)?|\(\s*\)|[©®@])`;
const SEG_OPT=new RegExp(String.raw`^(?:${BUBBLE}\s*)?[(\[]?\s*(\S)\s*[).।:\]]\s*(.*)$`);
const SEG_BUBBLE=new RegExp(String.raw`^${BUBBLE}\s*(?=[(\[]?\s*\S\s*[).।:\]])`);
const SEG_LOOSE=new RegExp(String.raw`^${BUBBLE}\s*[(\[]?\s*(\S)\s+(\S.*)$`);
const PAGE_FURNITURE=/(?:\bPage|পৃষ্ঠা)\s*[0-9০-৯]+\s*(?:of|\/|এর)\s*[0-9০-৯]+/i;
/**
 * Layout-aware split: a line made only of option segments separated by wide gaps (two-column layouts).
 * When a bubble is clearly present but OCR misread the label letter, the next expected label is used and the
 * option is flagged OPTION_LABEL_GUESSED for review. Returns null when the line is not purely options.
 */
function gapSegments(raw,expectNext){
 const segs=String(raw??'').split(/\s{3,}|\t+/).map(x=>x.trim()).filter(Boolean);
 if(!segs.length||segs.length>4)return null;
 const out=[];let want=expectNext;
 for(const seg of segs){
  // Strict "label + delimiter", or — only when a bubble is present — "bubble label text" with the dot lost by OCR.
  const strict=SEG_OPT.exec(seg),loose=strict?null:SEG_LOOSE.exec(seg),m=strict??loose;if(!m)return null;
  const bubble=strict?SEG_BUBBLE.test(seg):true;let idx=labelIndex(m[1]),guessed=false;
  if(idx!==want){
   if(bubble&&want<=4){idx=want;guessed=true;}
   else if(!(out.length===0&&idx>want&&idx<=4))return null;
  }
  if(splitOptions(m[2],idx+1).length)return null; // more markers inside: inline options, handled by splitOptions
  out.push({idx,body:m[2].trim(),guessed});want=idx+1;
 }
 return out;
}
function addSegments(q,segs){
 for(const o of segs){
  if(o.idx>=4){q.warnings.push('EXTRA_OPTION');q.extra=(q.extra??[]).concat(o.body);q.current='extra';continue;}
  if(q.optionLabels.includes(o.idx))q.warnings.push('OPTION_REPEATED');
  if(o.guessed)q.warnings.push('OPTION_LABEL_GUESSED');
  q.options.push([o.body]);q.optionLabels.push(o.idx);q.current='option';
 }
}

function splitOptions(text,expectNext){
 // Finds option markers in order (a→b→c→d) inside one line. Returns [{index,label,start,contentStart}].
 const found=[];OPT_ANY.lastIndex=0;let m;
 while((m=OPT_ANY.exec(text))){const idx=labelIndex(m[2]);if(idx<0)continue;
  const start=m.index+m[1].length;found.push({idx,label:m[2],start,contentStart:m.index+m[0].length});}
 const seq=[];let want=expectNext;
 for(const f of found){if(f.idx===want||(seq.length===0&&f.start===text.search(/\S/)&&f.idx>=want&&f.idx<=4)){seq.push(f);want=f.idx+1;}}
 return seq;
}

export function parseMcqLines(lines,{lowConfidence=70}={}){
 const questions=[],unassigned=[],keyCandidates=new Map();
 let cur=null,stimulus=null,inKey=false,lastNo=0;
 const pushUnassigned=(l,why)=>unassigned.push({text:l.text,reason:why,line:l.i});
 const newQuestion=(no,l,rest)=>{cur={number:no,stem:rest?[rest]:[],options:[],optionLabels:[],lines:[l.i],warnings:[],lowConf:false,stimulus:null,current:'stem'};questions.push(cur);
  if(stimulus&&(!stimulus.range||(no>=stimulus.range[0]&&no<=stimulus.range[1]))){cur.stimulus=stimulus;stimulus.used.push(no);}
  if(stimulus&&stimulus.range&&no>=stimulus.range[1])stimulus=null;
  if(lastNo&&no!==lastNo+1)cur.warnings.push(no>lastNo?'NUMBER_GAP':'NUMBER_ORDER');lastNo=no;};
 const indexed=lines.map((l,i)=>({...l,i,raw:String(l.text??'').normalize('NFC').replace(/\r?\n/g,' ').trim(),text:String(l.text??'').normalize('NFC').replace(/\s+/g,' ').trim()})).filter(l=>l.text);
 let lastPage=null,pageStart=false;
 for(let k=0;k<indexed.length;k++){const l=indexed[k];
  const text=l.text,low=typeof l.conf==='number'&&l.conf<lowConfidence;
  // Page furniture ("Page 1 of 2") and the repeated header at the top of a new page are kept aside, not merged.
  if(PAGE_FURNITURE.test(text)){pushUnassigned(l,'PAGE_FURNITURE');continue;}
  if(l.page!==undefined&&l.page!==lastPage){pageStart=lastPage!==null;lastPage=l.page;}
  if(pageStart){
   if(Q_START.test(text)||OPT_AT_START.test(text)||gapSegments(l.raw,cur?Math.min(cur.options.length,4):0))pageStart=false;
   else{pushUnassigned(l,'PAGE_HEADER');continue;}
  }
  // Printed answer key section.
  if(KEY_HEADER.test(text))inKey=true;
  // Key pairs use real question numbers (≥1); a line starting with a bubble (0/O) and a label is an option row.
  const pairs=[...toAsciiDigits(text).matchAll(KEY_PAIR)].filter(p=>+p[1]>=1);
  const keyish=pairs.length>=2&&!OPT_AT_START.test(text)&&!SEG_BUBBLE.test(text)&&!Q_START.test(text)&&pairs.map(p=>p[0]).join('').length>=text.replace(/\s/g,'').length*0.6;
  if((inKey&&!OPT_AT_START.test(text))||keyish){
   if(pairs.length){for(const p of pairs){const n=+p[1],idx=labelIndex(p[2]);if(idx>=0&&idx<4)keyCandidates.set(n,{index:idx,line:l.i,text});}continue;}
   if(inKey&&!Q_START.test(text))continue;
  }
  const q=Q_START.exec(text);
  if(q){
   const no=+toAsciiDigits(q[1]);const rest=text.slice(q[0].length);
   const plausible=no>0&&no<=300&&(lastNo===0||no>lastNo&&no-lastNo<=5);
   if(plausible){inKey=false;newQuestion(no,l,'');if(low)cur.lowConf=true;
    const opts=splitOptions(rest,0);
    if(opts.length&&opts[0].start>0){cur.stem.push(rest.slice(0,opts[0].start).trim());addOptions(cur,rest,opts);}
    else if(opts.length&&opts[0].start===0&&opts.length>=2){addOptions(cur,rest,opts);}
    else if(rest)cur.stem.push(rest);
    continue;}
  }
  if(STIMULUS.test(text)&&(!cur||cur.current!=='stem'||cur.options.length)){
   stimulus={text:[text],range:referencedRange(text),used:[],lines:[l.i]};cur=null;continue;
  }
  if(!cur){
   if(stimulus){stimulus.text.push(text);stimulus.lines.push(l.i);continue;}
   if(HEADING.test(text)){pushUnassigned(l,'HEADING');continue;}
   pushUnassigned(l,'BEFORE_FIRST_QUESTION');continue;
  }
  // A complete question followed by a non-option line whose next line starts options: the number was unreadable.
  if(cur.options.length>=4&&cur.current==='option'&&!gapSegments(l.raw,4)&&indexed[k+1]&&gapSegments(indexed[k+1].raw,0)){
   newQuestion(lastNo+1,l,text.replace(/^\S{1,4}[.)।:]\s+/,''));cur.warnings.push('NUMBER_UNREADABLE');if(low)cur.lowConf=true;continue;
  }
  cur.lines.push(l.i);if(low)cur.lowConf=true;
  const next=cur.options.length;
  const segs=next<5?gapSegments(l.raw,Math.min(next,4)):null;
  if(segs){addSegments(cur,segs);continue;}
  const opts=splitOptions(text,Math.min(next,4));
  if(opts.length&&(opts[0].start===0||text.slice(0,opts[0].start).trim()==='')){addOptions(cur,text,opts);continue;}
  if(opts.length&&cur.current!=='stem'){ // tail of previous option followed by new markers on the same line
   cur.options[cur.options.length-1].push(text.slice(0,opts[0].start).trim());addOptions(cur,text,opts);continue;}
  if(cur.current==='stem')cur.stem.push(text);else cur.options[cur.options.length-1].push(text);
 }
 const result=questions.map(q=>finish(q,keyCandidates));
 return {questions:result,unassigned,answerKey:Object.fromEntries([...keyCandidates].map(([n,v])=>[n,{option:IDS[v.index],line:v.line}]))};
}

function addOptions(q,text,opts){
 opts.forEach((o,k)=>{const end=k+1<opts.length?opts[k+1].start:text.length;const body=text.slice(o.contentStart,end).trim();
  if(o.idx>=4){q.warnings.push('EXTRA_OPTION');q.extra=(q.extra??[]).concat(body);q.current='extra';return;}
  if(q.optionLabels.includes(o.idx))q.warnings.push('OPTION_REPEATED');
  q.options.push([body]);q.optionLabels.push(o.idx);q.current='option';});
}

function finish(q,keys){
 const join=parts=>parts.filter(Boolean).join(' ').replace(/\s+/g,' ').trim();
 const stem=join(q.stem);
 const options=IDS.map(()=>null);
 q.options.forEach((parts,k)=>{const idx=q.optionLabels[k];if(idx<4&&options[idx]===null)options[idx]=join(parts);});
 const warnings=new Set(q.warnings);
 if(!stem)warnings.add('STEM_EMPTY');
 const present=options.filter(o=>o!==null&&o!=='').length;
 if(present<4)warnings.add('OPTION_MISSING');
 if(q.optionLabels.some((v,i)=>i>0&&v<=q.optionLabels[i-1]))warnings.add('OPTION_ORDER');
 const norm=options.filter(Boolean).map(o=>o.toLowerCase().replace(/\s+/g,''));if(new Set(norm).size<norm.length)warnings.add('OPTION_DUPLICATE');
 if(MATHY.test(stem)||options.some(o=>o&&MATHY.test(o)))warnings.add('CHECK_MATH');
 if(q.lowConf)warnings.add('LOW_CONFIDENCE');
 if(q.stimulus)warnings.add('CHECK_STIMULUS');
 const key=keys.get(q.number);
 return {number:q.number,stem,options,stimulus:q.stimulus?join(q.stimulus.text):'',lines:[...new Set([...(q.stimulus?.lines??[]),...q.lines])],
  answerCandidate:key?IDS[key.index]:null,answerCandidateSource:key?key.text:null,warnings:[...warnings],extra:q.extra??[]};
}

/** Plain pasted text uses the same parser (one line per line). */
export const parseMcqText=(text,opts)=>parseMcqLines(String(text??'').split(/\r?\n/).map(t=>({text:t})),opts);

export const PARSE_WARNING_TEXT={STEM_EMPTY:'Question text not found.',OPTION_MISSING:'Fewer than four options were found — add the missing ones.',OPTION_ORDER:'Option labels were out of order.',
 OPTION_REPEATED:'An option label appeared twice.',OPTION_DUPLICATE:'Two options look the same.',EXTRA_OPTION:'A fifth option was found (kept aside, not imported).',
 CHECK_MATH:'Contains formulas or symbols — compare with the photo and fix with the math tool.',LOW_CONFIDENCE:'Some text was hard to read — compare with the photo.',
 CHECK_STIMULUS:'Shared passage attached — check it belongs to this question.',OPTION_LABEL_GUESSED:'An option label was hard to read; its position was used — check the order.',NUMBER_UNREADABLE:'The question number could not be read; check this is a new question.',NUMBER_GAP:'Question numbers skip here — a question may be missing.',NUMBER_ORDER:'Question number is out of order.'};
