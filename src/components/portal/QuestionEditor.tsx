'use client';
import {useMemo,useRef,useState} from 'react';
import {friendlyError,managementCommand} from '@/client/management-api';
import {canvasOf,encodeForUpload,loadImageFile,uploadQuestionImage} from '@/client/image-tools';
import {OPTION_IDS,OPTION_LABELS,emptyDoc,emptyQuestion,issueText,questionIssues} from '@/shared/rich-text.mjs';
import {RichTextEditor,RichView,type RichDoc} from './RichTextEditor';
import './question-bank.css';

export type Media={id:string;alt:string;caption?:string};
export type QContent={stimulus?:RichDoc;stimulusMedia?:Media[];stem:RichDoc;stemMedia?:Media[];options:{id:'a'|'b'|'c'|'d';body:RichDoc;media?:Media}[];answer:''|'a'|'b'|'c'|'d';answerSource?:'teacher'|'printed_key';explanation?:RichDoc;lockOptions?:boolean};
export type Chapter={id:string;title:string};
export type QSettings={optionLabels:'bn'|'en';allowOptionImages:boolean;maxImageKb:number};
export type ExistingQuestion={id:string;version:number;unitId:string|null;difficulty:string|null;marks:number|string;source:string;status:string;content:QContent;answerConfirmed:boolean;usedInPapers?:number};

export const mediaUrl=(id:string)=>`/api/v1/teacher/questions/media/${id}`;
/** Removes empty optional parts so the stored content matches the database schema exactly. */
export function cleanContent(c:QContent):QContent{
 const out:QContent={stem:c.stem,options:c.options.map(o=>({id:o.id,body:o.body,...(o.media?{media:o.media}:{})})),answer:c.answer};
 const has=(d?:RichDoc)=>!!d&&d.blocks.some(b=>b.t==='p'?b.c.length>0:b.items.length>0);
 if(has(c.stimulus))out.stimulus=c.stimulus;if(c.stimulusMedia?.length)out.stimulusMedia=c.stimulusMedia;if(c.stemMedia?.length)out.stemMedia=c.stemMedia;
 if(has(c.explanation))out.explanation=c.explanation;if(c.lockOptions)out.lockOptions=true;if(c.answer&&c.answerSource)out.answerSource=c.answerSource;
 return out;
}

export function ImagePicker({label,onAdd,maxKb,busy,setBusy}:{label:string;onAdd:(m:Media)=>void;maxKb:number;busy:boolean;setBusy:(b:boolean)=>void}){
 const input=useRef<HTMLInputElement>(null),[error,setError]=useState('');
 async function pick(file:File){setError('');setBusy(true);
  try{const l=await loadImageFile(file,{maxMb:12,maxMegapixels:40});const c=canvasOf(l.width,l.height);c.getContext('2d')!.drawImage(l.bitmap,0,0);l.bitmap.close();
   const alt=window.prompt('Short description of the image (for accessibility), e.g. "Graph of velocity vs time"','')??'';
   const blob=await encodeForUpload(c,{maxKb,png:file.type==='image/png'});const m=await uploadQuestionImage(blob,alt);onAdd({id:m.id,alt:alt.slice(0,200)});}
  catch(e){setError((e as Error).message);}finally{setBusy(false);if(input.current)input.current.value='';}}
 return <span className="qb-image-pick"><button type="button" className="portal-secondary" disabled={busy} onClick={()=>input.current?.click()}>{busy?'Uploading…':label}</button>
  <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={e=>{const f=e.target.files?.[0];if(f)void pick(f);}}/>{error&&<span className="qb-warn" role="alert">{error}</span>}</span>;
}
function MediaList({items,onRemove}:{items:Media[]|undefined;onRemove:(id:string)=>void}){
 if(!items?.length)return null;
 return <ul className="qb-media">{items.map(m=><li key={m.id}>{/* eslint-disable-next-line @next/next/no-img-element */}<img src={mediaUrl(m.id)} alt={m.alt||'Question image'} loading="lazy"/><button type="button" className="portal-secondary" aria-label="Remove image" onClick={()=>onRemove(m.id)}>✕</button></li>)}</ul>;
}

