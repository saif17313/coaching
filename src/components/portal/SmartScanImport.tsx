'use client';
import {useEffect,useMemo,useRef,useState,type PointerEvent as RPointerEvent} from 'react';
import {friendlyError,managementCommand} from '@/client/management-api';
import {canvasOf,cropTo,encodeForUpload,enhance,loadImageFile,sharpness,uploadQuestionImage} from '@/client/image-tools';
import {OcrSession,OCR_ENGINE_LABEL,FIRST_LOAD_MB,STAGE_LABEL,type OcrLanguage,type OcrLine,type Stage} from '@/client/ocr-engine';
import {parseMcqLines,parseMcqText,PARSE_WARNING_TEXT} from '@/shared/mcq-parser.mjs';
import {estimateSkew} from '@/shared/deskew.mjs';
import {OPTION_IDS,OPTION_LABELS,docFromText,emptyDoc,isDocEmpty,issueText,questionIssues} from '@/shared/rich-text.mjs';
import {QuestionForm,cleanContent,type Chapter,type QContent,type QSettings} from './QuestionEditor';
import {RichView} from './RichTextEditor';
import './question-bank.css';

export type ScanSettings={enabled:boolean;defaultLanguage:OcrLanguage;maxImages:number;maxImageMb:number;maxMegapixels:number;lowConfidence:number;keepSourcePages:boolean};
type Rect={x:number;y:number;w:number;h:number};
type Page={id:string;name:string;bitmap:ImageBitmap;w:number;h:number;rotate:number;skew:number;brightness:number;contrast:number;gray:boolean;threshold:boolean;crop:Rect|null;columns:1|2;blurScore:number;
 processed?:HTMLCanvasElement;status:'new'|'done'|'failed';error?:string};
type Card={clientId:string;number:number|null;content:QContent;candidate:string|null;candidateSource:string|null;warnings:string[];selected:boolean;crop:string|null;unitId:string;duplicates:string[];open:boolean};
type SourceLine=OcrLine&{canvasIndex:number};

const BLUR_LIMIT=40;
/** Suggested straightening (degrees, clockwise) from text-line projections; the teacher can still change it. */
function autoTilt(src:CanvasImageSource,w:number,h:number){try{const sc=Math.min(1,800/Math.max(w,h)),c=canvasOf(w*sc,h*sc),g=c.getContext('2d',{willReadFrequently:true})!;g.drawImage(src,0,0,c.width,c.height);
 const d=g.getImageData(0,0,c.width,c.height).data,gray=new Uint8Array(c.width*c.height);for(let i=0;i<gray.length;i++)gray[i]=(d[i*4]*299+d[i*4+1]*587+d[i*4+2]*114)/1000;return estimateSkew(gray,c.width,c.height);}catch{return 0;}}
const uid=()=>crypto.randomUUID();

/** Processed canvas for a page: rotate/deskew/enhance, then crop. */
function processPage(p:Page){
 const c=enhance(p.bitmap,p.w,p.h,{rotate:p.rotate,skew:p.skew,brightness:p.brightness,contrast:p.contrast,gray:p.gray,threshold:p.threshold});
 return p.crop?cropTo(c,p.crop.x,p.crop.y,p.crop.w,p.crop.h,4000):c;
}
function previewCanvas(p:Page,enhanced:boolean){
 return enhance(p.bitmap,p.w,p.h,{rotate:p.rotate,skew:p.skew,...(enhanced?{brightness:p.brightness,contrast:p.contrast,gray:p.gray,threshold:p.threshold}:{gray:false})});
}

