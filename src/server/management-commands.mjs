/**
 * Teacher management reads and commands (student lifecycle, batch profile, billing, ledger, exams,
 * syllabus) and the Student academic reads. Pure parsing and error mapping: every action is an
 * allow-listed RPC with exact input keys, so routes never forward arbitrary parameters.
 */
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PERIOD=/^\d{4}-(0[1-9]|1[0-2])$/;
const DATE=/^\d{4}-\d{2}-\d{2}$/;
const CONTROL=/[\x00-\x1f\x7f]/;
/** Opaque Student ID / paper-set token (base64url, 40–64 chars). */
export const TOKEN=/^[A-Za-z0-9_-]{40,64}$/;
export const isUuid=value=>typeof value==='string'&&UUID.test(value);
const plain=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
const text=(value,max,min=0)=>typeof value==='string'&&value.length<=max&&value.trim().length>=min&&!CONTROL.test(value);
const longText=(value,max)=>typeof value==='string'&&value.length<=max&&!/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(value);
const int=(value,min,max)=>Number.isSafeInteger(value)&&value>=min&&value<=max;
const oneOf=(value,list)=>typeof value==='string'&&list.includes(value);
const only=(value,keys)=>plain(value)&&Object.keys(value).every(key=>keys.includes(key));
const fail=(status,code)=>{const error=new Error(code);error.status=status;error.code=code;throw error;};

function page(query,max){
 const limit=query.get('limit')??'20',offset=query.get('offset')??'0';
 if(!/^[1-9]\d{0,2}$/.test(limit)||Number(limit)>max||!/^(0|[1-9]\d{0,5})$/.test(offset)||Number(offset)>100000)fail(400,'INVALID_FILTER');
 return {p_limit:Number(limit),p_offset:Number(offset)};
}
function filter(query,key,check){const value=query.get(key)??'';if(!check(value))fail(400,'INVALID_FILTER');return value;}
const optionalUuid=(query,key)=>{const value=query.get(key)??'';if(value&&!isUuid(value))fail(400,'INVALID_FILTER');return value||null;};
const requiredUuid=(query,key)=>{const value=query.get(key)??'';if(!isUuid(value))fail(400,'INVALID_FILTER');return value;};
const noticeBatches=ids=>Array.isArray(ids)&&ids.length>=1&&ids.length<=40&&ids.every(isUuid)&&new Set(ids).size===ids.length;
const noticeRange=(from,to)=>{if(!DATE.test(from??'')||!DATE.test(to??''))return false;const days=(Date.parse(to+'T00:00:00Z')-Date.parse(from+'T00:00:00Z'))/86400000;return days>=0&&days<=92;};
const search=value=>text(value,100);