/** Student-facing print preview (no answer) or the answer-key view. */
export function QuestionPreview({content,labels,showKey,number=1}:{content:QContent;labels:string[];showKey:boolean;number?:number}){
 return <div className="qb-preview">
  {(content.stimulus||content.stimulusMedia?.length)&&<div className="qb-preview-stimulus">{content.stimulus&&<RichView doc={content.stimulus}/>}{content.stimulusMedia?.map(m=>/* eslint-disable-next-line @next/next/no-img-element */<img key={m.id} src={mediaUrl(m.id)} alt={m.alt}/>)}</div>}
  <div className="qb-preview-stem"><b>{number}.</b><RichView doc={content.stem}/></div>
  {content.stemMedia?.map(m=>/* eslint-disable-next-line @next/next/no-img-element */<img key={m.id} className="qb-preview-img" src={mediaUrl(m.id)} alt={m.alt}/>)}
  <ol className="qb-preview-options">{content.options.map((o,i)=><li key={o.id} className={showKey&&content.answer===o.id?'is-correct':''}>
   <span className={'qb-bubble'+(showKey&&content.answer===o.id?' is-filled':'')} aria-hidden="true"/><b>{labels[i]}.</b><RichView doc={o.body}/>{o.media&&/* eslint-disable-next-line @next/next/no-img-element */<img src={mediaUrl(o.media.id)} alt={o.media.alt}/>}</li>)}</ol>
  {showKey&&content.explanation&&<div className="qb-preview-expl"><b>Explanation:</b><RichView doc={content.explanation}/></div>}
 </div>;
}

