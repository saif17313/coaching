/**
 * On-device OCR for Smart Scan & Import (Tesseract.js 7, Apache-2.0) with the official "fast" Bengali and English
 * models, all served from this site (/ocr). Loaded only when a teacher starts a scan; one worker per import session,
 * reused for every page and terminated on cancel or when the screen closes. Photos never leave the device here.
 */
import type {Worker,LoggerMessage} from 'tesseract.js';

export type OcrLanguage='ben+eng'|'ben'|'eng';
export type OcrLine={text:string;conf:number;box:{x0:number;y0:number;x1:number;y1:number};page:number};
export type Stage={key:'prepare'|'engine'|'language'|'recognize'|'structure'|'ready';label:string;progress?:number};
export const STAGE_LABEL:Record<Stage['key'],string>={prepare:'Preparing image',engine:'Loading OCR engine',language:'Loading language data (first time only)',recognize:'Recognizing text',structure:'Structuring questions',ready:'Ready for review'};
export const OCR_ENGINE_LABEL='tesseract.js 7 · tessdata_fast';
/** Approximate first-time download (cached afterwards): engine ≈3.9 MB, Bengali ≈0.55 MB, English ≈2 MB (gzip). */
export const FIRST_LOAD_MB={core:3.9,ben:0.55,eng:1.98};

export class OcrSession{
 private worker:Worker|null=null;private lang:OcrLanguage|null=null;private onStage:(s:Stage)=>void;private cancelled=false;
 constructor(onStage:(s:Stage)=>void){this.onStage=onStage;}
 private log=(m:LoggerMessage)=>{
  if(this.cancelled)return;
  const st=m.status??'';
  if(st.includes('loading tesseract core'))this.onStage({key:'engine',label:STAGE_LABEL.engine,progress:m.progress});
  else if(st.includes('loading language')||st.includes('loaded language'))this.onStage({key:'language',label:STAGE_LABEL.language,progress:m.progress});
  else if(st.includes('recognizing'))this.onStage({key:'recognize',label:STAGE_LABEL.recognize,progress:m.progress});
 };
 async ensure(lang:OcrLanguage){
  if(this.worker&&this.lang===lang)return this.worker;
  if(this.worker){await this.worker.terminate();this.worker=null;}
  this.onStage({key:'engine',label:STAGE_LABEL.engine});
  const {createWorker,OEM}=await import('tesseract.js');
  this.worker=await createWorker(lang.split('+'),OEM.LSTM_ONLY,{workerPath:'/ocr/worker.min.js',corePath:'/ocr/core',langPath:'/ocr/lang',gzip:true,logger:this.log,workerBlobURL:false});
  await this.worker.setParameters({preserve_interword_spaces:'1',user_defined_dpi:'300'});
  this.lang=lang;return this.worker;
 }
 /** Recognizes one prepared canvas; returns lines in reading order with confidence and boxes. */
 async recognize(canvas:HTMLCanvasElement,lang:OcrLanguage,page:number):Promise<OcrLine[]>{
  this.cancelled=false;const w=await this.ensure(lang);
  this.onStage({key:'recognize',label:STAGE_LABEL.recognize,progress:0});
  const {data}=await w.recognize(canvas,{},{text:true,blocks:true});
  if(this.cancelled)throw new Error('CANCELLED');
  const lines:OcrLine[]=[];
  for(const b of data.blocks??[])for(const p of b.paragraphs)for(const l of p.lines){const text=l.text.replace(/\s+$/,'');if(text.trim())lines.push({text,conf:l.confidence,box:l.bbox,page});}
  return lines;
 }
 cancel(){this.cancelled=true;void this.dispose();}
 async dispose(){const w=this.worker;this.worker=null;this.lang=null;if(w)try{await w.terminate();}catch{}}
}
