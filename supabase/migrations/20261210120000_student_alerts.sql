-- Student alerts from the owner's thresholds (Settings → Alerts, 2026-12-10). Computed on read; nothing is stored
-- except pauses. The same list feeds the office Alerts page, the Student portal and the guardian link.
--   absence      last N recorded classes (not cancelled) all absent             N = absenceStreak
--   missed_exam  last N exams with released results where this Student has no mark   N = missedExamStreak
--   low_result   last N released marks all below lowResultPercent of total      N = lowResultStreak
--   low_attendance (present+late)/(present+late+absent) below lowAttendancePercent, at least 5 counted classes
--   overdue_fees an unpaid charge whose payment day (fee plan due date) has passed (feeOverdue on)

alter table public.alert_pauses drop constraint if exists alert_pauses_alert_type_check;
alter table public.alert_pauses add constraint alert_pauses_alert_type_check
 check(alert_type in ('all','absence','low_attendance','overdue_fees','missed_exam','low_result'));

create or replace function public.coaching_student_alert_list(p_student_id uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $fn$
declare cfg jsonb:=public.coaching_setting('alerts');today date:=(public.coaching_dhaka_now())::date;out jsonb:='[]'::jsonb;
 n_abs int:=coalesce((cfg->>'absenceStreak')::int,3);n_miss int:=coalesce((cfg->>'missedExamStreak')::int,2);
 n_low int:=coalesce((cfg->>'lowResultStreak')::int,2);low_pct numeric:=coalesce((cfg->>'lowResultPercent')::numeric,40);
 att_pct numeric:=coalesce((cfg->>'lowAttendancePercent')::numeric,75);v_marks text[];v_n int;v_pl int;v_ab int;v_over bigint;v_last date;
begin
 -- absence streak
 select pg_catalog.array_agg(st order by d desc),count(*),max(d) into v_marks,v_n,v_last from (
  select r.status st,c.session_date d from public.attendance_records r join public.class_sessions c on c.id=r.class_session_id
  where r.student_id=p_student_id and c.status<>'cancelled' order by c.session_date desc,c.start_minute desc limit n_abs) x;
 if v_n=n_abs and v_marks<@array['absent'] then
  out:=out||pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('kind','absence','count',n_abs,'since',v_last));end if;
 -- missed exams (exam results released for the batch, no mark for this Student)
 select count(*) filter(where missed),count(*) into v_pl,v_n from (
  select not exists(select 1 from public.exam_results r where r.exam_id=e.id and r.student_id=p_student_id and r.marks is not null and r.result_status='published') missed
  from public.exams e where e.status='published' and e.scheduled_at<pg_catalog.now()
   and exists(select 1 from public.enrollments en where en.student_id=p_student_id and en.batch_id=e.batch_id and en.status='active')
   and exists(select 1 from public.exam_results r2 where r2.exam_id=e.id and r2.result_status='published')
  order by e.scheduled_at desc limit n_miss) x;
 if v_n=n_miss and v_pl=n_miss then out:=out||pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('kind','missed_exam','count',n_miss));end if;
 -- low results streak
 select count(*) filter(where pct<low_pct),count(*),min(pct) into v_pl,v_n,v_over from (
  select 100.0*r.marks/e.max_marks pct from public.exam_results r join public.exams e on e.id=r.exam_id
  where r.student_id=p_student_id and r.result_status='published' and r.marks is not null order by e.scheduled_at desc limit n_low) x;
 if v_n=n_low and v_pl=n_low then out:=out||pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('kind','low_result','count',n_low,'belowPercent',low_pct,'lowestPercent',v_over));end if;
 -- attendance rate
 select count(*) filter(where r.status in ('present','late')),count(*) filter(where r.status='absent') into v_pl,v_ab
  from public.attendance_records r join public.class_sessions c on c.id=r.class_session_id where r.student_id=p_student_id and c.status<>'cancelled';
 if v_pl+v_ab>=5 and 100.0*v_pl/(v_pl+v_ab)<att_pct then
  out:=out||pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('kind','low_attendance','ratePct',pg_catalog.round(100.0*v_pl/(v_pl+v_ab),1),'belowPercent',att_pct,'counted',v_pl+v_ab));end if;
 -- overdue fees: payment day passed
 if coalesce((cfg->>'feeOverdue')::boolean,true) then
  select coalesce(sum(greatest(0,public.coaching_due_outstanding(d.id))),0),min(f.due_on) into v_over,v_last
   from public.monthly_dues d join public.fee_plans f on f.id=d.fee_plan_id where d.student_id=p_student_id and f.due_on<today and public.coaching_due_outstanding(d.id)>0;
  if v_over>0 then out:=out||pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('kind','overdue_fees','overdueMinor',v_over::text,'dueSince',v_last));end if;
 end if;
 return (select coalesce(pg_catalog.jsonb_agg(a||pg_catalog.jsonb_build_object('paused',public.coaching_alert_paused(p_student_id,a->>'kind',today))),'[]'::jsonb) from pg_catalog.jsonb_array_elements(out) a);