export function QuestionForm({content,setContent,settings,answerCandidate,onConfirmCandidate,busy,setBusy}:{content:QContent;setContent:(fn:(c:QContent)=>QContent)=>void;settings:QSettings;answerCandidate?:string|null;onConfirmCandidate?:()=>void;busy:boolean;setBusy:(b:boolean)=>void}){
 const labels=OPTION_LABELS[settings.optionLabels]??OPTION_LABELS.bn;
 const [showPassage,setShowPassage]=useState(!!(content.stimulus||content.stimulusMedia?.length));const [showExpl,setShowExpl]=useState(!!content.explanation);
 return <div className="qb-form">
  {!showPassage?<button type="button" className="qb-link" onClick={()=>setShowPassage(true)}>+ Add passage / diagram above the question (উদ্দীপক)</button>
   :<fieldset className="qb-fieldset"><legend>Passage / diagram (optional) · উদ্দীপক</legend>
    <RichTextEditor label="Passage text" value={content.stimulus} onChange={d=>setContent(c=>({...c,stimulus:d}))} placeholder="Context, data table text, or formula shared by the question"/>
    <MediaList items={content.stimulusMedia} onRemove={id=>setContent(c=>({...c,stimulusMedia:c.stimulusMedia?.filter(m=>m.id!==id)}))}/>
    {(content.stimulusMedia?.length??0)<4&&<ImagePicker label="Attach diagram / image" maxKb={settings.maxImageKb} busy={busy} setBusy={setBusy} onAdd={m=>setContent(c=>({...c,stimulusMedia:[...(c.stimulusMedia??[]),m]}))}/>}
   </fieldset>}
  <RichTextEditor label="Question · প্রশ্ন" value={content.stem} onChange={d=>setContent(c=>({...c,stem:d}))} placeholder="Type the question. Use ∑ Math for fractions, powers and roots." minRows={2}/>
  <MediaList items={content.stemMedia} onRemove={id=>setContent(c=>({...c,stemMedia:c.stemMedia?.filter(m=>m.id!==id)}))}/>
  {(content.stemMedia?.length??0)<2&&<ImagePicker label="Add image to question" maxKb={settings.maxImageKb} busy={busy} setBusy={setBusy} onAdd={m=>setContent(c=>({...c,stemMedia:[...(c.stemMedia??[]),m]}))}/>}
  <fieldset className="qb-fieldset qb-options"><legend>Options — tap ✓ to choose the correct answer · সঠিক উত্তর বাছাই করো</legend>
   {answerCandidate&&!content.answer&&<div className="qb-candidate" role="status">Printed answer key suggests <b>{labels[OPTION_IDS.indexOf(answerCandidate as 'a')]}</b>. Check it against the source and
    <button type="button" className="portal-secondary" onClick={onConfirmCandidate}>Confirm {labels[OPTION_IDS.indexOf(answerCandidate as 'a')]}</button></div>}
   {content.options.map((o,i)=><div key={o.id} className={'qb-option'+(content.answer===o.id?' is-correct':'')}>
    <button type="button" className="qb-correct" role="radio" aria-checked={content.answer===o.id} aria-label={`Mark option ${labels[i]} as the correct answer`}
     onClick={()=>setContent(c=>({...c,answer:o.id,answerSource:'teacher'}))}>{content.answer===o.id?'✓':labels[i]}</button>
    <div className="qb-option-body"><RichTextEditor compact minRows={1} label={`Option ${labels[i]}`} value={o.body} onChange={d=>setContent(c=>({...c,options:c.options.map(x=>x.id===o.id?{...x,body:d}:x)}))}/>
     {o.media&&<MediaList items={[o.media]} onRemove={()=>setContent(c=>({...c,options:c.options.map(x=>x.id===o.id?{id:x.id,body:x.body}:x)}))}/>}
     {settings.allowOptionImages&&!o.media&&<ImagePicker label="Image" maxKb={Math.min(settings.maxImageKb,300)} busy={busy} setBusy={setBusy} onAdd={m=>setContent(c=>({...c,options:c.options.map(x=>x.id===o.id?{...x,media:m}:x)}))}/>}</div>
   </div>)}
   <label className="v4-switch qb-lock"><input type="checkbox" checked={!!content.lockOptions} onChange={e=>setContent(c=>({...c,lockOptions:e.target.checked}))}/><span>Keep options in this order when sets are shuffled<small>Use for “all of the above”, “i ও ii” style options.</small></span></label>
  </fieldset>
  {!showExpl?<button type="button" className="qb-link" onClick={()=>setShowExpl(true)}>+ Add explanation (shown only in the answer key)</button>
   :<RichTextEditor label="Explanation (answer key only) · ব্যাখ্যা" value={content.explanation} onChange={d=>setContent(c=>({...c,explanation:d}))}/>}
 </div>;
}

