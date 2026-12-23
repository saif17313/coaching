import {readApiJson, MAX_UPLOAD_BYTES} from './api-response.mjs';
/** Browser helpers for the Teacher management API and Student academic reads. */
const ERRORS:Record<string,string>={
 SESSION_IN_FUTURE:'A class can only be marked completed on or after its date.',INVALID_SESSION_TRANSITION:'The class already has that status.',INVALID_SESSION:'Check the class date and times (the end must be after the start).',
 INVALID_LIFECYCLE_TRANSITION:'That status change is not allowed from the current status.',LIFECYCLE_REASON_REQUIRED:'Add a short reason for this status change.',LIFECYCLE_UNCHANGED:'The Student already has this status.',
 BATCH_CODE_EXISTS:'Another batch already uses this code.',BATCH_CODE_IMMUTABLE:'The batch code is locked once Students have enrolled.',CAPACITY_BELOW_ACTIVE:'Capacity cannot be lower than the number of active Students.',
 BATCH_NOT_BILLABLE:'Only open or running batches can be billed.',NO_FEE_RULE:'Set a monthly fee for this batch before billing.',FEE_RULE_EXISTS_FOR_PERIOD:'A fee change already starts in that month.',
 BATCH_UNAVAILABLE:'This batch is archived or cancelled.',STUDENT_NOT_ENROLLED:'The Student is not enrolled in this batch.',CONCESSION_OVERLAP:'An active concession already covers part of that period.',
 EXAM_NOT_EDITABLE:'Results are already published, so exam details are locked.',EXAM_NOT_HELD:'Attendance and marks can be recorded after the exam time.',EXAM_NOT_SCHEDULED:'Schedule (publish) the exam before recording results.',
 MARKS_EXCEED_MAX:'Marks cannot exceed the total marks.',RESULT_ALREADY_PUBLISHED:'This result is already published.',RESULT_SET_NOT_READY:'Record every result as a draft before publishing.',
 SYLLABUS_DEPTH_EXCEEDED:'Topics cannot contain further topics.',COMPLETION_IN_FUTURE:'Completion date cannot be in the future.',STUDENT_LIFECYCLE_NOT_ACTIVE:'This Student is not active, so new enrollments are blocked.',
 ONE_BATCH_ONLY:'This Student is already in (or waiting for) another batch. One Student can be in one batch only — change it in Settings → Admission rules.',ADMISSION_CHOICE_APPLIED:'The admission fee for this batch is already settled with another choice. Change it from the Student’s Fees tab.',ADMISSION_FEE_REQUIRED:'Collect the batch admission fee first (cash or online). The Student is admitted after the payment is recorded.',STAFF_ONLY_FIELD:'Only the office can change admission details.',INVALID_MOBILE:'Check the guardian numbers (digits only, up to 3 extra).',
 INVALID_UNIT:'Choose a chapter of this batch.',INVALID_WINDOW:'The “visible until” time must be in the future and after the release time.',
 NO_ADMISSION_FEE:'This batch has no admission fee. Set it in the batch fee first.',ADMISSION_FEE_ALREADY_CHARGED:'The admission fee is already charged for this Student in this batch.',CHARGE_ALREADY_ASSIGNED:'That month is already billed for this Student.',
 INVALID_AMOUNT:'The amount is more than the fee.',NOTHING_TO_WAIVE:'Nothing is left to reduce on this bill.',MONTH_NOT_BILLED:'That month is not billed yet. Add the monthly fees first (or simply do not add them for a month with no fee).',
 FEE_ABOVE_BATCH_FEE:'A Student’s monthly fee can be lowered here, not set above the batch fee.',CANNOT_RAISE_BILLED_FEE:'That month is already billed, so its fee can only be lowered now.',MONTH_BILLING_OFF:'Billing is off for that month in this batch.',MONTH_ALREADY_SETTLED:'This month was already settled as off, so it stays off.',MONTH_ALREADY_BILLED:'That month is already billed, so this setting stays on the bill. Lower it instead if needed.',
 ID_SPACE_FULL:'This batch has used all its Student IDs. Choose another prefix.',PREFIX_IN_USE:'The prefix cannot change after Students got IDs from it.',PREFIX_TAKEN:'Another batch already uses this prefix.',ENROLLMENT_NOT_ACTIVE:'Only an active enrollment can be marked completed.',SUBJECT_NOT_FOUND:'This subject no longer exists. Refresh the page.',SUBJECT_CODE_EXISTS:'Another subject in this batch already uses that code.',UNIT_NOT_FOUND:'This chapter or topic no longer exists. Refresh the page.',REVIEW_NOT_FOUND:'This review no longer exists. Refresh the list.',REVIEW_NOT_APPROVED:'Approve the review before featuring it on the home page.',
 ADMISSION_CLOSED:'Admission is closed for this batch.',BATCH_NOT_ACCEPTING:'This batch is not accepting enrollments.',WRITE_SERVICE_UNAVAILABLE:'Saving is temporarily unavailable.',PAYMENT_EXCEEDS_BALANCE:'The payment is larger than the outstanding balance.',
 UNAUTHORIZED:'Your session has expired. Please sign in again.',FORBIDDEN:'This account does not have access.',ADMIN_ONLY:'Only the admin account can do this.',
 ALLOCATION_TOTAL_MISMATCH:'The amounts for each fee must add up to the amount received.',PAYMENT_REFERENCE_EXISTS:'This transaction ID is already recorded. Check for a duplicate payment.',
 INVALID_PAYMENT:'Check the amount, method and transaction ID (needed for bank and mobile banking).',DUE_NOT_FOUND:'This fee no longer exists for the Student. Refresh and try again.',
 PAYMENT_REPORT_REVIEWED:'Someone already reviewed this payment report.',PAYMENT_REPORT_NOT_FOUND:'This payment report no longer exists.',
 CASH_DAY_CLOSED:'This day is already closed. Reopen it with a reason to change it.',CASH_DAY_NOT_CLOSED:'This day is not closed.',
 CASH_REASON_REQUIRED:'Write a short reason (at least 5 characters) for the difference or the reopening.',REVISION_CONFLICT:'Someone else changed this just now. Refresh and try again.',
};
/** Maps an API error code to staff-facing text. Text that is already a message (not an UPPER_SNAKE code) is returned unchanged. */
export const friendlyError=(code:string)=>ERRORS[code]??(/^[A-Z][A-Z0-9_]*$/.test(code)?code.replaceAll('_',' ').toLowerCase():code);

