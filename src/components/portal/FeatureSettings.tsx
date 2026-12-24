'use client';
import {useEffect,useState} from 'react';
import {friendlyError,managementCommand,managementRead} from '@/client/management-api';
import './v4-workspace.css';

type Field={key:string;label:string;help?:string}&({type:'bool'}|{type:'int';min:number;max:number;unit?:string}|{type:'enum';options:[string,string][]}|{type:'text';max:number;long?:boolean});
type Group={key:'admission'|'alerts'|'attendance'|'studentId'|'questionBank'|'smartScan'|'papers';title:string;bn:string;intro:string;fields:Field[]};
type Stored=Record<string,{value:Record<string,unknown>;revision:number;updatedAt:string|null}>;

export const SETTING_GROUPS:Group[]=[
 {key:'admission',title:'Admission rules',bn:'ভর্তির নিয়ম',intro:'Applied when a Student requests a batch and when the enrollment is approved. Existing enrollments are not changed.',fields:[
  {key:'oneBatchPerStudent',label:'A Student can be in only one batch',type:'bool',help:'Off (default): one Student can join several batches, and the admission fee can be full, discounted or none for each batch. Turn on to allow only one active or waiting batch per Student.'},
  {key:'requireAdmissionFee',label:'Admit only after the admission fee is paid',type:'bool',help:'The batch admission fee (set with the batch fee) must be paid in cash or online before the Student is admitted.'},
  {key:'autoAdmissionFee',label:'Add the batch admission fee automatically when a Student is assigned',type:'bool',help:'Waive or discount it from the batch page → Fee adjustments.'},
  {key:'studentIdPrefix',label:'Student ID prefix',type:'int',min:1,max:999,help:'Student IDs are the SSC exam year + a 3-digit serial (Class 9 in 2026 → SSC 2028 → 28001, 28002 …), given at the first batch and kept for life. This prefix is used only when a batch has no Class 6–10 or SSC year set (prefix 1 → 1001, 1002 …).'},
  {key:'sendLoginSms',label:'Send login ID and password by SMS when admission completes',type:'bool',help:'Needs an SMS gateway (Settings → SMS). Guardian gets the profile link; Student (or guardian) gets the login.'}]},
 {key:'alerts',title:'Alerts to Student & guardian',bn:'সতর্কবার্তা',intro:'Alerts appear in the Student portal and on the guardian link. With SMS on, the guardian primary number also gets an SMS.',fields:[
  {key:'absenceStreak',label:'Absent this many classes in a row',type:'int',min:1,max:30,unit:'classes'},
  {key:'missedExamStreak',label:'Missed this many exams in a row',type:'int',min:1,max:10,unit:'exams'},
  {key:'lowResultStreak',label:'Low result in this many exams in a row',type:'int',min:1,max:10,unit:'exams'},
  {key:'lowResultPercent',label:'Low result means below',type:'int',min:1,max:99,unit:'%'},
  {key:'lowAttendancePercent',label:'Attendance rate below',type:'int',min:1,max:99,unit:'%'},
  {key:'feeOverdue',label:'Fee overdue alert after the batch payment day',type:'bool'},
  {key:'smsGuardian',label:'Also send alerts by SMS to the guardian',type:'bool'},{key:'smsStudent',label:'Also send alerts by SMS to the Student',type:'bool'}]},
 {key:'attendance',title:'Attendance',bn:'উপস্থিতি',intro:'Roster and Student ID QR attendance. Security checks (staff login, enrolment, one record per class) are always on.',fields:[
  {key:'enabled',label:'Attendance module on',type:'bool'},{key:'rosterEnabled',label:'One-tap roster',type:'bool'},{key:'qrEnabled',label:'Student ID QR scanning',type:'bool'},
  {key:'graceMinutes',label:'Late after (minutes past start)',type:'int',min:0,max:120,unit:'min'},
  {key:'checkInBeforeMinutes',label:'Scanning opens before class',type:'int',min:0,max:240,unit:'min'},{key:'checkInAfterMinutes',label:'Scanning closes after class ends',type:'int',min:0,max:480,unit:'min'},
  {key:'autoSelectSingleSession',label:'Quick scan: pick the class automatically when the Student has exactly one class now',type:'bool'},
  {key:'autoRecordOnScan',label:'Quick scan: record immediately in that single class',type:'bool'},
  {key:'excusedInDenominator',label:'Count excused classes in the attendance rate',type:'bool',help:'Off: rate = (present+late) ÷ (present+late+absent).'},
  {key:'soundOnScan',label:'Beep on scan',type:'bool'},{key:'vibrateOnScan',label:'Vibrate on scan (Android)',type:'bool'}]},
 {key:'studentId',title:'Student ID card & QR',bn:'আইডি কার্ড',intro:'What the public QR verification page shows. Phone, address, guardian, fees and marks are never shown.',fields:[
  {key:'publicVerification',label:'Public QR verification page',type:'bool'},{key:'showAcademicLevel',label:'Show class on verification page',type:'bool'},
  {key:'nameDisplay',label:'Name shown publicly',type:'enum',options:[['full','Full name'],['first','First name only'],['initials','Initials only']]},
  {key:'cardTitle',label:'Card title',type:'text',max:60},{key:'validityNote',label:'Validity note (e.g. Valid for session 2026)',type:'text',max:120}]},
 {key:'questionBank',title:'Question bank',bn:'প্রশ্ন ব্যাংক',intro:'MCQ authoring. Exactly four options and one teacher-confirmed answer are always required.',fields:[
  {key:'enabled',label:'Question bank on',type:'bool'},{key:'optionLabels',label:'Option labels',type:'enum',options:[['bn','ক খ গ ঘ'],['en','A B C D']]},
  {key:'allowOptionImages',label:'Allow images inside options',type:'bool'},{key:'maxImageKb',label:'Max image size after compression',type:'int',min:50,max:2000,unit:'KB'}]},
 {key:'smartScan',title:'Smart Scan & Import (OCR)',bn:'ছবি থেকে প্রশ্ন',intro:'Free on-device OCR (Tesseract, Bangla + English). Photos are not sent to any outside service. Imported questions always need teacher review.',fields:[
  {key:'enabled',label:'Scan & Import on',type:'bool'},{key:'defaultLanguage',label:'Default language',type:'enum',options:[['ben+eng','Bangla + English'],['ben','Bangla'],['eng','English']]},
  {key:'maxImages',label:'Max photos per import',type:'int',min:1,max:20},{key:'maxImageMb',label:'Max photo file size',type:'int',min:1,max:25,unit:'MB'},
  {key:'maxMegapixels',label:'Max photo resolution',type:'int',min:2,max:40,unit:'MP'},{key:'lowConfidence',label:'Flag text below this OCR confidence',type:'int',min:0,max:100,unit:'%'},
  {key:'keepSourcePages',label:'Keep source photos after import',type:'bool',help:'Off (recommended): photos are discarded after import; only diagrams you attach are saved.'}]},
 {key:'papers',title:'Question papers (PDF)',bn:'প্রশ্নপত্র',intro:'Printable A4 MCQ papers with answer bubbles beside every option and a set QR.',fields:[
  {key:'headerTitle',label:'Paper header (institution name)',type:'text',max:120,help:'Empty = website title.'},
  {key:'instructions',label:'Default instructions',type:'text',max:1000,long:true},
  {key:'setLabelStyle',label:'Set labels',type:'enum',options:[['letters','A, B, … Z, AA'],['numbers','Set 01, Set 02']]},
  {key:'optionLabels',label:'Option labels on paper',type:'enum',options:[['bn','ক খ গ ঘ'],['en','A B C D']]},
  {key:'fontSizePt',label:'Font size',type:'int',min:9,max:14,unit:'pt'},{key:'bubbleSizeMm',label:'Bubble size',type:'int',min:3,max:7,unit:'mm'},
  {key:'marginMm',label:'Page margin',type:'int',min:8,max:25,unit:'mm'},{key:'showStudentFields',label:'Name / roll fields on paper',type:'bool'},
  {key:'qrOnEveryPage',label:'Set QR on every page',type:'bool'},{key:'manualGrading',label:'Manual grading assistant',type:'bool'},
  {key:'negativeMarkPercent',label:'Negative marking (% of question marks per wrong answer)',type:'int',min:0,max:100,unit:'%'}]},
];

