-- Rollback-only verification for migrations 20261027100000..100300.
-- Run AFTER the migration statements in the same transaction. The final statement always
-- raises, so nothing (migrations, fixtures, audit rows) is ever committed.
-- :teacher and :student are placeholders replaced by the runner with real profile ids.
create temp table t_log(n serial primary key, k text not null, v text);
grant all on t_log to authenticated;
grant usage on sequence t_log_n_seq to authenticated;
create temp table t_ids(k text primary key, id uuid not null);
grant all on t_ids to authenticated;

create function pg_temp.op() returns uuid language sql as 'select gen_random_uuid()';
create function pg_temp.as_user(p uuid) returns void language sql as
$$ select set_config('request.jwt.claims',json_build_object('sub',p,'role','authenticated')::text,true) $$;

-- Baseline genuine finance totals, captured as the owner before any fixture exists.
insert into t_log(k,v) select 'baseline', (select count(*) from public.payments)||'/'||(select coalesce(sum(amount_minor),0) from public.payments)||'/'||(select count(*) from public.payment_receipts);

select pg_temp.as_user(':teacher');
set local role authenticated;

do $t$
declare r jsonb;bid uuid;sid uuid;sid2 uuid;plan uuid;d1 uuid;d2 uuid;p1 uuid;p2 uuid;p3 uuid;subj uuid;ch1 uuid;ch2 uuid;tp1 uuid;tp2 uuid;ex uuid;e1 uuid;e2 uuid;e3 uuid;op uuid;
 procedure_ok boolean;
