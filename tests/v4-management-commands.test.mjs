import test from 'node:test';
import assert from 'node:assert/strict';
import {parseCommand,parseRead,TEACHER_READS,STUDENT_READS,TOKEN,BODY_LIMITS} from '../src/server/management-commands.mjs';

const op='3f0c6a4e-2b1d-4c8e-9f7a-1b2c3d4e5f60',id='0b0c6a4e-2b1d-4c8e-9f7a-1b2c3d4e5f61',tok='a'.repeat(43);

test('V4 commands parse with exact keys and reject extras',()=>{
 assert.equal(parseCommand('attendance-scan',{token:tok},op).args.p_session_id,null);
 assert.equal(parseCommand('attendance-scan',{token:tok,sessionId:id},op).args.p_session_id,id);
 assert.throws(()=>parseCommand('attendance-scan',{token:'short'},op),/INVALID_INPUT/);
 assert.throws(()=>parseCommand('attendance-scan',{token:tok,extra:1},op),/INVALID_INPUT/);
 assert.equal(parseCommand('attendance-mark',{sessionId:id,marks:[{studentId:id,status:'present',expectedRevision:0}]},op).rpc,'coaching_attendance_mark');
 assert.throws(()=>parseCommand('attendance-mark',{sessionId:id,marks:[{studentId:id,status:'here'}]},op),/INVALID_INPUT/);
 assert.throws(()=>parseCommand('attendance-mark',{sessionId:id,marks:[{studentId:id,status:'present'},{studentId:id,status:'absent'}]},op),/INVALID_INPUT/,'duplicate student rejected');
 assert.equal(parseCommand('attendance-finalize',{sessionId:id,unmarked:'absent'},op).args.p_unmarked,'absent');
 assert.equal(parseCommand('settings-write',{key:'attendance',patch:{graceMinutes:5},revision:0},op).args.p_key,'attendance');
 assert.throws(()=>parseCommand('settings-write',{key:'secrets',patch:{a:1},revision:0},op),/INVALID_INPUT/);
 // Dashboard preferences: short lists of id strings only (the database checks each id against its own list).
 assert.deepEqual(parseCommand('settings-write',{key:'dashboard',patch:{quickActions:['collect','verify-payments'],hiddenSections:[]},revision:0},op).args.p_patch.quickActions,['collect','verify-payments']);
 assert.throws(()=>parseCommand('settings-write',{key:'dashboard',patch:{quickActions:[{x:1}]},revision:0},op),/INVALID_INPUT/);
 assert.throws(()=>parseCommand('settings-write',{key:'dashboard',patch:{quickActions:['Bad Id']},revision:0},op),/INVALID_INPUT/);
 assert.throws(()=>parseCommand('settings-write',{key:'dashboard',patch:{quickActions:Array(21).fill('collect')},revision:0},op),/INVALID_INPUT/);
 assert.equal(parseCommand('id-token',{studentId:id,action:'reissue',reason:'Lost card'},op).args.p_action,'reissue');
 assert.equal(parseCommand('paper-grade',{setId:id,examId:id,studentId:id,answers:[0,-1,3],submit:false},op).args.p_answers.length,3);
 assert.throws(()=>parseCommand('paper-grade',{setId:id,examId:id,studentId:id,answers:[4],submit:false},op),/INVALID_INPUT/);
});

