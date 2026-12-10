-- Owner (2026-12-10): batch-wise 4-digit Student IDs and finishing a batch.
-- * Each batch gets an ID prefix (1–99). A Student assigned to the batch gets ID = prefix + roll, 4 digits in total
--   (prefix 1 → 1001…1999, prefix 12 → 1201…1299). IDs are never reused. Moving to a new batch gives a new ID;
--   the old one stays in the history table. Login keeps working: the login is looked up by the current ID.
-- * 10-digit IDs issued earlier stay valid until the Student is assigned to a batch with a prefix.
-- * A batch can be marked completed for one Student (enrollment closes, a completion record is kept), which frees
--   the "one batch per Student" rule so the Student can be assigned to the next batch.

create or replace function public.coaching_is_student_number(p text) returns boolean language sql immutable set search_path='' as $fn$
 select p ~ '^[1-9][0-9]{3}$' or p ~ '^[1-9][0-9]{9}$' $fn$;
revoke all on function public.coaching_is_student_number(text) from public,anon;

alter table public.student_admission_details drop constraint if exists student_number_ten_digits;
alter table public.student_admission_details drop constraint if exists student_number_format;
alter table public.student_admission_details add constraint student_number_format check(public.coaching_is_student_number(admission_roll));

alter table public.batches add column if not exists id_prefix smallint check(id_prefix between 1 and 99),
 add column if not exists next_roll integer not null default 1 check(next_roll between 1 and 1000);
create unique index if not exists batches_id_prefix_unique on public.batches(id_prefix) where id_prefix is not null;

create table if not exists public.student_batch_ids(
 student_id uuid not null references public.profiles(id) on delete restrict,
 batch_id uuid not null references public.batches(id) on delete restrict,
 student_number text not null unique check(public.coaching_is_student_number(student_number)),
 previous_number text,
 created_at timestamptz not null default now(),
 primary key(student_id,batch_id)
);
create index if not exists student_batch_ids_batch on public.student_batch_ids(batch_id);
alter table public.student_batch_ids enable row level security;
revoke all on public.student_batch_ids from public,anon,authenticated;

create table if not exists public.enrollment_completions(
 enrollment_id uuid primary key references public.enrollments(id) on delete restrict,
 completed_by uuid not null references public.profiles(id) on delete restrict,
 note text not null default '' check(char_length(note)<=300),
 completed_at timestamptz not null default now()
);
create index if not exists enrollment_completions_actor on public.enrollment_completions(completed_by);
alter table public.enrollment_completions enable row level security;
revoke all on public.enrollment_completions from public,anon,authenticated;

-- Admission IDs may change only through coaching__assign_batch_id (transaction-local flag).
create or replace function public.keep_student_number() returns trigger
 language plpgsql set search_path='' as $function$
begin
 if new.student_id is distinct from old.student_id then raise exception 'STUDENT_NUMBER_IMMUTABLE';end if;
 if new.admission_roll is distinct from old.admission_roll and coalesce(current_setting('coaching.number_change',true),'')<>'on' then
  raise exception 'STUDENT_NUMBER_IMMUTABLE';
 end if;
 return new;
end;$function$;
revoke all on function public.keep_student_number() from public,anon,authenticated;

