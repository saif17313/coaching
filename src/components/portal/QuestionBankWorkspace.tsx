'use client';
import dynamic from 'next/dynamic';
import {useEffect,useMemo,useRef,useState} from 'react';
import {friendlyError,managementCommand,managementRead} from '@/client/management-api';
import {cameraErrorText,paperTokenFrom,startScanner,type ScannerError,type ScannerHandle} from '@/client/qr-scanner';
import {OPTION_LABELS} from '@/shared/rich-text.mjs';
import {PortalScreen} from './PortalScreen';
import {QuestionEditor,QuestionPreview,type Chapter,type ExistingQuestion,type QContent,type QSettings} from './QuestionEditor';
import {RichView,type RichDoc} from './RichTextEditor';
import type {ScanSettings} from './SmartScanImport';
import './v4-workspace.css';
import './question-bank.css';

const SmartScanImport=dynamic(()=>import('./SmartScanImport'),{ssr:false,loading:()=><div className="v4-skeleton" aria-busy="true"><span/><span/></div>});

type Syllabus={subjects:{id:string;title:string;chapters:{id:string;title:string}[]}[]};
type Q=ExistingQuestion&{subject:string;unit:string;ready:boolean;issues:string[];origin:string;updatedAt:string};
type QList={total:number;questions:Q[];counts:{active:number;draft:number;incomplete:number}};
type Settings=Record<string,{value:Record<string,unknown>;revision:number}>;
type Paper={id:string;title:string;status:string;subject:string;subjectId:string;examId:string|null;createdAt:string;sets:number;questions:number;header:Record<string,unknown>};
type PaperFull={id:string;title:string;status:string;sets:{id:string;ordinal:number;label:string;code:string;status:string;token:string}[]};
type Key={setId:string;paperId:string;title:string;label:string;code:string;status:string;paperStatus:string;examId:string|null;batchId:string;settings:{optionLabels:'bn'|'en'};
 items:{n:number;correctIndex:number;marks:number;correctBody:RichDoc|null;explanation:RichDoc|null;stem:RichDoc}[]};
type Tab='bank'|'scan'|'generate'|'papers'|'key';