test('V4 reads: token/code lookups and role separation',()=>{
 assert.ok(TOKEN.test(tok));assert.ok(!TOKEN.test('<script>'));
 assert.equal(parseRead(TEACHER_READS,'student-overview',new URLSearchParams({studentId:id})).args.p_student_id,id);
 assert.equal(parseRead(TEACHER_READS,'batch-roster',new URLSearchParams({batchId:id})).args.p_batch_id,id);
 assert.throws(()=>parseRead(TEACHER_READS,'student-overview',new URLSearchParams({studentId:'x'})));
 assert.equal(STUDENT_READS['student-overview'],undefined,'Students cannot call the staff overview');
 assert.equal(parseRead(TEACHER_READS,'set-key',new URLSearchParams({token:tok})).args.p_token,tok);
 assert.equal(parseRead(TEACHER_READS,'set-key',new URLSearchParams({code:'AB12CD34EF'})).args.p_code,'AB12CD34EF');
 assert.throws(()=>parseRead(TEACHER_READS,'set-key',new URLSearchParams({token:tok,code:'AB12CD34EF'})),/INVALID_FILTER/);
 assert.equal(parseRead(TEACHER_READS,'resolve-token',new URLSearchParams({token:tok})).rpc,'coaching_resolve_student_token');
 assert.equal(parseRead(STUDENT_READS,'attendance-summary',new URLSearchParams()).args.p_student_id,null,'students only ever read their own summary');
 assert.throws(()=>parseRead(STUDENT_READS,'questions',new URLSearchParams({batchId:id})),/UNKNOWN_ACTION/);
 assert.throws(()=>parseRead(STUDENT_READS,'set-key',new URLSearchParams({token:tok})),/UNKNOWN_ACTION/);
 assert.ok(BODY_LIMITS['question-import']>BODY_LIMITS['question-write']);
});

test('office collection, claim review and cash close commands validate strictly',()=>{
 const id2='1b0c6a4e-2b1d-4c8e-9f7a-1b2c3d4e5f62';
 const ok={studentId:id,allocations:[{dueId:id,amountMinor:100000},{dueId:id2,amountMinor:50000}],totalMinor:150000,method:'mobile_banking',reference:' TRX-1 '};
 const c=parseCommand('collect-payment',ok,op);assert.equal(c.rpc,'coaching_collect_payment');assert.equal(c.args.p_reference,'TRX-1');assert.equal(c.args.p_note,'');
 assert.throws(()=>parseCommand('collect-payment',{...ok,totalMinor:150001},op),/INVALID_INPUT/,'total must equal the allocations');
 assert.throws(()=>parseCommand('collect-payment',{...ok,allocations:[{dueId:id,amountMinor:75000},{dueId:id,amountMinor:75000}]},op),/INVALID_INPUT/,'duplicate due');
 assert.throws(()=>parseCommand('collect-payment',{...ok,reference:''},op),/INVALID_INPUT/,'digital needs a reference');
 assert.equal(parseCommand('collect-payment',{...ok,method:'cash',reference:''},op).args.p_method,'cash');
 assert.throws(()=>parseCommand('collect-payment',{...ok,allocations:[{dueId:id,amountMinor:1.5}],totalMinor:1.5},op),/INVALID_INPUT/,'paisa are integers');
 assert.throws(()=>parseCommand('collect-payment',{...ok,advance:true},op),/INVALID_INPUT/);
 assert.equal(parseCommand('claim-review',{studentId:id,claimId:id2,decision:'verify',reason:''},op).args.p_data.decision,'verify');
 assert.equal(parseCommand('claim-review',{studentId:id,claimId:id2,decision:'verify',reason:''},op).args.p_action,'payment.review');
 assert.throws(()=>parseCommand('claim-review',{studentId:id,claimId:id2,decision:'reject',reason:'no'},op),/INVALID_INPUT/,'reject needs a reason');
 assert.equal(parseCommand('cash-close',{action:'close',date:'2026-12-08',openingMinor:0,countedMinor:5000,reason:'',expectedRevision:0},op).args.p_counted_minor,5000);
 assert.throws(()=>parseCommand('cash-close',{action:'close',date:'2026-12-08',openingMinor:0,reason:'',expectedRevision:0},op),/INVALID_INPUT/,'count required');
 assert.equal(parseCommand('cash-close',{action:'reopen',date:'2026-12-08',reason:'Late payment',expectedRevision:1},op).args.p_opening_minor,null);
 assert.throws(()=>parseCommand('cash-close',{action:'reopen',date:'2026-12-08',reason:'x',expectedRevision:1},op),/INVALID_INPUT/);
 assert.equal(parseRead(TEACHER_READS,'claims-inbox',new URLSearchParams('status=pending&limit=20&offset=0')).args.p_method,'');
 assert.throws(()=>parseRead(TEACHER_READS,'claims-inbox',new URLSearchParams('status=all')),/INVALID_FILTER/);
 assert.equal(parseRead(TEACHER_READS,'cash-day',new URLSearchParams('date=2026-12-08')).rpc,'coaching_cash_day');
 assert.equal(parseRead(TEACHER_READS,'collection-search',new URLSearchParams('q= rahim ')).args.p_q,'rahim');
});