create or replace function public.coaching__assign_batch_id(p_student_id uuid,p_batch_id uuid,p_actor uuid) returns text
language plpgsql security definer set search_path='' as $fn$
declare b record;v_num text;v_roll int;v_width int;v_old text;
begin
 select student_number into v_num from public.student_batch_ids where student_id=p_student_id and batch_id=p_batch_id;
 if v_num is null then
  select * into b from public.batches where id=p_batch_id for update;
  if b.id_prefix is null then
   select min(g) into b.id_prefix from pg_catalog.generate_series(1,99) g where not exists(select 1 from public.batches x where x.id_prefix=g);
   if b.id_prefix is null then raise exception 'ID_SPACE_FULL';end if;
   update public.batches set id_prefix=b.id_prefix where id=p_batch_id;
  end if;
  v_width:=4-char_length(b.id_prefix::text);v_roll:=b.next_roll;
  loop
   if v_roll>=power(10,v_width) then raise exception 'ID_SPACE_FULL';end if;
   v_num:=b.id_prefix::text||pg_catalog.lpad(v_roll::text,v_width,'0');
   exit when not exists(select 1 from public.student_admission_details where admission_roll=v_num) and not exists(select 1 from public.student_batch_ids where student_number=v_num);
   v_roll:=v_roll+1;
  end loop;
  update public.batches set next_roll=v_roll+1 where id=p_batch_id;
  select admission_roll into v_old from public.student_admission_details where student_id=p_student_id;
  insert into public.student_batch_ids(student_id,batch_id,student_number,previous_number) values(p_student_id,p_batch_id,v_num,v_old);
 end if;
 select admission_roll into v_old from public.student_admission_details where student_id=p_student_id;
 if v_old is distinct from v_num then
  perform pg_catalog.set_config('coaching.number_change','on',true);
  update public.student_admission_details set admission_roll=v_num where student_id=p_student_id;
  perform pg_catalog.set_config('coaching.number_change','off',true);
  insert into public.audit_logs(actor_id,action,entity_id,details) values(p_actor,'student.id.changed',p_student_id,pg_catalog.jsonb_build_object('from',v_old,'to',v_num,'batchId',p_batch_id));
 end if;
 return v_num;
end;$fn$;
revoke all on function public.coaching__assign_batch_id(uuid,uuid,uuid) from public,anon,authenticated;

create or replace function public.coaching_enrollment_batch_id() returns trigger language plpgsql security definer set search_path='' as $fn$
declare cfg jsonb:=public.coaching_setting('admission');
begin
 if new.status not in ('pending','active') or (tg_op='UPDATE' and old.status in ('pending','active')) then return new;end if;
 if coalesce((cfg->>'batchStudentIds')::boolean,true) is false then return new;end if;
 perform public.coaching__assign_batch_id(new.student_id,new.batch_id,coalesce((select auth.uid()),new.student_id));
 return new;
end;$fn$;
revoke all on function public.coaching_enrollment_batch_id() from public,anon,authenticated;
drop trigger if exists enrollment_batch_id on public.enrollments;
create trigger enrollment_batch_id after insert or update of status on public.enrollments for each row execute function public.coaching_enrollment_batch_id();

-- Staff: give batch IDs to Students already in a batch (one-off for Students enrolled before this rule).
create or replace function public.coaching_assign_batch_ids(p_batch_id uuid,p_operation_id uuid) returns jsonb language plpgsql security definer set search_path='' as $fn$
declare a uuid:=(select auth.uid());s record;v_rows jsonb:='[]'::jsonb;
begin
 if a is null or not public.current_user_is_teacher() or not public.coaching_current_user_is_active() then raise exception 'FORBIDDEN';end if;
 for s in select e.student_id,p.full_name from public.enrollments e join public.profiles p on p.id=e.student_id where e.batch_id=p_batch_id and e.status in ('pending','active') order by e.requested_at,p.full_name loop
  v_rows:=v_rows||pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('studentId',s.student_id,'name',s.full_name,'studentNumber',public.coaching__assign_batch_id(s.student_id,p_batch_id,a)));
 end loop;
 return pg_catalog.jsonb_build_object('students',v_rows,'prefix',(select id_prefix from public.batches where id=p_batch_id));
end;$fn$;
revoke all on function public.coaching_assign_batch_ids(uuid,uuid) from public,anon,authenticated;
grant execute on function public.coaching_assign_batch_ids(uuid,uuid) to authenticated;

-- Staff: set a batch's ID prefix (only while no Student has an ID from it).
create or replace function public.coaching_batch_id_prefix(p_batch_id uuid,p_prefix smallint) returns jsonb language plpgsql security definer set search_path='' as $fn$
begin
 if (select auth.uid()) is null or not public.current_user_is_teacher() or not public.coaching_current_user_is_active() then raise exception 'FORBIDDEN';end if;
 if p_prefix is null or p_prefix not between 1 and 99 then raise exception 'INVALID_INPUT';end if;
 if exists(select 1 from public.student_batch_ids where batch_id=p_batch_id) and (select id_prefix from public.batches where id=p_batch_id) is distinct from p_prefix then raise exception 'PREFIX_IN_USE';end if;
 if exists(select 1 from public.batches where id_prefix=p_prefix and id<>p_batch_id) then raise exception 'PREFIX_TAKEN';end if;
 update public.batches set id_prefix=p_prefix where id=p_batch_id;
 return pg_catalog.jsonb_build_object('batchId',p_batch_id,'prefix',p_prefix);