async function parse(response:Response){
 const body=await readApiJson(response,{rejectHttpErrors:false}) as {success?:boolean;data?:unknown;error?:{code?:string}}|null;
 if(!response.ok||!body?.success)throw new Error(friendlyError(body?.error?.code??`HTTP_${response.status}`));
 return body.data;
}
export async function managementRead<T=unknown>(action:string,params:Record<string,string|number|undefined|null>={},role:'teacher'|'student'='teacher',signal?:AbortSignal):Promise<T>{
 const query=new URLSearchParams();for(const [key,value] of Object.entries(params))if(value!==undefined&&value!==null&&value!=='')query.set(key,String(value));
 const base=role==='teacher'?'/api/v1/teacher/management/':'/api/v1/student/academic/';
 return parse(await fetch(base+action+(query.size?'?'+query:''),{cache:'no-store',credentials:'same-origin',signal})) as Promise<T>;
}
export async function managementCommand<T=unknown>(action:string,body:unknown,operationId:string=crypto.randomUUID()):Promise<T>{
 return parse(await fetch('/api/v1/teacher/management/'+action,{method:'POST',credentials:'same-origin',cache:'no-store',
  headers:{'Content-Type':'application/json','x-musa-ui':'1','Idempotency-Key':operationId},body:JSON.stringify(body)})) as Promise<T>;
}
export async function uploadImage(file:File,alt:string):Promise<string>{
 if(!['image/jpeg','image/png','image/webp'].includes(file.type))throw new Error('Choose a JPG, PNG or WEBP image.');
 if(file.size>MAX_UPLOAD_BYTES)throw new Error('Images must be 4 MB or smaller.');
 const response=await fetch('/api/v1/teacher/website/media/upload',{method:'POST',headers:{'Content-Type':file.type,'x-musa-ui':'1','Idempotency-Key':crypto.randomUUID(),'x-media-id':crypto.randomUUID(),'x-media-alt':alt},body:file});
 const data=await parse(response) as {id?:unknown};if(typeof data?.id!=='string')throw new Error('Upload was not confirmed.');return data.id;
}

/** Integer paisa as a BDT string, e.g. "250000" -> "2,500" or "2,500.50". */
export function taka(minor:string|number|bigint|null|undefined){
 if(minor===null||minor===undefined||minor==='')return '—';
 const value=BigInt(minor),negative=value<0n,abs=negative?-value:value,whole=(abs/100n).toLocaleString('en-US'),paisa=abs%100n;
 return (negative?'-':'')+'৳'+whole+(paisa?'.'+paisa.toString().padStart(2,'0'):'');
}
/** "2,500.5" -> 250050 (integer paisa) or null when not a valid positive amount. */
export function toMinor(text:string):number|null{
 const clean=text.replaceAll(',','').trim();if(!/^\d{1,9}(\.\d{1,2})?$/.test(clean))return null;
 const [whole,fraction='']=clean.split('.');return Number(whole)*100+Number(fraction.padEnd(2,'0'));
}
export const currentPeriod=()=>new Date(Date.now()+6*3600000).toISOString().slice(0,7);
export const periodLabel=(period:string)=>{const [y,m]=period.split('-').map(Number);return new Date(Date.UTC(y,m-1,1)).toLocaleString('en-US',{month:'long',year:'numeric',timeZone:'UTC'});};
export const DAY_LABELS=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
/** Bangladesh week order (Saturday first) for day pickers and schedule text. */
export const WEEK_ORDER=[6,0,1,2,3,4,5];
export const clock=(minute:number|null|undefined)=>minute===null||minute===undefined?'':`${String(Math.floor(minute/60)).padStart(2,'0')}:${String(minute%60).padStart(2,'0')}`;
export const minuteOf=(value:string)=>{const m=/^(\d{2}):(\d{2})$/.exec(value);return m?Number(m[1])*60+Number(m[2]):null;};
export function scheduleText(days:number[]|undefined,start:number|null|undefined,end:number|null|undefined){
 const dayText=[...(days??[])].sort((a,b)=>WEEK_ORDER.indexOf(a)-WEEK_ORDER.indexOf(b)).map(day=>DAY_LABELS[day]).join(', ');const time=start!==null&&start!==undefined?`${clock(start)}–${clock(end)}`:'';
 return [dayText,time].filter(Boolean).join(' · ')||'Schedule not set';
}