/** Full-screen editor for a new or existing question. */
export function QuestionEditor({batchId,subjectId,chapters,defaultUnitId,existing,settings,onSaved,onClose}:{batchId:string;subjectId:string;chapters:Chapter[];defaultUnitId:string;existing:ExistingQuestion|null;settings:QSettings;onSaved:(msg:string,next:boolean)=>void;onClose:()=>void}){
 const [content,setContentState]=useState<QContent>(()=>existing?.content??(emptyQuestion() as QContent));
 const [meta,setMeta]=useState({unitId:existing?.unitId??defaultUnitId,difficulty:existing?.difficulty??'',marks:String(existing?.marks??'1'),source:existing?.source??''});
 const [busy,setBusy]=useState(false),[saving,setSaving]=useState(false),[error,setError]=useState(''),[preview,setPreview]=useState<'none'|'paper'|'key'>('none'),[dupes,setDupes]=useState<string[]>([]);
 const [formKey,setFormKey]=useState(0);
 const setContent=(fn:(c:QContent)=>QContent)=>setContentState(c=>fn(c));
 const issues=useMemo(()=>questionIssues(cleanContent(content)),[content]);
 const labels=OPTION_LABELS[settings.optionLabels]??OPTION_LABELS.bn;
 async function save(activate:boolean,next:boolean){
  setSaving(true);setError('');
  const marks=Number(meta.marks);if(!(marks>0&&marks<=100)){setSaving(false);setError('Marks must be between 0.25 and 100.');return;}
  const data={unitId:meta.unitId,difficulty:meta.difficulty,marks,source:meta.source.trim(),content:cleanContent(content),answerConfirmed:!!content.answer,status:activate?'active':'draft'};
  try{const r=await managementCommand<{id:string;possibleDuplicates:string[];ready:boolean}>('question-write',existing?{action:'update',questionId:existing.id,version:existing.version,data}:{action:'create',data:{...data,batchId,subjectId}});
   if(r.possibleDuplicates.length&&!existing){setDupes(r.possibleDuplicates);}
   onSaved(activate?'Question saved and active — it can be used in papers.':'Saved as draft.'+(r.possibleDuplicates.length?' A similar question already exists in this subject.':''),next);
   if(next){setContentState(emptyQuestion() as QContent);setFormKey(k=>k+1);setPreview('none');}
  }catch(e){setError(friendlyError((e as Error).message));}finally{setSaving(false);}
 }
 return <div className="qb-editor">
  {existing?.usedInPapers?<p className="studio-hint">Used in {existing.usedInPapers} saved paper(s). Saving creates a new version; printed sets keep their original wording and answer.</p>:null}
  <div className="qb-meta">
   <label>Chapter · অধ্যায়<select value={meta.unitId} onChange={e=>setMeta({...meta,unitId:e.target.value})}><option value="">No chapter</option>{chapters.map(c=><option key={c.id} value={c.id}>{c.title}</option>)}</select></label>
   <label>Difficulty<select value={meta.difficulty} onChange={e=>setMeta({...meta,difficulty:e.target.value})}><option value="">Not set</option><option value="easy">Easy</option><option value="medium">Medium</option><option value="hard">Hard</option></select></label>
   <label>Marks<input inputMode="decimal" value={meta.marks} onChange={e=>setMeta({...meta,marks:e.target.value})}/></label>
   <label className="qb-meta-wide">Source / board / year (optional)<input maxLength={160} value={meta.source} onChange={e=>setMeta({...meta,source:e.target.value})} placeholder="e.g. Dhaka Board 2024"/></label>
  </div>
  <QuestionForm key={formKey} content={content} setContent={setContent} settings={settings} busy={busy} setBusy={setBusy}/>
  <div className="qb-issues" aria-live="polite">{issues.length?<><b>Before it can be used in papers:</b><ul>{issues.map(i=><li key={i}>{issueText(i)}</li>)}</ul></>:<span className="qb-ok">✓ Complete — four options and a confirmed answer.</span>}</div>
  {dupes.length>0&&<div className="portal-alert" role="status">A question with the same text and options already exists in this subject. Both are kept; archive one if it is a duplicate.</div>}
  <div className="v4-segment qb-preview-tabs" role="tablist" aria-label="Preview">{(['none','paper','key'] as const).map(p=><button key={p} type="button" role="tab" aria-selected={preview===p} className={preview===p?'is-on':''} onClick={()=>setPreview(p)}>{p==='none'?'Edit':p==='paper'?'Student paper preview':'Answer key preview'}</button>)}</div>
  {preview!=='none'&&<QuestionPreview content={cleanContent(content)} labels={labels} showKey={preview==='key'}/>}
  {error&&<div className="portal-alert" role="alert">{error}</div>}
  <div className="v4-sticky-actions">
   <button type="button" className="portal-secondary" onClick={onClose} disabled={saving}>Close</button>
   <button type="button" className="portal-secondary" disabled={saving||busy} onClick={()=>void save(false,false)}>Save draft</button>
   <button type="button" className="portal-primary" disabled={saving||busy||issues.length>0} title={issues.length?'Complete the question first':undefined} onClick={()=>void save(true,false)}>{saving?'Saving…':'Save & make active'}</button>
   {!existing&&<button type="button" className="portal-secondary" disabled={saving||busy||issues.length>0} onClick={()=>void save(true,true)}>Save & add another</button>}
  </div>
 </div>;
}
export {emptyDoc};