function GroupForm({group,stored,onSaved}:{group:Group;stored:Stored[string];onSaved:()=>void}){
 const [form,setForm]=useState<Record<string,unknown>>(stored.value),[busy,setBusy]=useState(false),[msg,setMsg]=useState(''),[err,setErr]=useState('');
 const patch=Object.fromEntries(Object.entries(form).filter(([k,v])=>stored.value[k]!==v));
 async function save(){setBusy(true);setErr('');setMsg('');try{await managementCommand('settings-write',{key:group.key,patch,revision:stored.revision});setMsg('Saved.');onSaved();}
  catch(e){setErr(friendlyError((e as Error).message));}finally{setBusy(false);}}
 return <details className="studio-expansion v4-settings-group"><summary><strong>{group.title}</strong> <span lang="bn">· {group.bn}</span></summary>
  <p className="studio-hint">{group.intro}</p>
  <div className="v4-settings-fields">{group.fields.map(f=>{const v=form[f.key];const id=`set-${group.key}-${f.key}`;
   if(f.type==='bool')return <label key={f.key} className="v4-switch" htmlFor={id}><input id={id} type="checkbox" role="switch" checked={v===true} onChange={e=>setForm({...form,[f.key]:e.target.checked})}/><span>{f.label}{f.help&&<small>{f.help}</small>}</span></label>;
   if(f.type==='int')return <label key={f.key} htmlFor={id}>{f.label}<span className="v4-inline"><input id={id} type="number" inputMode="numeric" min={f.min} max={f.max} value={String(v??'')} onChange={e=>setForm({...form,[f.key]:e.target.value===''?'':Number(e.target.value)})}/>{f.unit&&<small>{f.unit}</small>}</span></label>;
   if(f.type==='enum')return <label key={f.key} htmlFor={id}>{f.label}<select id={id} value={String(v??'')} onChange={e=>setForm({...form,[f.key]:e.target.value})}>{f.options.map(([o,l])=><option key={o} value={o}>{l}</option>)}</select></label>;
   return <label key={f.key} htmlFor={id}>{f.label}{f.long?<textarea id={id} rows={3} maxLength={f.max} value={String(v??'')} onChange={e=>setForm({...form,[f.key]:e.target.value})}/>:<input id={id} maxLength={f.max} value={String(v??'')} onChange={e=>setForm({...form,[f.key]:e.target.value})}/>}{f.help&&<small>{f.help}</small>}</label>;
  })}</div>
  <div className="teacher-ops-modal-actions"><small className="studio-hint">{stored.updatedAt?`Last changed ${new Date(stored.updatedAt).toLocaleString('en-GB',{timeZone:'Asia/Dhaka'})}`:'Using defaults'}</small>
   <button type="button" className="portal-secondary" disabled={busy||!Object.keys(patch).length} onClick={()=>setForm(stored.value)}>Undo</button>
   <button type="button" className="portal-primary" disabled={busy||!Object.keys(patch).length} onClick={()=>void save()}>{busy?'Saving…':'Save'}</button></div>
  {msg&&<div className="portal-success" role="status">{msg}</div>}{err&&<div className="portal-alert" role="alert">{err}</div>}
 </details>;
}

/** Settings → Feature settings: database-driven V4 options with validated bounds and revision checks. */
export function FeatureSettings(){
 const [stored,setStored]=useState<Stored|null>(null),[error,setError]=useState(''),[version,setVersion]=useState(0);
 useEffect(()=>{let live=true;managementRead<Stored>('settings').then(s=>{if(live){setStored(s);setError('');}}).catch(e=>{if(live)setError(friendlyError((e as Error).message));});return()=>{live=false;};},[version]);
 return <section className="v4" aria-labelledby="feature-settings-title">
  <header className="v4-head"><div><span className="portal-kicker">FEATURE SETTINGS · সেটিংস</span><h3 id="feature-settings-title">Feature settings</h3>
   <p>Business rules stored in the database. Changes apply immediately without redeploying. Security rules cannot be switched off here.</p></div></header>
  {error&&<div className="portal-alert" role="alert">{error}</div>}
  {!stored&&!error&&<div className="v4-skeleton" aria-busy="true"><span/><span/></div>}
  {stored&&SETTING_GROUPS.map(g=>stored[g.key]?<GroupForm key={g.key+':'+stored[g.key].revision} group={g} stored={stored[g.key]} onSaved={()=>setVersion(v=>v+1)}/>:null)}
 </section>;
}