end;$fn$;
revoke all on function public.coaching_batch_id_prefix(uuid,smallint) from public,anon,authenticated;
grant execute on function public.coaching_batch_id_prefix(uuid,smallint) to authenticated;

-- Staff: finish a batch for one Student.
create or replace function public.coaching_complete_enrollment(p_student_id uuid,p_batch_id uuid,p_note text,p_operation_id uuid) returns jsonb language plpgsql security definer set search_path='' as $fn$
declare a uuid:=(select auth.uid());e record;
begin
 if a is null or not public.current_user_is_teacher() or not public.coaching_current_user_is_active() then raise exception 'FORBIDDEN';end if;
 if p_operation_id is null or char_length(coalesce(p_note,''))>300 then raise exception 'INVALID_INPUT';end if;
 select * into e from public.enrollments where student_id=p_student_id and batch_id=p_batch_id for update;
 if not found then raise exception 'STUDENT_NOT_ENROLLED';end if;
 if exists(select 1 from public.enrollment_completions where enrollment_id=e.id) then return pg_catalog.jsonb_build_object('enrollmentId',e.id,'completed',true);end if;
 if e.status<>'active' then raise exception 'ENROLLMENT_NOT_ACTIVE';end if;
 update public.enrollments set status='cancelled',decided_at=pg_catalog.now() where id=e.id;
 insert into public.enrollment_completions(enrollment_id,completed_by,note) values(e.id,a,pg_catalog.btrim(coalesce(p_note,'')));
 insert into public.audit_logs(actor_id,action,entity_id,details) values(a,'enrollment.completed',p_student_id,pg_catalog.jsonb_build_object('batchId',p_batch_id,'note',p_note));
 return pg_catalog.jsonb_build_object('enrollmentId',e.id,'completed',true);
end;$fn$;
revoke all on function public.coaching_complete_enrollment(uuid,uuid,text,uuid) from public,anon,authenticated;
grant execute on function public.coaching_complete_enrollment(uuid,uuid,text,uuid) to authenticated;

-- Login lookups accept 4-digit and 10-digit IDs.
create or replace function public.coaching_resolve_student_login(p_student_number text)
 returns text language plpgsql stable security definer set search_path='' as $function$
declare result text;
begin
 if (select auth.jwt()->>'role') is distinct from 'service_role' then raise exception 'FORBIDDEN';end if;
 if p_student_number is null or not public.coaching_is_student_number(p_student_number) then return null;end if;
 select u.email into result from public.student_admission_details a
 join public.profiles p on p.id=a.student_id and p.role='student' and p.account_status='active'
 join auth.users u on u.id=p.id
 where a.admission_roll=p_student_number;
 return result;
end;$function$;
revoke all on function public.coaching_resolve_student_login(text) from public,anon,authenticated;
grant execute on function public.coaching_resolve_student_login(text) to service_role;

