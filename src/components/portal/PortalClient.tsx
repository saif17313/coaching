'use client';
import dynamic from 'next/dynamic';
import Image from 'next/image';
import {readApiJson} from '@/client/api-response.mjs';
import {ProfileAvatar} from './ProfileAvatar';
import {BrandSymbol} from '@/components/common/BrandSymbol';
import {BrandMonogram} from '@/components/common/BrandMonogram';
import {siteEditorial,siteSans} from '@/components/website/site-fonts';
import './portal-login.css';
import './portal-accessibility.css';
import './premium-portal.css';
import './management-parity.css';
import './portal-refinement.css';
import {PortalHero,PortalIcon} from './PortalPrimitives';
import {AuditLogTable} from './AuditLogTable';
import {DemoDataPanel} from './DemoDataPanel';
import {PortalScreenSlot} from './PortalScreen';
import {useEffect,useMemo,useState,useSyncExternalStore,type FormEvent} from 'react';
import Link from '@/components/common/ProgressLink';
import {PortalFocusManager} from './PortalFocusManager';
import {validateTeacherAccount,type TeacherAccount} from '@/client/teacher-account.mjs';
import {CMS_FORMS} from '@/client/cms-fields.mjs';
import {MobileBottomNav,MobileTopActions,MoreSheet} from './MobileShell';
import {WEBSITE_MENU,getWebsiteTarget} from '@/client/reference-website-nav.mjs';
import {ADMIN_ONLY_TEACHER_PAGES,HIDDEN_STUDENT_PAGES,HIDDEN_TEACHER_PAGES,REMOVED_TEACHER_PAGES,STUDENT_GROUPS,groupIn,isTabPage,sectionTabsOf,teacherGroupsFor,type TeacherAccess} from './portal-nav-groups';
import {SectionTabs} from './SectionTabs';
import {SettingsSimple} from './SettingsSimple';
import {WebsiteSimple} from './WebsiteSimple';
import {staffWebsiteTargets} from './website-tasks';
import {settingsPlan} from './settings-plan';
import {StaffAccounts} from './StaffAccounts';
import {PortalNavHub} from './PortalNavHub';
import './portal-nav-hub.css';
import {MonthPicker} from './MonthPicker';
/** Workspaces load on demand: the sign-in screen ships only the portal shell (PageSpeed). */
function WorkspaceLoading(){return <div className="portal-loading" role="status"><div className="portal-spinner"/><span>Loading…</span></div>;}
const AlertRulesPanel=dynamic(()=>import('./AlertRulesPanel').then(m=>m.AlertRulesPanel),{loading:WorkspaceLoading});
const OnlinePaymentsLog=dynamic(()=>import('./OnlinePaymentsLog').then(m=>m.OnlinePaymentsLog),{loading:WorkspaceLoading});
const SmsSettings=dynamic(()=>import('./SmsSettings').then(m=>m.SmsSettings),{loading:WorkspaceLoading});
const ScannerPhoneSettings=dynamic(()=>import('./ScannerPhoneSettings').then(m=>m.ScannerPhoneSettings),{loading:WorkspaceLoading});
const PortalCalendar=dynamic(()=>import('./PortalCalendar').then(m=>m.PortalCalendar),{loading:WorkspaceLoading});
const StudentPasswordChange=dynamic(()=>import('./StudentPasswordChange').then(m=>m.StudentPasswordChange),{loading:WorkspaceLoading});
const TeacherDataWorkspace=dynamic(()=>import('./TeacherDataWorkspace').then(m=>m.TeacherDataWorkspace),{loading:WorkspaceLoading});
const AccountSecurity=dynamic(()=>import('./AccountSecurity').then(m=>m.AccountSecurity),{loading:WorkspaceLoading});
const TeacherAccountSettings=dynamic(()=>import('./TeacherAccountSettings').then(m=>m.TeacherAccountSettings),{loading:WorkspaceLoading});
const TeacherOverview=dynamic(()=>import('./TeacherOverview').then(m=>m.TeacherOverview),{loading:WorkspaceLoading});
const DuesSimple=dynamic(()=>import('./DuesSimple').then(m=>m.DuesSimple),{loading:WorkspaceLoading});
const HomeSimple=dynamic(()=>import('./HomeSimple').then(m=>m.HomeSimple),{loading:WorkspaceLoading});
const TeacherAnnouncements=dynamic(()=>import('./TeacherAnnouncements').then(m=>m.TeacherAnnouncements),{loading:WorkspaceLoading});
const TeacherMaterials=dynamic(()=>import('./TeacherMaterials').then(m=>m.TeacherMaterials),{loading:WorkspaceLoading});
const TeacherManagement=dynamic(()=>import('./TeacherManagement').then(m=>m.TeacherManagement),{loading:WorkspaceLoading});
const WebsiteAdminStudio=dynamic(()=>import('./WebsiteAdminStudio').then(m=>m.WebsiteAdminStudio),{loading:WorkspaceLoading});
const FeeChangeCenter=dynamic(()=>import('./FeeChangeCenter').then(m=>m.FeeChangeCenter),{loading:WorkspaceLoading});
const TeacherAcademicStudio=dynamic(()=>import('./TeacherAcademicStudio').then(m=>m.TeacherAcademicStudio),{loading:WorkspaceLoading});
const TeacherFinanceStudio=dynamic(()=>import('./TeacherFinanceStudio').then(m=>m.TeacherFinanceStudio),{loading:WorkspaceLoading});
const TeacherPaymentLedger=dynamic(()=>import('./TeacherPaymentLedger').then(m=>m.TeacherPaymentLedger),{loading:WorkspaceLoading});
const StudentExperience=dynamic(()=>import('./StudentExperience').then(m=>m.StudentExperience),{loading:WorkspaceLoading});
const TeacherAttendance=dynamic(()=>import('./TeacherAttendance').then(m=>m.TeacherAttendance),{loading:WorkspaceLoading});
const BatchTimetable=dynamic(()=>import('./BatchTimetable').then(m=>m.BatchTimetable),{loading:WorkspaceLoading});
const BatchNotices=dynamic(()=>import('./BatchNotices').then(m=>m.BatchNotices),{loading:WorkspaceLoading});
const IdCardsWorkspace=dynamic(()=>import('./IdCardsWorkspace').then(m=>m.IdCardsWorkspace),{loading:WorkspaceLoading});
const StudentAttendanceSummary=dynamic(()=>import('./IdCardsWorkspace').then(m=>m.StudentAttendanceSummary),{loading:WorkspaceLoading});
const StudentIdCardPanel=dynamic(()=>import('./StudentIdCard').then(m=>m.StudentIdCardPanel),{loading:WorkspaceLoading});
const FeatureSettings=dynamic(()=>import('./FeatureSettings').then(m=>m.FeatureSettings),{loading:WorkspaceLoading});
const TodayPanel=dynamic(()=>import('./TodayPanel').then(m=>m.TodayPanel),{loading:WorkspaceLoading});
const AlertsCenter=dynamic(()=>import('./GuardianAlerts').then(m=>m.AlertsCenter),{loading:WorkspaceLoading});
const CashClose=dynamic(()=>import('./OfficeFinance').then(m=>m.CashClose),{loading:WorkspaceLoading});
const CollectionCounter=dynamic(()=>import('./OfficeFinance').then(m=>m.CollectionCounter),{loading:WorkspaceLoading});
const PaymentInbox=dynamic(()=>import('./OfficeFinance').then(m=>m.PaymentInbox),{loading:WorkspaceLoading});
const QuickAdmission=dynamic(()=>import('./QuickAdmission').then(m=>m.QuickAdmission),{loading:WorkspaceLoading});
const StudentAdmissionForm=dynamic(()=>import('./StudentAdmissionForm').then(m=>m.StudentAdmissionForm),{loading:WorkspaceLoading});
const ExamStudioLauncher=dynamic(()=>import('./ExamStudioLauncher').then(m=>m.ExamStudioLauncher),{loading:WorkspaceLoading});