const sessionRange={rpc:'coaching_class_sessions',keys:['batchId','from','to'],args:q=>{const from=filter(q,'from',v=>DATE.test(v)),to=filter(q,'to',v=>DATE.test(v));if(to<from)fail(400,'INVALID_FILTER');return {p_batch_id:requiredUuid(q,'batchId'),p_from:from,p_to:to};}};
export const TEACHER_READS={
 students:{rpc:'coaching_teacher_student_directory_v2',keys:['q','accountStatus','className','feeStatus','lifecycle','batchId','limit','offset'],args:q=>({
  p_search:filter(q,'q',search).trim(),p_status:filter(q,'accountStatus',v=>['','pending','active','disabled','rejected'].includes(v)),
  p_class:filter(q,'className',v=>text(v,80)),p_fee_status:filter(q,'feeStatus',v=>['','paid','pending'].includes(v)),
  p_lifecycle:filter(q,'lifecycle',v=>['','active','inactive','cancelled','completed'].includes(v)),p_batch_id:optionalUuid(q,'batchId'),...page(q,50)})},
 batches:{rpc:'coaching_teacher_batch_directory_v2',keys:['q','status','admission','level','limit','offset'],args:q=>({
  p_search:filter(q,'q',search).trim(),p_status:filter(q,'status',v=>['','draft','open','running','completed','archived','cancelled','current','upcoming'].includes(v)),
  p_admission:filter(q,'admission',v=>['','open','closed'].includes(v)),p_level:filter(q,'level',v=>text(v,80)),...page(q,50)})},
 'batch-profile':{rpc:'coaching_batch_profile',keys:['batchId'],args:q=>({p_batch_id:requiredUuid(q,'batchId')})},
 'batch-roster':{rpc:'coaching_batch_roster',keys:['batchId'],args:q=>({p_batch_id:requiredUuid(q,'batchId')})},
 'online-payments':{rpc:'coaching_online_payments_read',keys:[],args:()=>({})},
 'admission-fee-status':{rpc:'coaching_admission_fee_status',keys:['batchId'],args:q=>({p_batch_id:requiredUuid(q,'batchId')})},
 'batch-id-status':{rpc:'coaching_batch_id_status',keys:['batchId'],args:q=>({p_batch_id:requiredUuid(q,'batchId')})},
 'website-courses':{rpc:'coaching_website_course_choices',keys:[],args:()=>({})},
 'batch-exam-fee':{rpc:'coaching_batch_exam_fee',keys:['batchId'],args:q=>({p_batch_id:requiredUuid(q,'batchId')})},
 'student-fee-grid':{rpc:'coaching_student_fee_grid',keys:['studentId','year'],args:q=>{const year=Number(filter(q,'year',v=>/^\d{4}$/.test(v)));if(!Number.isInteger(year)||year<2000||year>2100)fail(400,'INVALID_FILTER');return {p_student_id:requiredUuid(q,'studentId'),p_year:year};}},
 'batch-month-settings':{rpc:'coaching_batch_month_settings',keys:['batchId','year'],args:q=>{const year=Number(filter(q,'year',v=>/^\d{4}$/.test(v)));if(!Number.isInteger(year)||year<2000||year>2100)fail(400,'INVALID_FILTER');return {p_batch_id:requiredUuid(q,'batchId'),p_year:year};}},
 'schedule-overrides':{rpc:'coaching_batch_schedule_overrides',keys:['batchId'],args:q=>({p_batch_id:requiredUuid(q,'batchId')})},
 'enrollment-pauses':{rpc:'coaching_enrollment_pauses',keys:['batchId','studentId'],args:q=>{const b=optionalUuid(q,'batchId'),st=optionalUuid(q,'studentId');if(!b&&!st)fail(400,'INVALID_FILTER');return {p_batch_id:b,p_student_id:st};}},
 'billing-months':{rpc:'coaching_billing_months',keys:['batchId','year'],args:q=>{const year=Number(filter(q,'year',v=>/^\d{4}$/.test(v)));if(!Number.isInteger(year)||year<2000||year>2100)fail(400,'INVALID_FILTER');return {p_batch_id:requiredUuid(q,'batchId'),p_year:year};}},
 'alert-rules':{rpc:'coaching_alert_overrides_read',keys:[],args:()=>({})},
 'admission-applications':{rpc:'coaching_admission_application_list',keys:['status','limit','offset'],args:q=>({p_status:filter(q,'status',v=>['pending','admitted','rejected'].includes(v)),...page(q,50)})},
 'review-inbox':{rpc:'coaching_review_inbox',keys:['status','limit','offset'],args:q=>({p_status:filter(q,'status',v=>['pending','approved','rejected','hidden'].includes(v)),...page(q,50)})},
 'material-scope':{rpc:'coaching_material_scope_read',keys:['batchId'],args:q=>({p_batch_id:requiredUuid(q,'batchId')})},
 'student-overview':{rpc:'coaching_student_overview',keys:['studentId'],args:q=>({p_student_id:requiredUuid(q,'studentId')})},
 'month-fee-status':{rpc:'coaching_month_fee_status',keys:['period','batchId','status','q','limit','offset'],args:q=>({
  p_period:filter(q,'period',v=>PERIOD.test(v)),p_batch_id:optionalUuid(q,'batchId'),
  p_status:filter(q,'status',v=>['','paid','due','partial','unpaid','not_billed','waived','break','off'].includes(v)),p_search:filter(q,'q',search).trim(),...page(q,200)})},
 'student-faces':{rpc:'coaching_student_faces',keys:['ids'],args:q=>{const ids=filter(q,'ids',v=>v.length<=200*37);const list=ids?ids.split(','):[];
  if(!list.length||list.length>200||!list.every(isUuid))fail(400,'INVALID_FILTER');return {p_student_ids:[...new Set(list.map(v=>v.toLowerCase()))]};}},
 'payment-ledger':{rpc:'coaching_teacher_payment_ledger',keys:['period','batchId','status','method','q','studentId','limit','offset'],args:q=>({
  p_period:filter(q,'period',v=>v===''||/^\d{4}$/.test(v)||PERIOD.test(v)),p_batch_id:optionalUuid(q,'batchId'),
  p_status:filter(q,'status',v=>['','paid','partial','unpaid','waived','overdue','refunded'].includes(v)),
  p_method:filter(q,'method',v=>['','cash','bank','mobile_banking'].includes(v)),p_search:filter(q,'q',search).trim(),p_student_id:optionalUuid(q,'studentId'),...page(q,100)})},
 'student-lifecycle':{rpc:'coaching_student_lifecycle',keys:['studentId'],args:q=>({p_student_id:requiredUuid(q,'studentId')})},
 'exam-sheet':{rpc:'coaching_teacher_exam_sheet',keys:['examId'],args:q=>({p_exam_id:requiredUuid(q,'examId')})},
 syllabus:{rpc:'coaching_batch_syllabus_progress',keys:['batchId'],args:q=>({p_batch_id:requiredUuid(q,'batchId')})},
 'student-exam-history':{rpc:'coaching_teacher_student_exam_history',keys:['studentId'],args:q=>({p_student_id:requiredUuid(q,'studentId')})},
 sessions:sessionRange,
 dashboard:{rpc:'coaching_teacher_dashboard_analytics',keys:['period'],args:q=>({p_period:filter(q,'period',v=>v===''||PERIOD.test(v))})},
 'batch-timetable':{rpc:'coaching_batch_timetable',keys:['from','to'],args:q=>{const from=filter(q,'from',v=>DATE.test(v)),to=filter(q,'to',v=>DATE.test(v));
  const days=(Date.parse(to+'T00:00:00Z')-Date.parse(from+'T00:00:00Z'))/86400000;if(!(days>=0&&days<=41))fail(400,'INVALID_FILTER');return {p_from:from,p_to:to};}},
 notices:{rpc:'coaching_notices',keys:[],args:()=>({p_limit:30})},
 'notice-deliveries':{rpc:'coaching_notice_deliveries',keys:['noticeId'],args:q=>({p_notice_id:requiredUuid(q,'noticeId')})},
 // Payment SMS (admin): the switch and the latest SMS.
 'payment-sms-log':{rpc:'coaching_payment_sms_log',keys:[],args:()=>({p_limit:30})},
 // WhatsApp from the office's own phone (wa.me links, no API): the send list of a notice and the progress of the latest lists.
 'notice-wa-queue':{rpc:'coaching_notice_wa_queue',keys:['noticeId'],args:q=>({p_notice_id:requiredUuid(q,'noticeId')})},
 'notice-wa-progress':{rpc:'coaching_notice_wa_progress',keys:[],args:()=>({})},
 'attendance-day':{rpc:'coaching_attendance_day',keys:['date'],args:q=>({p_date:filter(q,'date',v=>DATE.test(v))})},
 'attendance-roster':{rpc:'coaching_attendance_roster',keys:['sessionId'],args:q=>({p_session_id:requiredUuid(q,'sessionId')})},
 'attendance-summary':{rpc:'coaching_attendance_summary',keys:['studentId'],args:q=>({p_student_id:requiredUuid(q,'studentId')})},
 settings:{rpc:'coaching_settings_read',keys:[],args:()=>({})},
 'id-card':{rpc:'coaching_student_id_card',keys:['studentId'],args:q=>({p_student_id:requiredUuid(q,'studentId')})},
 'id-cards':{rpc:'coaching_student_id_cards',keys:['batchId','limit','offset'],args:q=>({p_batch_id:optionalUuid(q,'batchId'),...page(q,200)})},
 'resolve-token':{rpc:'coaching_resolve_student_token',keys:['token'],args:q=>({p_token:filter(q,'token',v=>TOKEN.test(v))})},
 'questions':{rpc:'coaching_question_list',keys:['batchId','subjectId','unitId','status','ready','q','limit','offset'],args:q=>({p_batch_id:requiredUuid(q,'batchId'),p_subject_id:optionalUuid(q,'subjectId'),
  p_unit_id:optionalUuid(q,'unitId'),p_status:filter(q,'status',v=>['','draft','active','archived'].includes(v)),p_ready:filter(q,'ready',v=>['','ready','incomplete'].includes(v)),p_search:filter(q,'q',search).trim(),...page(q,100)})},
 'question':{rpc:'coaching_question_get',keys:['questionId'],args:q=>({p_question_id:requiredUuid(q,'questionId')})},
 'paper-pool':{rpc:'coaching_paper_pool',keys:['batchId','subjectId'],args:q=>({p_batch_id:requiredUuid(q,'batchId'),p_subject_id:requiredUuid(q,'subjectId')})},
 'papers':{rpc:'coaching_paper_list',keys:['batchId'],args:q=>({p_batch_id:requiredUuid(q,'batchId')})},
 'paper':{rpc:'coaching_paper_get',keys:['paperId'],args:q=>({p_paper_id:requiredUuid(q,'paperId'),p_set_ids:null})},
 'set-key':{rpc:'coaching_paper_set_key',keys:['token','code'],args:q=>{const token=q.get('token')??'',code=q.get('code')??'';
  if(!!token===!!code||(token&&!TOKEN.test(token))||(code&&!/^[A-Za-z0-9]{10}$/.test(code)))fail(400,'INVALID_FILTER');return {p_token:token||null,p_code:code||null};}},
 'guardian-shares':{rpc:'coaching_guardian_share_list',keys:['studentId'],args:q=>({p_student_id:requiredUuid(q,'studentId')})},
 alerts:{rpc:'coaching_alerts_current',keys:[],args:()=>({})},
 'collection-search':{rpc:'coaching_collection_search',keys:['q'],args:q=>({p_q:filter(q,'q',search).trim()})},
 'collection-student':{rpc:'coaching_collection_student',keys:['studentId'],args:q=>({p_student_id:requiredUuid(q,'studentId')})},
 'collection-receipt':{rpc:'coaching_payment_group_receipt',keys:['groupId'],args:q=>({p_group_id:requiredUuid(q,'groupId')})},
 'claims-inbox':{rpc:'coaching_payment_claims_inbox',keys:['status','method','q','limit','offset'],args:q=>({p_status:filter(q,'status',v=>['pending','verified','rejected'].includes(v)),
  p_method:filter(q,'method',v=>['','cash','bank','mobile_banking'].includes(v)),p_q:filter(q,'q',search).trim(),...page(q,50)})},
 'admission-dedupe':{rpc:'coaching_admission_dedupe',keys:['name','phone','guardianMobile'],args:q=>({p_name:filter(q,'name',v=>text(v,160)).trim(),p_phone:filter(q,'phone',v=>text(v,30)),p_guardian_mobile:filter(q,'guardianMobile',v=>text(v,30))})},
 'admission-status':{rpc:'coaching_admission_status',keys:['studentId'],args:q=>({p_student_id:requiredUuid(q,'studentId')})},
 'student-admission-fees':{rpc:'coaching_student_admission_fees',keys:['studentId'],args:q=>({p_student_id:requiredUuid(q,'studentId')})},
 'admission-unfinished':{rpc:'coaching_admission_unfinished',keys:[],args:()=>({})},
 'student-form':{rpc:'coaching_student_form_read',keys:['studentId'],args:q=>({p_student_id:requiredUuid(q,'studentId')})},
 'access-code-state':{rpc:'coaching_access_code_state',keys:['studentId'],args:q=>({p_student_id:requiredUuid(q,'studentId')})},
 'cash-day':{rpc:'coaching_cash_day',keys:['date'],args:q=>({p_date:filter(q,'date',v=>DATE.test(v))})},
 'finance-trend':{rpc:'coaching_teacher_finance_trend',keys:['months'],args:q=>({p_months:Number(filter(q,'months',v=>v===''||/^([3-9]|1\d|2[0-4])$/.test(v))||'12')})},
};

export const STUDENT_READS={
 'exam-history':{rpc:'coaching_student_exam_history',keys:[],args:()=>({})},
 'my-face':{rpc:'coaching_student_faces',keys:[],args:()=>({p_student_ids:null})},
 sessions:sessionRange,
 syllabus:{rpc:'coaching_batch_syllabus_progress',keys:['batchId'],args:q=>({p_batch_id:requiredUuid(q,'batchId')})},
 'batch-profile':{rpc:'coaching_batch_profile',keys:['batchId'],args:q=>({p_batch_id:requiredUuid(q,'batchId')})},
 'attendance-summary':{rpc:'coaching_attendance_summary',keys:[],args:()=>({p_student_id:null})},
 'id-card':{rpc:'coaching_student_id_card',keys:[],args:()=>({p_student_id:null})},
 'my-alerts':{rpc:'coaching_my_alerts',keys:[],args:()=>({})},
 'my-updates':{rpc:'coaching_student_my_updates',keys:[],args:()=>({})},
};

