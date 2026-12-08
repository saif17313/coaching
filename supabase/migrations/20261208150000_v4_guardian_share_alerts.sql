-- V4 S05 guardian read-only share links and S04 rule-based alerts with per-Student pauses.
-- Additive; RLS on with no client grants; SECURITY DEFINER functions re-check roles. No guardian accounts.

------------------------------------------------------------------------------------------------------
-- Guardian share links: random, expiring, revocable, field-scoped. The public view returns only the chosen
-- sections. A link is a bearer credential: anyone with it can view until it expires or is revoked.
------------------------------------------------------------------------------------------------------
create table public.guardian_share_links(
 id uuid primary key default gen_random_uuid(),
 student_id uuid not null references public.profiles(id) on delete restrict,
 token text not null unique check(token ~ '^[A-Za-z0-9_-]{40,64}$'),
 fields text[] not null check(fields <@ array['attendance','results','routine','fees']::text[] and pg_catalog.cardinality(fields)>=1),
 expires_at timestamptz not null,
 revoked_at timestamptz,
 revoke_reason text not null default '' check(char_length(revoke_reason)<=300),
 note text not null default '' check(char_length(note)<=200),
 view_count integer not null default 0,
 last_viewed_at timestamptz,
 created_by uuid not null references public.profiles(id) on delete restrict,
 created_at timestamptz not null default now()
);
create index guardian_share_student on public.guardian_share_links(student_id,created_at desc);
alter table public.guardian_share_links enable row level security;
revoke all on public.guardian_share_links from public,anon,authenticated;

create function public.coaching_guardian_share_write(p_action text,p_student_id uuid,p_link_id uuid,p_fields text[],p_hours integer,p_note text,p_operation_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $fn$
declare a uuid:=(select auth.uid());prior record;payload jsonb;result jsonb;tok text;lid uuid;v_note text:=pg_catalog.btrim(coalesce(p_note,''));
begin
 if a is null or not public.current_user_is_teacher() or not public.coaching_current_user_is_active() then raise exception 'FORBIDDEN';end if;
 if p_operation_id is null or p_action not in ('create','revoke') or char_length(v_note)>200 then raise exception 'INVALID_INPUT';end if;
 payload:=pg_catalog.jsonb_build_object('action',p_action,'studentId',p_student_id,'linkId',p_link_id,'fields',pg_catalog.to_jsonb(p_fields),'hours',p_hours,'note',v_note);
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(a::text),pg_catalog.hashtext(p_operation_id::text));
 select m.operation_type,m.payload,m.result into prior from public.coaching_mutation_receipts m where m.actor_id=a and m.operation_id=p_operation_id for update;
 if found then if prior.operation_type<>'guardian.share' or prior.payload<>payload then raise exception 'IDEMPOTENCY_CONFLICT';end if;return prior.result;end if;
 if p_action='create' then
  if p_student_id is null or not exists(select 1 from public.profiles where id=p_student_id and role='student') then raise exception 'STUDENT_NOT_FOUND';end if;
  if p_hours not in (24,72,168,720) or p_fields is null or pg_catalog.cardinality(p_fields)=0 or not (p_fields <@ array['attendance','results','routine','fees']::text[]) then raise exception 'INVALID_INPUT';end if;
  tok:=public.coaching_new_opaque_token();
  insert into public.guardian_share_links(student_id,token,fields,expires_at,note,created_by)
   values(p_student_id,tok,(select pg_catalog.array_agg(distinct f order by f) from pg_catalog.unnest(p_fields) f),pg_catalog.now()+pg_catalog.make_interval(hours=>p_hours),v_note,a) returning id into lid;
  result:=pg_catalog.jsonb_build_object('id',lid,'token',tok,'expiresAt',(select expires_at from public.guardian_share_links where id=lid));
 else
  update public.guardian_share_links set revoked_at=pg_catalog.now(),revoke_reason=v_note where id=p_link_id and revoked_at is null returning id,student_id into lid,p_student_id;
  if lid is null then raise exception 'NOT_FOUND';end if;
  result:=pg_catalog.jsonb_build_object('id',lid,'revoked',true);
 end if;
 -- Audit never stores the token itself.
 insert into public.audit_logs(actor_id,action,entity_id,details) values(a,'guardian.share.'||p_action,coalesce(p_student_id,lid),payload);
 insert into public.coaching_mutation_receipts(actor_id,operation_id,operation_type,payload,result) values(a,p_operation_id,'guardian.share',payload,result-'token');
 return result;
end;$fn$;
revoke all on function public.coaching_guardian_share_write(text,uuid,uuid,text[],integer,text,uuid) from public,anon,authenticated;
grant execute on function public.coaching_guardian_share_write(text,uuid,uuid,text[],integer,text,uuid) to authenticated;