const mobileSnapshot=()=>window.matchMedia('(max-width:900px)').matches;
const subscribeMobile=(listener:()=>void)=>{const media=window.matchMedia('(max-width:900px)');media.addEventListener('change',listener);return()=>media.removeEventListener('change',listener);};
type Role='teacher'|'student';
type User={role:Role;userId:string;mustChangePassword?:boolean;access?:TeacherAccess};
const accessOf=(value:unknown):TeacherAccess|undefined=>value==='admin'||value==='staff'?value:undefined;
type PageDescriptor={id:string;label:string;category:string;path?:string;batch?:boolean};
const teacherPages:PageDescriptor[]=[
 {id:'overview',label:'হোম',category:'Workspace',path:'/api/v1/teacher/overview'},
 {id:'students',label:'ছাত্র',category:'Management',path:'/api/v1/teacher/students'},
 {id:'batches',label:'ব্যাচ',category:'Management',path:'/api/v1/teacher/batches'},
 {id:'enrollments',label:'Batch requests',category:'Management',path:'/api/v1/teacher/enrollments'},
 {id:'admission',label:'নতুন ভর্তি',category:'Management'},
 {id:'idcards',label:'ID cards & QR',category:'Management'},
 {id:'alerts',label:'Alerts & follow-up',category:'Management'},
 {id:'attendance',label:'Attendance',category:'Academics'},
 {id:'timetable',label:'রুটিন',category:'Academics'},
 {id:'notices',label:'নোটিশ',category:'Academics'},
 {id:'questions',label:'Question bank, OMR & exams',category:'Academics'},
 {id:'subjects',label:'বিষয়',category:'Academics',path:'/api/v1/teacher/batches/{batch}/subjects',batch:true},
 {id:'syllabus',label:'সিলেবাস',category:'Academics',batch:true},
 {id:'routine',label:'এক ব্যাচের রুটিন',category:'Academics',path:'/api/v1/teacher/batches/{batch}/routine',batch:true},
 {id:'calendar',label:'ছুটি ও তারিখ',category:'Academics'},
 {id:'materials',label:'নোট (PDF)',category:'Academics',path:'/api/v1/teacher/batches/{batch}/materials',batch:true},
 {id:'announcements',label:'ব্যাচের ঘোষণা',category:'Academics',path:'/api/v1/teacher/batches/{batch}/announcements',batch:true},
 {id:'collect',label:'টাকা নিন',category:'Operations'},
 {id:'dues',label:'কার বকেয়া',category:'Operations'},
 {id:'cashclose',label:'দিন শেষের হিসাব',category:'Operations'},
 {id:'fees',label:'ফি ঠিক করুন',category:'Operations'},
 {id:'ledger',label:'সব পেমেন্ট ও রসিদ',category:'Operations'},
 {id:'verify-payments',label:'অনলাইন পেমেন্ট মিলান',category:'Operations'},
 {id:'plans',label:'ব্যাচের মাসিক ফি',category:'Operations',batch:true},
 {id:'finance',label:'আয়-খরচের হিসাব',category:'Operations',batch:true},
 {id:'expenses',label:'খরচ',category:'Operations',batch:true},
 {id:'dues-batch',label:'ব্যাচ ধরে বকেয়া',category:'Operations',batch:true},
 {id:'website',label:'ওয়েবসাইট',category:'Website'},
 {id:'settings',label:'সেটিং',category:'Account'},
 {id:'audit',label:'কে কী বদলেছে',category:'Account',path:'/api/v1/teacher/audit-logs'},
];
const studentPages:PageDescriptor[]=[
 {id:'dashboard',label:'হোম',category:'Workspace',path:'/api/v1/student/dashboard'},
 {id:'batches',label:'আমার ব্যাচ',category:'Learning',path:'/api/v1/student/batches'},
 {id:'subjects',label:'বিষয় ও সিলেবাস',category:'Learning',batch:true},
 {id:'exams',label:'পরীক্ষা',category:'Learning',path:'/api/v1/student/batches/{batch}/exams',batch:true},
 {id:'routine',label:'রুটিন',category:'Learning'},
 {id:'calendar',label:'ছুটি ও তারিখ',category:'Learning'},
 {id:'materials',label:'নোট (PDF)',category:'Learning',path:'/api/v1/student/batches/{batch}/materials',batch:true},
 {id:'announcements',label:'নোটিশ',category:'Learning',path:'/api/v1/student/batches/{batch}/announcements',batch:true},
 {id:'results',label:'ফল',category:'Progress',path:'/api/v1/student/results'},
 {id:'progress',label:'কেমন করছি',category:'Progress',path:'/api/v1/student/progress'},
 {id:'selfexams',label:'নিজে অনুশীলন',category:'Progress'},
 {id:'attendance',label:'আমার হাজিরা',category:'Progress'},
 {id:'myform',label:'ভর্তির তথ্য',category:'Account'},
 {id:'idcard',label:'আমার ID কার্ড',category:'Account'},
 {id:'notifications',label:'বার্তা',category:'Account',path:'/api/v1/student/notifications'},
 {id:'billing',label:'মাস ধরে হিসাব',category:'Account',path:'/api/v1/student/billing'},
 {id:'dues',label:'ফি ও বকেয়া',category:'Account'},
 {id:'payments',label:'আমার পেমেন্ট',category:'Account'},
 {id:'profile',label:'প্রোফাইল ও পাসওয়ার্ড',category:'Account',path:'/api/v1/student/profile'},
];
function dataError(json:unknown,status:number):string{
 if(json&&typeof json==='object'&&!Array.isArray(json)){
  const e=Reflect.get(json,'error');const code=e&&typeof e==='object'?Reflect.get(e,'code'):null;
  if(status===401 && code!=='INVALID_CREDENTIALS')return 'Your session has expired. Please sign in again.';
  if(typeof code==='string')return code.replaceAll('_',' ').toLowerCase();
 }
 if(status===401)return 'Your session has expired. Please sign in again.';
 if(status===403)return 'This account does not have access.';
 return `Request failed (HTTP ${status}).`;
}
async function api(path:string,options:RequestInit={}){
 const method=options.method||'GET';
 const res=await fetch(path,{...options,credentials:'same-origin',cache:'no-store',headers:{...(method!=='GET'?{'x-musa-ui':'1'}:{}),...(options.headers||{})}});
 const type=res.headers.get('content-type')||'';
 const json:unknown=type.includes('application/json')?await readApiJson(res):null;
 if(!res.ok)throw new Error(dataError(json,res.status));
 if(!json||typeof json!=='object'||Reflect.get(json,'success')!==true)throw new Error('Unexpected server response.');
 return Reflect.get(json,'data') as unknown;
}
async function change(path:string,body:unknown,method='POST'){
 return api(path,{method,headers:{'Content-Type':'application/json','Idempotency-Key':crypto.randomUUID()},body:JSON.stringify(body)});
}
function obj(x:unknown):Record<string,unknown>{return x&&typeof x==='object'&&!Array.isArray(x)?x as Record<string,unknown>:{};}
function printable(value:unknown):string{
 if(value===null||value===undefined)return '—';
 if(typeof value==='boolean')return value?'Yes':'No';
 if(typeof value==='string')return value.length>140?value.slice(0,137)+'…':value;
 if(typeof value==='number')return new Intl.NumberFormat('en-BD').format(value);
 if(Array.isArray(value))return `${value.length} entries`;
 if(typeof value==='object')return 'View details';return String(value);
}
function label(key:string){return key.replace(/([A-Z])/g,' $1').replace(/[_-]/g,' ').replace(/^./,v=>v.toUpperCase()).replace(/Minor$/,'(minor units)');}
function valueRows(data:unknown):Record<string,unknown>[]|null{
 if(Array.isArray(data))return data.filter(x=>x&&typeof x==='object'&&!Array.isArray(x));
 const d=obj(data);for(const k of ['items','rows','batches','students','enrollments','results','notifications','assignments','exams','materials','events','upcoming'])if(Array.isArray(d[k]))return (d[k] as unknown[]).filter(x=>x&&typeof x==='object'&&!Array.isArray(x)) as Record<string,unknown>[];
 return null;
}
function DataTable({data}:{data:unknown}){
 const rows=valueRows(data);const [expanded,setExpanded]=useState<string|null>(null);
 if(rows){
  if(rows.length===0)return <div className="portal-empty"><span>◎</span><h3>No records yet</h3><p>Nothing has been returned for this section.</p></div>;
  const keys=Object.keys(rows[0]).filter(k=>!['studentId','teacherId','ownerId'].includes(k)).slice(0,7);
  return <div className="portal-table-scroll" role="region" aria-label="Scrollable records" tabIndex={0}><table className="portal-table m-cards"><thead><tr>{keys.map(k=><th key={k}>{label(k)}</th>)}<th>Details</th></tr></thead><tbody>{rows.map((item,i)=><tr key={String(item.id||i)}>{keys.map(k=><td key={k} data-label={label(k)} title={typeof item[k]==='string'?String(item[k]):undefined}>{printable(item[k])}</td>)}<td className="m-row-actions"><button className="portal-text-button" onClick={()=>setExpanded(expanded===String(i)?null:String(i))} aria-expanded={expanded===String(i)}> {expanded===String(i)?'Hide':'View'} </button>{expanded===String(i)&&<div className="portal-row-detail">{Object.entries(item).map(([key,value])=><div key={key}><b>{label(key)}</b><span>{typeof value==='object'?JSON.stringify(value):printable(value)}</span></div>)}</div>}</td></tr>)}</tbody></table></div>;
 }
 if(!data||typeof data!=='object')return <div className="portal-empty">No details are available.</div>;
 return <div className="portal-metric-grid">{Object.entries(obj(data)).slice(0,18).map(([key,value])=><div className="portal-metric" key={key}><small>{label(key)}</small>{typeof value==='object'&&value!==null?<div className="portal-metric-nested">{Object.entries(obj(value)).slice(0,10).map(([k,v])=><div key={k}><span>{label(k)}</span><b>{printable(v)}</b></div>)}</div>:<strong>{printable(value)}</strong>}</div>)}</div>;
}
function SignIn({onLogin}:{onLogin:(user:User)=>void}){
 const [email,setEmail]=useState(''),[password,setPassword]=useState(''),[show,setShow]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
 async function submit(e:FormEvent){e.preventDefault();setBusy(true);setError('');try{const x=obj(await api('/api/portal/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:email.trim(),password})}));if((x.role!=='teacher'&&x.role!=='student')||typeof x.userId!=='string')throw Error('Invalid session response');setPassword('');onLogin({role:x.role,userId:x.userId,mustChangePassword:x.mustChangePassword===true,access:accessOf(x.access)});}catch(err){setError((err as Error).message);}finally{setBusy(false);}}
 return <div className={`portal-login-screen lx ${siteEditorial.variable} ${siteSans.variable}`}>
  <aside className="lx-art" aria-label="Basic Math">
   <Image className="lx-art-img" src="/portal/login-3d-1600.webp" alt="" fill sizes="(max-width: 900px) 100vw, 50vw" preload fetchPriority="high"/>
   <Link href="/" className="lx-brand"><BrandMonogram size={44} tile/><span>Basic Math<small>Academic care · Student success</small></span></Link>
   <div className="lx-art-copy"><span className="lx-eyebrow">Your learning space</span><p className="lx-quote">Make room for <em>progress.</em></p><small>Learn · Grow · Achieve</small></div>
  </aside>
  <main className="lx-panel"><div className="lx-form-wrap">
   <Link href="/" className="lx-mobile-brand"><BrandMonogram size={32} tile/><span>Basic Math</span></Link>
   <span className="lx-eyebrow">Welcome back</span>
   <h1 className="lx-title">Sign in to your <em>portal</em></h1>
   <p className="lx-lede">Students use their Student ID (e.g. 28001) or email. Teachers use their email address.</p>
   <form onSubmit={submit} className="lx-form">
    <div className="lx-field"><input id="musa-email" type="text" autoCapitalize="none" spellCheck={false} autoComplete="username" value={email} onChange={e=>setEmail(e.target.value)} required maxLength={254} placeholder=" "/><label htmlFor="musa-email">Email address or Student ID</label></div>
    <div className="lx-field"><input id="musa-password" type={show?'text':'password'} autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)} required placeholder=" "/><label htmlFor="musa-password">Password</label><button type="button" className="lx-eye" onClick={()=>setShow(v=>!v)} aria-label={show?'Hide password':'Show password'} aria-pressed={show}>{show?'Hide':'Show'}</button></div>
    <Link href="/portal/recover" className="lx-forgot">First time or forgot password?</Link>
    {error&&<div className="portal-alert" role="alert">{error}</div>}
    <button type="submit" className="lx-submit" disabled={busy}>{busy?'Verifying account…':'Sign in securely'}<span aria-hidden="true">→</span></button>
   </form>
   <p className="lx-note">Only active teacher and Student accounts can sign in. Your password is never stored in the browser.</p>
   <Link href="/" className="lx-back">← Back to website</Link>
  </div></main>
 </div>;
}
export function PortalClient(){
 const [user,setUser]=useState<User|null>(null),[checking,setChecking]=useState(true),[tab,setTab]=useState(''),[batch,setBatch]=useState(''),[batches,setBatches]=useState<{id:string;name:string}[]>([]),[period,setPeriod]=useState(()=>new Date().toISOString().slice(0,7)),[offset,setOffset]=useState(0),[data,setData]=useState<unknown>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[menu,setMenu]=useState(false),[refresh,setRefresh]=useState(0),[name,setName]=useState(''),[studentName,setStudentName]=useState(''),[saved,setSaved]=useState(''),[cmsSimple,setCmsSimple]=useState(true),[cmsTarget,setCmsTarget]=useState<{id?:string;schemaKey?:string|null;sectionId?:string;surface?:'home'|'page';slug:string|null;kind:string|null;match:string|null;label:string;tab:'content'|'media'|'settings';requestId:number}>({slug:'home',kind:null,match:null,label:'Website Overview',tab:'content',requestId:0});
 const mobile=useSyncExternalStore(subscribeMobile,mobileSnapshot,()=>false);
 useEffect(()=>{const opener=(id:string)=>()=>{if(user?.role!=='teacher')return;const target=getWebsiteTarget(id);if(target){setCmsTarget(previous=>({...target,requestId:previous.requestId+1}));setTab('website');setCmsSimple(false);setMenu(false);}};const promotions=opener('global-promotional-offers'),look=opener('global-look-effects'),courses=opener('global-website-courses');window.addEventListener('educentre:open-promotions',promotions);window.addEventListener('educentre:open-look',look);window.addEventListener('educentre:open-courses',courses);return()=>{window.removeEventListener('educentre:open-promotions',promotions);window.removeEventListener('educentre:open-look',look);window.removeEventListener('educentre:open-courses',courses);};},[user?.role]);
 // A staff member arriving from a scanned Student ID verification page opens that Student's card.
 useEffect(()=>{if(user?.role!=='teacher')return;const sp=new URL(location.href).searchParams;if(sp.get('scanToken'))Promise.resolve().then(()=>setTab('idcards'));else if(sp.get('setToken'))Promise.resolve().then(()=>setTab('questions'));},[user?.role]);
 // Phones: choosing a page or field in the drawer (the Website Admin menu is portalled into it) closes the drawer; expand toggles keep it open.
 useEffect(()=>{if(!mobile||!menu)return;const close=(e:MouseEvent)=>{const hit=(e.target as HTMLElement|null)?.closest("button");if(hit&&!hit.hasAttribute("aria-expanded")&&hit.closest(".portal-sidebar .context-cms-nav,.portal-sidebar .musa-cms-sidebar-nav"))setMenu(false);};document.addEventListener("click",close);return()=>document.removeEventListener("click",close);},[mobile,menu]);
 const [teacherAccount,setTeacherAccount]=useState<TeacherAccount|null>(null),[more,setMore]=useState(false),[navOpen,setNavOpen]=useState<Set<string>>(new Set());
 useEffect(()=>{if(user?.role!=='teacher')return;let active=true;void api('/api/v1/teacher/account-profile').then(value=>{const profile=validateTeacherAccount(value,user.userId);if(active)setTeacherAccount(profile);}).catch(()=>{});return()=>{active=false;};},[user?.role,user?.userId]);
 const [sessionError,setSessionError]=useState(''),[sessionAttempt,setSessionAttempt]=useState(0);
 useEffect(()=>{let active=true;Promise.resolve().then(()=>{if(active){setChecking(true);setSessionError('');}});void fetch('/api/portal/auth/session',{cache:'no-store',credentials:'same-origin'}).then(async response=>{if(response.status===401)return;const body=await readApiJson(response);if(response.ok&&body?.data===null)return;if(!response.ok)throw Error(response.status===403?'This account is not currently authorized to enter the portal.':'Session verification is temporarily unavailable. Retry when the service is available.');const v=obj(body.data);if((v.role!=='teacher'&&v.role!=='student')||typeof v.userId!=='string')throw Error('Session verification returned an invalid response.');if(active){setUser({role:v.role,userId:v.userId,mustChangePassword:v.mustChangePassword===true,access:accessOf(v.access)});setTab(v.role==='teacher'?'overview':new URLSearchParams(window.location.search).has('payment')?'dues':'dashboard');}}).catch(e=>{if(active)setSessionError(e.message);}).finally(()=>{if(active)setChecking(false);});return()=>{active=false;};},[sessionAttempt]);
 useEffect(()=>{if(user?.role!=='teacher')return;const query=new URL(location.href).searchParams,slug=query.get('cmsPage'),sectionId=query.get('cmsSection'),key=query.get('cmsForm'),form=key?CMS_FORMS[key]:null;if(!slug||!/[a-z]/.test(slug)||!/^([a-z][a-z0-9-]{1,62})$/.test(slug))return;let active=true;void Promise.resolve().then(()=>{if(!active)return;setCmsTarget(previous=>({slug,kind:form?.kind??null,match:null,label:form?.label??'Public section',tab:'content',requestId:previous.requestId+1,id:'direct-public-section',...(form?{schemaKey:form.key}:{}),...(sectionId&&/^[0-9a-f-]{36}$/.test(sectionId)?{sectionId}:{}),surface:query.get('cmsSurface')==='home'?'home':'page'}));setTab('website');setCmsSimple(false);});return()=>{active=false;};},[user]);
 // Another page can open the Notices page with a notice filled in (timetable day, batch month).
 useEffect(()=>{if(user?.role!=='teacher')return;const open=(e:Event)=>{if((e as CustomEvent<string>).detail!=='notices')return;setTab('notices');setOffset(0);setError('');setSaved('');setMenu(false);};window.addEventListener('educentre:open-tab',open);return()=>window.removeEventListener('educentre:open-tab',open);},[user]);
 // A teacher is staff until the server says admin (the server refuses staff on every admin-only request anyway).
 const isStaff=user?.role==='teacher'&&user.access!=='admin';
 useEffect(()=>{if(user?.role!=='teacher'||user.access)return;let live=true;void fetch('/api/portal/auth/session',{cache:'no-store',credentials:'same-origin'}).then(r=>readApiJson(r)).then(b=>{const a=accessOf(obj(b?.data).access);if(live&&a)setUser(u=>u?{...u,access:a}:u);}).catch(()=>{});return()=>{live=false;};},[user?.role,user?.access]);
 const navGroups=user?.role==='student'?STUDENT_GROUPS:teacherGroupsFor(user?.access);
 const pages=user?.role==='teacher'?teacherPages:studentPages;
 const hubGroup=tab.startsWith('hub:')?navGroups.find(g=>'hub:'+g.id===tab):undefined;
 const active=pages.find(x=>x.id===tab)||pages[0];
 const staffBlocked=isStaff&&ADMIN_ONLY_TEACHER_PAGES.includes(active?.id??'');
 const isCms=active?.id==='website'&&!staffBlocked;
 const isHome=active?.id===pages[0]?.id;
 const isStudentExperience=user?.role==='student';
 const isTeacherManagement=user?.role==='teacher'&&(['students','batches','enrollments'].includes(active?.id||''));
 const isTeacherAcademic=user?.role==='teacher'&&(['subjects','syllabus','routine','assignments','exams','results'].includes(active?.id||''));
 const isTeacherMaterial=user?.role==='teacher'&&active?.id==='materials';
 const isTeacherNotice=user?.role==='teacher'&&active?.id==='announcements';
 const isTeacherFinance=user?.role==='teacher'&&(['finance','plans','dues-batch','expenses'].includes(active?.id||''));
 const isTeacherLedger=user?.role==='teacher'&&active?.id==='ledger';
 // Batch pages open on the first batch when none is chosen yet (no empty "Select a batch" screen).
 const batchSel=active?.batch?(batch||batches[0]?.id||''):batch;
 const path=useMemo(()=>{
  if(!active||!active.path)return null;
  if(active.batch&&!batchSel)return null;
  const base=active.path.replace('{batch}',encodeURIComponent(batchSel));
  if(active.id==='billing'||active.id==='finance')return base+`?billPeriod=${encodeURIComponent(period)}`;
  if(['students','batches','enrollments','notifications','audit'].includes(active.id))return base+`?limit=20&offset=${offset}`;
  return base;
 },[active,batchSel,period,offset]);
 useEffect(()=>{if(!user||user.mustChangePassword)return;const root=`/api/v1/${user.role}/batches`;api(root+'?limit=20&offset=0').then(x=>{const list=valueRows(x)||[];setBatches(list.map(v=>({id:String(v.id||v.batchId||''),name:String(v.name||v.code||v.title||'Batch')})).filter(v=>/^[0-9a-f-]{36}$/i.test(v.id)));}).catch(()=>{});},[user,tab]);
 // The sidebar shows the Student's own name (2026-12-24), read once from their profile.
 useEffect(()=>{if(user?.role!=='student'||user.mustChangePassword)return;let live=true;api('/api/v1/student/profile').then(x=>{const n=x&&typeof x==='object'&&typeof (x as {fullName?:unknown}).fullName==='string'?(x as {fullName:string}).fullName:'';if(live&&n)setStudentName(n);}).catch(()=>{});return()=>{live=false;};},[user]);
 useEffect(()=>{if(!user||user.mustChangePassword||!path||staffBlocked||isTeacherLedger||isCms||isStudentExperience||isTeacherManagement||isTeacherAcademic||isTeacherFinance||isTeacherNotice||isTeacherMaterial){return;}let ignore=false;Promise.resolve().then(()=>{if(!ignore){setBusy(true);setError('');setData(null);}});api(path).then(x=>{if(!ignore){setData(x);if(active.id==='profile')setName(String(obj(x).fullName||''));}}).catch(e=>{if(!ignore){setError(e.message);if(e.message.includes('session has expired')){setUser(null);}}}).finally(()=>{if(!ignore)setBusy(false);});return()=>{ignore=true;};},[user,path,active,isCms,isStudentExperience,isTeacherManagement,isTeacherAcademic,isTeacherFinance,isTeacherNotice,isTeacherMaterial,isTeacherLedger,staffBlocked,refresh]);
 const [signOutFailed,setSignOutFailed]=useState(false);
 /** Only the server can remove the sign-in cookie: never show the sign-in page while the session is still open. */
 async function logout(){setSignOutFailed(false);try{await api('/api/portal/auth/logout',{method:'POST'});}catch{setSignOutFailed(true);return;}setUser(null);setData(null);setTab('');setBatch('');}
 const changeTab=(next:string)=>{const id=user?.role==='teacher'?REMOVED_TEACHER_PAGES[next]??next:next;if(id==='website')setCmsSimple(true);setTab(id);setOffset(0);setError('');setSaved('');setMenu(false);};
 const navigateWebsite=(id:string)=>{const target=getWebsiteTarget(id);if(!target)return;if(isStaff&&!staffWebsiteTargets.has(id)){changeTab('website');return;}setCmsTarget(prev=>({...target,requestId:prev.requestId+1}));changeTab('website');setCmsSimple(false);};
 if(checking)return <div className="portal-checking"><div className="portal-spinner"/><p>Preparing your secure workspace…</p></div>;
 if(!user&&sessionError)return <div className="portal-boot"><div className="portal-alert" role="alert">{sessionError}</div><button className="portal-primary" onClick={()=>setSessionAttempt(x=>x+1)}>Retry session verification</button></div>;
 if(!user)return <SignIn onLogin={u=>{setUser(u);setTab(u.role==='teacher'?'overview':'dashboard');}}/>;
 if(user.mustChangePassword)return <StudentPasswordChange onComplete={()=>setUser({...user,mustChangePassword:false})} onLogout={()=>void logout()}/>;
 const navCategory=(page:PageDescriptor)=>{const g=groupIn(navGroups,page.id);if(g?.items.find(i=>i.id===page.id)?.more)return g.label+' · আরও';return g?.label??(user.role==='teacher'?'Students':page.category);};
 const labelOf=(id:string)=>pages.find(x=>x.id===id)?.label??id;
 const groupOpen=(id:string)=>navOpen.has(id)||(groupIn(navGroups,tab)?.id===id)||hubGroup?.id===id;
 const toggleGroup=(id:string)=>setNavOpen(prev=>{const next=new Set(prev);if(next.has(id))next.delete(id);else next.add(id);return next;});
 const teacherNav=<nav className="portal-nav-tree" aria-label="Main menu">{navGroups.map(g=>{const single=g.items.length===1;const open=groupOpen(g.id);const current=single?tab===g.items[0].id:hubGroup?.id===g.id;
  return <div key={g.id} className="pnt-group"><div className="pnt-row"><button onClick={()=>single?changeTab(g.items[0].id):changeTab('hub:'+g.id)} className={'portal-nav-link '+(current?'selected':'')} aria-current={current?'page':undefined}><span className="portal-nav-glyph"><PortalIcon name={g.icon}/></span>{g.label}{current&&<span className="portal-nav-indicator"/>}</button>
   {!single&&<button type="button" className="pnt-caret" aria-expanded={open} aria-label={(open?'Hide ':'Show ')+g.label+' pages'} onClick={()=>toggleGroup(g.id)}>{open?'▴':'▾'}</button>}</div>
   {!single&&open&&<div className="pnt-children">{g.items.filter(i=>!i.tab&&(!i.more||tab===i.id)).map(i=><button key={i.id} onClick={()=>changeTab(i.id)} className={'portal-nav-link '+(tab===i.id?'selected':'')} aria-current={tab===i.id?'page':undefined}>{labelOf(i.id)}</button>)}
    {g.items.some(i=>i.more)&&<button onClick={()=>changeTab('hub:'+g.id)} className="portal-nav-link pnt-more">আরও…</button>}</div>}</div>;})}</nav>;
 const groups=[...new Set(pages.map(navCategory))];
 return <div className="portal-shell"><PortalFocusManager mobile={mobile} menuOpen={menu} setMenu={setMenu}/><aside inert={mobile&&!menu} aria-hidden={mobile&&!menu?true:undefined} className={'portal-sidebar '+(menu?'portal-sidebar-open':'')}><Link href="/" className="portal-brand"><span className="portal-brand-mark"><BrandMonogram size={50} tile/></span><span>Basic Math<small>কোচিং পোর্টাল</small></span></Link><div className="portal-nav-scroll">{isCms&&user.role==='teacher'?<nav aria-label="Website administration" className="musa-cms-sidebar-nav"><div className="musa-cms-sidebar-heading">ওয়েবসাইট <small className="sr-only">Shifat&apos;s Tales menu structure</small></div><button type="button" className="musa-cms-nav-shortcut" onClick={()=>changeTab('overview')}>← শিক্ষকের পাতা</button>{!cmsSimple&&<button type="button" className="musa-cms-nav-shortcut" onClick={()=>{setCmsSimple(true);setMenu(false);}}>← ওয়েবসাইটের ৪ কাজ</button>}{(isStaff||cmsSimple?[]:WEBSITE_MENU).map((group,i)=><details className="musa-cms-nav-group" key={group.title} open={i===0?true:undefined}><summary>{group.title}<span aria-hidden="true">⌄</span></summary><div className="musa-cms-nav-children">{group.items.map(target=><button type="button" key={target.id} onClick={()=>navigateWebsite(target.id)} className={'musa-cms-nav-shortcut '+(cmsTarget.label===target.label&&cmsTarget.slug===target.slug?'selected':'')} title={target.parity==='partial'?'Opens closest existing CMS editor; dedicated reference field mapping is not yet complete.':'Open secured CMS editor'} aria-current={cmsTarget.label===target.label&&cmsTarget.slug===target.slug?'page':undefined}><span className="musa-cms-nav-dot" aria-hidden="true">◦</span>{target.label}{target.parity==='partial'&&<span className="musa-cms-nav-partial" aria-label="Some reference fields are not yet mapped">◐</span>}</button>)}</div></details>)}</nav>:user.role==='teacher'||user.role==='student'?teacherNav:groups.map(group=><div className="portal-nav-group" key={group}><div className="portal-nav-label">{group}</div>{pages.filter(x=>navCategory(x)===group).map(x=><button onClick={()=>changeTab(x.id)} key={x.id} className={'portal-nav-link '+(tab===x.id?'selected':'')} aria-current={tab===x.id?'page':undefined}><span className="portal-nav-glyph"><PortalIcon name={x.id}/></span>{x.label}{tab===x.id&&<span className="portal-nav-indicator"/>}</button>)}</div>)}</div><div className="portal-sidebar-foot"><span className="portal-user-avatar">{user.role==='teacher'?<ProfileAvatar key={teacherAccount?.avatarMediaId??'none'} src={teacherAccount?.avatarMediaId?`/api/v1/teacher/website/media/${teacherAccount.avatarMediaId}/preview`:null} name={teacherAccount?.displayName??'Teacher'} size={44}/>: 'S'}</span><div><strong>{user.role==='teacher'?(teacherAccount?.displayName||'Teacher account'):(studentName||'Student account')}</strong><small>ঢুকে আছেন</small></div><button type="button" onClick={()=>void logout()} className="portal-signout"><PortalIcon name="signout" size={17}/>বের হোন</button></div></aside>
  {menu&&<button className="portal-mobile-backdrop" aria-label="Close menu" onClick={()=>setMenu(false)}/>}
  <div className="portal-workspace"><header className={'portal-topbar'+(isHome?' is-home':'')+(isCms?' is-cms':'')}><div className="portal-top-left">{!isHome&&!isCms&&<button type="button" className="m-back m-only" onClick={()=>changeTab(pages[0].id)} aria-label={`Back to ${pages[0].label}`}><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg></button>}<button className="portal-menu-trigger" onClick={()=>setMenu(!menu)} aria-label="Open navigation" aria-expanded={menu}>☰</button>{isHome&&<span className="m-brand m-only"><BrandSymbol size={34}/><span>Basic Math<small>{user.role==='teacher'?'শিক্ষকের পাতা':'ছাত্রের পাতা'}</small></span></span>}<div className="portal-top-title"><span className="portal-top-eyebrow">{isCms?'ওয়েবসাইট':user.role==='teacher'?'শিক্ষকের পাতা':'ছাত্রের পাতা'}</span><strong>{isCms?(cmsSimple?'ওয়েবসাইট':cmsTarget.label):hubGroup?.label||active?.label||'Portal'}</strong></div></div><div className="portal-top-actions">{user.role==='teacher'&&<div className="portal-workspace-switch" role="group" aria-label="Switch teacher workspace"><button type="button" aria-pressed={tab!=='website'} className={tab!=='website'?'is-active':''} onClick={()=>changeTab('overview')}>শিক্ষকের পাতা</button><button type="button" aria-pressed={tab==='website'} className={tab==='website'?'is-active':''} onClick={()=>changeTab('website')}>ওয়েবসাইট</button></div>}<span className="portal-online"><i/> Connected securely</span><Link href="/" target="_blank" className="portal-site-link">ওয়েবসাইট দেখুন ↗</Link><button type="button" className="portal-mobile-logout" onClick={()=>void logout()}>বের হোন</button></div>{mobile&&<MobileTopActions role={user.role} tab={tab} onNavigate={changeTab} avatar={user.role==='teacher'?<ProfileAvatar key={teacherAccount?.avatarMediaId??'none'} src={teacherAccount?.avatarMediaId?`/api/v1/teacher/website/media/${teacherAccount.avatarMediaId}/preview`:null} name={teacherAccount?.displayName??'Teacher'} size={34}/>:<ProfileAvatar src={null} name="Student" size={34}/>}/>}</header>
   <main className="portal-main"><PortalScreenSlot root={isCms?(cmsSimple?'ওয়েবসাইট':cmsTarget.label):hubGroup?.label||active?.label||'Portal'}><PortalHero className={isHome&&user.role==='teacher'?'is-home':undefined} kicker={isCms?'ওয়েবসাইট':user.role==='teacher'?'শিক্ষকের পাতা':'ছাত্রের পাতা'} title={hubGroup?hubGroup.label:isCms?'ওয়েবসাইট':active?.id==='ledger'?'ফি ও পেমেন্ট':active?.id==='overview'?'আজকের কাজ':active?.id==='students'?'ছাত্র':active?.id==='batches'&&user.role==='teacher'?'ব্যাচ':active?.label||'Dashboard'} description={hubGroup?hubGroup.intro:isCms?(cmsSimple?'ছবি, নোটিশ, ফল আর রিভিউ। রাখার আগে দেখে নেওয়া যায়।':''):active?.id==='ledger'?'সব ব্যাচের মাসিক ফি, কিস্তি আর রসিদ।':active?.id==='overview'?'বড় বোতাম চাপলেই কাজ শুরু। বাকি সব নিচে "আরও"-তে।':active?.id==='students'?'নাম বা ID দিয়ে খুঁজুন। বকেয়া থাকলে সেখান থেকেই টাকা নিন।':active?.id==='batches'&&user.role==='teacher'?'নতুন ব্যাচ খুলুন, ব্যাচের ছাত্র, ক্লাস আর ফি দেখুন।':user.role==='student'?'':''}/>
    {!isCms&&<div className="portal-toolbar">{active?.batch&&<label>ব্যাচ<select aria-label="ব্যাচ" value={batchSel} onChange={e=>{setBatch(e.target.value);setOffset(0);}}><option value="">Choose a batch</option>{batches.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></label>}{(active?.id==='billing'||active?.id==='finance'||active?.id==='plans'||(active?.id==='dues'&&user.role!=='teacher')||active?.id==='dues-batch'||active?.id==='expenses')&&<div className="mgmt-field"><span>মাস</span><MonthPicker label="Billing period" value={period} onChange={setPeriod}/></div>}{active?.id==='billing'&&<a className="portal-secondary" download href={`/api/v1/student/billing/export?billPeriod=${encodeURIComponent(period)}`}>Export CSV ↓</a>}{active?.batch&&batches.length===0&&<p className="portal-muted">No batches returned. Check enrollment or permissions.</p>}</div>}
    {user.role==='teacher'&&sectionTabsOf(tab)&&<SectionTabs tabs={sectionTabsOf(tab)!} active={tab} onPick={changeTab}/>}
    {staffBlocked?<section className="portal-panel portal-empty" role="status"><span>🔒</span><h3>Admin only</h3><p>Only the admin account can open this page. Ask the admin if you need something from it.</p></section>:hubGroup?<PortalNavHub group={hubGroup} labelOf={labelOf} onOpen={changeTab} staff={isStaff}/>:<TeacherDataWorkspace userId={user.userId} teacher={user.role==='teacher'} mode={active?.id??''}>{active?.id==='calendar'?<PortalCalendar scope={user.role==='teacher'?'teacher':'student'}/>:user.role==='student'&&active?.id==='myform'?<StudentAdmissionForm/>:user.role==='student'&&active?.id==='idcard'?<StudentIdCardPanel role="student"/>:user.role==='student'&&active?.id==='attendance'?<StudentAttendanceSummary/>:user.role==='teacher'&&active?.id==='attendance'?<TeacherAttendance/>:user.role==='teacher'&&active?.id==='timetable'?<BatchTimetable onOpenBatch={id=>{try{sessionStorage.setItem('v4.openBatch',id);}catch{}changeTab('batches');}}/>:user.role==='teacher'&&active?.id==='notices'?<BatchNotices/>:user.role==='teacher'&&active?.id==='idcards'?<IdCardsWorkspace batches={batches}/>:user.role==='teacher'&&active?.id==='alerts'?<><AlertsCenter/><AlertRulesPanel batches={batches}/></>:user.role==='teacher'&&active?.id==='admission'?<QuickAdmission onOpenIdCard={HIDDEN_TEACHER_PAGES.includes('idcards')?undefined:id=>{try{sessionStorage.setItem('v4.openStudent',id);}catch{}changeTab('idcards');}}/>:user.role==='teacher'&&active?.id==='collect'?<CollectionCounter/>:user.role==='teacher'&&active?.id==='dues'?<DuesSimple batches={batches}/>:user.role==='teacher'&&active?.id==='verify-payments'?<><PaymentInbox/><OnlinePaymentsLog/></>:user.role==='teacher'&&active?.id==='cashclose'?<CashClose/>:user.role==='teacher'&&active?.id==='fees'?<FeeChangeCenter onNavigate={changeTab}/>:user.role==='teacher'&&active?.id==='questions'?<ExamStudioLauncher role="teacher" batches={batches}/>:user.role==='student'&&active?.id==='selfexams'?<ExamStudioLauncher role="student"/>:isStudentExperience?<StudentExperience key={(active?.id||'dashboard')+':'+batchSel} mode={(active?.id||'dashboard') as 'dashboard'|'batches'|'subjects'|'routine'|'assignments'|'exams'|'materials'|'announcements'|'results'|'progress'|'notifications'|'billing'|'dues'|'payments'|'profile'|'calendar'} batchId={batchSel} batchName={batches.find(b=>b.id===batchSel)?.name||''} billPeriod={period} onNavigate={changeTab} onSelectBatch={setBatch}/>:isCms?(cmsSimple?<WebsiteSimple admin={!isStaff} onOpenEditor={navigateWebsite}/>:<><div className="web-back-bar"><button type="button" className="portal-secondary" onClick={()=>setCmsSimple(true)}>← ওয়েবসাইটের কাজ</button></div><WebsiteAdminStudio target={cmsTarget}/></>):isTeacherManagement?<TeacherManagement key={active?.id||'students'} mode={(active?.id||'students') as 'students'|'batches'|'enrollments'} onNavigate={changeTab} onSelectBatch={setBatch}/>:isTeacherAcademic&&batchSel?<TeacherAcademicStudio key={(active?.id||'subjects')+batchSel} mode={(active?.id||'subjects') as 'subjects'|'syllabus'|'routine'|'assignments'|'exams'|'results'} batchId={batchSel} onNavigate={changeTab}/>:isTeacherMaterial&&batchSel?<TeacherMaterials key={batchSel} batchId={batchSel}/>:isTeacherNotice&&batchSel?<TeacherAnnouncements key={batchSel} batchId={batchSel}/>:isTeacherFinance&&batchSel?<TeacherFinanceStudio key={(active?.id||'finance')+batchSel} mode={(active?.id==='dues-batch'?'dues':active?.id||'finance') as 'finance'|'plans'|'dues'|'expenses'} batchId={batchSel} billPeriod={period} onNavigate={changeTab}/>:user.role==='teacher'&&active?.id==='ledger'?<TeacherPaymentLedger key={batch} initialBatch={batch} batches={batches} onOpenStudent={id=>{try{sessionStorage.setItem('v4.openStudent',id);}catch{}window.dispatchEvent(new CustomEvent('educentre:open-student',{detail:id}));changeTab('idcards');}}/>:active?.id==='settings'?<SettingsSimple cards={settingsPlan(isStaff).map(c=>c.id==='audit'?{...c,open:()=>changeTab('audit')}:{...c,node:c.id==='me'?<TeacherAccountSettings teacherId={user.userId} security={<AccountSecurity role="teacher" onLogout={()=>void logout()}/>} onSaved={setTeacherAccount} onWebsiteSettings={()=>{const entry=WEBSITE_MENU.flatMap(group=>group.items).find(item=>item.tab==='settings');if(entry)navigateWebsite(entry.id);}}/>:c.id==='staff'?<StaffAccounts/>:c.id==='sms'?<SmsSettings/>:c.id==='scanner'?<ScannerPhoneSettings/>:c.id==='features'?<FeatureSettings/>:<DemoDataPanel/>})}/>:active?.id==='overview'?<HomeSimple counts={data} staff={isStaff} onNavigate={changeTab} more={<><TodayPanel onNavigate={changeTab} staff={isStaff}/><TeacherOverview counts={data} loading={busy} error={error} version={refresh} onNavigate={changeTab} onSelectBatch={setBatch} staff={isStaff}/></>}/>:!path?<div className="portal-panel portal-empty"><span>▦</span><h3>Select a batch</h3><p>Choose a batch above to load its real academic or financial records.</p></div>:<section className="portal-panel portal-data-panel" aria-live="polite">{busy?<div className="portal-loading"><div className="portal-spinner"/><span>Loading secure data…</span></div>:error?<div className="portal-alert" role="alert">{error}{error.includes('service unavailable')&&<p>Check your local database and API configuration. Write APIs also require an independently verified activation flag.</p>}</div>:active?.id==='audit'?<AuditLogTable data={data}/>:<DataTable key={path} data={data}/>}
    {!isStudentExperience&&!busy&&!error&&data!==null&&data!==undefined&&['students','batches','enrollments','notifications','audit'].includes(tab)&&<div className="portal-pagination"><button disabled={offset===0} onClick={()=>setOffset(x=>Math.max(0,x-20))}>← Previous</button><span>Showing offset {offset}</span><button disabled={(valueRows(data)||[]).length<20} onClick={()=>setOffset(x=>x+20)}>Next →</button></div>}
    {tab==='profile'&&user.role==='student'&&!busy&&!error&&<form className="portal-profile-edit" onSubmit={e=>{e.preventDefault();setSaved('');change('/api/v1/student/profile/update',{fullName:name},'PATCH').then(()=>{setSaved('Profile saved');setRefresh(x=>x+1);}).catch(e=>setSaved(e.message));}}><h3>Update my name</h3><label>Full name<input value={name} onChange={e=>setName(e.target.value)} minLength={2} maxLength={160} required/></label><button type="submit" className="portal-primary">Save profile</button>{saved&&<p role="status">{saved}</p>}</form>}</section>}</TeacherDataWorkspace>}
    {user.role==='student'&&active?.id==='profile'&&<section className="portal-panel account-security-panel"><h3>Account security</h3><AccountSecurity role="student" onLogout={()=>void logout()}/></section>}
    <div className="portal-footnote">Basic Math · Secure Coaching Workspace <span>Content and permissions are provided by your existing backend.</span></div>
   </PortalScreenSlot></main></div>
  {signOutFailed&&<div className="signout-failed" role="alert"><span>এখনও বের হওয়া যায়নি। ইন্টারনেট দেখে আবার চেষ্টা করুন।</span><button type="button" onClick={()=>void logout()}>Sign out again</button><button type="button" aria-label="Close message" onClick={()=>setSignOutFailed(false)}>×</button></div>}
  {mobile&&<MobileBottomNav role={user.role} tab={tab||pages[0].id} moreOpen={more} onNavigate={id=>{setMore(false);changeTab(id);}} onMore={()=>setMore(m=>!m)}/>}
  {mobile&&more&&<MoreSheet role={user.role} pages={user.role==='teacher'?pages.filter(p=>!HIDDEN_TEACHER_PAGES.includes(p.id)&&!isTabPage(navGroups,p.id)&&!(isStaff&&ADMIN_ONLY_TEACHER_PAGES.includes(p.id))):pages.filter(p=>!HIDDEN_STUDENT_PAGES.includes(p.id))} groupOf={navCategory} tab={tab} onNavigate={changeTab} onClose={()=>setMore(false)} onLogout={()=>{setMore(false);void logout();}}
   onWebsite={user.role==='teacher'?()=>navigateWebsite('website-overview-all-published-pages'):undefined}
   onOpenStudent={user.role==='teacher'?id=>{try{sessionStorage.setItem('v4.openStudent',id);}catch{}window.dispatchEvent(new CustomEvent('educentre:open-student',{detail:id}));changeTab('idcards');}:undefined}/>}
 </div>;
}