end;$fn$;
revoke all on function public.coaching_student_alert_list(uuid) from public,anon,authenticated;

-- Office: every active Student's current alerts (same output shape as before, more kinds).
create or replace function public.coaching_alerts_current() returns jsonb language plpgsql stable security definer set search_path='' as $fn$
declare today date:=(public.coaching_dhaka_now())::date;
begin
 if (select auth.uid()) is null or not public.current_user_is_teacher() then raise exception 'FORBIDDEN';end if;
 return (with active as (
   select distinct p.id,p.full_name,ad.admission_roll,g.mobile guardian_mobile,g.full_name guardian_name from public.profiles p
   join public.enrollments e on e.student_id=p.id and e.status='active' left join public.student_admission_details ad on ad.student_id=p.id
   left join public.student_guardians g on g.student_id=p.id where p.role='student' and public.coaching_student_lifecycle_status(p.id)='active'),
  alerts as (select s.id,a from active s cross join lateral pg_catalog.jsonb_array_elements(public.coaching_student_alert_list(s.id)) a)
  select pg_catalog.jsonb_build_object('date',today,
   'alerts',coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('studentId',s.id,'name',s.full_name,'studentNumber',coalesce(s.admission_roll,''),
     'guardianName',coalesce(s.guardian_name,''),'guardianMobile',coalesce(s.guardian_mobile,''),'kind',x.a->>'kind','detail',x.a-'kind'-'paused',
     'paused',(x.a->>'paused')::boolean) order by x.a->>'kind',s.full_name) from alerts x join active s on s.id=x.id),'[]'::jsonb),
   'pauses',coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id',p.id,'studentId',p.student_id,'name',pr.full_name,'type',p.alert_type,'from',p.starts_on,'to',p.ends_on,'reason',p.reason,
     'state',case when p.starts_on>today then 'scheduled' when p.ends_on is not null and p.ends_on<today then 'ended' else 'active' end) order by p.starts_on desc)
    from public.alert_pauses p join public.profiles pr on pr.id=p.student_id where p.cancelled_at is null and (p.ends_on is null or p.ends_on>=today-30)),'[]'::jsonb)));
end;$fn$;
revoke all on function public.coaching_alerts_current() from public,anon,authenticated;
grant execute on function public.coaching_alerts_current() to authenticated;

-- Student: own alerts (paused ones are hidden).
create or replace function public.coaching_my_alerts() returns jsonb language plpgsql stable security definer set search_path='' as $fn$
declare a uuid:=(select auth.uid());
begin
 if a is null or not exists(select 1 from public.profiles where id=a and role='student' and account_status='active') then raise exception 'FORBIDDEN';end if;
 return pg_catalog.jsonb_build_object('alerts',(select coalesce(pg_catalog.jsonb_agg(x-'paused'),'[]'::jsonb) from pg_catalog.jsonb_array_elements(public.coaching_student_alert_list(a)) x where not (x->>'paused')::boolean));
