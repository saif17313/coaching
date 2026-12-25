'use client';
import {readApiJson} from '@/client/api-response.mjs';
import {useEffect,useMemo,useState} from 'react';
import {StudentFace} from './ProfileAvatar';
import {LIFECYCLE,validateStudentDirectory,type DirectoryStudent,type Lifecycle,type StudentDirectory} from '@/client/student-directory.mjs';
export const LIFECYCLE_LABEL:Record<Lifecycle,string>={active:'পড়ছে',inactive:'বিরতিতে',cancelled:'বাদ',completed:'শেষ করেছে'};
const ACCESS_LABEL={active:'চালু',pending:'অপেক্ষায়',disabled:'বন্ধ',rejected:'বাতিল'} as const;
const takaText=(minor:string)=>{const v=BigInt(minor);return (v/100n).toLocaleString('en-IN')+(v%100n?'.'+(v%100n).toString().padStart(2,'0'):'');};
export const LIFECYCLE_TONE:Record<Lifecycle,string>={active:'active',inactive:'pending',cancelled:'rejected',completed:'completed'};
import {PortalEmpty,PortalIcon,PortalMetric} from './PortalPrimitives';
import type {TeacherRow} from '@/client/teacher-management.mjs';
const asRow=(row:DirectoryStudent):TeacherRow=>({id:row.id,name:row.fullName,status:row.accountStatus});
function Avatar({student}:{student:DirectoryStudent}){return <StudentFace key={student.id+':'+student.photoMediaId} studentId={student.id} name={student.fullName} size={36} zoomable caption={student.admissionRoll??undefined}/>;}
function decimalMinor(value:string){const amount=BigInt(value);return (amount/100n).toString()+'.'+(amount%100n).toString().padStart(2,'0');}
function csvCell(value:unknown){const text=String(value??'');return '"'+text.replace(/^[\s\uFEFF]*([=+@\-])/,"'$1").replaceAll('"','""')+'"';}
function batchSummary(batches:{name:string;status:string}[]){const active=batches.filter(batch=>batch.status==='active').map(batch=>batch.name);return active.length?active.slice(0,2).join(', ')+(active.length>2?` +আরও ${active.length-2}টা`:''):'কোনো চালু ব্যাচ নেই';}
export function TeacherStudentDirectory({version,onOpen,onRename,onStatus,onAdd,onCreateAccount,onRefresh,onCollect}:{version:number;onCollect?:(who:{studentId:string;name:string;studentNumber:string})=>void;onAdd:()=>void;onCreateAccount:()=>void;onRefresh:()=>void;onOpen:(row:TeacherRow)=>void;onRename:(row:TeacherRow)=>void;onStatus:(row:TeacherRow,status:'active'|'disabled'|'rejected')=>void}){
 const [data,setData]=useState<StudentDirectory|null>(null),[loading,setLoading]=useState(true),[error,setError]=useState(''),[search,setSearch]=useState(''),[query,setQuery]=useState(''),[status,setStatus]=useState(''),[className,setClassName]=useState(''),[fee,setFee]=useState(''),[lifecycle,setLifecycle]=useState(''),[offset,setOffset]=useState(0),[limit,setLimit]=useState(20),[reload,setReload]=useState(0);
 useEffect(()=>{const timer=setTimeout(()=>{setQuery(search.trim());setOffset(0);},250);return()=>clearTimeout(timer);},[search]);
 useEffect(()=>{const controller=new AbortController();void Promise.resolve().then(()=>{if(!controller.signal.aborted){setLoading(true);setError('');}});
  const params=new URLSearchParams({q:query,accountStatus:status,className,feeStatus:fee,lifecycle,limit:String(limit),offset:String(offset)});
  void fetch('/api/v1/teacher/management/students?'+params,{cache:'no-store',signal:controller.signal}).then(async response=>{const body=await readApiJson(response);if(!response.ok||!body.success)throw Error(body.error?.code??'DIRECTORY_UNAVAILABLE');const next=validateStudentDirectory(body.data);if(!controller.signal.aborted)setData(next);}).catch(e=>{if(!controller.signal.aborted)setError(e.message);}).finally(()=>{if(!controller.signal.aborted)setLoading(false);});return()=>controller.abort();
 },[query,status,className,fee,lifecycle,offset,limit,version,reload]);
 const completeness=useMemo(()=>{const rows=data?.students??[],scores=rows.map(row=>[row.fullName,row.admissionRoll,row.phone,row.className,row.guardianName,row.guardianMobile].filter(Boolean).length);return {percent:scores.length?Math.round(scores.reduce((a,b)=>a+b,0)/(scores.length*6)*100):0,complete:scores.filter(score=>score===6).length,total:scores.length};},[data]);
 function exportPage(){if(!data)return;const rows=[['Student ID','Student','Status','Class','Batch','Phone','Guardian','Guardian mobile','Portal access','Outstanding BDT'],...data.students.map(row=>[row.admissionRoll??'',row.fullName,LIFECYCLE_LABEL[row.lifecycleStatus??'active'],row.className,row.batches.filter(batch=>batch.status==='active').map(batch=>batch.name).join('; '),row.phone,row.guardianName,row.guardianMobile,row.accountStatus,decimalMinor(row.outstandingMinor)])];const blob=new Blob(['\uFEFF'+rows.map(row=>row.map(csvCell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}),url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download='educentre-student-directory-page.csv';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
 const filtered=!!(className||lifecycle||status||fee);
 return <section aria-label="ছাত্রের তালিকা" className="premium-student-directory stu-simple">
  <div className="stu-top"><button className="portal-primary stu-new" onClick={onAdd} title="ভর্তির সময় একটা ব্যাচ বাছতে হয়"><PortalIcon name="plus" size={17}/>নতুন ভর্তি</button>
   <label className="premium-search"><span className="sr-only">ছাত্র খুঁজুন</span><PortalIcon name="search"/><input value={search} maxLength={100} onChange={event=>setSearch(event.target.value)} placeholder="নাম, ID বা ফোন নম্বর লিখুন"/></label>
   <details className="premium-row-menu stu-page-menu"><summary aria-label="আরও কাজ"><PortalIcon name="more" size={17}/></summary><div>
    <button disabled={!data||loading} onClick={exportPage}>এই পাতার তালিকা নামান (Excel/CSV)</button>
    <button onClick={onRefresh}>তালিকা নতুন করে আনুন</button>
    <button onClick={onCreateAccount}>অস্থায়ী পাসওয়ার্ড দিয়ে ছাত্রের অ্যাকাউন্ট</button></div></details></div>
  <details className="stu-filters" open={filtered||undefined}><summary>ছাঁকনি{filtered?' (চালু)':''}: শ্রেণি, অবস্থা, বকেয়া</summary><div className="stu-filter-row">
   <select aria-label="শ্রেণি" value={className} onChange={event=>{setClassName(event.target.value);setOffset(0);}}><option value="">সব শ্রেণি</option>{data?.classes.map(value=><option key={value}>{value}</option>)}</select>
   <select aria-label="ছাত্রের অবস্থা" value={lifecycle} onChange={event=>{setLifecycle(event.target.value);setOffset(0);}}><option value="">সব অবস্থা</option>{LIFECYCLE.map(value=><option value={value} key={value}>{LIFECYCLE_LABEL[value]}</option>)}</select>
   <select aria-label="বকেয়া" value={fee} onChange={event=>{setFee(event.target.value);setOffset(0);}}><option value="">বকেয়া থাক বা না থাক</option><option value="pending">যাদের বকেয়া আছে</option><option value="paid">যাদের বকেয়া নেই</option></select>
   <select aria-label="পোর্টালে ঢোকা" value={status} onChange={event=>{setStatus(event.target.value);setOffset(0);}}><option value="">পোর্টালে ঢোকা: সব</option>{(['active','pending','disabled','rejected'] as const).map(value=><option value={value} key={value}>{ACCESS_LABEL[value]}</option>)}</select>
  </div></details>
  {data&&<p className="stu-count">মোট {data.metrics.total} জন ছাত্র · {data.metrics.pendingDues} জনের বকেয়া · এই মাসে নতুন ভর্তি {data.metrics.newAdmissions} জন</p>}
  {error&&<div className="premium-error" role="alert">তালিকা আনা যায়নি ({error.replaceAll('_',' ')}) <button className="portal-secondary" onClick={()=>setReload(value=>value+1)}>আবার চেষ্টা</button></div>}
  {loading?<div className="portal-loading" role="status"><span className="portal-spinner"/>ছাত্রের তালিকা আসছে…</div>:data?.students.length?<ul className="stu-list" aria-busy={loading}>{data.students.map(row=>{const due=BigInt(row.outstandingMinor)>0n;const life=row.lifecycleStatus??'active';return <li key={row.id}>
   <div className="stu-who"><Avatar student={row}/><div><strong>{row.fullName||'নাম নেই'}</strong><small>{row.admissionRoll?`ID ${row.admissionRoll}`:'ID এখনও হয়নি'} · {row.className||'শ্রেণি নেই'}{life!=='active'?<> · <span className="premium-badge" data-status={LIFECYCLE_TONE[life]}>{LIFECYCLE_LABEL[life]}</span></>:null}</small><small>{batchSummary(row.batches)}</small>{row.guardianMobile&&<small>অভিভাবক: <a href={`tel:${row.guardianMobile}`}>{row.guardianMobile}</a></small>}</div>
    <span className="stu-due" data-due={due?'yes':'no'}>{due?`বকেয়া ৳${takaText(row.outstandingMinor)}`:'বকেয়া নেই'}</span></div>
   <div className="stu-actions"><button className="portal-secondary" aria-label={`${row.fullName} খুলুন`} onClick={()=>onOpen(asRow(row))}>খুলুন</button>
    {due&&onCollect&&<button className="portal-primary" onClick={()=>onCollect({studentId:row.id,name:row.fullName,studentNumber:row.admissionRoll??''})}>টাকা নিন</button>}
    <details className="premium-row-menu"><summary aria-label={`${row.fullName}: আরও কাজ`}><PortalIcon name="more" size={17}/></summary><div>
     <button onClick={()=>onRename(asRow(row))}>নাম ঠিক করুন</button>
     {row.loginState!=='none'&&(row.accountStatus==='active'?<button onClick={()=>onStatus(asRow(row),'disabled')}>পোর্টালে ঢোকা বন্ধ করুন</button>:<button onClick={()=>onStatus(asRow(row),'active')}>পোর্টালে ঢোকা চালু করুন</button>)}
     {row.accountStatus==='pending'&&<button onClick={()=>onStatus(asRow(row),'rejected')}>অ্যাকাউন্টের অনুরোধ বাতিল</button>}
     <small className="stu-menu-note">পোর্টাল: {row.loginState==='none'?'লগইন নেই':row.loginState==='linked'?ACCESS_LABEL[row.accountStatus as keyof typeof ACCESS_LABEL]??row.accountStatus:row.loginState}{row.phone?` · ছাত্রের ফোন ${row.phone}`:''}</small>
    </div></details></div>
  </li>;})}</ul>:!error&&<PortalEmpty icon="students" title={query||filtered?'এমন ছাত্র পাওয়া যায়নি':'এখনও কোনো ছাত্র নেই'} detail={query||filtered?'অন্য কিছু লিখে খুঁজুন বা ছাঁকনি বদলান।':'উপরের "নতুন ভর্তি" চাপুন।'}/>}
  <div className="premium-pagination"><span>{data?.total?`${data.offset+1}–${Math.min(data.offset+data.limit,data.total)}, মোট ${data.total} জন`:''}</span><div><button className="portal-secondary" aria-label="আগের পাতা" disabled={!data||loading||offset===0} onClick={()=>setOffset(value=>Math.max(0,value-limit))}>‹</button><span aria-live="polite">{Math.floor(offset/limit)+1}</span><button className="portal-secondary" aria-label="পরের পাতা" disabled={!data||loading||offset+limit>=data.total} onClick={()=>setOffset(value=>value+limit)}>›</button><label><span className="sr-only">প্রতি পাতায়</span><select aria-label="প্রতি পাতায়" value={limit} onChange={event=>{setLimit(Number(event.target.value));setOffset(0);}}><option value={10}>১০ জন</option><option value={20}>২০ জন</option><option value={50}>৫০ জন</option></select></label></div></div>
  {data&&<details className="stu-more-info"><summary>আরও তথ্য: নতুন ভর্তি, তথ্য কতটা পূর্ণ</summary>
   <div className="premium-metrics"><PortalMetric icon="students" label="মোট ছাত্র" value={data.metrics.total} detail="সব অ্যাকাউন্ট"/><PortalMetric icon="batches" label="চালু" value={data.metrics.active} detail={`${data.metrics.inactive??0} জন বিরতিতে · ${data.metrics.cancelled??0} জন বাদ`}/><PortalMetric icon="profile" label="নতুন ভর্তি" value={data.metrics.newAdmissions} detail="এই মাসে"/><PortalMetric icon="finance" label="বকেয়া আছে" value={data.metrics.pendingDues} detail="জনের"/></div>
   <h4>সাম্প্রতিক ভর্তি</h4>{data.students.some(row=>row.admissionRoll)?<ul className="premium-mini-list">{data.students.filter(row=>row.admissionRoll).slice(0,5).map(row=><li key={row.id}><Avatar student={row}/><button onClick={()=>onOpen(asRow(row))}><strong>{row.fullName}</strong><small>{row.className||'শ্রেণি নেই'} · {row.admittedOn}</small></button><PortalIcon name="arrow" size={15}/></li>)}</ul>:<p className="premium-sidebar-note">ভর্তি হলে এখানে দেখাবে।</p>}
   <p className="premium-sidebar-note">তথ্য পূর্ণ: {completeness.percent}% ({completeness.total} জনের মধ্যে {completeness.complete} জনের নাম, ID, ফোন, শ্রেণি আর অভিভাবকের নম্বর আছে)।</p>
  </details>}
 </section>;
}