create or replace function public.coaching_access_code_redeem(p_student_number text,p_code text) returns jsonb language plpgsql security definer set search_path='' as $fn$
declare s uuid;c record;v_ok boolean;v_has boolean;
begin
 if (select auth.jwt()->>'role') is distinct from 'service_role' then raise exception 'FORBIDDEN';end if;
 if p_student_number is null or not public.coaching_is_student_number(p_student_number) or p_code is null or char_length(p_code)>40 then return pg_catalog.jsonb_build_object('ok',false);end if;
 select a.student_id into s from public.student_admission_details a join public.profiles p on p.id=a.student_id and p.role='student' and p.account_status='active' where a.admission_roll=p_student_number;
 if s is null then return pg_catalog.jsonb_build_object('ok',false);end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('access.code'),pg_catalog.hashtext(s::text));
 update public.student_access_codes set status='active',redeeming_at=null where student_id=s and status='redeeming' and redeeming_at<pg_catalog.now()-interval '5 minutes';
 select * into c from public.student_access_codes where student_id=s and status='active' for update;
 if c.id is null then return pg_catalog.jsonb_build_object('ok',false);end if;
 if c.expires_at<pg_catalog.now() then update public.student_access_codes set status='expired' where id=c.id;return pg_catalog.jsonb_build_object('ok',false);end if;
 v_ok:=c.code_hash=public.coaching_access_code_hash(p_code);
 if not v_ok then
  update public.student_access_codes set attempts=attempts+1,status=case when attempts+1>=5 then 'locked' else status end where id=c.id;
  insert into public.audit_logs(actor_id,action,entity_id,details) values(s,'access.code.failed',s,pg_catalog.jsonb_build_object('attempt',c.attempts+1));
  return pg_catalog.jsonb_build_object('ok',false);
 end if;
 v_has:=exists(select 1 from auth.users where id=s);
 -- The purpose is re-checked against the live login state (a login may have been created since the code was issued).
 if (c.purpose='activation' and v_has) or (c.purpose='recovery' and not v_has) then
  update public.student_access_codes set status='revoked',closed_reason='login state changed' where id=c.id;return pg_catalog.jsonb_build_object('ok',false);
 end if;
 update public.student_access_codes set status='redeeming',redeeming_at=pg_catalog.now() where id=c.id;
 return pg_catalog.jsonb_build_object('ok',true,'studentId',s,'codeId',c.id,'purpose',c.purpose,
  'loginEmail',case when c.purpose='activation' then p_student_number||'@'||public.coaching_internal_login_domain() else null end);
end;$fn$;

create or replace function public.coaching_student_password_reset(p_student_id uuid,p_operation_id uuid,p_complete boolean default false)
returns jsonb language plpgsql security definer set search_path='' as $$
declare a uuid:=(select auth.uid()); r public.student_password_resets%rowtype; n text; v_name text;
begin
 if a is null or not public.current_user_is_teacher() or not public.coaching_current_user_is_active() then raise exception 'FORBIDDEN'; end if;
 if p_operation_id is null then raise exception 'INVALID_OPERATION';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(p_student_id::text));
 select d.admission_roll,p.full_name into n,v_name from public.profiles p join public.student_admission_details d on d.student_id=p.id
 join auth.users u on u.id=p.id where p.id=p_student_id and p.role='student' and p.account_status='active' and u.email_confirmed_at is not null;
 if n is null or not public.coaching_is_student_number(n) then raise exception 'STUDENT_LOGIN_REQUIRED';end if;
 select * into r from public.student_password_resets where operation_id=p_operation_id;
 if found then
  if r.actor_id<>a or r.student_id<>p_student_id then raise exception 'IDEMPOTENCY_CONFLICT';end if;
 elsif p_complete then raise exception 'RESET_NOT_PREPARED';
 else
  if exists(select 1 from public.student_password_resets where student_id=p_student_id and created_at>now()-interval '1 minute') then raise exception 'RESET_RATE_LIMIT';end if;
  insert into public.student_password_resets(operation_id,student_id,actor_id) values(p_operation_id,p_student_id,a) returning * into r;
  insert into public.audit_logs(actor_id,action,entity_id,details) values(a,'student.password.reset.requested',p_student_id,jsonb_build_object('operationId',p_operation_id));
 end if;
 if p_complete and r.completed_at is null then
  update public.student_password_resets set completed_at=now() where operation_id=p_operation_id returning * into r;
  insert into public.audit_logs(actor_id,action,entity_id,details) values(a,'student.password.reset.completed',p_student_id,jsonb_build_object('operationId',p_operation_id));
 end if;
 return jsonb_build_object('studentId',p_student_id,'studentNumber',n,'fullName',v_name,'completed',r.completed_at is not null);
end;$$;
revoke all on function public.coaching_student_password_reset(uuid,uuid,boolean) from public,anon;
grant execute on function public.coaching_student_password_reset(uuid,uuid,boolean) to authenticated;

