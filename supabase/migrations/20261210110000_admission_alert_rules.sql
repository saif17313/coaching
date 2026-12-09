-- Owner rules (2026-12-10), stored as two more typed settings so they reuse validation, revision, receipts and audit:
--  admission: one batch per Student (mathematics coaching), admission fee must be paid before a Student is admitted
--             (enrollment becomes active), send the login SMS when admission completes.
--  alerts:    thresholds for guardian/Student alerts (absence streak, missed exams, falling results, attendance rate,
--             overdue fees) and whether alerts are also sent by SMS.
-- Enforcement: a trigger on enrollments. Only transitions INTO pending/active are checked; existing rows stay as they are.

alter table public.coaching_settings drop constraint coaching_settings_key;
alter table public.coaching_settings add constraint coaching_settings_key
 check(key in ('attendance','studentId','questionBank','smartScan','papers','dashboard','admission','alerts'));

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
 "admission":{"oneBatchPerStudent":true,"requireAdmissionFee":true,"sendLoginSms":true},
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
 when 'admission' then $s${"type":"object","additionalProperties":false,"required":["oneBatchPerStudent","requireAdmissionFee","sendLoginSms"],
  "properties":{"oneBatchPerStudent":{"type":"boolean"},"requireAdmissionFee":{"type":"boolean"},"sendLoginSms":{"type":"boolean"}}}$s$::jsonb
 when 'alerts' then $s${"type":"object","additionalProperties":false,"required":["absenceStreak","missedExamStreak","lowResultStreak","lowResultPercent","lowAttendancePercent","feeOverdue","smsGuardian","smsStudent"],
  "properties":{"absenceStreak":{"type":"integer","minimum":1,"maximum":30},"missedExamStreak":{"type":"integer","minimum":1,"maximum":10},"lowResultStreak":{"type":"integer","minimum":1,"maximum":10},
  "lowResultPercent":{"type":"integer","minimum":1,"maximum":99},"lowAttendancePercent":{"type":"integer","minimum":1,"maximum":99},"feeOverdue":{"type":"boolean"},"smsGuardian":{"type":"boolean"},"smsStudent":{"type":"boolean"}}}$s$::jsonb
end $fn$;
revoke all on function public.coaching_settings_schema(text) from public,anon,authenticated;

create or replace function public.coaching_settings_read() returns jsonb language plpgsql stable security definer set search_path='' as $fn$
declare a uuid:=(select auth.uid());k text;result jsonb:='{}'::jsonb;
begin
 if a is null then raise exception 'FORBIDDEN';end if;
 if public.current_user_is_teacher() then
  foreach k in array array['attendance','studentId','questionBank','smartScan','papers','dashboard','admission','alerts'] loop
   result:=result||pg_catalog.jsonb_build_object(k,pg_catalog.jsonb_build_object('value',public.coaching_setting(k),
     'revision',coalesce((select s.revision from public.coaching_settings s where s.key=k),0),
     'updatedAt',(select s.updated_at from public.coaching_settings s where s.key=k)));
  end loop;
  return result;
 end if;
 if exists(select 1 from public.profiles where id=a and role='student' and account_status='active') then
  return pg_catalog.jsonb_build_object('studentId',pg_catalog.jsonb_build_object('value',public.coaching_setting('studentId')-'validityNote'||
    pg_catalog.jsonb_build_object('validityNote',public.coaching_setting('studentId')->>'validityNote')));
 end if;
 raise exception 'FORBIDDEN';
end;$fn$;
revoke all on function public.coaching_settings_read() from public,anon,authenticated;
grant execute on function public.coaching_settings_read() to authenticated;

-- Settled amount (paid or waived, net of refunds) of a Student's charges in one batch.
create or replace function public.coaching_batch_settled_minor(p_student_id uuid,p_batch_id uuid) returns bigint language sql stable security definer set search_path='' as $fn$
 select coalesce(sum(d.amount_minor-greatest(0,public.coaching_due_outstanding(d.id))),0)::bigint from public.monthly_dues d where d.student_id=p_student_id and d.batch_id=p_batch_id;
$fn$;
revoke all on function public.coaching_batch_settled_minor(uuid,uuid) from public,anon,authenticated;

create or replace function public.coaching_enrollment_owner_rules() returns trigger language plpgsql security definer set search_path='' as $fn$
declare cfg jsonb:=public.coaching_setting('admission');v_fee bigint;v_period text:=pg_catalog.to_char(public.coaching_dhaka_now(),'YYYY-MM');
begin
 if new.status not in ('pending','active') or (tg_op='UPDATE' and old.status=new.status) then return new;end if;
 if coalesce((cfg->>'oneBatchPerStudent')::boolean,true) and exists(select 1 from public.enrollments e where e.student_id=new.student_id and e.batch_id<>new.batch_id and e.status in ('pending','active')) then
  raise exception 'ONE_BATCH_ONLY';end if;
 if new.status='active' and coalesce((cfg->>'requireAdmissionFee')::boolean,true) then
  select r.admission_fee_minor into v_fee from public.batch_fee_rules r where r.batch_id=new.batch_id and r.effective_from<=v_period order by r.effective_from desc limit 1;
  if coalesce(v_fee,0)>0 and public.coaching_batch_settled_minor(new.student_id,new.batch_id)<v_fee then raise exception 'ADMISSION_FEE_REQUIRED';end if;
 end if;
 return new;
end;$fn$;
revoke all on function public.coaching_enrollment_owner_rules() from public,anon,authenticated;
drop trigger if exists enrollment_owner_rules on public.enrollments;
create trigger enrollment_owner_rules before insert or update of status on public.enrollments for each row execute function public.coaching_enrollment_owner_rules();