export function parseRead(table,action,query){
 const entry=Object.hasOwn(table,action)?table[action]:null;if(!entry)fail(404,'UNKNOWN_ACTION');
 for(const key of query.keys())if(!entry.keys.includes(key)||query.getAll(key).length!==1)fail(400,'INVALID_FILTER');
 return {rpc:entry.rpc,args:entry.args(query)};
}

const BATCH_KEYS=['code','name','capacity','startsOn','endsOn','status','admissionOpen','coverMediaId','subject','academicLevel','academicSession','description','scheduleDays','classStartMinute','classEndMinute','monthlyFeeMinor','admissionFeeMinor','dueDay'];
function validBatchData(data,create){
 if(!only(data,BATCH_KEYS))return false;
 if(create&&(!text(data.code,32,2)||!text(data.name,160,1)||!int(data.capacity,1,100000)))return false;
 if('code' in data&&!/^[A-Za-z0-9][A-Za-z0-9_-]{1,31}$/.test(data.code))return false;
 if('name' in data&&!text(data.name,160,1))return false;
 if('capacity' in data&&!int(data.capacity,1,100000))return false;
 for(const key of ['startsOn','endsOn'])if(key in data&&!(data[key]===''||DATE.test(data[key])))return false;
 if(data.startsOn&&data.endsOn&&data.startsOn>data.endsOn)return false;
 if('status' in data&&!oneOf(data.status,['draft','open','running','completed','archived','cancelled']))return false;
 if('admissionOpen' in data&&typeof data.admissionOpen!=='boolean')return false;
 if('coverMediaId' in data&&!(data.coverMediaId===''||isUuid(data.coverMediaId)))return false;
 for(const [key,max] of [['subject',120],['academicLevel',80],['academicSession',80]])if(key in data&&!text(data[key],max))return false;
 if('description' in data&&!longText(data.description,2000))return false;
 if('scheduleDays' in data&&!(Array.isArray(data.scheduleDays)&&data.scheduleDays.length<=7&&data.scheduleDays.every(day=>int(day,0,6))&&new Set(data.scheduleDays).size===data.scheduleDays.length))return false;
 const hasStart='classStartMinute' in data,hasEnd='classEndMinute' in data;
 if(hasStart!==hasEnd)return false;
 if(hasStart&&!((data.classStartMinute===null&&data.classEndMinute===null)||(int(data.classStartMinute,0,1439)&&int(data.classEndMinute,1,1440)&&data.classEndMinute>data.classStartMinute)))return false;
 if(!create&&['monthlyFeeMinor','admissionFeeMinor','dueDay'].some(key=>key in data))return false;
 if('monthlyFeeMinor' in data&&!int(data.monthlyFeeMinor,1,100000000000))return false;
 if('admissionFeeMinor' in data&&!int(data.admissionFeeMinor,0,100000000000))return false;
 if('dueDay' in data&&!int(data.dueDay,1,28))return false;
 return true;
}

const SESSION_KEYS=['batchId','subjectId','date','startMinute','endMinute','topic','unitId','location','notes'];
function validSession(data,create){
 if(!only(data,SESSION_KEYS))return false;
 if(create&&!(isUuid(data.batchId)&&DATE.test(data.date??'')&&'startMinute' in data&&'endMinute' in data))return false;
 if(!create&&'batchId' in data)return false;
 for(const key of ['subjectId','unitId'])if(key in data&&!(data[key]===''||isUuid(data[key])))return false;
 if('date' in data&&!DATE.test(data.date))return false;
 if(('startMinute' in data)!==('endMinute' in data))return false;
 if('startMinute' in data&&!(int(data.startMinute,0,1439)&&int(data.endMinute,1,1440)&&data.endMinute>data.startMinute))return false;
 if('topic' in data&&!text(data.topic,200))return false;
 if('location' in data&&!text(data.location,300))return false;
 if('notes' in data&&!longText(data.notes,1000))return false;
 return true;
}