create or replace function public.coaching_student_instant_login(p_student_id uuid,p_operation_id uuid,p_complete boolean default false)
returns jsonb language plpgsql security definer set search_path='' as $$
declare a uuid:=(select auth.uid()); r public.student_password_resets%rowtype; n text; v_name text; v_state text;
begin
 if a is null or not public.current_user_is_teacher() or not public.coaching_current_user_is_active() then raise exception 'FORBIDDEN'; end if;
 if p_operation_id is null or p_student_id is null then raise exception 'INVALID_OPERATION';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(p_student_id::text));
 select d.admission_roll,p.full_name into n,v_name from public.profiles p join public.student_admission_details d on d.student_id=p.id
 where p.id=p_student_id and p.role='student' and p.account_status='active';
 if n is null then raise exception 'STUDENT_NOT_ACTIVE';end if;
 if not public.coaching_is_student_number(n) then raise exception 'STUDENT_ID_REQUIRED';end if;
 select * into r from public.student_password_resets where operation_id=p_operation_id;
 if found then
  if r.actor_id<>a or r.student_id<>p_student_id then raise exception 'IDEMPOTENCY_CONFLICT';end if;
 elsif p_complete then raise exception 'RESET_NOT_PREPARED';
 else
  v_state:=public.coaching_student_login_state(p_student_id)->>'state';
  if v_state='linked' or exists(select 1 from auth.users where id=p_student_id) then raise exception 'STUDENT_ALREADY_HAS_LOGIN';end if;
  if v_state<>'none' then raise exception 'LOGIN_INVITE_PENDING';end if;
  if exists(select 1 from auth.users where lower(email)=n||'@'||public.coaching_internal_login_domain()) then raise exception 'STUDENT_ALREADY_HAS_LOGIN';end if;
  insert into public.student_password_resets(operation_id,student_id,actor_id) values(p_operation_id,p_student_id,a) returning * into r;
  insert into public.audit_logs(actor_id,action,entity_id,details) values(a,'student.login.instant.requested',p_student_id,jsonb_build_object('operationId',p_operation_id));
 end if;
 if p_complete and r.completed_at is null then
  if not exists(select 1 from auth.users where id=p_student_id) then raise exception 'LOGIN_NOT_CREATED';end if;
  update public.student_password_resets set completed_at=now() where operation_id=p_operation_id returning * into r;
  insert into public.audit_logs(actor_id,action,entity_id,details) values(a,'student.login.instant.completed',p_student_id,jsonb_build_object('operationId',p_operation_id));
 end if;
 return jsonb_build_object('studentId',p_student_id,'studentNumber',n,'fullName',v_name,
  'loginEmail',n||'@'||public.coaching_internal_login_domain(),'completed',r.completed_at is not null);
end;$$;
revoke all on function public.coaching_student_instant_login(uuid,uuid,boolean) from public,anon;
grant execute on function public.coaching_student_instant_login(uuid,uuid,boolean) to authenticated;

