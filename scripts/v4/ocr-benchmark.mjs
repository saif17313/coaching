// Smart Scan OCR benchmark with known ground truth (V4-01 §6). Dev-only; nothing is uploaded anywhere.
//  1) node scripts/v4/ocr-benchmark.mjs render <dir>   → <dir>/truth.json + <dir>/pages.pdf (printed with the paper engine)
//  2) python scripts/v4/ocr-degrade.py <dir>           → clean / rotated / blurred / low-contrast / jpeg photos
//  3) node scripts/v4/ocr-benchmark.mjs run <dir>      → OCR with the same tessdata_fast ben+eng models + same parser, scored
import 'regenerator-runtime/runtime.js';
import {readFileSync,writeFileSync,readdirSync,mkdirSync,existsSync,copyFileSync} from 'node:fs';
import {join} from 'node:path';
import {gunzipSync} from 'node:zlib';
import {renderPaperPdf} from '../../src/server/pdf/paper-pdf.mjs';
import {parseMcqLines} from '../../src/shared/mcq-parser.mjs';

const [,,mode,dir='.tmp-ocr-bench']=process.argv;mkdirSync(dir,{recursive:true});
const T=[ // ground truth: stem + four options (a–d); null = deliberately missing on the page
 {stem:'বাংলাদেশের রাজধানী কোনটি?',opts:['চট্টগ্রাম','ঢাকা','খুলনা','সিলেট']},
 {stem:'নিচের কোনটি স্কেলার রাশি?',opts:['বেগ','সরণ','দ্রুতি','বল']},
 {stem:'Which of the following is a vector quantity?',opts:['Mass','Speed','Velocity','Energy']},
 {stem:'পানির রাসায়নিক সংকেত কোনটি?',opts:['H2O','CO2','NaCl','O2']},
 {stem:'What is the SI unit of force?',opts:['Joule','Newton','Watt','Pascal']},
 {stem:'একটি ত্রিভুজের তিন কোণের সমষ্টি কত?',opts:['৯০ ডিগ্রি','১৮০ ডিগ্রি','২৭০ ডিগ্রি','৩৬০ ডিগ্রি']},
 {stem:'শিক্ষার্থীদের জন্য সবচেয়ে গুরুত্বপূর্ণ অভ্যাস কোনটি?',opts:['নিয়মিত পড়া','দেরিতে ঘুমানো','ক্লাস ফাঁকি','মুখস্থ করা']},
 {stem:'If x + 3 = 7, then x = ?',opts:['2','3','4','5']},
 {stem:'কোন গ্রহকে লাল গ্রহ বলা হয়?',opts:['শুক্র','মঙ্গল','বৃহস্পতি','শনি']},
 {stem:'Photosynthesis takes place in which part of a plant cell?',opts:['Nucleus','Mitochondria','Chloroplast','Ribosome']},
 {stem:'রাষ্ট্রের মৌলিক উপাদান কয়টি?',opts:['২টি','৩টি','৪টি','৫টি']},
 {stem:'Which gas do plants release during photosynthesis?',opts:['Oxygen','Nitrogen','Hydrogen',null]},
];

if(mode==='render'){
 const doc=t=>({v:1,blocks:[{t:'p',c:[{t:'text',v:t}]}]});
 const items=T.map((q,i)=>({n:i+1,questionId:'q'+i,version:1,marks:1,optionOrder:['a','b','c','d'],correctIndex:0,
  content:{stem:doc(q.stem),options:['a','b','c','d'].map((id,k)=>({id,body:doc(q.opts[k]??' ')})),answer:'a'}}));
 const paper={title:'OCR benchmark — বহুনির্বাচনি প্রশ্ন',subject:'General',institution:'',header:{settings:{fontSizePt:12,bubbleSizeMm:4,marginMm:16,optionLabels:'bn',showStudentFields:false,qrOnEveryPage:false}},
  sets:[{id:'s',label:'A',code:'BENCH00001',token:'b'.repeat(43),items}]};
 writeFileSync(join(dir,'pages.pdf'),await renderPaperPdf(paper,{kind:'paper',origin:'https://bench.invalid',loadImage:async()=>null}));
 writeFileSync(join(dir,'truth.json'),JSON.stringify(T,null,1));console.log('rendered',join(dir,'pages.pdf'));process.exit(0);
}