end;$fn$;
revoke all on function public.coaching_my_alerts() from public,anon,authenticated;
grant execute on function public.coaching_my_alerts() to authenticated;

-- Pause write accepts the new kinds.
create or replace function public.coaching_alert_pause_type_valid(p_type text) returns boolean language sql immutable set search_path='' as $fn$
 select p_type in ('all','absence','low_attendance','overdue_fees','missed_exam','low_result') $fn$;
revoke all on function public.coaching_alert_pause_type_valid(text) from public,anon,authenticated;

create or replace function public.coaching_alert_pause_write(p_action text,p_pause_id uuid,p_data jsonb,p_operation_id uuid) returns jsonb language plpgsql security definer set search_path='' as $fn$
declare a uuid:=(select auth.uid());prior record;payload jsonb;result jsonb;pid uuid;
begin
 if a is null or not public.current_user_is_teacher() or not public.coaching_current_user_is_active() then raise exception 'FORBIDDEN';end if;
 if p_operation_id is null or p_action not in ('create','cancel') or jsonb_typeof(p_data)<>'object' then raise exception 'INVALID_INPUT';end if;
 payload:=pg_catalog.jsonb_build_object('action',p_action,'pauseId',p_pause_id,'data',p_data);
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(a::text),pg_catalog.hashtext(p_operation_id::text));
 select m.operation_type,m.payload,m.result into prior from public.coaching_mutation_receipts m where m.actor_id=a and m.operation_id=p_operation_id for update;
 if found then if prior.operation_type<>'alert.pause' or prior.payload<>payload then raise exception 'IDEMPOTENCY_CONFLICT';end if;return prior.result;end if;
 if p_action='create' then
  if exists(select 1 from pg_catalog.jsonb_object_keys(p_data) k where k not in ('studentId','type','from','to','reason'))
   or not public.coaching_alert_pause_type_valid(p_data->>'type') or (p_data->>'from') is null
   or char_length(pg_catalog.btrim(coalesce(p_data->>'reason',''))) not between 3 and 300 then raise exception 'INVALID_INPUT';end if;
  if not exists(select 1 from public.profiles where id=(p_data->>'studentId')::uuid and role='student') then raise exception 'STUDENT_NOT_FOUND';end if;
  insert into public.alert_pauses(student_id,alert_type,starts_on,ends_on,reason,created_by)
   values((p_data->>'studentId')::uuid,p_data->>'type',(p_data->>'from')::date,nullif(p_data->>'to','')::date,pg_catalog.btrim(p_data->>'reason'),a) returning id into pid;
 else
  update public.alert_pauses set cancelled_at=pg_catalog.now() where id=p_pause_id and cancelled_at is null returning id into pid;
  if pid is null then raise exception 'NOT_FOUND';end if;
 end if;
 result:=pg_catalog.jsonb_build_object('id',pid,'action',p_action);
 insert into public.audit_logs(actor_id,action,entity_id,details) values(a,'alert.pause.'||p_action,pid,payload);
 insert into public.coaching_mutation_receipts(actor_id,operation_id,operation_type,payload,result) values(a,p_operation_id,'alert.pause',payload,result);
 return result;
end;$fn$;
revoke all on function public.coaching_alert_pause_write(text,uuid,jsonb,uuid) from public,anon,authenticated;
grant execute on function public.coaching_alert_pause_write(text,uuid,jsonb,uuid) to authenticated;