test('quick admission reads and first-charge command validate strictly',()=>{
 const c=parseCommand('admission-charge',{studentId:id,batchId:id,period:'2026-12',includeAdmission:true},op);
 assert.equal(c.rpc,'coaching_admission_charge');assert.equal(c.args.p_include_admission,true);
 assert.throws(()=>parseCommand('admission-charge',{studentId:id,batchId:id,period:'2026-13',includeAdmission:true},op),/INVALID_INPUT/);
 assert.throws(()=>parseCommand('admission-charge',{studentId:id,batchId:id,period:'2026-12',includeAdmission:'yes'},op),/INVALID_INPUT/);
 assert.throws(()=>parseCommand('admission-charge',{studentId:id,batchId:id,period:'2026-12',includeAdmission:true,amountMinor:1},op),/INVALID_INPUT/,'amount always comes from the fee rule');
 assert.equal(parseRead(TEACHER_READS,'admission-dedupe',new URLSearchParams('name= Tania &phone=017&guardianMobile=')).args.p_name,'Tania');
 assert.equal(parseRead(TEACHER_READS,'admission-status',new URLSearchParams('studentId='+id)).rpc,'coaching_admission_status');
 assert.throws(()=>parseRead(TEACHER_READS,'admission-unfinished',new URLSearchParams('all=1')),/INVALID_FILTER/);
});

test('Student form: Student table accepts only my-form; staff need student-form; strict fields',async()=>{
 const {STUDENT_COMMANDS,validStudentForm}=await import('../src/server/management-commands.mjs');
 const row={exam:'SSC',institution:'Khulna Zilla School',board:'Jashore',passingYear:2024,gpa:'4.50'};
 const s=parseCommand('my-form',{data:{email:'a@b.co'},expectedRevision:3},op,STUDENT_COMMANDS);
 assert.throws(()=>parseCommand('my-form',{data:{section:'B'},expectedRevision:3},op,STUDENT_COMMANDS),/INVALID/,'Students only add an email (owner rule 2026-12-10)');
 assert.equal(validStudentForm({guardianMobilesExtra:['01911000000']}),true);assert.equal(validStudentForm({guardianMobilesExtra:['x']}),false);
 assert.equal(s.rpc,'coaching_student_form_write');assert.equal(s.args.p_student_id,null,'always own record');
 assert.throws(()=>parseCommand('my-form',{data:{section:'B'},expectedRevision:3},op),/UNKNOWN_ACTION/,'not a staff command');
 assert.throws(()=>parseCommand('student-form',{studentId:id,data:{section:'B'},expectedRevision:1},op,STUDENT_COMMANDS),/UNKNOWN_ACTION/,'Students cannot name another Student');
 assert.equal(parseCommand('student-form',{studentId:id,data:{guardianMobile:'01711000000'},expectedRevision:1},op).args.p_student_id,id);
 assert.equal(validStudentForm({exams:[{...row,gpa:'5.5'}]}),false);assert.equal(validStudentForm({exams:[{...row,gpa:'5'}]}),true);
 assert.equal(validStudentForm({exams:[row,row]}),false,'one row per exam');assert.equal(validStudentForm({email:'nope'}),false);assert.equal(validStudentForm({email:''}),true);
 assert.equal(validStudentForm({accountStatus:'active'}),false);assert.equal(validStudentForm({fullName:'A'}),false);
});