create function public.coaching_guardian_share_list(p_student_id uuid) returns jsonb language plpgsql stable security definer set search_path='' as $fn$
begin
 if (select auth.uid()) is null or not public.current_user_is_teacher() then raise exception 'FORBIDDEN';end if;
 return coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id',l.id,'token',l.token,'fields',pg_catalog.to_jsonb(l.fields),'expiresAt',l.expires_at,'revokedAt',l.revoked_at,
   'note',l.note,'views',l.view_count,'lastViewedAt',l.last_viewed_at,'createdAt',l.created_at,
   'state',case when l.revoked_at is not null then 'revoked' when l.expires_at<pg_catalog.now() then 'expired' else 'active' end) order by l.created_at desc)
  from (select * from public.guardian_share_links where student_id=p_student_id order by created_at desc limit 20) l),'[]'::jsonb);
end;$fn$;
revoke all on function public.coaching_guardian_share_list(uuid) from public,anon,authenticated;
grant execute on function public.coaching_guardian_share_list(uuid) to authenticated;

create function public.coaching_student_outstanding(p_student_id uuid) returns jsonb language sql stable security definer set search_path='' as $fn$
 with dues as (select d.bill_period,b.name batch,greatest(0,d.amount_minor::numeric
   -coalesce((select sum(p.amount_minor) from public.payments p where p.due_id=d.id),0)
   -coalesce((select sum(x.amount_minor) from public.payment_adjustments x where x.due_id=d.id and x.kind='waiver'),0)
   +coalesce((select sum(x.amount_minor) from public.payment_adjustments x where x.due_id=d.id and x.kind='refund'),0)
   -coalesce((select sum(x.amount_minor) from public.payment_adjustments x where x.due_id=d.id and x.kind='correction'),0)) outstanding
  from public.monthly_dues d join public.batches b on b.id=d.batch_id where d.student_id=p_student_id)
 select pg_catalog.jsonb_build_object('totalMinor',coalesce(sum(outstanding),0)::bigint::text,
  'overdueMinor',coalesce(sum(outstanding) filter(where bill_period<pg_catalog.to_char(public.coaching_dhaka_now(),'YYYY-MM')),0)::bigint::text,
  'periods',coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('period',bill_period,'batch',batch,'outstandingMinor',outstanding::bigint::text) order by bill_period) filter(where outstanding>0),'[]'::jsonb))
 from dues;
$fn$;
revoke all on function public.coaching_student_outstanding(uuid) from public,anon,authenticated;

-- Public guardian view: only the sections chosen for the link. Expired/revoked/unknown → generic state.
create function public.coaching_public_guardian_view(p_token text) returns jsonb language plpgsql security definer set search_path='' as $fn$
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
 return v_out;
end;$fn$;
revoke all on function public.coaching_public_guardian_view(text) from public,anon,authenticated;
grant execute on function public.coaching_public_guardian_view(text) to anon,authenticated;

------------------------------------------------------------------------------------------------------
-- Alerts: computed on read (no stored backlog), honoring pauses. Pause precedence: an active 'all' pause or a
-- matching type pause hides that alert type for the Student; underlying records are never changed.
------------------------------------------------------------------------------------------------------
create table public.alert_pauses(
 id uuid primary key default gen_random_uuid(),
 student_id uuid not null references public.profiles(id) on delete restrict,
 alert_type text not null check(alert_type in ('all','absence','low_attendance','overdue_fees')),
 starts_on date not null,
 ends_on date,
 reason text not null check(char_length(pg_catalog.btrim(reason)) between 3 and 300),
 cancelled_at timestamptz,
 created_by uuid not null references public.profiles(id) on delete restrict,
 created_at timestamptz not null default now(),
 constraint alert_pause_range check(ends_on is null or ends_on>=starts_on)
);
create index alert_pauses_student on public.alert_pauses(student_id);
alter table public.alert_pauses enable row level security;
revoke all on public.alert_pauses from public,anon,authenticated;

-- Internal attendance summary for any Student (used by the guardian view and alerts; no auth check here).
create function public.coaching_attendance_summary_for(p_student_id uuid) returns jsonb language sql stable security definer set search_path='' as $fn$
 select pg_catalog.jsonb_build_object(
  'batches',coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('batch',b.name,'present',x.present,'late',x.late,'absent',x.absent,'excused',x.excused,
     'rate',case when (x.present+x.late+x.absent)=0 then null else pg_catalog.round(100.0*(x.present+x.late)/(x.present+x.late+x.absent),1) end) order by b.name)
   from public.batches b join lateral (select count(*) filter(where r.status='present') present,count(*) filter(where r.status='late') late,
     count(*) filter(where r.status='absent') absent,count(*) filter(where r.status='excused') excused
     from public.attendance_records r join public.class_sessions c on c.id=r.class_session_id where c.batch_id=b.id and r.student_id=p_student_id) x on true
   where exists(select 1 from public.enrollments e where e.student_id=p_student_id and e.batch_id=b.id and e.status='active')),'[]'::jsonb),
  'recent',coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('date',c.session_date,'batch',b.name,'status',r.status) order by c.session_date desc,c.start_minute desc)
   from (select * from public.attendance_records where student_id=p_student_id order by checked_at desc limit 30) r join public.class_sessions c on c.id=r.class_session_id
   join public.batches b on b.id=c.batch_id),'[]'::jsonb));
