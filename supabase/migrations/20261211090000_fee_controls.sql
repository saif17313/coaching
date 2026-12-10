-- Owner (2026-12-10) fee controls. Additive; every reduction is an audited waiver on the ledger (nothing is edited away).
-- 1. Assigning a Student to a batch (enrollment pending/active) adds the batch admission fee to their bill automatically
--    (Settings → Admission rules → autoAdmissionFee, default on). Never twice for the same batch.
-- 2. Admission fee relief: waive fully or give a discount (recorded as a waiver on the admission part of the bill).
-- 3. Month fee adjustment for one Student or the whole batch: no fee this month, set the fee to ৳X, or discount ৳X
--    (e.g. fewer classes that month). Applies to bills already added; the admission part is never touched.

create or replace function public.coaching_enrollment_auto_admission_fee() returns trigger language plpgsql security definer set search_path='' as $fn$
declare cfg jsonb:=public.coaching_setting('admission');v_actor uuid:=coalesce((select auth.uid()),new.student_id);
begin
 if new.status not in ('pending','active') or (tg_op='UPDATE' and old.status in ('pending','active')) then return new;end if;
 if coalesce((cfg->>'autoAdmissionFee')::boolean,true) is false then return new;end if;
 begin
  perform public.coaching__charge_admission_fee(new.student_id,new.batch_id,v_actor);
 exception when others then
  -- No admission fee on this batch, already charged, or no fee rule yet: nothing to add.
  if sqlerrm not in ('NO_ADMISSION_FEE','ADMISSION_FEE_ALREADY_CHARGED') then raise;end if;
 end;
 return new;
end;$fn$;
revoke all on function public.coaching_enrollment_auto_admission_fee() from public,anon,authenticated;
drop trigger if exists enrollment_auto_admission_fee on public.enrollments;
create trigger enrollment_auto_admission_fee after insert or update of status on public.enrollments for each row execute function public.coaching_enrollment_auto_admission_fee();

-- Quick admission's charge step: if this month's bill already exists (e.g. added automatically), return it instead of failing.
create or replace function public.coaching_existing_charge(p_student_id uuid,p_batch_id uuid,p_period text) returns jsonb language sql stable security definer set search_path='' as $fn$
 select pg_catalog.jsonb_build_object('dueId',d.id,'planId',d.fee_plan_id,'period',d.bill_period,'tuitionMinor',coalesce(x.tuition_minor,d.amount_minor)::text,
  'admissionMinor',coalesce(x.admission_minor,0)::text,'amountMinor',d.amount_minor::text,'existing',true)
 from public.monthly_dues d left join public.student_due_breakdowns x on x.due_id=d.id where d.student_id=p_student_id and d.batch_id=p_batch_id and d.bill_period=p_period;
$fn$;
revoke all on function public.coaching_existing_charge(uuid,uuid,text) from public,anon,authenticated;