test('admission fee choice per batch validates strictly',()=>{
 const full=parseCommand('admission-fee-choice',{studentId:id,batchId:id,mode:'full'},op);
 assert.equal(full.rpc,'coaching_set_admission_fee_choice');assert.deepEqual([full.args.p_value_kind,full.args.p_value_minor,full.args.p_reason],[null,null,'']);
 const pct=parseCommand('admission-fee-choice',{studentId:id,batchId:id,mode:'discount',valueKind:'percent',valueMinor:25,reason:' Early admission '},op);
 assert.deepEqual([pct.args.p_value_kind,pct.args.p_value_minor,pct.args.p_reason],['percent',25,'Early admission']);
 assert.equal(parseCommand('admission-fee-choice',{studentId:id,batchId:id,mode:'waive',reason:'Sibling admitted'},op).args.p_mode,'waive');
 assert.throws(()=>parseCommand('admission-fee-choice',{studentId:id,batchId:id,mode:'waive',reason:'no'},op),/INVALID_INPUT/,'reason needed');
 assert.throws(()=>parseCommand('admission-fee-choice',{studentId:id,batchId:id,mode:'discount',valueKind:'percent',valueMinor:101,reason:'Too much off'},op),/INVALID_INPUT/);
 assert.throws(()=>parseCommand('admission-fee-choice',{studentId:id,batchId:id,mode:'discount',valueKind:'amount',reason:'Missing amount'},op),/INVALID_INPUT/);
 assert.throws(()=>parseCommand('admission-fee-choice',{studentId:id,batchId:id,mode:'waive',valueKind:'amount',valueMinor:5,reason:'Sibling admitted'},op),/INVALID_INPUT/);
 assert.equal(parseRead(TEACHER_READS,'student-admission-fees',new URLSearchParams('studentId='+id)).rpc,'coaching_student_admission_fees');
});

test('batch month and class time change commands validate strictly',()=>{
 const m=parseCommand('batch-month',{batchId:id,period:'2027-01',monthlyFeeMinor:60000,examFeeMinor:0,alertsWhatsapp:false,alertsSms:null,reason:' Eid month '},op);
 assert.equal(m.rpc,'coaching_set_batch_month');assert.deepEqual([m.args.p_monthly_fee_minor,m.args.p_exam_fee_minor,m.args.p_alerts_whatsapp,m.args.p_alerts_sms,m.args.p_reason],[60000,0,false,null,'Eid month']);
 assert.equal(parseCommand('batch-month',{batchId:id,period:'2027-01',monthlyFeeMinor:null,examFeeMinor:null,alertsWhatsapp:true,alertsSms:true,reason:''},op).args.p_reason,'','no reason needed for alerts only');
 assert.throws(()=>parseCommand('batch-month',{batchId:id,period:'2027-01',monthlyFeeMinor:5000,examFeeMinor:null,alertsWhatsapp:null,alertsSms:null,reason:''},op),/INVALID_INPUT/,'reason needed with a fee');
 assert.throws(()=>parseCommand('batch-month',{batchId:id,period:'2027-13',monthlyFeeMinor:null,examFeeMinor:null,alertsWhatsapp:null,alertsSms:null,reason:''},op),/INVALID_INPUT/);
 assert.throws(()=>parseCommand('batch-month',{batchId:id,period:'2027-01',monthlyFeeMinor:-1,examFeeMinor:null,alertsWhatsapp:null,alertsSms:null,reason:'Bad fee'},op),/INVALID_INPUT/);
 const s=parseCommand('schedule-override',{batchId:id,from:'2027-03-01',to:'2027-03-31',days:[0,4],startMinute:600,endMinute:690,reason:'Ramadan time'},op);
 assert.equal(s.rpc,'coaching_set_schedule_override');assert.deepEqual(s.args.p_days,[0,4]);
 assert.equal(parseCommand('schedule-override',{batchId:id,from:'2027-03-01',to:'2027-03-01',days:null,startMinute:600,endMinute:690,reason:'One day'},op).args.p_days,null);
 for(const bad of [{to:'2027-02-01'},{days:[]},{days:[7]},{days:[1,1]},{endMinute:600},{reason:'no'}])
  assert.throws(()=>parseCommand('schedule-override',{batchId:id,from:'2027-03-01',to:'2027-03-31',days:[0],startMinute:600,endMinute:690,reason:'Ramadan time',...bad},op),/INVALID_INPUT/);
 assert.equal(parseCommand('schedule-override-cancel',{id},op).rpc,'coaching_cancel_schedule_override');
 assert.equal(parseRead(TEACHER_READS,'batch-month-settings',new URLSearchParams({batchId:id,year:'2027'})).args.p_year,2027);
 assert.equal(parseRead(TEACHER_READS,'schedule-overrides',new URLSearchParams({batchId:id})).rpc,'coaching_batch_schedule_overrides');
});