/** Canvas preview with drag-to-select region (crop / diagram). */
function RegionCanvas({source,rect,onRect,label}:{source:HTMLCanvasElement;rect:Rect|null;onRect:(r:Rect|null)=>void;label:string}){
 const ref=useRef<HTMLCanvasElement>(null),start=useRef<{x:number;y:number}|null>(null),[draft,setDraft]=useState<Rect|null>(null);
 const scale=Math.min(1,900/source.width);
 useEffect(()=>{const c=ref.current;if(!c)return;c.width=Math.round(source.width*scale);c.height=Math.round(source.height*scale);const g=c.getContext('2d')!;g.drawImage(source,0,0,c.width,c.height);
  const r=draft??rect;if(r){g.fillStyle='rgba(11,44,64,.45)';g.fillRect(0,0,c.width,c.height);g.drawImage(source,r.x,r.y,r.w,r.h,r.x*scale,r.y*scale,r.w*scale,r.h*scale);g.strokeStyle='#c9a24a';g.lineWidth=3;g.strokeRect(r.x*scale,r.y*scale,r.w*scale,r.h*scale);}},[source,rect,draft,scale]);
 const pos=(e:RPointerEvent<HTMLCanvasElement>)=>{const b=e.currentTarget.getBoundingClientRect();return {x:Math.max(0,Math.min(source.width,(e.clientX-b.left)/b.width*source.width)),y:Math.max(0,Math.min(source.height,(e.clientY-b.top)/b.height*source.height))};};
 return <canvas ref={ref} className="ss-canvas" role="img" aria-label={label} style={{touchAction:'none'}}
  onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);start.current=pos(e);setDraft(null);}}
  onPointerMove={e=>{if(!start.current)return;const p=pos(e),s=start.current;setDraft({x:Math.min(s.x,p.x),y:Math.min(s.y,p.y),w:Math.abs(p.x-s.x),h:Math.abs(p.y-s.y)});}}
  onPointerUp={()=>{const d=draft;start.current=null;setDraft(null);if(d&&d.w>30&&d.h>30)onRect({x:Math.round(d.x),y:Math.round(d.y),w:Math.round(d.w),h:Math.round(d.h)});}}/>;
}

function PageEditor({page,onChange,onRemove,onMove,index,count}:{page:Page;onChange:(p:Partial<Page>)=>void;onRemove:()=>void;onMove:(d:number)=>void;index:number;count:number}){
 const [enhanced,setEnhanced]=useState(true);
 const src=useMemo(()=>previewCanvas(page,enhanced),[page,enhanced]);
 return <div className="ss-page">
  <div className="ss-page-head"><strong>Photo {index+1}</strong><small>{page.w}×{page.h}px</small>
   {page.blurScore<BLUR_LIMIT&&<span className="qb-warn">Looks blurry — retake closer, in good light, if text is unclear.</span>}
   <span className="ss-page-actions"><button type="button" className="portal-secondary" aria-label="Move earlier" disabled={index===0} onClick={()=>onMove(-1)}>↑</button>
    <button type="button" className="portal-secondary" aria-label="Move later" disabled={index===count-1} onClick={()=>onMove(1)}>↓</button>
    <button type="button" className="portal-secondary" aria-label="Remove photo" onClick={onRemove}>✕</button></span></div>
  <div className="v4-segment" role="tablist" aria-label="View"><button type="button" role="tab" aria-selected={!enhanced} className={!enhanced?'is-on':''} onClick={()=>setEnhanced(false)}>Original</button><button type="button" role="tab" aria-selected={enhanced} className={enhanced?'is-on':''} onClick={()=>setEnhanced(true)}>Enhanced for reading</button></div>
  <RegionCanvas source={src} rect={page.crop} onRect={r=>onChange({crop:r})} label="Drag on the photo to select only the questions area"/>
  <p className="studio-hint">Drag across the photo to keep only the question area (optional). {page.crop&&<button type="button" className="qb-link" onClick={()=>onChange({crop:null})}>Clear selection</button>}</p>
  <div className="ss-controls">
   <button type="button" className="portal-secondary" onClick={()=>onChange({rotate:(page.rotate+270)%360,crop:null})}>⟲ Rotate left</button>
   <button type="button" className="portal-secondary" onClick={()=>onChange({rotate:(page.rotate+90)%360,crop:null})}>⟳ Rotate right</button>
   <label>Straighten {page.skew}°<input type="range" min={-10} max={10} step={0.5} value={page.skew} onChange={e=>onChange({skew:Number(e.target.value),crop:null})}/></label>
   <label>Brightness<input type="range" min={-80} max={80} value={page.brightness} onChange={e=>onChange({brightness:Number(e.target.value)})}/></label>
   <label>Contrast<input type="range" min={-60} max={100} value={page.contrast} onChange={e=>onChange({contrast:Number(e.target.value)})}/></label>
   <label className="v4-switch"><input type="checkbox" checked={page.gray} onChange={e=>onChange({gray:e.target.checked})}/><span>Grayscale</span></label>
   <label className="v4-switch"><input type="checkbox" checked={page.threshold} onChange={e=>onChange({threshold:e.target.checked})}/><span>Black & white<small>Helps faint print; can hide fine marks — compare first.</small></span></label>
   <label>Layout<select value={page.columns} onChange={e=>onChange({columns:Number(e.target.value) as 1|2})}><option value={1}>One column</option><option value={2}>Two columns (left, then right)</option></select></label>
  </div>
  {page.status==='failed'&&<div className="portal-alert" role="alert">{page.error??'This photo could not be read.'}</div>}
 </div>;
}