create or replace function public.coaching_admission_fee_relief(p_student_id uuid,p_batch_id uuid,p_mode text,p_amount_minor bigint,p_reason text,p_operation_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $fn$
declare a uuid:=(select auth.uid());d record;v_amt bigint;v_left bigint;
begin
 if a is null or not public.current_user_is_teacher() or not public.coaching_current_user_is_active() then raise exception 'FORBIDDEN';end if;
 if p_mode not in ('waive','discount') or p_operation_id is null or char_length(pg_catalog.btrim(coalesce(p_reason,''))) not between 5 and 300 then raise exception 'INVALID_INPUT';end if;
 select md.id,x.admission_minor into d from public.monthly_dues md join public.student_due_breakdowns x on x.due_id=md.id
  where md.student_id=p_student_id and md.batch_id=p_batch_id and x.admission_minor>0 order by md.bill_period limit 1;
 if not found then raise exception 'NO_ADMISSION_FEE';end if;
 v_left:=public.coaching_due_outstanding(d.id);
 v_amt:=case when p_mode='waive' then d.admission_minor else coalesce(p_amount_minor,0) end;
 if v_amt<=0 or v_amt>d.admission_minor then raise exception 'INVALID_AMOUNT';end if;
 v_amt:=least(v_amt,v_left);
 if v_amt<=0 then raise exception 'NOTHING_TO_WAIVE';end if;
 return public.coaching_waive_due(d.id,v_amt,'Admission fee '||case when p_mode='waive' then 'waived' else 'discount' end||': '||pg_catalog.btrim(p_reason),p_operation_id);
end;$fn$;
revoke all on function public.coaching_admission_fee_relief(uuid,uuid,text,bigint,text,uuid) from public,anon,authenticated;
grant execute on function public.coaching_admission_fee_relief(uuid,uuid,text,bigint,text,uuid) to authenticated;

create or replace function public.coaching_month_fee_adjust(p_batch_id uuid,p_period text,p_student_id uuid,p_mode text,p_amount_minor bigint,p_reason text,p_operation_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $fn$
declare a uuid:=(select auth.uid());d record;v_tuition bigint;v_cut bigint;v_left bigint;v_count int:=0;v_total bigint:=0;v_skipped int:=0;v_bills int:=0;
begin
 if a is null or not public.current_user_is_teacher() or not public.coaching_current_user_is_active() then raise exception 'FORBIDDEN';end if;
 if p_batch_id is null or p_operation_id is null or coalesce(p_period,'') !~ '^[0-9]{4}-(0[1-9]|1[0-2])$' or p_mode not in ('off','set','discount')
  or (p_mode<>'off' and (p_amount_minor is null or p_amount_minor<0 or p_amount_minor>100000000000)) or char_length(pg_catalog.btrim(coalesce(p_reason,''))) not between 5 and 300 then raise exception 'INVALID_INPUT';end if;
 for d in select md.id,md.amount_minor,coalesce(x.tuition_minor,md.amount_minor-coalesce(x.admission_minor,0)) tuition from public.monthly_dues md left join public.student_due_breakdowns x on x.due_id=md.id
  where md.batch_id=p_batch_id and md.bill_period=p_period and (p_student_id is null or md.student_id=p_student_id) order by md.id loop
  v_bills:=v_bills+1;
  -- Tuition still charged = original tuition minus earlier month-fee reductions on this bill (admission part excluded).
  v_tuition:=greatest(0,d.tuition-coalesce((select sum(x.amount_minor) from public.payment_adjustments x where x.due_id=d.id and x.kind='waiver' and x.reason like 'Monthly fee %'),0));
  v_cut:=case p_mode when 'off' then v_tuition when 'set' then greatest(0,v_tuition-p_amount_minor) else least(v_tuition,p_amount_minor) end;
  v_left:=public.coaching_due_outstanding(d.id);v_cut:=least(v_cut,v_left);
  if v_cut<=0 then v_skipped:=v_skipped+1;continue;end if;
  perform public.coaching_waive_due(d.id,v_cut,'Monthly fee '||p_period||' '||case p_mode when 'off' then 'off' when 'set' then 'set to '||(p_amount_minor/100)::text||' BDT' else 'discount' end||': '||pg_catalog.btrim(p_reason),
   pg_catalog.md5(p_operation_id::text||':'||d.id::text)::uuid);
  v_count:=v_count+1;v_total:=v_total+v_cut;
 end loop;
 if v_bills=0 then raise exception 'MONTH_NOT_BILLED';end if;
 insert into public.audit_logs(actor_id,action,entity_id,details) values(a,'finance.month.adjust',p_batch_id,pg_catalog.jsonb_build_object('period',p_period,'studentId',p_student_id,'mode',p_mode,'amountMinor',p_amount_minor,'adjusted',v_count,'totalMinor',v_total));
 return pg_catalog.jsonb_build_object('bills',v_bills,'adjusted',v_count,'skipped',v_skipped,'totalMinor',v_total::text);
end;$fn$;
revoke all on function public.coaching_month_fee_adjust(uuid,text,uuid,text,bigint,text,uuid) from public,anon,authenticated;
grant execute on function public.coaching_month_fee_adjust(uuid,text,uuid,text,bigint,text,uuid) to authenticated;

-- Quick admission: an existing bill for the month is returned instead of failing.
create or replace function public.coaching_admission_charge(p_student_id uuid,p_batch_id uuid,p_period text,p_include_admission boolean,p_operation_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $fn$
declare a uuid:=(select auth.uid());prior record;payload jsonb;result jsonb;b record;r record;plan record;v_due uuid;v_adm bigint;
begin
 if a is null or not public.current_user_is_teacher() or not public.coaching_current_user_is_active() then raise exception 'FORBIDDEN';end if;
 if p_operation_id is null or p_student_id is null or p_batch_id is null or p_include_admission is null or coalesce(p_period,'') !~ '^[0-9]{4}-(0[1-9]|1[0-2])$' then raise exception 'INVALID_INPUT';end if;
 payload:=pg_catalog.jsonb_build_object('studentId',p_student_id,'batchId',p_batch_id,'period',p_period,'includeAdmission',p_include_admission);
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(a::text),pg_catalog.hashtext(p_operation_id::text));
 select m.operation_type,m.payload,m.result into prior from public.coaching_mutation_receipts m where m.actor_id=a and m.operation_id=p_operation_id for update;
 if found then if prior.operation_type<>'admission.charge' or prior.payload<>payload then raise exception 'IDEMPOTENCY_CONFLICT';end if;return prior.result;end if;
 select * into b from public.batches where id=p_batch_id for update;
 if not found then raise exception 'BATCH_NOT_FOUND';end if;
 if b.is_archived or b.lifecycle_status not in ('open','running') then raise exception 'BATCH_NOT_BILLABLE';end if;
 if not exists(select 1 from public.profiles where id=p_student_id and role='student' and account_status='active') then raise exception 'STUDENT_NOT_ACTIVE';end if;
 if exists(select 1 from public.student_lifecycle l where l.student_id=p_student_id and l.status<>'active') then raise exception 'STUDENT_NOT_ACTIVE';end if;
 -- The Student must be applying to (or enrolled in) this batch; this is not a way to bill unrelated Students.
 if not exists(select 1 from public.enrollments e where e.student_id=p_student_id and e.batch_id=p_batch_id and e.status in ('pending','active')) then raise exception 'STUDENT_NOT_ENROLLED';end if;
 select * into r from public.batch_fee_rules where batch_id=p_batch_id and effective_from<=p_period order by effective_from desc limit 1;
 if not found then raise exception 'NO_FEE_RULE';end if;
 select * into plan from public.fee_plans where batch_id=p_batch_id and bill_period=p_period for update;
 if not found then
  insert into public.fee_plans(batch_id,bill_period,amount_minor,due_on,label,created_by)
   values(p_batch_id,p_period,r.monthly_fee_minor,pg_catalog.make_date(split_part(p_period,'-',1)::integer,split_part(p_period,'-',2)::integer,r.due_day),'Monthly tuition '||p_period,a)
   returning * into plan;
 end if;
 if exists(select 1 from public.monthly_dues where student_id=p_student_id and batch_id=p_batch_id and bill_period=p_period) then return public.coaching_existing_charge(p_student_id,p_batch_id,p_period);end if;
 v_adm:=case when p_include_admission then r.admission_fee_minor else 0 end;
 insert into public.monthly_dues(fee_plan_id,student_id,batch_id,bill_period,amount_minor) values(plan.id,p_student_id,p_batch_id,p_period,plan.amount_minor+v_adm) returning id into v_due;
 insert into public.student_due_breakdowns(due_id,admission_minor,tuition_minor,other_minor,created_by) values(v_due,v_adm,plan.amount_minor,0,a);
 if v_adm>0 then update public.student_admission_details set admission_due_id=v_due where student_id=p_student_id and admission_due_id is null;end if;
 result:=pg_catalog.jsonb_build_object('dueId',v_due,'planId',plan.id,'period',p_period,'tuitionMinor',plan.amount_minor::text,'admissionMinor',v_adm::text,'amountMinor',(plan.amount_minor+v_adm)::text);
 insert into public.audit_logs(actor_id,action,entity_id,details) values(a,'admission.charge',p_student_id,payload||result);
 insert into public.coaching_mutation_receipts(actor_id,operation_id,operation_type,payload,result) values(a,p_operation_id,'admission.charge',payload,result);
 return result;
end;$fn$;
revoke all on function public.coaching_admission_charge(uuid,uuid,text,boolean,uuid) from public,anon,authenticated;
grant execute on function public.coaching_admission_charge(uuid,uuid,text,boolean,uuid) to authenticated;

-- Admission rules gain "autoAdmissionFee".
create or replace function public.coaching_settings_defaults() returns jsonb language sql immutable set search_path='' as $fn$
select $json${
 "attendance":{"enabled":true,"qrEnabled":true,"rosterEnabled":true,"graceMinutes":10,"checkInBeforeMinutes":30,"checkInAfterMinutes":90,
   "autoSelectSingleSession":true,"autoRecordOnScan":true,"excusedInDenominator":false,"soundOnScan":true,"vibrateOnScan":true},
 "studentId":{"publicVerification":true,"showAcademicLevel":true,"nameDisplay":"full","cardTitle":"Student ID Card","validityNote":""},
 "questionBank":{"enabled":true,"optionLabels":"bn","allowOptionImages":false,"maxImageKb":600},
 "smartScan":{"enabled":true,"defaultLanguage":"ben+eng","maxImages":10,"maxImageMb":12,"maxMegapixels":24,"lowConfidence":70,"keepSourcePages":false,"provider":"local"},
 "papers":{"setLabelStyle":"letters","optionLabels":"bn","fontSizePt":11,"bubbleSizeMm":4,"showStudentFields":true,"qrOnEveryPage":true,
   "headerTitle":"","instructions":"","marginMm":14,"manualGrading":true,"negativeMarkPercent":0},
 "dashboard":{"quickActions":["attendance","questions","admission","students","collect","verify-payments","cashclose"],"hiddenSections":[]},
 "admission":{"oneBatchPerStudent":true,"requireAdmissionFee":true,"sendLoginSms":true,"autoAdmissionFee":true},
 "alerts":{"absenceStreak":3,"missedExamStreak":2,"lowResultStreak":2,"lowResultPercent":40,"lowAttendancePercent":75,"feeOverdue":true,"smsGuardian":true,"smsStudent":false}
}$json$::jsonb $fn$;
revoke all on function public.coaching_settings_defaults() from public,anon,authenticated;

create or replace function public.coaching_settings_schema(p_key text) returns jsonb language sql immutable set search_path='' as $fn$
select case p_key
 when 'attendance' then $s${"type":"object","additionalProperties":false,"required":["enabled","qrEnabled","rosterEnabled","graceMinutes","checkInBeforeMinutes","checkInAfterMinutes","autoSelectSingleSession","autoRecordOnScan","excusedInDenominator","soundOnScan","vibrateOnScan"],
  "properties":{"enabled":{"type":"boolean"},"qrEnabled":{"type":"boolean"},"rosterEnabled":{"type":"boolean"},"graceMinutes":{"type":"integer","minimum":0,"maximum":120},
  "checkInBeforeMinutes":{"type":"integer","minimum":0,"maximum":240},"checkInAfterMinutes":{"type":"integer","minimum":0,"maximum":480},"autoSelectSingleSession":{"type":"boolean"},
  "autoRecordOnScan":{"type":"boolean"},"excusedInDenominator":{"type":"boolean"},"soundOnScan":{"type":"boolean"},"vibrateOnScan":{"type":"boolean"}}}$s$::jsonb
 when 'studentId' then $s${"type":"object","additionalProperties":false,"required":["publicVerification","showAcademicLevel","nameDisplay","cardTitle","validityNote"],
  "properties":{"publicVerification":{"type":"boolean"},"showAcademicLevel":{"type":"boolean"},"nameDisplay":{"type":"string","enum":["full","first","initials"]},
  "cardTitle":{"type":"string","maxLength":60},"validityNote":{"type":"string","maxLength":120}}}$s$::jsonb
 when 'questionBank' then $s${"type":"object","additionalProperties":false,"required":["enabled","optionLabels","allowOptionImages","maxImageKb"],
  "properties":{"enabled":{"type":"boolean"},"optionLabels":{"type":"string","enum":["bn","en"]},"allowOptionImages":{"type":"boolean"},"maxImageKb":{"type":"integer","minimum":50,"maximum":2000}}}$s$::jsonb
 when 'smartScan' then $s${"type":"object","additionalProperties":false,"required":["enabled","defaultLanguage","maxImages","maxImageMb","maxMegapixels","lowConfidence","keepSourcePages","provider"],
  "properties":{"enabled":{"type":"boolean"},"defaultLanguage":{"type":"string","enum":["ben+eng","ben","eng"]},"maxImages":{"type":"integer","minimum":1,"maximum":20},
  "maxImageMb":{"type":"integer","minimum":1,"maximum":25},"maxMegapixels":{"type":"integer","minimum":2,"maximum":40},"lowConfidence":{"type":"integer","minimum":0,"maximum":100},
  "keepSourcePages":{"type":"boolean"},"provider":{"type":"string","enum":["local"]}}}$s$::jsonb
 when 'papers' then $s${"type":"object","additionalProperties":false,"required":["setLabelStyle","optionLabels","fontSizePt","bubbleSizeMm","showStudentFields","qrOnEveryPage","headerTitle","instructions","marginMm","manualGrading","negativeMarkPercent"],
  "properties":{"setLabelStyle":{"type":"string","enum":["letters","numbers"]},"optionLabels":{"type":"string","enum":["bn","en"]},"fontSizePt":{"type":"integer","minimum":9,"maximum":14},
  "bubbleSizeMm":{"type":"integer","minimum":3,"maximum":7},"showStudentFields":{"type":"boolean"},"qrOnEveryPage":{"type":"boolean"},"headerTitle":{"type":"string","maxLength":120},
  "instructions":{"type":"string","maxLength":1000},"marginMm":{"type":"integer","minimum":8,"maximum":25},"manualGrading":{"type":"boolean"},"negativeMarkPercent":{"type":"integer","minimum":0,"maximum":100}}}$s$::jsonb
 when 'dashboard' then $s${"type":"object","additionalProperties":false,"required":["quickActions","hiddenSections"],
  "properties":{"quickActions":{"type":"array","minItems":1,"maxItems":11,"uniqueItems":true,"items":{"type":"string","enum":["attendance","questions","admission","students","collect","verify-payments","cashclose","alerts","announcements","idcards","ledger"]}},
  "hiddenSections":{"type":"array","maxItems":7,"uniqueItems":true,"items":{"type":"string","enum":["analytics","admissions","trend","activity","schedule","announcements","cashflow"]}}}}$s$::jsonb
 when 'admission' then $s${"type":"object","additionalProperties":false,"required":["oneBatchPerStudent","requireAdmissionFee","sendLoginSms","autoAdmissionFee"],
  "properties":{"oneBatchPerStudent":{"type":"boolean"},"requireAdmissionFee":{"type":"boolean"},"sendLoginSms":{"type":"boolean"},"autoAdmissionFee":{"type":"boolean"}}}$s$::jsonb
 when 'alerts' then $s${"type":"object","additionalProperties":false,"required":["absenceStreak","missedExamStreak","lowResultStreak","lowResultPercent","lowAttendancePercent","feeOverdue","smsGuardian","smsStudent"],
  "properties":{"absenceStreak":{"type":"integer","minimum":1,"maximum":30},"missedExamStreak":{"type":"integer","minimum":1,"maximum":10},"lowResultStreak":{"type":"integer","minimum":1,"maximum":10},
  "lowResultPercent":{"type":"integer","minimum":1,"maximum":99},"lowAttendancePercent":{"type":"integer","minimum":1,"maximum":99},"feeOverdue":{"type":"boolean"},"smsGuardian":{"type":"boolean"},"smsStudent":{"type":"boolean"}}}$s$::jsonb
end $fn$;
revoke all on function public.coaching_settings_schema(text) from public,anon,authenticated;