export const TEACHER_COMMANDS={
 'subject-write':{rpc:'coaching_subject_write',valid:b=>only(b,['action','subjectId','title','code'])&&oneOf(b.action,['rename','remove'])&&isUuid(b.subjectId)&&(b.action==='remove'?b.title===null&&b.code===null:text(b.title,120,2)&&(b.code===null||(typeof b.code==='string'&&/^[A-Za-z0-9_-]{1,32}$/.test(b.code)))),
  args:(b,op)=>({p_action:b.action,p_subject_id:b.subjectId,p_title:b.title,p_code:b.code,p_operation_id:op})},
 'admission-application-decide':{rpc:'coaching_admission_application_decide',valid:b=>only(b,['applicationId','action','studentId','reason'])&&isUuid(b.applicationId)&&oneOf(b.action,['admitted','rejected','reopen'])
  &&(b.action==='admitted'?isUuid(b.studentId):b.studentId===undefined)&&(b.reason===undefined||text(b.reason,300)),
  args:(b,op)=>({p_application_id:b.applicationId,p_action:b.action,p_student_id:b.studentId??null,p_reason:b.reason??'',p_operation_id:op})},
 'admission-intake':{rpc:'coaching_admission_intake_set',valid:b=>only(b,['open'])&&typeof b.open==='boolean',args:b=>({p_open:b.open})},
 'review-decide':{rpc:'coaching_review_decide',valid:b=>only(b,['reviewId','action'])&&isUuid(b.reviewId)&&oneOf(b.action,['approve','reject','hide','feature','unfeature']),args:(b,op)=>({p_review_id:b.reviewId,p_action:b.action,p_operation_id:op})},
 'review-intake':{rpc:'coaching_review_intake_set',valid:b=>only(b,['open'])&&typeof b.open==='boolean',args:b=>({p_open:b.open})},
 'syllabus-remove':{rpc:'coaching_syllabus_unit_remove',valid:b=>only(b,['unitId'])&&isUuid(b.unitId),args:(b,op)=>({p_unit_id:b.unitId,p_operation_id:op})},
 'alert-rules':{rpc:'coaching_alert_override_write',valid:b=>only(b,['scope','targetId','settings'])&&oneOf(b.scope,['batch','student'])&&isUuid(b.targetId)&&plain(b.settings)&&Object.keys(b.settings).length<=9
   &&Object.entries(b.settings).every(([k,v])=>(['enabled','feeOverdue','smsGuardian','smsStudent'].includes(k)&&typeof v==='boolean')||(['absenceStreak','missedExamStreak','lowResultStreak'].includes(k)&&int(v,1,30))||(['lowResultPercent','lowAttendancePercent'].includes(k)&&int(v,1,99))),
  args:(b,op)=>({p_scope:b.scope,p_target_id:b.targetId,p_settings:b.settings,p_operation_id:op})},
 'batch-ids':{rpc:'coaching_assign_batch_ids',valid:b=>only(b,['batchId'])&&isUuid(b.batchId),args:(b,op)=>({p_batch_id:b.batchId,p_operation_id:op})},
 'batch-month':{rpc:'coaching_set_batch_month',valid:b=>only(b,['batchId','period','monthlyFeeMinor','examFeeMinor','alertsWhatsapp','alertsSms','reason'])&&isUuid(b.batchId)&&PERIOD.test(b.period??'')
  &&[b.monthlyFeeMinor,b.examFeeMinor].every(v=>v===null||int(v,0,100000000000))&&[b.alertsWhatsapp,b.alertsSms].every(v=>v===null||typeof v==='boolean')
  &&text(b.reason,300,b.monthlyFeeMinor===null&&b.examFeeMinor===null?0:3),
  args:(b,op)=>({p_batch_id:b.batchId,p_period:b.period,p_monthly_fee_minor:b.monthlyFeeMinor,p_exam_fee_minor:b.examFeeMinor,p_alerts_whatsapp:b.alertsWhatsapp,p_alerts_sms:b.alertsSms,p_reason:b.reason.trim(),p_operation_id:op})},
 'schedule-override':{rpc:'coaching_set_schedule_override',valid:b=>only(b,['batchId','from','to','days','startMinute','endMinute','reason'])&&isUuid(b.batchId)&&DATE.test(b.from??'')&&DATE.test(b.to??'')&&b.to>=b.from
  &&(b.days===null||(Array.isArray(b.days)&&b.days.length>=1&&b.days.length<=7&&new Set(b.days).size===b.days.length&&b.days.every(d=>int(d,0,6))))
  &&int(b.startMinute,0,1439)&&int(b.endMinute,1,1440)&&b.endMinute>b.startMinute&&text(b.reason,300,3),
  args:(b,op)=>({p_batch_id:b.batchId,p_from:b.from,p_to:b.to,p_days:b.days,p_start_minute:b.startMinute,p_end_minute:b.endMinute,p_reason:b.reason.trim(),p_operation_id:op})},
 'pause-preview':{rpc:'coaching_pause_preview',valid:b=>only(b,['studentIds','batchId','from','to','keepExamFee'])&&isUuid(b.batchId)&&Array.isArray(b.studentIds)&&b.studentIds.length>=1&&b.studentIds.length<=200&&b.studentIds.every(isUuid)&&new Set(b.studentIds).size===b.studentIds.length
   &&PERIOD.test(b.from??'')&&(b.to===null||(PERIOD.test(b.to??'')&&b.to>=b.from))&&typeof b.keepExamFee==='boolean',
  args:b=>({p_student_ids:b.studentIds,p_batch_id:b.batchId,p_from:b.from,p_to:b.to,p_keep_exam:b.keepExamFee})},
 'enrollment-pause':{rpc:'coaching_pause_enrollments',valid:b=>only(b,['studentIds','batchId','from','to','keepExamFee','reason','paidHandling','creditPeriod','refundMethod'])&&isUuid(b.batchId)&&Array.isArray(b.studentIds)&&b.studentIds.length>=1&&b.studentIds.length<=200&&b.studentIds.every(isUuid)&&new Set(b.studentIds).size===b.studentIds.length
   &&PERIOD.test(b.from??'')&&(b.to===null||(PERIOD.test(b.to??'')&&b.to>=b.from))&&typeof b.keepExamFee==='boolean'&&text(b.reason,300,3)
   &&oneOf(b.paidHandling,['credit','refund','none'])&&(b.creditPeriod===null||(b.paidHandling==='credit'&&PERIOD.test(b.creditPeriod??'')&&b.creditPeriod>=b.from))
   &&(b.paidHandling==='refund'?oneOf(b.refundMethod,['cash','bank','mobile_banking']):b.refundMethod===null),
  args:(b,op)=>({p_student_ids:b.studentIds,p_batch_id:b.batchId,p_from:b.from,p_to:b.to,p_keep_exam:b.keepExamFee,p_reason:b.reason.trim(),p_paid_handling:b.paidHandling,p_credit_period:b.creditPeriod,p_refund_method:b.refundMethod,p_operation_id:op})},
 'enrollment-resume':{rpc:'coaching_resume_enrollments',valid:b=>only(b,['studentIds','batchId','resumePeriod'])&&isUuid(b.batchId)&&Array.isArray(b.studentIds)&&b.studentIds.length>=1&&b.studentIds.length<=200&&b.studentIds.every(isUuid)&&new Set(b.studentIds).size===b.studentIds.length&&PERIOD.test(b.resumePeriod??''),
  args:(b,op)=>({p_student_ids:b.studentIds,p_batch_id:b.batchId,p_resume_period:b.resumePeriod,p_operation_id:op})},
 'notice-preview':{rpc:'coaching_notice_preview',valid:b=>only(b,['batchIds','from','to','includeStudents','cancelClasses'])&&noticeBatches(b.batchIds)&&noticeRange(b.from,b.to)
   &&typeof b.includeStudents==='boolean'&&typeof b.cancelClasses==='boolean',
  args:b=>({p_batch_ids:b.batchIds,p_from:b.from,p_to:b.to,p_include_students:b.includeStudents,p_cancel_classes:b.cancelClasses})},
 'notice-create':{rpc:'coaching_notice_create',valid:b=>only(b,['batchIds','kind','from','to','title','body','whatsapp','sms','includeStudents','cancelClasses'])&&noticeBatches(b.batchIds)&&noticeRange(b.from,b.to)
   &&oneOf(b.kind,['class_off','batch_off','time_change','notice'])&&text(b.title,120,2)&&typeof b.body==='string'&&b.body.length<=700&&b.body.trim().length>=2&&!/[\x00-\x09\x0b-\x1f\x7f]/.test(b.body)
   &&typeof b.whatsapp==='boolean'&&typeof b.sms==='boolean'&&typeof b.includeStudents==='boolean'&&typeof b.cancelClasses==='boolean'&&(!b.cancelClasses||b.kind==='class_off'||b.kind==='batch_off'),
  args:(b,op)=>({p_batch_ids:b.batchIds,p_kind:b.kind,p_from:b.from,p_to:b.to,p_title:b.title.trim(),p_body:b.body.trim(),p_whatsapp:b.whatsapp,p_sms:b.sms,p_include_students:b.includeStudents,p_cancel_classes:b.cancelClasses,p_operation_id:op})},
 'notice-withdraw':{rpc:'coaching_notice_withdraw',valid:b=>only(b,['id'])&&isUuid(b.id),args:(b,op)=>({p_id:b.id,p_operation_id:op})},
 'payment-sms-switch':{rpc:'coaching_payment_sms_switch',valid:b=>only(b,['enabled'])&&typeof b.enabled==='boolean',args:b=>({p_enabled:b.enabled})},
 'notice-wa-start':{rpc:'coaching_notice_wa_start',valid:b=>only(b,['noticeId'])&&isUuid(b.noticeId),args:b=>({p_notice_id:b.noticeId})},
 'notice-wa-mark':{rpc:'coaching_notice_wa_mark',valid:b=>only(b,['id','status'])&&isUuid(b.id)&&oneOf(b.status,['opened','skipped','waiting']),args:b=>({p_item_id:b.id,p_status:b.status})},
 'schedule-override-cancel':{rpc:'coaching_cancel_schedule_override',valid:b=>only(b,['id'])&&isUuid(b.id),args:(b,op)=>({p_id:b.id,p_operation_id:op})},
 'billing-month':{rpc:'coaching_set_billing_month',valid:b=>only(b,['batchId','period','billing','reason'])&&isUuid(b.batchId)&&PERIOD.test(b.period??'')&&typeof b.billing==='boolean'&&typeof b.reason==='string'&&b.reason.length<=300,args:(b,op)=>({p_batch_id:b.batchId,p_period:b.period,p_billing:b.billing,p_reason:b.reason.trim(),p_operation_id:op})},
 'batch-website':{rpc:'coaching_set_batch_website',valid:b=>only(b,['batchId','visible','featured','order'])&&isUuid(b.batchId)&&typeof b.visible==='boolean'&&typeof b.featured==='boolean'&&int(b.order,0,999),args:b=>({p_batch_id:b.batchId,p_visible:b.visible,p_featured:b.featured,p_order:b.order})},
 'batch-id-prefix':{rpc:'coaching_batch_id_prefix',valid:b=>only(b,['batchId','prefix'])&&isUuid(b.batchId)&&int(b.prefix,1,99),args:b=>({p_batch_id:b.batchId,p_prefix:b.prefix})},
 'complete-enrollment':{rpc:'coaching_complete_enrollment',valid:b=>only(b,['studentId','batchId','note'])&&isUuid(b.studentId)&&isUuid(b.batchId)&&(b.note===''||text(b.note,300,1)),args:(b,op)=>({p_student_id:b.studentId,p_batch_id:b.batchId,p_note:b.note,p_operation_id:op})},
 'admission-fee-relief':{rpc:'coaching_admission_fee_relief',valid:b=>only(b,['studentId','batchId','mode','amountMinor','reason'])&&isUuid(b.studentId)&&isUuid(b.batchId)&&oneOf(b.mode,['waive','discount'])&&(b.amountMinor===null||int(b.amountMinor,1,100000000000))&&text(b.reason,300,5),
  args:(b,op)=>({p_student_id:b.studentId,p_batch_id:b.batchId,p_mode:b.mode,p_amount_minor:b.amountMinor,p_reason:b.reason.trim(),p_operation_id:op})},
 'month-fee-adjust':{rpc:'coaching_month_fee_adjust',valid:b=>only(b,['batchId','period','studentId','mode','amountMinor','reason'])&&isUuid(b.batchId)&&PERIOD.test(b.period??'')&&(b.studentId===null||isUuid(b.studentId))&&oneOf(b.mode,['off','set','discount'])&&(b.mode==='off'?b.amountMinor===null:int(b.amountMinor,0,100000000000))&&text(b.reason,300,5),
  args:(b,op)=>({p_batch_id:b.batchId,p_period:b.period,p_student_id:b.studentId,p_mode:b.mode,p_amount_minor:b.amountMinor,p_reason:b.reason.trim(),p_operation_id:op})},
 'batch-exam-fee':{rpc:'coaching_set_batch_exam_fee',valid:b=>only(b,['batchId','effectiveFrom','examFeeMinor','reason'])&&isUuid(b.batchId)&&PERIOD.test(b.effectiveFrom??'')&&int(b.examFeeMinor,0,100000000000)&&typeof b.reason==='string'&&text(b.reason,300),
  args:(b,op)=>({p_batch_id:b.batchId,p_effective_from:b.effectiveFrom,p_exam_fee_minor:b.examFeeMinor,p_reason:b.reason.trim(),p_operation_id:op})},
 'student-month-fee':{rpc:'coaching_set_student_month_fee',valid:b=>only(b,['studentIds','batchId','periods','feeKind','mode','valueKind','valueMinor','reason'])&&isUuid(b.batchId)
   &&Array.isArray(b.studentIds)&&b.studentIds.length>=1&&b.studentIds.length<=200&&b.studentIds.every(isUuid)&&new Set(b.studentIds).size===b.studentIds.length
   &&Array.isArray(b.periods)&&b.periods.length>=1&&b.periods.length<=24&&b.periods.every(p=>typeof p==='string'&&PERIOD.test(p))&&new Set(b.periods).size===b.periods.length
   &&oneOf(b.feeKind,['monthly','exam'])&&oneOf(b.mode,['off','set','discount'])
   &&(b.mode==='off'?b.valueKind===null&&b.valueMinor===null:b.mode==='set'?b.valueKind==='amount'&&int(b.valueMinor,0,100000000000):(b.valueKind==='amount'&&int(b.valueMinor,1,100000000000))||(b.valueKind==='percent'&&int(b.valueMinor,1,100)))
   &&text(b.reason,300,3),
  args:(b,op)=>({p_student_ids:b.studentIds,p_batch_id:b.batchId,p_periods:b.periods,p_fee_kind:b.feeKind,p_mode:b.mode,p_value_kind:b.valueKind,p_value_minor:b.valueMinor,p_reason:b.reason.trim(),p_operation_id:op})},
 'student-month-fee-cancel':{rpc:'coaching_cancel_student_month_fee',valid:b=>only(b,['id'])&&isUuid(b.id),args:(b,op)=>({p_id:b.id,p_operation_id:op})},
 'admission-fee':{rpc:'coaching_add_admission_fee',valid:b=>only(b,['batchId','studentId'])&&isUuid(b.batchId)&&(b.studentId===null||isUuid(b.studentId)),args:(b,op)=>({p_batch_id:b.batchId,p_student_id:b.studentId,p_operation_id:op})},
 'material-scope':{rpc:'coaching_material_scope_write',valid:b=>only(b,['contentId','unitId','availableUntil','excluded'])&&isUuid(b.contentId)&&(b.unitId===null||isUuid(b.unitId))&&(b.availableUntil===null||(typeof b.availableUntil==='string'&&!Number.isNaN(Date.parse(b.availableUntil))))&&Array.isArray(b.excluded)&&b.excluded.length<=500&&b.excluded.every(isUuid)&&new Set(b.excluded).size===b.excluded.length,
  args:(b,op)=>({p_content_id:b.contentId,p_unit_id:b.unitId,p_available_until:b.availableUntil?new Date(b.availableUntil).toISOString():null,p_excluded:b.excluded,p_operation_id:op})},
 'student-lifecycle':{rpc:'coaching_set_student_lifecycle',valid:b=>only(b,['studentId','status','reason'])&&isUuid(b.studentId)&&oneOf(b.status,['active','inactive','cancelled','completed'])&&(b.reason===undefined||text(b.reason,500)),
  args:(b,op)=>({p_student_id:b.studentId,p_status:b.status,p_reason:(b.reason??'').trim(),p_operation_id:op})},
 'batch-write':{rpc:'coaching_batch_profile_write',valid:b=>only(b,['action','batchId','data'])&&oneOf(b.action,['create','update'])&&(b.action==='create'?b.batchId===undefined:isUuid(b.batchId))&&validBatchData(b.data,b.action==='create'),
  args:(b,op)=>({p_action:b.action,p_batch_id:b.batchId??null,p_data:b.data,p_operation_id:op})},
 'fee-rule':{rpc:'coaching_add_batch_fee_rule',valid:b=>only(b,['batchId','effectiveFrom','monthlyFeeMinor','admissionFeeMinor','dueDay','reason'])&&isUuid(b.batchId)&&PERIOD.test(b.effectiveFrom??'')&&int(b.monthlyFeeMinor,1,100000000000)&&int(b.admissionFeeMinor,0,100000000000)&&int(b.dueDay,1,28)&&text(b.reason,300,3),
  args:(b,op)=>({p_batch_id:b.batchId,p_effective_from:b.effectiveFrom,p_monthly_fee_minor:b.monthlyFeeMinor,p_admission_fee_minor:b.admissionFeeMinor,p_due_day:b.dueDay,p_reason:b.reason.trim(),p_operation_id:op})},
 concession:{rpc:'coaching_fee_concession_write',valid:b=>only(b,['action','concessionId','studentId','batchId','kind','value','startsPeriod','endsPeriod','reason'])&&(b.action==='revoke'?isUuid(b.concessionId)&&Object.keys(b).length===2
   :b.action==='grant'&&b.concessionId===undefined&&isUuid(b.studentId)&&isUuid(b.batchId)&&oneOf(b.kind,['percent','amount'])&&(b.kind==='percent'?int(b.value,1,100):int(b.value,1,100000000000))
    &&PERIOD.test(b.startsPeriod??'')&&(b.endsPeriod===undefined||b.endsPeriod===''||(PERIOD.test(b.endsPeriod)&&b.endsPeriod>=b.startsPeriod))&&text(b.reason,300,5)),
  args:(b,op)=>b.action==='revoke'?{p_action:'revoke',p_concession_id:b.concessionId,p_data:{},p_operation_id:op}
   :{p_action:'grant',p_concession_id:null,p_data:{studentId:b.studentId,batchId:b.batchId,kind:b.kind,value:b.value,startsPeriod:b.startsPeriod,...(b.endsPeriod?{endsPeriod:b.endsPeriod}:{}),reason:b.reason.trim()},p_operation_id:op}},
 'bill-period':{rpc:'coaching_bill_batch_period',valid:b=>only(b,['batchId','period'])&&isUuid(b.batchId)&&PERIOD.test(b.period??''),args:(b,op)=>({p_batch_id:b.batchId,p_period:b.period,p_operation_id:op})},
 'apply-concessions':{rpc:'coaching_apply_fee_concessions',valid:b=>only(b,['planId'])&&isUuid(b.planId),args:(b,op)=>({p_plan_id:b.planId,p_operation_id:op})},
 'exam-details':{rpc:'coaching_update_exam_details',valid:b=>only(b,['examId','title','scheduledAt','maxMarks','passMarks','instructions','coverageUnitIds','examType','durationMinutes'])&&isUuid(b.examId)&&text(b.title,120,2)
   &&typeof b.scheduledAt==='string'&&!Number.isNaN(Date.parse(b.scheduledAt))&&int(b.maxMarks,1,10000)&&(b.passMarks===null||int(b.passMarks,0,b.maxMarks))&&longText(b.instructions,4000)
   &&Array.isArray(b.coverageUnitIds)&&b.coverageUnitIds.length<=200&&b.coverageUnitIds.every(isUuid)&&oneOf(b.examType,['class_test','weekly','monthly','model_test','assignment','final'])&&(b.durationMinutes===null||int(b.durationMinutes,5,600)),
  args:(b,op)=>({p_exam_id:b.examId,p_title:b.title.trim(),p_scheduled_at:new Date(b.scheduledAt).toISOString(),p_max_marks:b.maxMarks,p_pass_marks:b.passMarks,p_instructions:b.instructions,p_coverage_unit_ids:b.coverageUnitIds,p_exam_type:b.examType,p_duration_minutes:b.durationMinutes,p_operation_id:op})},
 'exam-result-parts':{rpc:'coaching_record_exam_result_parts',valid:b=>{const part=v=>v===null||(typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=10000&&Math.round(v*100)===v*100);
   return only(b,['examId','studentId','attendance','mcq','cq','remarks'])&&isUuid(b.examId)&&isUuid(b.studentId)&&oneOf(b.attendance,['attempted','absent'])
    &&(b.attendance==='absent'?b.mcq===null&&b.cq===null:part(b.mcq)&&part(b.cq)&&(b.mcq!==null||b.cq!==null))&&text(b.remarks??'',500);},
  args:(b,op)=>({p_exam_id:b.examId,p_student_id:b.studentId,p_attendance:b.attendance,p_mcq:b.mcq,p_cq:b.cq,p_remarks:(b.remarks??'').trim(),p_operation_id:op})},
 'exam-attendance':{rpc:'coaching_record_exam_attendance',valid:b=>only(b,['examId','studentId','attendance','marks','remarks'])&&isUuid(b.examId)&&isUuid(b.studentId)&&oneOf(b.attendance,['attempted','absent'])
   &&(b.attendance==='absent'?b.marks===null:typeof b.marks==='number'&&Number.isFinite(b.marks)&&b.marks>=0&&b.marks<=10000&&Math.round(b.marks*100)===b.marks*100)&&text(b.remarks??'',500),
  args:(b,op)=>({p_exam_id:b.examId,p_student_id:b.studentId,p_attendance:b.attendance,p_marks:b.marks,p_remarks:(b.remarks??'').trim(),p_operation_id:op})},
 'session-write':{rpc:'coaching_class_session_write',valid:b=>only(b,['action','sessionId','data'])&&oneOf(b.action,['create','update','status'])&&plain(b.data)
   &&(b.action==='create'?b.sessionId===undefined:isUuid(b.sessionId))
   &&(b.action==='status'?only(b.data,['status','markTopicCompleted'])&&oneOf(b.data.status,['scheduled','completed','cancelled'])&&(b.data.markTopicCompleted===undefined||typeof b.data.markTopicCompleted==='boolean')
    :validSession(b.data,b.action==='create')),
  args:(b,op)=>({p_action:b.action,p_session_id:b.sessionId??null,p_data:b.data,p_operation_id:op})},
 'session-generate':{rpc:'coaching_generate_class_sessions',valid:b=>only(b,['batchId','from','to'])&&isUuid(b.batchId)&&DATE.test(b.from??'')&&DATE.test(b.to??'')&&b.from<=b.to
   &&(Date.parse(b.to)-Date.parse(b.from))/86400000<=61,args:(b,op)=>({p_batch_id:b.batchId,p_from:b.from,p_to:b.to,p_operation_id:op})},
 'syllabus-write':{rpc:'coaching_syllabus_unit_write',valid:b=>only(b,['action','unitId','subjectId','data'])&&oneOf(b.action,['create','update','status'])&&plain(b.data)
   &&(b.action==='create'?isUuid(b.subjectId)&&b.unitId===undefined:isUuid(b.unitId)&&b.subjectId===undefined)
   &&(b.action==='status'?only(b.data,['status','completedOn'])&&oneOf(b.data.status,['planned','in_progress','completed'])&&(b.data.completedOn===undefined||DATE.test(b.data.completedOn))
    :only(b.data,['title','parentId','weight','plannedStart','plannedEnd','notes'])&&(b.action==='update'||text(b.data.title,160,2))&&(b.data.title===undefined||text(b.data.title,160,2))
     &&(b.data.parentId===undefined||b.data.parentId===''||isUuid(b.data.parentId))&&(b.data.weight===undefined||int(b.data.weight,1,100))
     &&['plannedStart','plannedEnd'].every(key=>b.data[key]===undefined||b.data[key]===''||DATE.test(b.data[key]))&&(b.data.notes===undefined||longText(b.data.notes,1000))),
  args:(b,op)=>({p_action:b.action,p_unit_id:b.unitId??null,p_subject_id:b.subjectId??null,p_data:b.data,p_operation_id:op})},
 'attendance-mark':{rpc:'coaching_attendance_mark',valid:b=>only(b,['sessionId','marks','reason'])&&isUuid(b.sessionId)&&Array.isArray(b.marks)&&b.marks.length>=1&&b.marks.length<=120
   &&b.marks.every(m=>only(m,['studentId','status','expectedRevision'])&&isUuid(m.studentId)&&oneOf(m.status,['present','late','absent','excused'])&&(m.expectedRevision===undefined||int(m.expectedRevision,0,1000000)))
   &&new Set(b.marks.map(m=>m.studentId)).size===b.marks.length&&(b.reason===undefined||text(b.reason,300)),
  args:(b,op)=>({p_session_id:b.sessionId,p_marks:b.marks,p_reason:(b.reason??'').trim(),p_operation_id:op})},
 'attendance-scan':{rpc:'coaching_attendance_scan',valid:b=>only(b,['token','sessionId'])&&typeof b.token==='string'&&TOKEN.test(b.token)&&(b.sessionId===undefined||b.sessionId===null||isUuid(b.sessionId)),
  args:(b,op)=>({p_token:b.token,p_session_id:b.sessionId??null,p_operation_id:op})},
 'attendance-finalize':{rpc:'coaching_attendance_finalize',valid:b=>only(b,['sessionId','unmarked'])&&isUuid(b.sessionId)&&oneOf(b.unmarked,['keep','absent']),
  args:(b,op)=>({p_session_id:b.sessionId,p_unmarked:b.unmarked,p_operation_id:op})},
 'attendance-leave':{rpc:'coaching_attendance_leave_write',valid:b=>only(b,['action','leaveId','data'])&&(b.action==='create'?b.leaveId===undefined&&only(b.data,['studentId','from','to','note'])&&isUuid(b.data.studentId)
    &&DATE.test(b.data.from??'')&&DATE.test(b.data.to??'')&&b.data.to>=b.data.from&&(b.data.note===undefined||text(b.data.note,300)):b.action==='cancel'&&isUuid(b.leaveId)&&only(b.data,[])),
  args:(b,op)=>({p_action:b.action,p_leave_id:b.leaveId??null,p_data:b.data,p_operation_id:op})},
 'settings-write':{rpc:'coaching_settings_write',valid:b=>only(b,['key','patch','revision'])&&oneOf(b.key,['attendance','studentId','questionBank','smartScan','papers','dashboard','admission','alerts'])&&plain(b.patch)
   &&Object.keys(b.patch).length>=1&&Object.keys(b.patch).length<=20&&Object.values(b.patch).every(v=>typeof v==='boolean'||Number.isSafeInteger(v)||(typeof v==='string'&&v.length<=1000)||(Array.isArray(v)&&v.length<=20&&v.every(x=>typeof x==='string'&&/^[a-z][a-z-]{0,39}$/.test(x))))&&int(b.revision,0,1000000000),
  args:(b,op)=>({p_key:b.key,p_patch:b.patch,p_expected_revision:b.revision,p_operation_id:op})},
 'id-token':{rpc:'coaching_student_id_token_write',valid:b=>only(b,['studentId','action','reason'])&&isUuid(b.studentId)&&oneOf(b.action,['revoke','reissue'])&&text(b.reason,300,3),
  args:(b,op)=>({p_student_id:b.studentId,p_action:b.action,p_reason:b.reason.trim(),p_operation_id:op})},
 'question-write':{rpc:'coaching_question_write',valid:b=>only(b,['action','questionId','data','version'])&&oneOf(b.action,['create','update','status','duplicate'])&&plain(b.data)
   &&(b.action==='create'?b.questionId===undefined:isUuid(b.questionId))&&(b.version===undefined||int(b.version,1,100000)),
  args:(b,op)=>({p_action:b.action,p_question_id:b.questionId??null,p_data:b.data,p_expected_version:b.version??null,p_operation_id:op})},
 'question-import':{rpc:'coaching_question_import',valid:b=>only(b,['batchId','subjectId','unitId','items','meta'])&&isUuid(b.batchId)&&isUuid(b.subjectId)&&(b.unitId===undefined||b.unitId===null||isUuid(b.unitId))
   &&Array.isArray(b.items)&&b.items.length>=1&&b.items.length<=60&&plain(b.meta),
  args:(b,op)=>({p_batch_id:b.batchId,p_subject_id:b.subjectId,p_unit_id:b.unitId??null,p_items:b.items,p_meta:b.meta,p_operation_id:op})},
 'question-duplicates':{rpc:'coaching_question_duplicates',valid:b=>only(b,['subjectId','contents'])&&isUuid(b.subjectId)&&Array.isArray(b.contents)&&b.contents.length<=100,
  args:b=>({p_subject_id:b.subjectId,p_contents:b.contents})},
 'paper-generate':{rpc:'coaching_paper_generate',valid:b=>plain(b)&&isUuid(b.batchId)&&isUuid(b.subjectId)&&int(b.count,1,200)&&int(b.setCount,1,200)&&text(b.title,160,2),
  args:(b,op)=>({p_data:b,p_operation_id:op})},
 'paper-status':{rpc:'coaching_paper_status',valid:b=>only(b,['paperId','status'])&&isUuid(b.paperId)&&oneOf(b.status,['final','archived']),args:(b,op)=>({p_paper_id:b.paperId,p_status:b.status,p_operation_id:op})},
 'paper-set-revoke':{rpc:'coaching_paper_set_revoke',valid:b=>only(b,['setId','reason'])&&isUuid(b.setId)&&text(b.reason,300,3),args:(b,op)=>({p_set_id:b.setId,p_reason:b.reason.trim(),p_operation_id:op})},
 'paper-grade':{rpc:'coaching_paper_grade',valid:b=>only(b,['setId','examId','studentId','answers','submit'])&&isUuid(b.setId)&&isUuid(b.examId)&&isUuid(b.studentId)
   &&Array.isArray(b.answers)&&b.answers.length>=1&&b.answers.length<=300&&b.answers.every(x=>int(x,-1,3))&&typeof b.submit==='boolean',
  args:(b,op)=>({p_set_id:b.setId,p_exam_id:b.examId,p_student_id:b.studentId,p_answers:b.answers,p_submit:b.submit,p_operation_id:op})},
 'guardian-share':{rpc:'coaching_guardian_share_write',valid:b=>only(b,['action','studentId','linkId','fields','hours','note'])&&(b.action==='create'?isUuid(b.studentId)&&b.linkId===undefined&&Array.isArray(b.fields)&&b.fields.length>=1&&b.fields.length<=4
   &&b.fields.every(f=>oneOf(f,['attendance','results','routine','fees']))&&new Set(b.fields).size===b.fields.length&&[24,72,168,720,2160,8760].includes(b.hours)&&(b.note===undefined||text(b.note,200))
   :b.action==='revoke'&&isUuid(b.linkId)&&b.studentId===undefined&&(b.note===undefined||text(b.note,200))),
  args:(b,op)=>({p_action:b.action,p_student_id:b.studentId??null,p_link_id:b.linkId??null,p_fields:b.fields??null,p_hours:b.hours??null,p_note:(b.note??'').trim(),p_operation_id:op})},
 'collect-payment':{rpc:'coaching_collect_payment',valid:b=>only(b,['studentId','allocations','totalMinor','method','reference','note'])&&isUuid(b.studentId)
   &&Array.isArray(b.allocations)&&b.allocations.length>=1&&b.allocations.length<=24&&b.allocations.every(x=>only(x,['dueId','amountMinor'])&&isUuid(x.dueId)&&int(x.amountMinor,1,100000000000))
   &&new Set(b.allocations.map(x=>x.dueId)).size===b.allocations.length&&int(b.totalMinor,1,100000000000)&&b.allocations.reduce((n,x)=>n+x.amountMinor,0)===b.totalMinor
   &&oneOf(b.method,['cash','bank','mobile_banking'])&&text(b.reference??'',120)&&(b.method==='cash'||(b.reference??'').trim().length>=3)&&(b.note===undefined||text(b.note,300)),
  args:(b,op)=>({p_student_id:b.studentId,p_allocations:b.allocations.map(x=>({dueId:x.dueId,amountMinor:x.amountMinor})),p_total_minor:b.totalMinor,p_method:b.method,p_reference:(b.reference??'').trim(),p_note:(b.note??'').trim(),p_operation_id:op})},
 'claim-review':{rpc:'coaching_student_workflow_command',valid:b=>only(b,['studentId','claimId','decision','reason'])&&isUuid(b.studentId)&&isUuid(b.claimId)&&oneOf(b.decision,['verify','reject'])
   &&text(b.reason,500)&&(b.decision==='verify'||b.reason.trim().length>=5),
  args:(b,op)=>({p_student_id:b.studentId,p_action:'payment.review',p_data:{claimId:b.claimId,decision:b.decision,reason:b.reason.trim()},p_operation_id:op})},
 'admission-charge':{rpc:'coaching_admission_charge',valid:b=>only(b,['studentId','batchId','period','includeAdmission'])&&isUuid(b.studentId)&&isUuid(b.batchId)&&PERIOD.test(b.period??'')&&typeof b.includeAdmission==='boolean',
  args:(b,op)=>({p_student_id:b.studentId,p_batch_id:b.batchId,p_period:b.period,p_include_admission:b.includeAdmission,p_operation_id:op})},
 'admission-fee-choice':{rpc:'coaching_set_admission_fee_choice',valid:b=>only(b,['studentId','batchId','mode','valueKind','valueMinor','reason'])&&isUuid(b.studentId)&&isUuid(b.batchId)&&oneOf(b.mode,['full','discount','waive'])
   &&text(b.reason??'',300)&&(b.mode==='full'||(b.reason??'').trim().length>=5)
   &&(b.mode!=='discount'||(oneOf(b.valueKind,['amount','percent'])&&int(b.valueMinor,1,b.valueKind==='percent'?100:100000000000)))
   &&(b.mode==='discount'||(b.valueKind==null&&b.valueMinor==null)),
  args:(b,op)=>({p_student_id:b.studentId,p_batch_id:b.batchId,p_mode:b.mode,p_value_kind:b.mode==='discount'?b.valueKind:null,p_value_minor:b.mode==='discount'?b.valueMinor:null,p_reason:(b.reason??'').trim(),p_operation_id:op})},
 'access-code':{rpc:'coaching_access_code_write',valid:b=>only(b,['action','studentId','note'])&&oneOf(b.action,['issue','revoke'])&&isUuid(b.studentId)&&text(b.note??'',200)&&(b.action==='revoke'||(b.note??'').trim().length>=3),
  args:(b,op)=>({p_action:b.action,p_student_id:b.studentId,p_identity_note:(b.note??'').trim(),p_operation_id:op})},
 'student-form':{rpc:'coaching_student_form_write',valid:b=>only(b,['studentId','data','expectedRevision'])&&isUuid(b.studentId)&&int(b.expectedRevision,0,1000000000)&&validStudentForm(b.data),
  args:(b,op)=>({p_student_id:b.studentId,p_data:b.data,p_expected_revision:b.expectedRevision,p_operation_id:op})},
 'cash-close':{rpc:'coaching_cash_close_write',valid:b=>only(b,['action','date','openingMinor','countedMinor','reason','expectedRevision'])&&DATE.test(b.date??'')&&int(b.expectedRevision,0,100000)&&text(b.reason??'',500)
   &&(b.action==='close'?int(b.openingMinor,0,100000000000)&&int(b.countedMinor,0,100000000000):b.action==='reopen'&&b.openingMinor===undefined&&b.countedMinor===undefined&&(b.reason??'').trim().length>=5),
  args:(b,op)=>({p_action:b.action,p_date:b.date,p_opening_minor:b.openingMinor??null,p_counted_minor:b.countedMinor??null,p_reason:(b.reason??'').trim(),p_expected_revision:b.expectedRevision,p_operation_id:op})},
 'alert-pause':{rpc:'coaching_alert_pause_write',valid:b=>only(b,['action','pauseId','data'])&&(b.action==='create'?b.pauseId===undefined&&only(b.data,['studentId','type','from','to','reason'])&&isUuid(b.data.studentId)
   &&oneOf(b.data.type,['all','absence','low_attendance','overdue_fees'])&&DATE.test(b.data.from??'')&&(b.data.to===undefined||b.data.to===''||(DATE.test(b.data.to)&&b.data.to>=b.data.from))&&text(b.data.reason,300,3)
   :b.action==='cancel'&&isUuid(b.pauseId)&&only(b.data,[])),
  args:(b,op)=>({p_action:b.action,p_pause_id:b.pauseId??null,p_data:b.data,p_operation_id:op})},
};