begin
 -- A. Offline admission without Auth.
 r:=public.coaching_create_offline_student('Offline Test Student A',pg_temp.op());sid:=(r->>'id')::uuid;
 r:=public.coaching_create_offline_student('Offline Test Student B',pg_temp.op());sid2:=(r->>'id')::uuid;
 r:=public.coaching_student_admission_read(sid);
 insert into t_log(k,v) values('A.admission_read_offline',r->>'fullName'||'|email='||(r->>'email')||'|status='||(r->>'accountStatus'));
 op:=pg_temp.op();r:=public.coaching_create_offline_student('Offline Test Student C',op);
 insert into t_log(k,v) values('A.idempotent_replay',(public.coaching_create_offline_student('Offline Test Student C',op)->>'id')=(r->>'id')::text);
 begin perform public.coaching_create_offline_student('Different name',op);insert into t_log(k,v) values('A.idempotency_conflict','NOT RAISED');
 exception when others then insert into t_log(k,v) values('A.idempotency_conflict',sqlerrm);end;

 -- B. Batch profile and enrollment.
 r:=public.coaching_batch_profile_write('create',null,jsonb_build_object('code','ZZTEST-PHY27','name','Physics HSC 2027 (test)','capacity',3,'status','active',
   'subject','Physics','academicLevel','HSC','academicSession','2026-27','description','Rollback fixture','scheduleSummary','Sat Mon Wed 10:00'),pg_temp.op());
 bid:=(r->>'id')::uuid;insert into t_log(k,v) values('B.batch_created',r::text);
 r:=public.coaching_request_enrollment(sid,bid,pg_temp.op());perform public.coaching_decide_enrollment((r->>'id')::uuid,'approve',pg_temp.op());
 r:=public.coaching_request_enrollment(sid2,bid,pg_temp.op());perform public.coaching_decide_enrollment((r->>'id')::uuid,'approve',pg_temp.op());
 r:=public.coaching_request_enrollment(':student',bid,pg_temp.op());perform public.coaching_decide_enrollment((r->>'id')::uuid,'approve',pg_temp.op());
 insert into t_log(k,v) values('B.active_enrollments',(select count(*) from public.enrollments where batch_id=bid and status='active')::text);
 begin perform public.coaching_request_enrollment(sid,bid,pg_temp.op());insert into t_log(k,v) values('B.duplicate_enrollment','NOT RAISED');
 exception when others then insert into t_log(k,v) values('B.duplicate_enrollment',sqlerrm);end;
 begin perform public.coaching_batch_profile_write('update',bid,jsonb_build_object('capacity',2),pg_temp.op());insert into t_log(k,v) values('B.capacity_below_active','NOT RAISED');
 exception when others then insert into t_log(k,v) values('B.capacity_below_active',sqlerrm);end;
 begin perform public.coaching_batch_profile_write('delete',bid,'{}',pg_temp.op());insert into t_log(k,v) values('B.delete_with_history','NOT RAISED');
 exception when others then insert into t_log(k,v) values('B.delete_with_history',sqlerrm);end;
 r:=public.coaching_batch_profile_write('create',null,jsonb_build_object('code','ZZTEST-DRAFT','name','Unused draft','capacity',5,'status','draft'),pg_temp.op());
 insert into t_log(k,v) values('B.delete_unused_draft',public.coaching_batch_profile_write('delete',(r->>'id')::uuid,'{}',pg_temp.op())::text);
 r:=public.coaching_batch_profile_write('create',null,jsonb_build_object('code','ZZTEST-ARCH','name','Archive via legacy RPC','capacity',5),pg_temp.op());
 perform public.coaching_update_batch((r->>'id')::uuid,null,null,true,pg_temp.op());
 insert into t_log(k,v) values('B.legacy_archive_sync',(select lifecycle_status||'/'||is_archived from public.batches where id=(r->>'id')::uuid));

 -- C. Fee rules, concession and installments.
 r:=public.coaching_add_batch_fee_rule(bid,'2026-10',300000,50000,5,'Initial tuition',pg_temp.op());
 r:=public.coaching_add_batch_fee_rule(bid,'2027-01',320000,50000,5,'Revised tuition from January',pg_temp.op());
 insert into t_log(k,v) values('C.current_fee',(public.coaching_batch_profile(bid)->'currentFee')::text);
 r:=public.coaching_fee_concession_write('grant',null,jsonb_build_object('studentId',sid2,'batchId',bid,'kind','percent','value',10,'startsPeriod','2026-10','reason','Sibling discount'),pg_temp.op());
 begin perform public.coaching_fee_concession_write('grant',null,jsonb_build_object('studentId',sid2,'batchId',bid,'kind','amount','value',100,'startsPeriod','2026-12','reason','Overlapping test'),pg_temp.op());
  insert into t_log(k,v) values('C.concession_overlap','NOT RAISED');
 exception when others then insert into t_log(k,v) values('C.concession_overlap',sqlerrm);end;
 r:=public.coaching_create_fee_plan(bid,'2026-10',300000,date '2026-10-05','October 2026 tuition',pg_temp.op());plan:=(r->>'id')::uuid;
 r:=public.coaching_generate_monthly_dues(plan,pg_temp.op());insert into t_log(k,v) values('C.dues_generated',r::text);
 op:=pg_temp.op();r:=public.coaching_apply_fee_concessions(plan,op);insert into t_log(k,v) values('C.concessions_applied',r::text);
 insert into t_log(k,v) values('C.concessions_replay',public.coaching_apply_fee_concessions(plan,op)::text);
 insert into t_log(k,v) values('C.concessions_rerun_new_op',public.coaching_apply_fee_concessions(plan,pg_temp.op())::text);
 select id into d1 from public.monthly_dues where fee_plan_id=plan and student_id=sid;
 select id into d2 from public.monthly_dues where fee_plan_id=plan and student_id=sid2;
 p1:=(public.coaching_post_payment(d1,sid,100000,'cash','',pg_temp.op())->>'id')::uuid;
 p2:=(public.coaching_post_payment(d1,sid,150000,'cash','',pg_temp.op())->>'id')::uuid;
 insert into t_log(k,v) values('C.after_two_payments',(select count(*)||' payments, collected='||sum(amount_minor) from public.payments where due_id=d1));
 begin perform public.coaching_post_payment(d1,sid,50001,'cash','',pg_temp.op());insert into t_log(k,v) values('C.overpayment','NOT RAISED');
 exception when others then insert into t_log(k,v) values('C.overpayment',sqlerrm);end;
 p3:=(public.coaching_post_payment(d1,sid,50000,'cash','',pg_temp.op())->>'id')::uuid;
 insert into t_log(k,v) values('C.receipt1',(public.coaching_payment_receipt(p1,true)->'snapshot')::text);
 insert into t_log(k,v) values('C.receipt2',(public.coaching_payment_receipt(p2,true)->'snapshot')::text);
 insert into t_log(k,v) values('C.receipt3',(public.coaching_payment_receipt(p3,true)->'snapshot')::text);
 insert into t_log(k,v) values('C.concession_due',(select amount_minor||' charged, waived='||coalesce((select sum(amount_minor) from public.payment_adjustments where due_id=d2),0) from public.monthly_dues where id=d2));

 -- D. Login reservation.
 r:=public.coaching_prepare_student_login(sid,'offline-a@example.invalid',pg_temp.op());insert into t_log(k,v) values('D.login_prepared',r::text);
 insert into t_log(k,v) values('D.login_state',public.coaching_student_login_state(sid)::text);
 begin perform public.coaching_prepare_student_login(sid2,'OFFLINE-A@example.invalid',pg_temp.op());insert into t_log(k,v) values('D.duplicate_email','NOT RAISED');
 exception when others then insert into t_log(k,v) values('D.duplicate_email',sqlerrm);end;
 begin perform public.coaching_prepare_student_login(':student','someone-new@example.invalid',pg_temp.op());insert into t_log(k,v) values('D.already_linked','NOT RAISED');
 exception when others then insert into t_log(k,v) values('D.already_linked',sqlerrm);end;

 -- E. Syllabus hierarchy and weighted progress.
 subj:=(public.coaching_create_subject(bid,'PHY','Physics',pg_temp.op())->>'id')::uuid;
 ch1:=(public.coaching_syllabus_unit_write('create',null,subj,jsonb_build_object('title','Vectors'),pg_temp.op())->>'id')::uuid;
 tp1:=(public.coaching_syllabus_unit_write('create',null,subj,jsonb_build_object('title','Vector addition','parentId',ch1,'weight',1),pg_temp.op())->>'id')::uuid;
 tp2:=(public.coaching_syllabus_unit_write('create',null,subj,jsonb_build_object('title','Dot and cross product','parentId',ch1,'weight',3),pg_temp.op())->>'id')::uuid;
 ch2:=(public.coaching_syllabus_unit_write('create',null,subj,jsonb_build_object('title','Newtonian Mechanics','weight',4),pg_temp.op())->>'id')::uuid;
 perform public.coaching_syllabus_unit_write('status',tp1,null,jsonb_build_object('status','completed','completedOn','2026-10-10'),pg_temp.op());
 perform public.coaching_syllabus_unit_write('status',tp2,null,jsonb_build_object('status','in_progress'),pg_temp.op());
 r:=public.coaching_batch_syllabus_progress(bid);
 insert into t_log(k,v) values('E.progress_after_1_of_8',(r->>'progressBasisPoints')||' chapter1='||(r->'subjects'->0->'chapters'->0->>'progressBasisPoints'));
 perform public.coaching_syllabus_unit_write('status',tp2,null,jsonb_build_object('status','completed'),pg_temp.op());
 insert into t_log(k,v) values('E.progress_after_4_of_8',public.coaching_batch_syllabus_progress(bid)->>'progressBasisPoints');
 begin perform public.coaching_syllabus_unit_write('create',null,subj,jsonb_build_object('title','Too deep','parentId',tp1),pg_temp.op());insert into t_log(k,v) values('E.depth_guard','NOT RAISED');
 exception when others then insert into t_log(k,v) values('E.depth_guard',sqlerrm);end;
 begin perform public.coaching_syllabus_unit_write('delete',ch1,null,'{}',pg_temp.op());insert into t_log(k,v) values('E.delete_with_topics','NOT RAISED');
 exception when others then insert into t_log(k,v) values('E.delete_with_topics',sqlerrm);end;
 begin perform public.coaching_syllabus_unit_write('status',ch2,null,jsonb_build_object('status','completed','completedOn','2999-01-01'),pg_temp.op());insert into t_log(k,v) values('E.future_completion','NOT RAISED');
 exception when others then insert into t_log(k,v) values('E.future_completion',sqlerrm);end;

 -- F. Offline exam lifecycle with attendance.
 -- Future exam: scheduled, and marks cannot be recorded before it is held.
 e3:=(public.coaching_create_exam_draft(bid,subj,'Upcoming monthly',now()+interval '7 days',100,pg_temp.op())->>'id')::uuid;perform public.coaching_publish_exam(e3,pg_temp.op());
 insert into t_log(k,v) values('F.lifecycle_scheduled',public.coaching_teacher_exam_sheet(e3)->'exam'->>'lifecycle');
 begin perform public.coaching_record_exam_attendance(e3,sid,'attempted',70,'',pg_temp.op());insert into t_log(k,v) values('F.record_before_held','NOT RAISED');
 exception when others then insert into t_log(k,v) values('F.record_before_held',sqlerrm);end;
 -- Held exam (scheduled an hour ago).
 ex:=(public.coaching_create_exam_draft(bid,subj,'Vectors class test',now()-interval '1 hour',100,pg_temp.op())->>'id')::uuid;
 perform public.coaching_update_exam_details(ex,'Vectors class test',now()-interval '1 hour',100,40,'Bring a calculator',array[ch1],pg_temp.op());
 insert into t_log(k,v) values('F.lifecycle_draft',public.coaching_teacher_exam_sheet(ex)->'exam'->>'lifecycle');
 perform public.coaching_publish_exam(ex,pg_temp.op());
 insert into t_log(k,v) values('F.lifecycle_completed',public.coaching_teacher_exam_sheet(ex)->'exam'->>'lifecycle');
 perform public.coaching_record_exam_attendance(ex,sid,'attempted',72.5,'Good work',pg_temp.op());
 perform public.coaching_record_exam_attendance(ex,sid2,'absent',null,'Informed absence',pg_temp.op());
 begin perform public.coaching_record_exam_attendance(ex,sid2,'absent',10,'',pg_temp.op());insert into t_log(k,v) values('F.absent_with_marks','NOT RAISED');
 exception when others then insert into t_log(k,v) values('F.absent_with_marks',sqlerrm);end;
 begin perform public.coaching_record_exam_attendance(ex,sid,'attempted',101,'',pg_temp.op());insert into t_log(k,v) values('F.marks_over_max','NOT RAISED');
 exception when others then insert into t_log(k,v) values('F.marks_over_max',sqlerrm);end;
 insert into t_log(k,v) values('F.sheet_before_student_recorded',(select string_agg(x->>'participation',',' order by x->>'participation') from jsonb_array_elements(public.coaching_teacher_exam_sheet(ex)->'rows') x));
 perform public.coaching_save_exam_result_draft(ex,':student',50,pg_temp.op());
 insert into t_log(k,v) values('F.lifecycle_result_draft',public.coaching_teacher_exam_sheet(ex)->'exam'->>'lifecycle');
 perform public.coaching_publish_exam_results(ex,pg_temp.op());
 insert into t_log(k,v) values('F.published',(select string_agg(attendance||':'||coalesce(marks::text,'-')||':rank'||coalesce(rank::text,'-'),', ' order by rank nulls last) from public.exam_results where exam_id=ex));
 insert into t_log(k,v) values('F.lifecycle_result_published',public.coaching_teacher_exam_sheet(ex)->'exam'->>'lifecycle');
 -- A held, published exam where the real Student has no result row (not recorded).
 e2:=(public.coaching_create_exam_draft(bid,subj,'Mechanics quiz',now()-interval '30 minutes',50,pg_temp.op())->>'id')::uuid;perform public.coaching_publish_exam(e2,pg_temp.op());
 insert into t_ids values('batch',bid),('exam',ex),('subject',subj);