if(mode==='run'){
 const {createWorker,OEM}=await import('tesseract.js');
 const langDir=join(dir,'lang');mkdirSync(langDir,{recursive:true});
 for(const l of ['ben','eng']){const out=join(langDir,`${l}.traineddata`);if(!existsSync(out))writeFileSync(out,gunzipSync(readFileSync(`public/ocr/lang/${l}.traineddata.gz`)));}
 const truth=JSON.parse(readFileSync(join(dir,'truth.json'),'utf8'));
 const norm=s=>String(s??'').normalize('NFC').replace(/\s+/g,' ').trim();
 const lev=(a,b)=>{a=[...a];b=[...b];const d=Array.from({length:a.length+1},(_,i)=>[i]);for(let j=1;j<=b.length;j++)d[0][j]=j;
  for(let i=1;i<=a.length;i++)for(let j=1;j<=b.length;j++)d[i][j]=Math.min(d[i-1][j]+1,d[i][j-1]+1,d[i-1][j-1]+(a[i-1]===b[j-1]?0:1));return d[a.length][b.length];};
 const t0=performance.now();
 const worker=await createWorker(['ben','eng'],OEM.LSTM_ONLY,{langPath:langDir,gzip:false,cacheMethod:'none'});
 await worker.setParameters({preserve_interword_spaces:'1',user_defined_dpi:'300'});
 const cold=performance.now()-t0;
 const variants=readdirSync(dir).filter(f=>/^page-.*\.(png|jpg)$/.test(f)).sort();
 const groups=new Map();for(const f of variants){const v=f.replace(/^page-\d+-/,'').replace(/\.(png|jpg)$/,'');groups.set(v,[...(groups.get(v)??[]),f]);}
 const results=[];
 for(const [variant,files] of groups){
  const lines=[];let ms=0;
  for(const [pi,f] of files.entries()){const s=performance.now();const {data}=await worker.recognize(join(dir,f),{},{blocks:true,text:true});ms+=performance.now()-s;
   for(const b of data.blocks??[])for(const p of b.paragraphs)for(const l of p.lines)if(l.text.trim())lines.push({text:l.text,conf:l.confidence,page:pi});}
  const parsed=parseMcqLines(lines,{lowConfidence:70});
  let stemExact=0,optExact=0,optTotal=0,cerNum=0,cerDen=0,found=0,missingFlagged=false,guessed=0;
  truth.forEach((q,i)=>{const p=parsed.questions.find(x=>x.number===i+1);if(!p)return;found++;
   if(norm(p.stem)===norm(q.stem))stemExact++;cerNum+=lev(norm(p.stem),norm(q.stem));cerDen+=norm(q.stem).length;
   q.opts.forEach((o,k)=>{if(o===null){if(p.options[k]===null||p.warnings.includes('OPTION_MISSING'))missingFlagged=true;return;}optTotal++;if(norm(p.options[k])===norm(o))optExact++;
    cerNum+=lev(norm(p.options[k]),norm(o));cerDen+=norm(o).length;});
   if(p.answerCandidate)guessed++;});
  results.push({variant,pages:files.length,ms:Math.round(ms),questionsTruth:truth.length,questionsFound:found,extraQuestions:Math.max(0,parsed.questions.length-found),
   stemExactPct:Math.round(stemExact/truth.length*100),optionExactPct:Math.round(optExact/optTotal*100),charErrorRatePct:+(cerNum/cerDen*100).toFixed(1),
   missingOptionFlagged:missingFlagged,answersGuessed:guessed,unassignedLines:parsed.unassigned.length});
 }
 await worker.terminate();
 const report={date:new Date().toISOString(),engine:'tesseract.js 7.0.0 (Node, LSTM only) + tessdata_fast ben+eng',parser:'src/shared/mcq-parser.mjs',
  machine:`${process.platform} ${process.arch} node ${process.version}`,coldStartMs:Math.round(cold),results};
 writeFileSync(join(dir,'report.json'),JSON.stringify(report,null,1));console.log(JSON.stringify(report,null,1));
}