const FORM_TEXT={fullName:160,phone:30,presentAddress:1000,schoolName:200,className:80,guardianName:160,guardianOccupation:100,guardianMobile:30,relationship:80,schoolRoll:30,shift:30,section:30,email:254};
const thisYear=()=>new Date().getUTCFullYear();
/** The owner's admission form: exact keys, lengths, email shape, JSC/SSC/HSC rows (GPA 0–5 with up to 2 decimals). */
export function validStudentForm(data){
 if(!plain(data)||!Object.keys(data).length)return false;
 for(const [key,value] of Object.entries(data)){
  if(key==='exams'){
   if(!Array.isArray(value)||value.length>3)return false;
   const seen=new Set();
   for(const row of value){if(!only(row,['exam','institution','board','passingYear','gpa'])||Object.keys(row).length!==5||!oneOf(row.exam,['JSC','SSC','HSC'])||seen.has(row.exam)||!text(row.institution,200)||!text(row.board,60)
     ||!(row.passingYear===null||int(row.passingYear,1990,thisYear()))||!(row.gpa===null||row.gpa===''||(typeof row.gpa==='string'&&/^[0-5](\.\d{1,2})?$/.test(row.gpa)&&Number(row.gpa)<=5)))return false;seen.add(row.exam);}
   continue;
  }
  if(key==='guardianMobilesExtra'){if(!Array.isArray(value)||value.length>3||!value.every(m=>typeof m==='string'&&/^[+]?[0-9][0-9 -]{5,19}$/.test(m)))return false;continue;}
  if(!Object.hasOwn(FORM_TEXT,key)||!text(value,FORM_TEXT[key]))return false;
 }
 if('fullName' in data&&data.fullName.trim().length<2)return false;
 if(data.email&&data.email.trim()&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email.trim()))return false;
 return true;
}
/** Student self-service writes (their own record only; the database re-checks ownership). */
export const STUDENT_COMMANDS={
 'my-form':{rpc:'coaching_student_form_write',valid:b=>only(b,['data','expectedRevision'])&&int(b.expectedRevision,0,1000000000)&&only(b.data,['email'])&&validStudentForm(b.data),
  args:(b,op)=>({p_student_id:null,p_data:b.data,p_expected_revision:b.expectedRevision,p_operation_id:op})},
};