end $t$;

-- G. Student boundary (real active Student session; draft/unpublished data must stay hidden).
reset role;
select pg_temp.as_user(':student');
set local role authenticated;
do $s$
declare bid uuid:=(select id from t_ids where k='batch');ex uuid:=(select id from t_ids where k='exam');r jsonb;
begin
 r:=public.coaching_student_exam_history();
 insert into t_log(k,v) values('G.history',(select string_agg((x->>'title')||'='||(x->>'participation')||':'||coalesce(x->>'marks','-')||':rank'||coalesce(x->>'rank','-'),' | ' order by x->>'title') from jsonb_array_elements(r->'exams') x where x->>'batchId'=bid::text));
 insert into t_log(k,v) values('G.legacy_results_count',(select count(*) from jsonb_array_elements(public.coaching_get_my_published_exam_results(50,0)->'items') x where x->>'batchId'=bid::text)::text);
 insert into t_log(k,v) values('G.syllabus_visible',public.coaching_batch_syllabus_progress(bid)->>'progressBasisPoints');
 insert into t_log(k,v) values('G.batch_profile_fee_history_hidden',coalesce(public.coaching_batch_profile(bid)->>'feeHistory','null'));
 begin perform public.coaching_teacher_exam_sheet(ex);insert into t_log(k,v) values('G.teacher_sheet_denied','NOT RAISED');
 exception when others then insert into t_log(k,v) values('G.teacher_sheet_denied',sqlerrm);end;
 begin perform public.coaching_create_offline_student('Intruder',gen_random_uuid());insert into t_log(k,v) values('G.create_student_denied','NOT RAISED');
 exception when others then insert into t_log(k,v) values('G.create_student_denied',sqlerrm);end;
 begin perform public.coaching_syllabus_unit_write('status',(select id from public.syllabus_units limit 1),null,'{"status":"completed"}',gen_random_uuid());insert into t_log(k,v) values('G.syllabus_write_denied','NOT RAISED');
 exception when others then insert into t_log(k,v) values('G.syllabus_write_denied',sqlerrm);end;
 begin perform public.coaching_student_admission_read((select student_id from public.enrollments where batch_id=bid and student_id<>':student' limit 1));insert into t_log(k,v) values('G.other_student_denied','NOT RAISED');
 exception when others then insert into t_log(k,v) values('G.other_student_denied',sqlerrm);end;
end $s$;
reset role;

-- H. Genuine records untouched apart from fixtures (fixtures are excluded by batch).
insert into t_log(k,v) select 'H.genuine_after', (select count(*) from public.payments p join public.monthly_dues d on d.id=p.due_id where d.batch_id<>(select id from t_ids where k='batch'))
 ||'/'||(select coalesce(sum(p.amount_minor),0) from public.payments p join public.monthly_dues d on d.id=p.due_id where d.batch_id<>(select id from t_ids where k='batch'))
 ||'/'||(select count(*) from public.payment_receipts r join public.payments p on p.id=r.payment_id join public.monthly_dues d on d.id=p.due_id where d.batch_id<>(select id from t_ids where k='batch'));

do $f$ begin raise exception 'ROLLBACK_ONLY %',(select json_agg(json_build_object('k',k,'v',v) order by n) from t_log); end $f$;