/** Teacher → Question bank & papers (MCQ only): authoring, Smart Scan import, sets, PDFs, answer keys, grading. */
export function QuestionBankWorkspace({batches}:{batches:{id:string;name:string}[]}){
 // Remembers the last batch/subject on this device (never overrides an explicit choice).
 const [batchId,setBatchIdState]=useState(()=>{try{const v=localStorage.getItem('qb.batch');if(v&&batches.some(b=>b.id===v))return v;}catch{}return batches[0]?.id??'';}),[syllabus,setSyllabus]=useState<Syllabus|null>(null),[subjectId,setSubjectIdState]=useState(()=>{try{return localStorage.getItem('qb.subject')??'';}catch{return '';}});
 const setBatchId=(v:string)=>{setBatchIdState(v);try{localStorage.setItem('qb.batch',v);}catch{}};
 const setSubjectId=(v:string|((p:string)=>string))=>setSubjectIdState(prev=>{const next=typeof v==='function'?v(prev):v;try{localStorage.setItem('qb.subject',next);}catch{}return next;});
 const [settings,setSettings]=useState<Settings|null>(null),[tab,setTab]=useState<Tab>('bank'),[notice,setNotice]=useState(''),[error,setError]=useState('');
 const [keyToken,setKeyToken]=useState<string|null>(null);
 useEffect(()=>{if(!batchId&&batches[0])void Promise.resolve().then(()=>setBatchId(batches[0].id));},[batches,batchId]);
 useEffect(()=>{let live=true;managementRead<Settings>('settings').then(s=>{if(live)setSettings(s);}).catch(e=>{if(live)setError(friendlyError((e as Error).message));});
  const t=new URL(location.href).searchParams.get('setToken');if(t&&/^[A-Za-z0-9_-]{40,64}$/.test(t))void Promise.resolve().then(()=>{if(live){setKeyToken(t);setTab('key');}});
  return()=>{live=false;};},[]);
 useEffect(()=>{if(!batchId)return;let live=true;void Promise.resolve().then(()=>{if(live)setSyllabus(null);});managementRead<Syllabus>('syllabus',{batchId}).then(s=>{if(!live)return;setSyllabus(s);setSubjectId(prev=>s.subjects.some(x=>x.id===prev)?prev:s.subjects[0]?.id??'');})
  .catch(e=>{if(live)setError(friendlyError((e as Error).message));});return()=>{live=false;};},[batchId]);
 const chapters:Chapter[]=useMemo(()=>syllabus?.subjects.find(s=>s.id===subjectId)?.chapters.map(c=>({id:c.id,title:c.title}))??[],[syllabus,subjectId]);
 const qb=(settings?.questionBank?.value??{optionLabels:'bn',allowOptionImages:false,maxImageKb:600,enabled:true}) as QSettings&{enabled:boolean};
 const scan=settings?.smartScan?.value as ScanSettings|undefined;
 const TABS:[Tab,string][]=[['bank','Questions'],['scan','Scan & Import'],['generate','Make sets'],['papers','Saved papers'],['key','Answer key & grading']];
 return <section className="v4 qb" aria-labelledby="qb-title">
  <header className="v4-head"><div><span className="portal-kicker">QUESTION BANK · প্রশ্ন ব্যাংক (MCQ)</span><h3 id="qb-title">Question bank & papers</h3>
   <p>Write MCQs or import them from photos, make shuffled sets, print A4 papers with answer bubbles, and check each set’s answer key with its QR.</p></div></header>
  <div className="qb-scope">
   <label>Batch<select value={batchId} onChange={e=>setBatchId(e.target.value)}>{batches.length===0&&<option value="">No batches</option>}{batches.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
   <label>Subject<select value={subjectId} onChange={e=>setSubjectId(e.target.value)} disabled={!syllabus?.subjects.length}>{!syllabus?.subjects.length&&<option value="">No subjects</option>}{syllabus?.subjects.map(s=><option key={s.id} value={s.id}>{s.title}</option>)}</select></label>
  </div>
  {syllabus&&!syllabus.subjects.length&&<div className="portal-empty"><h3>Add a subject first</h3><p>Questions belong to a batch subject and chapter. Create them under <b>Subjects</b> and <b>Syllabus</b>.</p></div>}
  {qb.enabled===false&&<div className="portal-alert" role="status">The question bank is turned off in Settings → Feature settings.</div>}
  <nav className="qb-tabs" aria-label="Question bank sections">{TABS.map(([t,l])=><button key={t} type="button" aria-current={tab===t?'page':undefined} className={tab===t?'is-on':''} onClick={()=>{setTab(t);setNotice('');}}>{l}</button>)}</nav>
  {notice&&<div className="portal-success" role="status">{notice}</div>}{error&&<div className="portal-alert" role="alert">{error}</div>}
  {batchId&&subjectId&&settings&&<>
   {tab==='bank'&&<QuestionList key={batchId+subjectId} batchId={batchId} subjectId={subjectId} chapters={chapters} settings={qb} onScan={()=>setTab('scan')}/>}
   {tab==='scan'&&scan&&<SmartScanImport batchId={batchId} subjectId={subjectId} chapters={chapters} scan={scan} qb={qb} onDone={m=>setNotice(m)} onClose={()=>setTab('bank')}/>}
   {tab==='generate'&&<PaperGenerator batchId={batchId} subjectId={subjectId} onCreated={()=>{setTab('papers');setNotice('Sets created. Preview, then download or print.');}}/>}
   {tab==='papers'&&<SavedPapers batchId={batchId}/>}
  </>}
  {tab==='key'&&<AnswerKeyAndGrading initialToken={keyToken}/>}
 </section>;
}

function QuestionList({batchId,subjectId,chapters,settings,onScan}:{batchId:string;subjectId:string;chapters:Chapter[];settings:QSettings;onScan:()=>void}){
 const [filters,setFilters]=useState({unitId:'',status:'',ready:'',q:''}),[offset,setOffset]=useState(0),[data,setData]=useState<QList|null>(null),[version,setVersion]=useState(0);
 const [editing,setEditing]=useState<Q|'new'|null>(null),[error,setError]=useState(''),[notice,setNotice]=useState(''),[preview,setPreview]=useState<string|null>(null);
 const labels=OPTION_LABELS[settings.optionLabels]??OPTION_LABELS.bn;
 useEffect(()=>{const c=new AbortController();const t=window.setTimeout(()=>{managementRead<QList>('questions',{batchId,subjectId,...filters,q:filters.q.trim(),limit:20,offset},'teacher',c.signal)
  .then(d=>{if(!c.signal.aborted){setData(d);setError('');}}).catch(e=>{if(!c.signal.aborted)setError(friendlyError((e as Error).message));});},filters.q?300:0);
  return()=>{c.abort();window.clearTimeout(t);};},[batchId,subjectId,filters,offset,version]);
 async function act(q:Q,action:'status'|'duplicate',status?:string){setError('');setNotice('');
  try{await managementCommand('question-write',action==='status'?{action,questionId:q.id,version:q.version,data:{status}}:{action,questionId:q.id,data:{}});setNotice(action==='duplicate'?'Copy created as a draft.':`Question ${status==='active'?'activated':status==='archived'?'archived':'moved to drafts'}.`);setVersion(v=>v+1);}
  catch(e){setError(friendlyError((e as Error).message));}}
 async function openEdit(q:Q){try{const full=await managementRead<Q>('question',{questionId:q.id});setEditing(full);}catch(e){setError(friendlyError((e as Error).message));}}
 return <div className="qb-list">
  <div className="qb-actions-main"><button type="button" className="portal-primary" onClick={()=>setEditing('new')}>＋ Add manually</button><button type="button" className="portal-primary qb-scan-btn" onClick={onScan}>📷 Scan & Import</button></div>
  {data&&<div className="v4-chips"><span className="v4-chip is-present">Active <b>{data.counts.active}</b></span><span className="v4-chip">Drafts <b>{data.counts.draft}</b></span><span className="v4-chip is-late">Incomplete <b>{data.counts.incomplete}</b></span></div>}
  <div className="qb-filters">
   <label className="v4-search"><span className="sr-only">Search questions</span><input type="search" placeholder="Search question text" value={filters.q} onChange={e=>{setFilters({...filters,q:e.target.value});setOffset(0);}}/></label>
   <select aria-label="Chapter" value={filters.unitId} onChange={e=>{setFilters({...filters,unitId:e.target.value});setOffset(0);}}><option value="">All chapters</option>{chapters.map(c=><option key={c.id} value={c.id}>{c.title}</option>)}</select>
   <select aria-label="Status" value={filters.status} onChange={e=>{setFilters({...filters,status:e.target.value});setOffset(0);}}><option value="">Active + drafts</option><option value="active">Active</option><option value="draft">Drafts</option><option value="archived">Archived</option></select>
   <select aria-label="Completeness" value={filters.ready} onChange={e=>{setFilters({...filters,ready:e.target.value});setOffset(0);}}><option value="">Any</option><option value="ready">Complete</option><option value="incomplete">Needs fixing</option></select>
  </div>
  {notice&&<div className="portal-success" role="status">{notice}</div>}{error&&<div className="portal-alert" role="alert">{error}</div>}
  {!data&&!error&&<div className="v4-skeleton" aria-busy="true"><span/><span/><span/></div>}
  {data&&data.questions.length===0&&<div className="portal-empty"><h3>No questions here yet</h3><p>Add one manually or import from a photo of a printed MCQ page.</p></div>}
  <ul className="qb-cards">{data?.questions.map(q=><li key={q.id} className={'qb-card is-'+q.status}>
   <div className="qb-card-head"><span className={'qb-badge is-'+q.status}>{q.status==='active'?'Active':q.status==='draft'?'Draft':'Archived'}</span>
    {!q.ready&&<span className="qb-badge is-warn">Needs fixing</span>}{q.origin==='scan'&&<span className="qb-badge">Scanned</span>}
    <small>{q.unit||'No chapter'}{q.difficulty?` · ${q.difficulty}`:''} · {Number(q.marks)} mark{Number(q.marks)===1?'':'s'} · v{q.version}</small></div>
   <div className="qb-card-body" onClick={()=>setPreview(preview===q.id?null:q.id)}>{preview===q.id?<QuestionPreview content={q.content as QContent} labels={labels} showKey/>:<RichView doc={q.content.stem}/>}</div>
   <div className="qb-card-actions">
    <button type="button" className="portal-secondary" onClick={()=>void openEdit(q)}>Edit</button>
    {q.status!=='active'&&q.ready&&<button type="button" className="portal-secondary" onClick={()=>void act(q,'status','active')}>Activate</button>}
    {q.status==='active'&&<button type="button" className="portal-secondary" onClick={()=>void act(q,'status','draft')}>Move to drafts</button>}
    <button type="button" className="portal-secondary" onClick={()=>void act(q,'duplicate')}>Duplicate</button>
    {q.status!=='archived'?<button type="button" className="portal-secondary" onClick={()=>void act(q,'status','archived')}>Archive</button>:<button type="button" className="portal-secondary" onClick={()=>void act(q,'status','draft')}>Restore</button>}
   </div></li>)}</ul>
  {data&&data.total>20&&<div className="portal-pagination"><button disabled={offset===0} onClick={()=>setOffset(o=>Math.max(0,o-20))}>← Previous</button><span>{offset+1}–{Math.min(offset+20,data.total)} of {data.total}</span><button disabled={offset+20>=data.total} onClick={()=>setOffset(o=>o+20)}>Next →</button></div>}
  {editing&&<PortalScreen trail={[editing==='new'?'New question':'Edit question']} kicker="QUESTION BANK" title={editing==='new'?'New MCQ':'Edit MCQ'} subtitle="Four options, one correct answer. Formulas: tap ∑ Math." onBack={()=>setEditing(null)}>
   <QuestionEditor batchId={batchId} subjectId={subjectId} chapters={chapters} defaultUnitId={filters.unitId||chapters[0]?.id||''} existing={editing==='new'?null:editing} settings={settings}
    onClose={()=>{setEditing(null);setVersion(v=>v+1);}} onSaved={(m,next)=>{setNotice(m);setVersion(v=>v+1);if(!next)setEditing(null);}}/></PortalScreen>}
 </div>;
}

type Pool={units:{unitId:string|null;unit:string;ready:number;easy:number;medium:number;hard:number;notReady:number}[];settings:Record<string,unknown>};
function PaperGenerator({batchId,subjectId,onCreated}:{batchId:string;subjectId:string;onCreated:()=>void}){
 const [pool,setPool]=useState<Pool|null>(null),[exams,setExams]=useState<{id:string;title:string;maxMarks:number}[]>([]),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const [chosen,setChosen]=useState<Record<string,boolean>>({}),[quotas,setQuotas]=useState<Record<string,string>>({});
 const [form,setForm]=useState({title:'',count:'20',sets:'4',mode:'same_pool',shuffle:false,date:'',duration:'',fullMarks:'',instructions:'',examId:''});
 useEffect(()=>{let live=true;managementRead<Pool>('paper-pool',{batchId,subjectId}).then(p=>{if(live){setPool(p);setChosen(Object.fromEntries(p.units.filter(u=>u.unitId&&u.ready).map(u=>[u.unitId!,true])));}}).catch(e=>{if(live)setError(friendlyError((e as Error).message));});
  fetch(`/api/v1/teacher/batches/${batchId}/exams?limit=50&offset=0`,{cache:'no-store',credentials:'same-origin'}).then(r=>r.json()).then(b=>{const d=b?.data;const list=Array.isArray(d)?d:d?.exams??d?.items??[];
   if(live)setExams(list.filter((e:{subjectId?:string})=>!e.subjectId||e.subjectId===subjectId).map((e:{id:string;title:string;maxMarks:number})=>({id:e.id,title:e.title,maxMarks:e.maxMarks})));}).catch(()=>{});
  return()=>{live=false;};},[batchId,subjectId]);
 const units=pool?.units??[];const selectedUnits=units.filter(u=>u.unitId&&chosen[u.unitId]);
 const available=units.length&&selectedUnits.length?selectedUnits.reduce((s,u)=>s+u.ready,0):units.reduce((s,u)=>s+u.ready,0);
 const quotaSum=Object.entries(quotas).filter(([k,v])=>chosen[k]&&v).reduce((s,[,v])=>s+Number(v),0);
 async function generate(){
  setError('');const count=Number(form.count),sets=Number(form.sets);
  if(!(count>=1&&count<=200)||!(sets>=1&&sets<=200))return setError('Choose 1–200 questions and 1–200 sets.');
  if(count>available)return setError(`Only ${available} complete active question(s) are available. Add or complete questions, or reduce the count.`);
  if(quotaSum>count)return setError('Chapter quotas add up to more than the question count.');
  setBusy(true);
  const header:Record<string,unknown>={};if(form.date)header.date=form.date;if(form.duration)header.durationMinutes=Number(form.duration);if(form.fullMarks)header.fullMarks=Number(form.fullMarks);if(form.instructions.trim())header.instructions=form.instructions.trim();
  const q=Object.fromEntries(Object.entries(quotas).filter(([k,v])=>chosen[k]&&Number(v)>0).map(([k,v])=>[k,Number(v)]));
  try{await managementCommand('paper-generate',{batchId,subjectId,title:form.title.trim()||'MCQ test',count,setCount:sets,mode:form.mode,shuffleOptions:form.shuffle,
   unitIds:selectedUnits.map(u=>u.unitId),...(Object.keys(q).length?{quotas:q}:{}),...(form.examId?{examId:form.examId}:{}),header});onCreated();}
  catch(e){const m=friendlyError((e as Error).message);setError(m.includes('insufficient')?'Not enough complete active questions for this many (or for different pools per set).':m.includes('permutations')?'There are not enough different question orders for that many unique sets. Turn on option shuffling, add questions, or make fewer sets.':m);}
  finally{setBusy(false);}
 }
 return <div className="qb-gen">
  <h4>1. Question pool</h4>
  {!pool&&!error&&<div className="v4-skeleton"><span/></div>}
  {pool&&units.length===0&&<div className="portal-empty"><p>No questions in this subject yet.</p></div>}
  <ul className="qb-pool">{units.map(u=><li key={u.unitId??'none'}>
   <label className="v4-switch"><input type="checkbox" disabled={!u.unitId||!u.ready} checked={!!(u.unitId&&chosen[u.unitId])} onChange={e=>setChosen({...chosen,[u.unitId!]:e.target.checked})}/>
    <span><b>{u.unit}</b><small>{u.ready} ready{u.easy||u.medium||u.hard?` (easy ${u.easy} · medium ${u.medium} · hard ${u.hard})`:''}{u.notReady?` · ${u.notReady} not usable yet (draft or incomplete)`:''}</small></span></label>
   {u.unitId&&chosen[u.unitId]&&<label className="qb-quota">Exactly<input type="number" inputMode="numeric" min={0} max={u.ready} placeholder="any" value={quotas[u.unitId]??''} onChange={e=>setQuotas({...quotas,[u.unitId!]:e.target.value})}/></label>}
  </li>)}</ul>
  <p className="studio-hint">Only <b>active and complete</b> questions (four options, confirmed answer) can be used. Available now: <b>{available}</b>.</p>
  <h4>2. Sets</h4>
  <div className="mgmt-form-grid qb-gen-grid">
   <label className="mgmt-span">Paper title<input maxLength={160} value={form.title} onChange={e=>setForm({...form,title:e.target.value})} placeholder="e.g. Physics weekly test — Vectors"/></label>
   <label>Questions per set<input type="number" inputMode="numeric" min={1} max={200} value={form.count} onChange={e=>setForm({...form,count:e.target.value})}/></label>
   <label>Number of sets<input type="number" inputMode="numeric" min={1} max={200} value={form.sets} onChange={e=>setForm({...form,sets:e.target.value})}/></label>
   <label>Sets use<select value={form.mode} onChange={e=>setForm({...form,mode:e.target.value})}><option value="same_pool">Same questions, different order (fair)</option><option value="different_pools">Different questions per set (same chapters)</option></select></label>
   <label className="v4-switch"><input type="checkbox" checked={form.shuffle} onChange={e=>setForm({...form,shuffle:e.target.checked})}/><span>Also shuffle options<small>Questions marked “keep options in order” never shuffle.</small></span></label>
   <label>Link to exam (optional)<select value={form.examId} onChange={e=>setForm({...form,examId:e.target.value})}><option value="">Not linked</option>{exams.map(x=><option key={x.id} value={x.id}>{x.title}</option>)}</select></label>
   <label>Exam date<input type="date" value={form.date} onChange={e=>setForm({...form,date:e.target.value})}/></label>
   <label>Time (minutes)<input type="number" inputMode="numeric" min={1} max={600} value={form.duration} onChange={e=>setForm({...form,duration:e.target.value})}/></label>
   <label>Full marks<input type="number" inputMode="numeric" min={1} max={10000} value={form.fullMarks} onChange={e=>setForm({...form,fullMarks:e.target.value})}/></label>
   <label className="mgmt-span">Instructions (optional; default from Settings)<textarea rows={2} maxLength={1000} value={form.instructions} onChange={e=>setForm({...form,instructions:e.target.value})}/></label>
  </div>
  {error&&<div className="portal-alert" role="alert">{error}</div>}
  <div className="v4-sticky-actions"><button type="button" className="portal-primary" disabled={busy||!pool} onClick={()=>void generate()}>{busy?'Creating sets…':`Create ${form.sets||0} set${form.sets==='1'?'':'s'}`}</button></div>
 </div>;
}

function SavedPapers({batchId}:{batchId:string}){
 const [list,setList]=useState<Paper[]|null>(null),[open,setOpen]=useState<PaperFull|null>(null),[picked,setPicked]=useState<Record<string,boolean>>({}),[error,setError]=useState(''),[version,setVersion]=useState(0),[busy,setBusy]=useState(false);
 useEffect(()=>{let live=true;managementRead<Paper[]>('papers',{batchId}).then(p=>{if(live)setList(p);}).catch(e=>{if(live)setError(friendlyError((e as Error).message));});return()=>{live=false;};},[batchId,version]);
 async function openPaper(id:string){try{const p=await managementRead<PaperFull>('paper',{paperId:id});setOpen(p);setPicked({});}catch(e){setError(friendlyError((e as Error).message));}}
 const pdf=(kind:'paper'|'key',sets:string[],download:boolean)=>`/api/v1/teacher/papers/${open?.id}/pdf?kind=${kind}${sets.length?`&sets=${sets.join(',')}`:''}${download?'&download=1':''}`;
 async function status(s:'final'|'archived'){if(!open)return;setBusy(true);try{await managementCommand('paper-status',{paperId:open.id,status:s});await openPaper(open.id);setVersion(v=>v+1);}catch(e){setError(friendlyError((e as Error).message));}finally{setBusy(false);}}
 async function revoke(id:string){const reason=window.prompt('Why withdraw this set? (e.g. paper leaked)');if(!reason||reason.trim().length<3)return;
  try{await managementCommand('paper-set-revoke',{setId:id,reason:reason.trim()});if(open)await openPaper(open.id);}catch(e){setError(friendlyError((e as Error).message));}}
 const sel=Object.keys(picked).filter(k=>picked[k]);
 if(open)return <div className="qb-paper">
  <button type="button" className="portal-secondary" onClick={()=>setOpen(null)}>← All papers</button>
  <h4>{open.title} <span className={'qb-badge is-'+(open.status==='final'?'active':'draft')}>{open.status}</span></h4>
  <p className="studio-hint">Each set is saved exactly as generated: re-downloading prints the same order and the same QR. Student papers never contain answers; answer keys are separate files.</p>
  <div className="qb-paper-bulk"><span>{sel.length?`${sel.length} selected`:'All sets'}:</span>
   <a className="portal-primary" href={pdf('paper',sel,true)}>Download question papers (PDF)</a>
   <a className="portal-secondary" href={pdf('paper',sel,false)} target="_blank" rel="noopener">Open to print</a>
   <a className="portal-secondary" href={pdf('key',sel,true)}>Answer keys (PDF)</a></div>
  <ul className="qb-sets">{open.sets.map(s=><li key={s.id} className={s.status==='revoked'?'is-revoked':''}>
   <label className="v4-switch"><input type="checkbox" checked={!!picked[s.id]} onChange={e=>setPicked({...picked,[s.id]:e.target.checked})}/><span><b>Set {s.label}</b><small>Code {s.code}{s.status==='revoked'?' · withdrawn':''}</small></span></label>
   <span className="qb-set-actions"><a className="portal-secondary" href={pdf('paper',[s.id],true)}>Paper</a><a className="portal-secondary" href={pdf('key',[s.id],true)}>Key</a>
    {s.status==='active'&&<button type="button" className="portal-secondary" onClick={()=>void revoke(s.id)}>Withdraw</button>}</span></li>)}</ul>
  {error&&<div className="portal-alert" role="alert">{error}</div>}
  <div className="v4-sticky-actions">{open.status==='draft'&&<button type="button" className="portal-primary" disabled={busy} onClick={()=>void status('final')}>Mark as final</button>}
   {open.status!=='archived'&&<button type="button" className="portal-secondary" disabled={busy} onClick={()=>void status('archived')}>Archive paper</button>}</div>
 </div>;
 return <div className="qb-papers">
  {error&&<div className="portal-alert" role="alert">{error}</div>}
  {!list&&!error&&<div className="v4-skeleton"><span/><span/></div>}
  {list&&list.length===0&&<div className="portal-empty"><h3>No saved papers yet</h3><p>Use <b>Make sets</b> to create shuffled sets from your active questions.</p></div>}
  <ul className="qb-cards">{list?.map(p=><li key={p.id} className="qb-card"><button type="button" className="qb-card-open" onClick={()=>void openPaper(p.id)}>
   <strong>{p.title}</strong><small>{p.subject} · {p.sets} set{p.sets===1?'':'s'} × {p.questions} questions · {new Date(p.createdAt).toLocaleDateString('en-GB',{timeZone:'Asia/Dhaka'})}</small>
   <span className={'qb-badge is-'+(p.status==='final'?'active':p.status)}>{p.status}</span></button></li>)}</ul>
 </div>;
}

/** Scan a printed set QR (or type the set code) to see exactly that set's key; optional manual grading assistant. */
function AnswerKeyAndGrading({initialToken}:{initialToken:string|null}){
 const [key,setKey]=useState<Key|null>(null),[code,setCode]=useState(''),[error,setError]=useState(''),[scanning,setScanning]=useState(false),[grading,setGrading]=useState(false);
 const video=useRef<HTMLVideoElement>(null),handle=useRef<ScannerHandle|null>(null);
 const lookup=async(params:{token?:string;code?:string})=>{setError('');try{setKey(await managementRead<Key>('set-key',params));setGrading(false);}catch(e){setError(friendlyError((e as Error).message));}};
 useEffect(()=>{if(initialToken)void Promise.resolve().then(()=>lookup({token:initialToken}));},[initialToken]);// eslint-disable-line react-hooks/exhaustive-deps
 useEffect(()=>()=>handle.current?.stop(),[]);
 async function scan(){if(!video.current)return;setScanning(true);handle.current?.stop();
  handle.current=await startScanner(video.current,v=>{const t=paperTokenFrom(v);if(t){handle.current?.stop();setScanning(false);void lookup({token:t});}},c=>{setError(cameraErrorText(c as ScannerError));setScanning(false);});}
 const labels=OPTION_LABELS[key?.settings.optionLabels??'bn']??OPTION_LABELS.bn;
 return <div className="qb-key">
  <div className="qb-key-find">
   <div className={'v4-camera qb-key-camera'+(scanning?' is-live':'')}><video ref={video} muted playsInline aria-label="Camera preview"/><div className="v4-camera-frame" aria-hidden="true"/>
    {!scanning&&<div className="v4-camera-idle"><p>Scan the QR printed on a question paper.</p><button type="button" className="portal-primary" onClick={()=>void scan()}>Scan set QR</button></div>}</div>
   {scanning&&<button type="button" className="portal-secondary" onClick={()=>{handle.current?.stop();setScanning(false);}}>Stop camera</button>}
   <form className="v4-manual" onSubmit={e=>{e.preventDefault();if(/^[A-Za-z0-9]{10}$/.test(code.trim()))void lookup({code:code.trim()});else setError('The set code has 10 letters/numbers (printed under the QR).');}}>
    <label>Or type the set code<input value={code} onChange={e=>setCode(e.target.value.toUpperCase())} maxLength={10} placeholder="AB12CD34EF" autoCapitalize="characters"/></label><button className="portal-secondary">Show key</button></form>
  </div>
  {error&&<div className="portal-alert" role="alert">{error}</div>}
  {key&&<div className="qb-keyview">
   <h4>{key.title} — Set {key.label} <small>({key.code}){key.status==='revoked'?' · withdrawn':''}</small></h4>
   <p className="studio-hint">This is the stored key of exactly this printed set (shuffled order included).</p>
   <ol className="qb-key-grid">{key.items.map(i=><li key={i.n}><b>{i.n}.</b> <span className="qb-key-letter">{labels[i.correctIndex]}</span> <span className="qb-key-body">{i.correctBody&&<RichView doc={i.correctBody}/>}</span></li>)}</ol>
   <div className="v4-sticky-actions"><a className="portal-secondary" href={`/api/v1/teacher/papers/${key.paperId}/pdf?kind=key&sets=${key.setId}`} target="_blank" rel="noopener">Printable key</a>
    <button type="button" className="portal-primary" onClick={()=>setGrading(g=>!g)}>{grading?'Hide grading':'Grade a paper by hand'}</button></div>
   {grading&&<GradingAssistant k={key} labels={labels}/>}
  </div>}
 </div>;
}

function GradingAssistant({k,labels}:{k:Key;labels:string[]}){
 const [exams,setExams]=useState<{id:string;title:string;maxMarks:number}[]>([]),[examId,setExamId]=useState(k.examId??''),[rows,setRows]=useState<{studentId:string;fullName:string;admissionRoll:string;participation:string|null;resultStatus:string|null}[]>([]);
 const [studentId,setStudentId]=useState(''),[answers,setAnswers]=useState<number[]>(()=>k.items.map(()=>-1)),[msg,setMsg]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const neg=Number((k.settings as unknown as {negativeMarkPercent?:number}).negativeMarkPercent??0);
 useEffect(()=>{fetch(`/api/v1/teacher/batches/${k.batchId}/exams?limit=50&offset=0`,{cache:'no-store',credentials:'same-origin'}).then(r=>r.json()).then(b=>{const d=b?.data;const list=Array.isArray(d)?d:d?.exams??d?.items??[];
  setExams(list.map((e:{id:string;title:string;maxMarks:number})=>({id:e.id,title:e.title,maxMarks:e.maxMarks})));}).catch(()=>{});},[k.batchId]);
 useEffect(()=>{if(!examId){void Promise.resolve().then(()=>setRows([]));return;}managementRead<{rows:typeof rows}>('exam-sheet',{examId}).then(s=>setRows(s.rows)).catch(e=>setError(friendlyError((e as Error).message)));},[examId]);
 const score=useMemo(()=>{let c=0,w=0,b=0,s=0;k.items.forEach((it,i)=>{if(answers[i]===-1)b++;else if(answers[i]===it.correctIndex){c++;s+=Number(it.marks);}else{w++;s-=Number(it.marks)*neg/100;}});return {c,w,b,s:Math.max(0,Math.round(s*100)/100)};},[answers,k.items,neg]);
 async function save(submit:boolean){if(!studentId||!examId)return setError('Choose the exam and the Student.');setBusy(true);setError('');setMsg('');
  try{await managementCommand('paper-grade',{setId:k.setId,examId,studentId,answers,submit});setMsg(submit?'Saved to the exam’s marks as a draft. Review and publish results from Examinations → Results as usual.':'Grading saved (not sent to marks yet).');
   if(submit){const i=rows.findIndex(r=>r.studentId===studentId);const nx=rows.slice(i+1).find(r=>!r.resultStatus);setStudentId(nx?.studentId??'');setAnswers(k.items.map(()=>-1));}}
  catch(e){setError(friendlyError((e as Error).message));}finally{setBusy(false);}}
 return <div className="qb-grade">
  <p className="studio-hint">Copy each Student’s marked choice from their paper. Nothing is read from the paper automatically. Absent Students should be recorded as absent in the exam sheet, not graded here.</p>
  <div className="mgmt-form-grid"><label>Exam<select value={examId} onChange={e=>setExamId(e.target.value)}><option value="">Choose exam</option>{exams.map(e=><option key={e.id} value={e.id}>{e.title} (out of {e.maxMarks})</option>)}</select></label>
   <label>Student<select value={studentId} onChange={e=>{setStudentId(e.target.value);setAnswers(k.items.map(()=>-1));}}><option value="">Choose Student</option>{rows.map(r=><option key={r.studentId} value={r.studentId}>{r.fullName} · {r.admissionRoll}{r.resultStatus?` (${r.resultStatus})`:''}</option>)}</select></label></div>
  <ol className="qb-grade-grid">{k.items.map((it,i)=><li key={it.n}><b>{it.n}.</b><div role="radiogroup" aria-label={`Question ${it.n} answer`}>{labels.map((l,j)=><button key={l} type="button" role="radio" aria-checked={answers[i]===j} className={answers[i]===j?'is-on':''} onClick={()=>setAnswers(a=>a.map((x,q)=>q===i?(x===j?-1:j):x))}>{l}</button>)}</div></li>)}</ol>
  <div className="ss-summary">Correct {score.c} · Wrong {score.w} · Blank {score.b}{neg?` · negative ${neg}%`:''} → <b>Score {score.s}</b></div>
  {msg&&<div className="portal-success" role="status">{msg}</div>}{error&&<div className="portal-alert" role="alert">{error}</div>}
  <div className="v4-sticky-actions"><button type="button" className="portal-secondary" disabled={busy} onClick={()=>void save(false)}>Save grading</button><button type="button" className="portal-primary" disabled={busy} onClick={()=>{if(window.confirm(`Send score ${score.s} to this exam's marks as a draft?`))void save(true);}}>Send to marks & next Student</button></div>
 </div>;
}