/** Teacher → Question bank → Scan & Import. */
export function SmartScanImport({batchId,subjectId,chapters,scan,qb,onDone,onClose}:{batchId:string;subjectId:string;chapters:Chapter[];scan:ScanSettings;qb:QSettings;onDone:(msg:string)=>void;onClose:()=>void}){
 const [pages,setPages]=useState<Page[]>([]),[lang,setLang]=useState<OcrLanguage>(scan.defaultLanguage),[unitId,setUnitId]=useState(chapters[0]?.id??''),[source,setSource]=useState('');
 const [step,setStep]=useState<'capture'|'scanning'|'review'|'done'>('capture'),[stage,setStage]=useState<Stage|null>(null),[pageNo,setPageNo]=useState(0);
 const [cards,setCards]=useState<Card[]>([]),[unassigned,setUnassigned]=useState<{text:string;reason:string}[]>([]),[error,setError]=useState(''),[busy,setBusy]=useState(false),[timing,setTiming]=useState<Record<string,number>>({});
 const [paste,setPaste]=useState(''),[mode,setMode]=useState<'photo'|'text'>('photo'),[diagramFor,setDiagramFor]=useState<{card:string;page:number}|null>(null),[mobileView,setMobileView]=useState<'review'|'source'>('review');
 const [result,setResult]=useState<{created:number;ready:number}|null>(null);
 const session=useRef<OcrSession|null>(null),canvases=useRef<HTMLCanvasElement[]>([]),opIds=useRef<string[]>([]);
 const cam=useRef<HTMLInputElement>(null),gallery=useRef<HTMLInputElement>(null);
 const labels=OPTION_LABELS[qb.optionLabels]??OPTION_LABELS.bn;
 useEffect(()=>()=>{session.current?.cancel();setPages(ps=>{ps.forEach(p=>p.bitmap.close());return [];});},[]);
 useEffect(()=>{const onPaste=(e:ClipboardEvent)=>{const files=[...(e.clipboardData?.files??[])].filter(f=>f.type.startsWith('image/'));if(files.length&&step==='capture'){e.preventDefault();void addFiles(files);}};
  window.addEventListener('paste',onPaste);return()=>window.removeEventListener('paste',onPaste);});
 async function addFiles(list:File[]){
  setError('');
  for(const f of list){
   if(pages.length>=scan.maxImages){setError(`Up to ${scan.maxImages} photos per import.`);break;}
   try{const l=await loadImageFile(f,{maxMb:scan.maxImageMb,maxMegapixels:scan.maxMegapixels});
    const blur=sharpness(l.bitmap,l.width,l.height),tilt=autoTilt(l.bitmap,l.width,l.height);
    setPages(ps=>[...ps,{id:uid(),name:l.name,bitmap:l.bitmap,w:l.width,h:l.height,rotate:0,skew:Math.max(-10,Math.min(10,tilt)),brightness:0,contrast:20,gray:true,threshold:false,crop:null,columns:1,blurScore:blur,status:'new'}]);}
   catch(e){setError((e as Error).message);}
  }
 }
 const patchPage=(id:string,p:Partial<Page>)=>setPages(ps=>ps.map(x=>x.id===id?{...x,...p,status:'new'}:x));
 function buildCards(lines:SourceLine[],parsed:ReturnType<typeof parseMcqLines>){
  return parsed.questions.map(q=>{
   const own=q.lines.map(i=>lines[i]).filter(Boolean);
   let crop:string|null=null;
   if(own.length){const ci=own[0].canvasIndex,src=canvases.current[ci];const same=own.filter(l=>l.canvasIndex===ci);
    const x0=Math.max(0,Math.min(...same.map(l=>l.box.x0))-12),y0=Math.max(0,Math.min(...same.map(l=>l.box.y0))-12),x1=Math.min(src.width,Math.max(...same.map(l=>l.box.x1))+12),y1=Math.min(src.height,Math.max(...same.map(l=>l.box.y1))+12);
    if(x1>x0&&y1>y0)crop=cropTo(src,x0,y0,x1-x0,y1-y0,900).toDataURL('image/jpeg',0.82);}
   const content:QContent={stem:docFromText(q.stem),options:OPTION_IDS.map((id,k)=>({id:id as 'a',body:q.options[k]?docFromText(q.options[k]):emptyDoc()})),answer:'',...(q.stimulus?{stimulus:docFromText(q.stimulus)}:{})};
   return {clientId:uid(),number:q.number,content,candidate:q.answerCandidate,candidateSource:q.answerCandidateSource,warnings:q.warnings,selected:true,crop,unitId,duplicates:[],open:false};
  });
 }
 async function checkDuplicates(list:Card[]){
  try{const d=await managementCommand<string[][]>('question-duplicates',{subjectId,contents:list.map(c=>cleanContent(c.content))});
   setCards(cs=>cs.map(c=>{const i=list.findIndex(x=>x.clientId===c.clientId);return i>=0&&d[i]?.length?{...c,duplicates:d[i],selected:false}:c;}));}catch{/* duplicate check is advisory */}
 }
 async function scanAll(){
  if(!pages.length)return;setError('');setStep('scanning');canvases.current=[];const lines:SourceLine[]=[];const t0=performance.now();const times:Record<string,number>={};
  session.current=session.current??new OcrSession(s=>setStage(s));
  try{
   for(let i=0;i<pages.length;i++){
    setPageNo(i+1);setStage({key:'prepare',label:STAGE_LABEL.prepare});
    const processed=processPage(pages[i]);
    const parts=pages[i].columns===2?[cropTo(processed,0,0,processed.width/2,processed.height,4000),cropTo(processed,processed.width/2,0,processed.width/2,processed.height,4000)]:[processed];
    for(const raw of parts){
     // Small images are upscaled (≤2.5×) so text reaches the size Tesseract reads best (benchmark: 100-dpi page 91%→24% char error).
     const up=raw.width<1600?Math.min(2.5,1600/raw.width):1;
     const part=up>1?(()=>{const c=canvasOf(raw.width*up,raw.height*up),g=c.getContext('2d')!;g.imageSmoothingQuality='high';g.drawImage(raw,0,0,c.width,c.height);return c;})():raw;
     const ci=canvases.current.push(part)-1;const ts=performance.now();
     try{const got=await session.current.recognize(part,lang,i);lines.push(...got.map(l=>({...l,canvasIndex:ci})));times[`page${i+1}${parts.length>1?'.'+(ci):''}`]=Math.round(performance.now()-ts);}
     catch(e){if((e as Error).message==='CANCELLED')throw e;setPages(ps=>ps.map((p,k)=>k===i?{...p,status:'failed',error:'Reading this photo failed. Try a clearer photo, then scan again.'}:p));}
    }
    setPages(ps=>ps.map((p,k)=>k===i&&p.status!=='failed'?{...p,status:'done'}:p));
   }
   setStage({key:'structure',label:STAGE_LABEL.structure});
   const parsed=parseMcqLines(lines,{lowConfidence:scan.lowConfidence});times.total=Math.round(performance.now()-t0);setTiming(times);
   const built=buildCards(lines,parsed);setCards(built);setUnassigned(parsed.unassigned);
   setStage({key:'ready',label:STAGE_LABEL.ready});setStep('review');void checkDuplicates(built);
   if(!built.length)setError('No numbered questions were found. Check the crop and rotation, or paste the text instead.');
  }catch(e){if((e as Error).message!=='CANCELLED')setError('Scanning stopped: '+((e as Error).message||'unknown error')+'. Your photos are still here — try again.');setStep('capture');}
 }
 function fromText(){const parsed=parseMcqText(paste,{lowConfidence:scan.lowConfidence});canvases.current=[];const built=buildCards([],parsed);setCards(built);setUnassigned(parsed.unassigned);setStep('review');void checkDuplicates(built);
  if(!built.length)setError('No numbered questions were found in the text. Each question should start with a number like ১। or 1.');}
 const patchCard=(id:string,fn:(c:Card)=>Card)=>setCards(cs=>cs.map(c=>c.clientId===id?fn(c):c));
 function merge(i:number){setCards(cs=>{if(i+1>=cs.length)return cs;const a=cs[i],b=cs[i+1];
  const opts=a.content.options.map((o,k)=>isDocEmpty(o.body)?b.content.options[k]:o);
  const stem={v:1 as const,blocks:[...a.content.stem.blocks,...b.content.stem.blocks]};
  const m={...a,content:{...a.content,stem,options:opts},warnings:[...new Set([...a.warnings,'MERGED'])],candidate:a.candidate??b.candidate};return [...cs.slice(0,i),m,...cs.slice(i+2)];});}
 async function attachDiagram(rect:Rect){
  if(!diagramFor)return;const src=canvases.current[diagramFor.page];if(!src)return;setBusy(true);
  try{const c=cropTo(src,rect.x,rect.y,rect.w,rect.h,1600);const alt=window.prompt('Describe the diagram briefly (for accessibility)','Diagram')??'Diagram';
   const blob=await encodeForUpload(c,{maxKb:qb.maxImageKb,png:true});const m=await uploadQuestionImage(blob,alt);
   patchCard(diagramFor.card,c2=>({...c2,content:{...c2.content,stimulusMedia:[...(c2.content.stimulusMedia??[]),{id:m.id,alt}]}}));setDiagramFor(null);}
  catch(e){setError((e as Error).message);}finally{setBusy(false);}
 }
 const selected=cards.filter(c=>c.selected);
 const readyCount=selected.filter(c=>questionIssues(cleanContent(c.content)).length===0).length;
 async function importSelected(){
  if(!selected.length)return;setBusy(true);setError('');
  const chunks:Card[][]=[];for(let i=0;i<selected.length;i+=20)chunks.push(selected.slice(i,i+20));
  let created=0,ready=0;
  try{
   let sourceIds:string[]=[];
   if(scan.keepSourcePages&&canvases.current.length){for(const c of canvases.current.slice(0,10)){const b=await encodeForUpload(c,{maxKb:Math.max(qb.maxImageKb,800)});sourceIds.push((await uploadQuestionImage(b,'Source page')).id);}}
   for(let k=0;k<chunks.length;k++){
    opIds.current[k]=opIds.current[k]??uid();
    const r=await managementCommand<{created:number;ready:number}>('question-import',{batchId,subjectId,unitId:unitId||null,
     items:chunks[k].map(c=>({clientId:c.clientId,content:cleanContent(c.content),answerConfirmed:!!c.content.answer,...(c.unitId&&c.unitId!==unitId?{unitId:c.unitId}:{})})),
     meta:{language:lang,engine:mode==='text'?'pasted text':OCR_ENGINE_LABEL,pages:mode==='text'?0:pages.length,source:source.trim(),
      stats:{questions:selected.length,ms:timing.total??0,...(sourceIds.length?{sourceMediaIds:sourceIds}:{})}}},opIds.current[k]);
    created+=r.created;ready+=r.ready;sourceIds=[];
   }
   setResult({created,ready});setStep('done');session.current?.cancel();session.current=null;canvases.current=[];
   onDone(`Imported ${created} question(s) as drafts (${ready} complete).`);
  }catch(e){setError(friendlyError((e as Error).message)+' — nothing is lost; press Import again to retry (already-saved parts are not duplicated).');}finally{setBusy(false);}
 }
 if(!scan.enabled)return <div className="portal-alert" role="status">Scan & Import is turned off in Settings → Feature settings.</div>;
 return <div className="ss">
  {step==='capture'&&<>
   <div className="ss-setup">
    <label>Chapter for imported questions<select value={unitId} onChange={e=>setUnitId(e.target.value)}><option value="">No chapter (set later)</option>{chapters.map(c=><option key={c.id} value={c.id}>{c.title}</option>)}</select></label>
    <label>Language<select value={lang} onChange={e=>setLang(e.target.value as OcrLanguage)}><option value="ben+eng">বাংলা + English</option><option value="ben">বাংলা</option><option value="eng">English</option></select></label>
    <label className="ss-wide">Source (optional)<input maxLength={160} value={source} onChange={e=>setSource(e.target.value)} placeholder="e.g. Test paper, Dhaka Board 2024"/></label>
   </div>
   <div className="v4-segment" role="tablist" aria-label="Import from"><button type="button" role="tab" aria-selected={mode==='photo'} className={mode==='photo'?'is-on':''} onClick={()=>setMode('photo')}>Photos</button><button type="button" role="tab" aria-selected={mode==='text'} className={mode==='text'?'is-on':''} onClick={()=>setMode('text')}>Paste text</button></div>
   {mode==='photo'?<>
    <div className={'ss-drop'+(pages.length?' has-pages':'')} onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();void addFiles([...e.dataTransfer.files]);}}>
     <p><strong>Take or choose photos of printed MCQ pages.</strong> Hold the phone flat above the page, fill the frame, good light, no shadow. On a computer you can also drag photos here or paste a screenshot.</p>
     <div className="ss-drop-actions"><button type="button" className="portal-primary" onClick={()=>cam.current?.click()}>📷 Take photo</button><button type="button" className="portal-secondary" onClick={()=>gallery.current?.click()}>Choose from gallery</button></div>
     <input ref={cam} type="file" accept="image/*" capture="environment" hidden onChange={e=>{void addFiles([...(e.target.files??[])]);e.target.value='';}}/>
     <input ref={gallery} type="file" accept="image/jpeg,image/png,image/webp" multiple hidden onChange={e=>{void addFiles([...(e.target.files??[])]);e.target.value='';}}/>
     <small>Up to {scan.maxImages} photos · {scan.maxImageMb} MB each. Reading happens on this device (first use downloads about {Math.round(FIRST_LOAD_MB.core+FIRST_LOAD_MB.ben+FIRST_LOAD_MB.eng)} MB once, then it is cached).</small>
    </div>
    {pages.map((p,i)=><PageEditor key={p.id} page={p} index={i} count={pages.length} onChange={x=>patchPage(p.id,x)} onRemove={()=>setPages(ps=>{p.bitmap.close();return ps.filter(x=>x.id!==p.id);})}
     onMove={d=>setPages(ps=>{const a=[...ps];const j=i+d;[a[i],a[j]]=[a[j],a[i]];return a;})}/>)}
    {error&&<div className="portal-alert" role="alert">{error}</div>}
    <div className="v4-sticky-actions"><button type="button" className="portal-secondary" onClick={onClose}>Cancel</button><button type="button" className="portal-primary" disabled={!pages.length} onClick={()=>void scanAll()}>Read {pages.length||''} photo{pages.length===1?'':'s'}</button></div>
   </>:<>
    <label className="ss-paste">Paste question text (one question per number, options as ক./খ. or a)/b))<textarea rows={10} value={paste} onChange={e=>setPaste(e.target.value)} placeholder={'১। প্রশ্ন…\nক. …\nখ. …\nগ. …\nঘ. …'}/></label>
    {error&&<div className="portal-alert" role="alert">{error}</div>}
    <div className="v4-sticky-actions"><button type="button" className="portal-secondary" onClick={onClose}>Cancel</button><button type="button" className="portal-primary" disabled={!paste.trim()} onClick={fromText}>Structure questions</button></div>
   </>}
  </>}
  {step==='scanning'&&<div className="ss-progress" role="status" aria-live="polite">
   <div className="ss-spinner" aria-hidden="true"/><h4>{stage?.label??STAGE_LABEL.prepare}</h4>
   <p>Photo {pageNo} of {pages.length}{typeof stage?.progress==='number'&&stage.key!=='prepare'?` · ${Math.round(stage.progress*100)}%`:''}</p>
   <p className="studio-hint">Reading happens on this phone or computer. Large pages can take a minute on older phones. You can keep this screen open.</p>
   <button type="button" className="portal-secondary" onClick={()=>{session.current?.cancel();session.current=null;setStep('capture');}}>Cancel</button></div>}
  {step==='review'&&<>
   <div className="ss-summary" role="status"><strong>{cards.length} question{cards.length===1?'':'s'} found</strong> · {selected.length} selected · {readyCount} complete
    {cards.some(c=>c.duplicates.length)&&<> · {cards.filter(c=>c.duplicates.length).length} possible duplicate(s) unselected</>}
    {timing.total?<small> · read in {(timing.total/1000).toFixed(1)} s</small>:null}</div>
   <p className="studio-hint">Compare each card with its photo crop and fix any mistakes. <b>Correct answers are never guessed</b> — choose ✓ yourself (or confirm a printed-key suggestion). Questions without a confirmed answer are saved as incomplete drafts and cannot be used in papers until completed.</p>
   <div className="v4-segment ss-mobile-toggle" role="tablist" aria-label="Review view"><button type="button" role="tab" aria-selected={mobileView==='review'} className={mobileView==='review'?'is-on':''} onClick={()=>setMobileView('review')}>Review</button><button type="button" role="tab" aria-selected={mobileView==='source'} className={mobileView==='source'?'is-on':''} onClick={()=>setMobileView('source')}>Source pages</button></div>
   <div className={'ss-review is-'+mobileView}>
    <div className="ss-sources">{canvases.current.map((c,i)=><img key={i} src={c.toDataURL('image/jpeg',0.7)} alt={`Source page part ${i+1}`}/>)}{!canvases.current.length&&<p className="studio-hint">Pasted text has no photo.</p>}</div>
    <ol className="ss-cards">{cards.map((c,i)=>{const issues=questionIssues(cleanContent(c.content));return <li key={c.clientId} className={'ss-card'+(c.selected?'':' is-off')}>
     <div className="ss-card-head"><label className="v4-switch"><input type="checkbox" checked={c.selected} onChange={e=>patchCard(c.clientId,x=>({...x,selected:e.target.checked}))}/><span>Import #{c.number??i+1}</span></label>
      <span className={'ss-status '+(issues.length?'is-warn':'is-ok')}>{issues.length?`${issues.length} to fix`:'Complete'}</span></div>
     {c.crop&&/* eslint-disable-next-line @next/next/no-img-element */<img className="ss-crop" src={c.crop} alt={`Photo crop of question ${c.number??i+1}`}/>}
     {c.warnings.length>0&&<ul className="ss-warnings">{c.warnings.map(w=><li key={w}><span aria-hidden="true">⚠</span> {PARSE_WARNING_TEXT[w as keyof typeof PARSE_WARNING_TEXT]??(w==='MERGED'?'Merged with the next card — check the text.':w)}</li>)}</ul>}
     {c.duplicates.length>0&&<p className="qb-warn">A question with the same text and options already exists in this subject (unselected). Select it only if it is genuinely different.</p>}
     {!c.open?<div className="ss-card-preview" onClick={()=>patchCard(c.clientId,x=>({...x,open:true}))}>
      {c.content.stimulus&&<div className="qb-preview-stimulus"><RichView doc={c.content.stimulus}/></div>}
      <RichView doc={c.content.stem}/><ol className="ss-opts">{c.content.options.map((o,k)=><li key={o.id} className={c.content.answer===o.id?'is-correct':''}><b>{labels[k]}.</b> <RichView doc={o.body}/></li>)}</ol>
      <button type="button" className="portal-secondary">Edit & confirm answer</button></div>
     :<><QuestionForm content={c.content} setContent={fn=>patchCard(c.clientId,x=>({...x,content:fn(x.content)}))} settings={qb} answerCandidate={c.candidate}
       onConfirmCandidate={()=>patchCard(c.clientId,x=>({...x,content:{...x.content,answer:x.candidate as 'a',answerSource:'printed_key'}}))} busy={busy} setBusy={setBusy}/>
      <label>Chapter<select value={c.unitId} onChange={e=>patchCard(c.clientId,x=>({...x,unitId:e.target.value}))}><option value="">No chapter</option>{chapters.map(ch=><option key={ch.id} value={ch.id}>{ch.title}</option>)}</select></label>
      {issues.length>0&&<ul className="ss-warnings">{issues.map(x=><li key={x}>{issueText(x)}</li>)}</ul>}
      <div className="ss-card-actions"><button type="button" className="portal-secondary" onClick={()=>patchCard(c.clientId,x=>({...x,open:false}))}>Done</button>
       {canvases.current.length>0&&<button type="button" className="portal-secondary" onClick={()=>setDiagramFor({card:c.clientId,page:0})}>Crop diagram from photo</button>}
       {i+1<cards.length&&<button type="button" className="portal-secondary" onClick={()=>merge(i)}>Merge with next</button>}
       <button type="button" className="portal-secondary" onClick={()=>setCards(cs=>{const copy=[...cs];copy.splice(i+1,0,{clientId:uid(),number:null,content:{stem:emptyDoc(),options:OPTION_IDS.map(id=>({id:id as 'a',body:emptyDoc()})),answer:''},candidate:null,candidateSource:null,warnings:[],selected:true,crop:c.crop,unitId:c.unitId,duplicates:[],open:true});return copy;})}>Add a card below</button></div></>}
    </li>;})}</ol>
   </div>
   {unassigned.length>0&&<details className="studio-expansion"><summary>{unassigned.length} line(s) not placed in any question (headings, instructions) — check nothing important is missing</summary><ul>{unassigned.map((u,i)=><li key={i}><small>{u.reason}</small> {u.text}</li>)}</ul></details>}
   {error&&<div className="portal-alert" role="alert">{error}</div>}
   <div className="v4-sticky-actions"><button type="button" className="portal-secondary" disabled={busy} onClick={()=>setStep('capture')}>Back to photos</button>
    <button type="button" className="portal-primary" disabled={busy||!selected.length} onClick={()=>void importSelected()}>{busy?'Importing…':`Review & import ${selected.length} as drafts`}</button></div>
  </>}
  {diagramFor&&<div className="v4-sheet-backdrop"><div className="v4-sheet ss-diagram" role="dialog" aria-modal="true" aria-labelledby="dg-title"><h4 id="dg-title">Crop a diagram from the photo</h4>
   <div className="ss-controls">{canvases.current.length>1&&<label>Page<select value={diagramFor.page} onChange={e=>setDiagramFor({...diagramFor,page:Number(e.target.value)})}>{canvases.current.map((_,i)=><option key={i} value={i}>Part {i+1}</option>)}</select></label>}</div>
   <RegionCanvas source={canvases.current[diagramFor.page]} rect={null} onRect={r=>{if(r)void attachDiagram(r);}} label="Drag around the diagram to attach it"/>
   <p className="studio-hint">Drag around the diagram. It is saved privately and attached above the question.</p>
   <div className="teacher-ops-modal-actions"><button type="button" className="portal-secondary" disabled={busy} onClick={()=>setDiagramFor(null)}>Cancel</button></div></div></div>}
  {step==='done'&&result&&<div className="ss-progress" role="status"><h4>Imported {result.created} question(s) as drafts</h4><p>{result.ready} are complete and can be made active. {result.created-result.ready} need fixes (for example a confirmed answer) before they can be used in papers.</p>
   <button type="button" className="portal-primary" onClick={onClose}>Open the question list</button></div>}
 </div>;
}
export default SmartScanImport;