test('student break commands validate strictly',()=>{
 const base={studentIds:[id],batchId:id,from:'2027-03',to:'2027-04',keepExamFee:false,reason:' Exam leave ',paidHandling:'credit',creditPeriod:'2027-05',refundMethod:null};
 const p=parseCommand('enrollment-pause',base,op);
 assert.equal(p.rpc,'coaching_pause_enrollments');assert.deepEqual([p.args.p_reason,p.args.p_credit_period,p.args.p_to],['Exam leave','2027-05','2027-04']);
 assert.equal(parseCommand('enrollment-pause',{...base,to:null,paidHandling:'refund',creditPeriod:null,refundMethod:'cash'},op).args.p_refund_method,'cash');
 for(const bad of [{to:'2027-02'},{studentIds:[]},{studentIds:[id,id]},{reason:'no'},{paidHandling:'none'},{paidHandling:'refund',creditPeriod:null},{creditPeriod:'2027-02'},{refundMethod:'cash'},{keepExamFee:'yes'},{extra:1}])
  assert.throws(()=>parseCommand('enrollment-pause',{...base,...bad},op),/INVALID_INPUT/);
 assert.equal(parseCommand('enrollment-pause',{...base,paidHandling:'none',creditPeriod:null},op).args.p_paid_handling,'none');
 assert.equal(parseCommand('pause-preview',{studentIds:[id],batchId:id,from:'2027-03',to:null,keepExamFee:true},op).rpc,'coaching_pause_preview');
 assert.throws(()=>parseCommand('pause-preview',{studentIds:[id],batchId:id,from:'2027-03',to:'2027-01',keepExamFee:true},op),/INVALID_INPUT/);
 assert.equal(parseCommand('enrollment-resume',{studentIds:[id],batchId:id,resumePeriod:'2027-05'},op).args.p_resume_period,'2027-05');
 assert.throws(()=>parseCommand('enrollment-resume',{studentIds:[id],batchId:id,resumePeriod:'2027-5'},op),/INVALID_INPUT/);
 assert.equal(parseRead(TEACHER_READS,'enrollment-pauses',new URLSearchParams({batchId:id})).args.p_student_id,null);
 assert.equal(parseRead(TEACHER_READS,'enrollment-pauses',new URLSearchParams({studentId:id})).args.p_batch_id,null);
 assert.throws(()=>parseRead(TEACHER_READS,'enrollment-pauses',new URLSearchParams({})),/INVALID_FILTER/);
 assert.deepEqual(parseRead(TEACHER_READS,'batch-timetable',new URLSearchParams({from:'2027-03-07',to:'2027-03-13'})).args,{p_from:'2027-03-07',p_to:'2027-03-13'});
 assert.throws(()=>parseRead(TEACHER_READS,'batch-timetable',new URLSearchParams({from:'2027-03-07',to:'2027-05-07'})),/INVALID_FILTER/);
 assert.throws(()=>parseRead(TEACHER_READS,'batch-timetable',new URLSearchParams({from:'2027-03-07',to:'2027-03-01'})),/INVALID_FILTER/);
 assert.throws(()=>parseRead(TEACHER_READS,'batch-timetable',new URLSearchParams({from:'7 March',to:'2027-03-01'})),/INVALID/);
 // Phase 7: notices.
 const nb={batchIds:[id],kind:'class_off',from:'2027-03-07',to:'2027-03-14',title:'Class off',body:'Classes are off.\nSee you next week.',whatsapp:true,sms:false,includeStudents:true,cancelClasses:true};
 const nc=parseCommand('notice-create',nb,op);
 assert.equal(nc.rpc,'coaching_notice_create');assert.deepEqual([nc.args.p_body,nc.args.p_cancel_classes,nc.args.p_operation_id],['Classes are off.\nSee you next week.',true,op]);
 for(const bad of [{batchIds:[]},{batchIds:[id,id]},{kind:'party'},{to:'2027-03-01'},{to:'2027-07-01'},{title:'x'},{body:'a\tb'},{whatsapp:'yes'},{kind:'notice',cancelClasses:true},{extra:1}])
  assert.throws(()=>parseCommand('notice-create',{...nb,...bad},op),/INVALID_INPUT/);
 assert.equal(parseCommand('notice-preview',{batchIds:[id],from:'2027-03-07',to:'2027-03-07',includeStudents:false,cancelClasses:false},op).rpc,'coaching_notice_preview');
 assert.deepEqual(parseCommand('notice-withdraw',{id},op).args,{p_id:id,p_operation_id:op});
 assert.deepEqual(parseRead(TEACHER_READS,'notice-deliveries',new URLSearchParams({noticeId:id})).args,{p_notice_id:id});
 assert.equal(parseRead(TEACHER_READS,'notices',new URLSearchParams({})).rpc,'coaching_notices');
 // Payment SMS: the admin switch takes one boolean; the log takes nothing.
 assert.deepEqual(parseCommand('payment-sms-switch',{enabled:false},op),{rpc:'coaching_payment_sms_switch',args:{p_enabled:false}});
 for(const bad of [{enabled:'no'},{},{enabled:true,extra:1}])assert.throws(()=>parseCommand('payment-sms-switch',bad,op),/INVALID_INPUT/);
 assert.deepEqual(parseRead(TEACHER_READS,'payment-sms-log',new URLSearchParams({})),{rpc:'coaching_payment_sms_log',args:{p_limit:30}});
 // WhatsApp send list (wa.me links): exact keys, a uuid and one of three states.
 assert.deepEqual(parseRead(TEACHER_READS,'notice-wa-queue',new URLSearchParams({noticeId:id})),{rpc:'coaching_notice_wa_queue',args:{p_notice_id:id}});
 assert.throws(()=>parseRead(TEACHER_READS,'notice-wa-queue',new URLSearchParams({noticeId:'x'})),/INVALID_FILTER/);
 assert.equal(parseRead(TEACHER_READS,'notice-wa-progress',new URLSearchParams({})).rpc,'coaching_notice_wa_progress');
 assert.deepEqual(parseCommand('notice-wa-start',{noticeId:id},op),{rpc:'coaching_notice_wa_start',args:{p_notice_id:id}});
 assert.deepEqual(parseCommand('notice-wa-mark',{id,status:'opened'},op).args,{p_item_id:id,p_status:'opened'});
 for(const bad of [{id,status:'sent'},{id:'x',status:'opened'},{id,status:'opened',extra:1},{id}])
  assert.throws(()=>parseCommand('notice-wa-mark',bad,op),/INVALID_INPUT/);
 assert.throws(()=>parseCommand('notice-wa-start',{noticeId:id,batchIds:[id]},op),/INVALID_INPUT/);
 assert.equal(parseRead(STUDENT_READS,'my-updates',new URLSearchParams({})).rpc,'coaching_student_my_updates');
 assert.throws(()=>parseRead(STUDENT_READS,'my-updates',new URLSearchParams({studentId:id})),'a Student reads only their own updates');
 assert.equal(TEACHER_READS['my-updates'],undefined);
});