$fn$;
revoke all on function public.coaching_attendance_summary_for(uuid) from public,anon,authenticated;

create function public.coaching_alert_paused(p_student_id uuid,p_type text,p_on date) returns boolean language sql stable security definer set search_path='' as $fn$
 select exists(select 1 from public.alert_pauses p where p.student_id=p_student_id and p.cancelled_at is null and p.alert_type in ('all',p_type)
  and p.starts_on<=p_on and (p.ends_on is null or p.ends_on>=p_on));
$fn$;
revoke all on function public.coaching_alert_paused(uuid,text,date) from public,anon,authenticated;

-- Teacher: current alerts. absence = last 2 finalized/recorded classes absent; low_attendance = rate < 75% with ≥5
-- counted classes; overdue_fees = outstanding from earlier months. Paused alerts are listed separately.
create function public.coaching_alerts_current() returns jsonb language plpgsql stable security definer set search_path='' as $fn$
declare today date:=(public.coaching_dhaka_now())::date;
begin
 if (select auth.uid()) is null or not public.current_user_is_teacher() then raise exception 'FORBIDDEN';end if;
 return (with active as (
   select distinct p.id,p.full_name,ad.admission_roll,g.mobile guardian_mobile,g.full_name guardian_name from public.profiles p
   join public.enrollments e on e.student_id=p.id and e.status='active' left join public.student_admission_details ad on ad.student_id=p.id
   left join public.student_guardians g on g.student_id=p.id where p.role='student' and public.coaching_student_lifecycle_status(p.id)='active'),
  absence as (select s.id,'absence'::text kind,pg_catalog.jsonb_build_object('lastClasses',2) detail from active s
   where (select pg_catalog.array_agg(r.status order by c.session_date desc,c.start_minute desc) from (select r2.* from public.attendance_records r2 join public.class_sessions c2 on c2.id=r2.class_session_id
      where r2.student_id=s.id order by c2.session_date desc,c2.start_minute desc limit 2) r join public.class_sessions c on c.id=r.class_session_id)=array['absent','absent']),
  low as (select s.id,'low_attendance'::text,pg_catalog.jsonb_build_object('ratePct',pg_catalog.round(100.0*(x.pl)/(x.pl+x.ab),1),'counted',x.pl+x.ab) from active s
   join lateral (select count(*) filter(where r.status in ('present','late')) pl,count(*) filter(where r.status='absent') ab from public.attendance_records r where r.student_id=s.id) x on true
   where x.pl+x.ab>=5 and 100.0*x.pl/(x.pl+x.ab)<75),
  fees as (select s.id,'overdue_fees'::text,pg_catalog.jsonb_build_object('overdueMinor',o->>'overdueMinor') from active s cross join lateral (select public.coaching_student_outstanding(s.id) o) z
   where (o->>'overdueMinor')::numeric>0),
  alerts as (select * from absence union all select * from low union all select * from fees)
  select pg_catalog.jsonb_build_object('date',today,
   'alerts',coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('studentId',s.id,'name',s.full_name,'studentNumber',coalesce(s.admission_roll,''),
     'guardianName',coalesce(s.guardian_name,''),'guardianMobile',coalesce(s.guardian_mobile,''),'kind',a.kind,'detail',a.detail,
     'paused',public.coaching_alert_paused(s.id,a.kind,today)) order by a.kind,s.full_name) from alerts a join active s on s.id=a.id),'[]'::jsonb),
   'pauses',coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id',p.id,'studentId',p.student_id,'name',pr.full_name,'type',p.alert_type,'from',p.starts_on,'to',p.ends_on,'reason',p.reason,
     'state',case when p.starts_on>today then 'scheduled' when p.ends_on is not null and p.ends_on<today then 'ended' else 'active' end) order by p.starts_on desc)
    from public.alert_pauses p join public.profiles pr on pr.id=p.student_id where p.cancelled_at is null and (p.ends_on is null or p.ends_on>=today-30)),'[]'::jsonb)));
end;$fn$;
revoke all on function public.coaching_alerts_current() from public,anon,authenticated;
grant execute on function public.coaching_alerts_current() to authenticated;

create function public.coaching_alert_pause_write(p_action text,p_pause_id uuid,p_data jsonb,p_operation_id uuid) returns jsonb language plpgsql security definer set search_path='' as $fn$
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
   or (p_data->>'type') not in ('all','absence','low_attendance','overdue_fees') or (p_data->>'from') is null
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
notify pgrst,'reload schema';