/** Larger JSON bodies for question content and Smart Scan imports; everything else stays at 12 KB. */
export const BODY_LIMITS={'question-write':70000,'question-import':700000,'question-duplicates':250000,'paper-generate':24000};
export function parseCommand(action,body,operation,table=TEACHER_COMMANDS){
 const entry=Object.hasOwn(table,action)?table[action]:null;if(!entry)fail(404,'UNKNOWN_ACTION');
 if(!isUuid(operation))fail(400,'INVALID_OPERATION_ID');
 if(!entry.valid(body))fail(400,'INVALID_INPUT');
 return {rpc:entry.rpc,args:entry.args(body,operation)};
}

const KNOWN=new Map(Object.entries({
 FORBIDDEN:403,DEMO_ALREADY_ADDED:409,DEMO_IN_USE:409,EMAIL_ALREADY_REGISTERED:409,APPLICATION_NOT_FOUND:404,APPLICATION_ALREADY_DECIDED:409,REASON_REQUIRED:400,IDEMPOTENCY_CONFLICT:409,STUDENT_NOT_FOUND:404,BATCH_NOT_FOUND:404,EXAM_NOT_FOUND:404,UNIT_NOT_FOUND:404,SUBJECT_NOT_FOUND:404,PLAN_NOT_FOUND:404,CONCESSION_NOT_FOUND:404,MEDIA_NOT_FOUND:404,
 INVALID_LIFECYCLE:400,INVALID_LIFECYCLE_TRANSITION:409,LIFECYCLE_UNCHANGED:409,LIFECYCLE_REASON_REQUIRED:400,
 INVALID_BATCH:400,INVALID_SCHEDULE:400,INVALID_FEE_RULE:400,BATCH_CODE_EXISTS:409,BATCH_CODE_IMMUTABLE:409,CAPACITY_BELOW_ACTIVE:409,COVER_MEDIA_INVALID:400,
 BATCH_UNAVAILABLE:409,BATCH_NOT_BILLABLE:409,NO_FEE_RULE:409,FEE_RULE_EXISTS_FOR_PERIOD:409,
 INVALID_CONCESSION:400,STUDENT_NOT_ENROLLED:409,CONCESSION_OVERLAP:409,CONCESSION_NOT_ACTIVE:409,INVALID_INPUT:400,
 INVALID_EXAM:400,EXAM_NOT_EDITABLE:409,MARKS_EXCEED_MAX:400,COVERAGE_SUBJECT_MISMATCH:400,INVALID_RESULT:400,EXAM_NOT_SCHEDULED:409,EXAM_NOT_HELD:409,
 STUDENT_NOT_ACTIVE:409,RESULT_ALREADY_PUBLISHED:409,
 TOKEN_INVALID:404,TOKEN_REVOKED:409,ATTENDANCE_DISABLED:409,SESSION_CANCELLED:409,STUDENT_NOT_ELIGIBLE:409,CORRECTION_REASON_REQUIRED:400,ALREADY_FINALIZED:409,INVALID_ATTENDANCE:400,
 SETTINGS_REVISION_CONFLICT:409,INVALID_SETTINGS:400,NOT_FOUND:404,
 QUESTION_BANK_DISABLED:409,INVALID_QUESTION:400,QUESTION_NOT_FOUND:404,QUESTION_VERSION_CONFLICT:409,QUESTION_NOT_READY:409,SMART_SCAN_DISABLED:409,INVALID_IMPORT:400,
 INVALID_PAPER:400,INSUFFICIENT_QUESTIONS:409,SETS_EXCEED_PERMUTATIONS:409,INCLUDED_QUESTION_NOT_ELIGIBLE:409,PAPER_NOT_FOUND:404,INVALID_PAPER_TRANSITION:409,SET_NOT_FOUND:404,
 GRADING_DISABLED:409,INVALID_GRADING:400,GRADING_ALREADY_SUBMITTED:409,INVALID_MEDIA:400,MEDIA_STORAGE_NOT_VERIFIED:409,
 INVALID_SESSION:400,INVALID_SESSION_TRANSITION:409,SESSION_NOT_FOUND:404,SESSION_IN_FUTURE:409,
 INVALID_SYLLABUS:400,PARENT_SUBJECT_MISMATCH:400,SYLLABUS_DEPTH_EXCEEDED:409,SYLLABUS_TOO_LARGE:409,COMPLETION_IN_FUTURE:400,INVALID_FILTER:400,
 INVALID_PAYMENT:400,ALLOCATION_TOTAL_MISMATCH:400,PAYMENT_EXCEEDS_BALANCE:409,PAYMENT_REFERENCE_EXISTS:409,DUE_NOT_FOUND:404,PAYMENT_REPORT_NOT_FOUND:404,PAYMENT_REPORT_REVIEWED:409,
 REVISION_CONFLICT:409,CASH_DAY_CLOSED:409,CHARGE_ALREADY_ASSIGNED:409,LOGIN_NOT_LINKED:409,LOGIN_INVITE_PENDING:409,GUARDIAN_LOCKED:409,REVIEW_NOT_FOUND:404,REVIEW_NOT_APPROVED:409,SUBJECT_NOT_FOUND:404,SUBJECT_CODE_EXISTS:409,UNIT_NOT_FOUND:404,ID_SPACE_FULL:409,PREFIX_IN_USE:409,PREFIX_TAKEN:409,ENROLLMENT_NOT_ACTIVE:409,INVALID_AMOUNT:400,NOTHING_TO_WAIVE:409,MONTH_NOT_BILLED:409,FEE_ABOVE_BATCH_FEE:409,CANNOT_RAISE_BILLED_FEE:409,MONTH_ALREADY_BILLED:409,MONTH_BILLING_OFF:409,MONTH_ALREADY_SETTLED:409,NO_ADMISSION_FEE:409,ADMISSION_FEE_ALREADY_CHARGED:409,INVALID_UNIT:400,INVALID_WINDOW:400,MATERIAL_NOT_FOUND:404,STAFF_ONLY_FIELD:403,INVALID_MOBILE:400,ONE_BATCH_ONLY:409,ADMISSION_FEE_REQUIRED:409,ADMISSION_CHOICE_APPLIED:409,SCHEDULE_OVERLAP:409,PAUSE_OVERLAP:409,PAID_HANDLING_REQUIRED:409,CREDIT_ALREADY_EXISTS:409,PAUSE_NOT_FOUND:404,RESUME_MONTH_BILLED:409,NOTICE_NOT_FOUND:404,NOTICE_NOT_ACTIVE:409,STUDENT_ON_BREAK:409,OVERRIDE_NOT_FOUND:404,OVERRIDE_NOT_ACTIVE:409,INVALID_EMAIL:400,INVALID_EXAM:400,ADMISSION_NOT_CREATED:409,IDENTITY_NOTE_REQUIRED:400,CASH_DAY_NOT_CLOSED:409,CASH_REASON_REQUIRED:400,
}));
/** Maps a PostgREST RPC error body to a safe status/code; unknown errors never leak details. */
export function managementFailure(status,body){
 const message=plain(body)?String(body.message??''):'';
 if(KNOWN.has(message))return {status:KNOWN.get(message),code:message};
 if(status===401)return {status:401,code:'UNAUTHORIZED'};
 if(status===404&&/function/i.test(message))return {status:503,code:'MIGRATION_NOT_APPLIED'};
 return {status:503,code:'SERVICE_UNAVAILABLE'};
}