-- Student overview: enrollment id, "completed" status and the ID used in each batch.
create or replace function public.coaching_student_overview(p_student_id uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $fn$
declare result jsonb;
begin
 if (select auth.uid()) is null or not public.current_user_is_teacher() or not public.coaching_current_user_is_active() then raise exception 'FORBIDDEN';end if;
 if p_student_id is null or not exists(select 1 from public.profiles where id=p_student_id and role='student') then raise exception 'STUDENT_NOT_FOUND';end if;
 select pg_catalog.jsonb_build_object(
  'student',(select pg_catalog.jsonb_build_object('id',p.id,'fullName',p.full_name,'admissionRoll',a.admission_roll,'accountStatus',p.account_status)
    from public.profiles p left join public.student_admission_details a on a.student_id=p.id where p.id=p_student_id),
  'batches',coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
     'batchId',b.id,'enrollmentId',e.id,'name',b.name,'code',b.code,'batchStatus',b.lifecycle_status,'enrollmentStatus',case when exists(select 1 from public.enrollment_completions c where c.enrollment_id=e.id) then 'completed' else e.status::text end,'studentNumber',(select i.student_number from public.student_batch_ids i where i.student_id=p_student_id and i.batch_id=b.id),'requestedAt',e.requested_at,'decidedAt',e.decided_at,
     'present',x.present,'late',x.late,'absent',x.absent,'excused',x.excused,
     'outstandingMinor',coalesce((select sum(greatest(public.coaching_due_outstanding(d.id),0)) from public.monthly_dues d where d.student_id=p_student_id and d.batch_id=b.id),0)::text)
    order by (e.status='active') desc,b.name)
   from public.enrollments e join public.batches b on b.id=e.batch_id
   cross join lateral (select count(*) filter(where r.status='present')::int present,count(*) filter(where r.status='late')::int late,
     count(*) filter(where r.status='absent')::int absent,count(*) filter(where r.status='excused')::int excused
     from public.attendance_records r join public.class_sessions s on s.id=r.class_session_id
     where r.student_id=p_student_id and s.batch_id=b.id and s.status<>'cancelled') x
   where e.student_id=p_student_id),'[]'::jsonb),
  'attendance',coalesce((select pg_catalog.jsonb_agg(z order by z->>'date' desc,(z->>'startMinute')::int desc) from (
    select pg_catalog.jsonb_build_object('date',s.session_date,'startMinute',s.start_minute,'batch',b.name,'subject',coalesce(sub.title,''),
      'topic',s.topic,'status',r.status,'source',r.source) z
    from public.attendance_records r join public.class_sessions s on s.id=r.class_session_id join public.batches b on b.id=s.batch_id
    left join public.academic_subjects sub on sub.id=s.subject_id
    where r.student_id=p_student_id and s.status<>'cancelled' order by s.session_date desc,s.start_minute desc limit 30) q),'[]'::jsonb),
  'results',coalesce((select pg_catalog.jsonb_agg(z order by z->>'scheduledAt' desc) from (
    select pg_catalog.jsonb_build_object('examId',x.id,'title',x.title,'batch',b.name,'subject',sub.title,'scheduledAt',x.scheduled_at,
      'maxMarks',x.max_marks,'marks',er.marks,'rank',er.rank,'published',er.result_status='published') z
    from public.exam_results er join public.exams x on x.id=er.exam_id join public.batches b on b.id=x.batch_id
    join public.academic_subjects sub on sub.id=x.subject_id
    where er.student_id=p_student_id order by x.scheduled_at desc limit 30) q),'[]'::jsonb),
  'assignments',coalesce((select pg_catalog.jsonb_agg(z order by z->>'submittedAt' desc) from (
    select pg_catalog.jsonb_build_object('title',aa.title,'batch',b.name,'submittedAt',s.submitted_at,'dueAt',aa.due_at,
      'points',s.points,'maxPoints',aa.max_points,'gradeStatus',s.grade_status,'gradesPublished',aa.grades_published) z
    from public.assignment_submissions s join public.academic_assignments aa on aa.id=s.assignment_id join public.batches b on b.id=aa.batch_id
    where s.student_id=p_student_id order by s.submitted_at desc limit 20) q),'[]'::jsonb)
 ) into result;
 return result;
end;$fn$;
revoke all on function public.coaching_student_overview(uuid) from public,anon,authenticated;
grant execute on function public.coaching_student_overview(uuid) to authenticated;