create or replace function public.coaching_public_guardian_view(p_token text) returns jsonb language plpgsql security definer set search_path='' as $fn$
declare l record;p record;v_out jsonb;inst text:=coalesce((select published_content->>'siteTitle' from public.app_settings where id=1),'');
begin
 if p_token is null or p_token !~ '^[A-Za-z0-9_-]{40,64}$' then return pg_catalog.jsonb_build_object('status','invalid','institution',inst);end if;
 select * into l from public.guardian_share_links where token=p_token;
 if not found then return pg_catalog.jsonb_build_object('status','invalid','institution',inst);end if;
 if l.revoked_at is not null then return pg_catalog.jsonb_build_object('status','revoked','institution',inst);end if;
 if l.expires_at<pg_catalog.now() then return pg_catalog.jsonb_build_object('status','expired','institution',inst);end if;
 update public.guardian_share_links set view_count=view_count+1,last_viewed_at=pg_catalog.now() where id=l.id;
 select pr.full_name,d.class_name into p from public.profiles pr left join public.student_details d on d.student_id=pr.id where pr.id=l.student_id;
 v_out:=pg_catalog.jsonb_build_object('status','valid','institution',inst,'expiresAt',l.expires_at,'name',p.full_name,'className',coalesce(p.class_name,''),'fields',pg_catalog.to_jsonb(l.fields),
  'batches',coalesce((select pg_catalog.jsonb_agg(b.name order by b.name) from public.enrollments e join public.batches b on b.id=e.batch_id where e.student_id=l.student_id and e.status='active'),'[]'::jsonb));
 if 'attendance'=any(l.fields) then
  v_out:=v_out||pg_catalog.jsonb_build_object('attendance',(select pg_catalog.jsonb_build_object('batches',s->'batches','recent',(select coalesce(pg_catalog.jsonb_agg(x),'[]'::jsonb) from (select x from pg_catalog.jsonb_array_elements(s->'recent') x limit 10) y))
   from (select public.coaching_attendance_summary_for(l.student_id) s) z));
 end if;
 if 'results'=any(l.fields) then
  v_out:=v_out||pg_catalog.jsonb_build_object('results',coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('exam',e.title,'date',(e.scheduled_at at time zone 'Asia/Dhaka')::date,
    'marks',r.marks,'maxMarks',e.max_marks,'absent',r.marks is null) order by e.scheduled_at desc)
   from (select * from public.exam_results where student_id=l.student_id and result_status='published' order by updated_at desc limit 20) r join public.exams e on e.id=r.exam_id),'[]'::jsonb));
 end if;
 if 'routine'=any(l.fields) then
  v_out:=v_out||pg_catalog.jsonb_build_object('routine',coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('date',c.session_date,'startMinute',c.start_minute,'endMinute',c.end_minute,
    'batch',b.name,'subject',coalesce(s.title,''),'status',c.status) order by c.session_date,c.start_minute)
   from public.class_sessions c join public.batches b on b.id=c.batch_id left join public.academic_subjects s on s.id=c.subject_id
   where c.session_date between (public.coaching_dhaka_now())::date and (public.coaching_dhaka_now())::date+7
    and exists(select 1 from public.enrollments e where e.student_id=l.student_id and e.batch_id=c.batch_id and e.status='active')),'[]'::jsonb));
 end if;
 if 'fees'=any(l.fields) then v_out:=v_out||pg_catalog.jsonb_build_object('fees',public.coaching_student_outstanding(l.student_id));end if;
 -- Owner rule (2026-12-10): the guardian always sees the Student's current alerts (paused ones hidden).
 v_out:=v_out||pg_catalog.jsonb_build_object('alerts',(select coalesce(pg_catalog.jsonb_agg(x-'paused'),'[]'::jsonb) from pg_catalog.jsonb_array_elements(public.coaching_student_alert_list(l.student_id)) x where not (x->>'paused')::boolean));
 return v_out;
end;$fn$;
revoke all on function public.coaching_public_guardian_view(text) from public,anon,authenticated;
grant execute on function public.coaching_public_guardian_view(text) to anon,authenticated;