-- Admission rules gain "batchStudentIds".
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
 "admission":{"oneBatchPerStudent":true,"requireAdmissionFee":true,"sendLoginSms":true,"autoAdmissionFee":true,"batchStudentIds":true},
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
 when 'admission' then $s${"type":"object","additionalProperties":false,"required":["oneBatchPerStudent","requireAdmissionFee","sendLoginSms","autoAdmissionFee","batchStudentIds"],
  "properties":{"oneBatchPerStudent":{"type":"boolean"},"requireAdmissionFee":{"type":"boolean"},"sendLoginSms":{"type":"boolean"},"autoAdmissionFee":{"type":"boolean"},"batchStudentIds":{"type":"boolean"}}}$s$::jsonb
 when 'alerts' then $s${"type":"object","additionalProperties":false,"required":["absenceStreak","missedExamStreak","lowResultStreak","lowResultPercent","lowAttendancePercent","feeOverdue","smsGuardian","smsStudent"],
  "properties":{"absenceStreak":{"type":"integer","minimum":1,"maximum":30},"missedExamStreak":{"type":"integer","minimum":1,"maximum":10},"lowResultStreak":{"type":"integer","minimum":1,"maximum":10},
  "lowResultPercent":{"type":"integer","minimum":1,"maximum":99},"lowAttendancePercent":{"type":"integer","minimum":1,"maximum":99},"feeOverdue":{"type":"boolean"},"smsGuardian":{"type":"boolean"},"smsStudent":{"type":"boolean"}}}$s$::jsonb
end $fn$;
revoke all on function public.coaching_settings_schema(text) from public,anon,authenticated;

-- Public card check: a 4-digit ID shows only its last 2 digits.
create or replace function public.coaching_public_verify_student(p_token text) returns jsonb
language plpgsql stable security definer set search_path='' as $fn$
declare cfg jsonb:=public.coaching_setting('studentId');r record;inst text:=coalesce((select published_content->>'siteTitle' from public.app_settings where id=1),'');
begin
 if not coalesce((cfg->>'publicVerification')::boolean,true) then return pg_catalog.jsonb_build_object('status','disabled','institution',inst);end if;
 if p_token is null or p_token !~ '^[A-Za-z0-9_-]{40,64}$' then return pg_catalog.jsonb_build_object('status','invalid','institution',inst);end if;
 select t.status token_status,p.full_name,p.account_status,ad.admission_roll,d.class_name,t.student_id into r
  from public.student_id_tokens t join public.profiles p on p.id=t.student_id left join public.student_admission_details ad on ad.student_id=p.id
  left join public.student_details d on d.student_id=p.id where t.token=p_token and p.role='student';
 if not found then return pg_catalog.jsonb_build_object('status','invalid','institution',inst);end if;
 if r.token_status<>'active' then return pg_catalog.jsonb_build_object('status','revoked','institution',inst);end if;
 return pg_catalog.jsonb_build_object('status',case when public.coaching_student_lifecycle_status(r.student_id)='active' then 'valid' else 'inactive' end,
  'institution',inst,'name',public.coaching_display_name(r.full_name,cfg->>'nameDisplay'),
  'maskedId',case when coalesce(r.admission_roll,'')='' then '' else pg_catalog.repeat('•',greatest(char_length(r.admission_roll)-case when char_length(r.admission_roll)<=4 then 2 else 4 end,0))||pg_catalog.right(r.admission_roll,case when char_length(r.admission_roll)<=4 then 2 else 4 end) end,
  'level',case when coalesce((cfg->>'showAcademicLevel')::boolean,true) then coalesce(r.class_name,'') else '' end,
  'validityNote',coalesce(cfg->>'validityNote',''));
end;$fn$;

-- Staff: a batch's ID prefix and how many current Students still have an older ID.
create or replace function public.coaching_batch_id_status(p_batch_id uuid) returns jsonb language plpgsql stable security definer set search_path='' as $fn$
begin
 if (select auth.uid()) is null or not public.current_user_is_teacher() then raise exception 'FORBIDDEN';end if;
 return (select pg_catalog.jsonb_build_object('prefix',b.id_prefix,'nextRoll',b.next_roll,
  'withBatchId',(select count(*) from public.enrollments e join public.student_batch_ids i on i.student_id=e.student_id and i.batch_id=e.batch_id where e.batch_id=b.id and e.status in ('pending','active')),
  'withoutBatchId',(select count(*) from public.enrollments e where e.batch_id=b.id and e.status in ('pending','active') and not exists(select 1 from public.student_batch_ids i where i.student_id=e.student_id and i.batch_id=e.batch_id)))
  from public.batches b where b.id=p_batch_id);
end;$fn$;
revoke all on function public.coaching_batch_id_status(uuid) from public,anon,authenticated;
grant execute on function public.coaching_batch_id_status(uuid) to authenticated;
