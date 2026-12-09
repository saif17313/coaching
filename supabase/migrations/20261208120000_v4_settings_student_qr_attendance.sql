-- V4 Slice 1: database-driven feature settings, durable Student ID QR tokens and unified attendance.
-- Additive only. RLS is enabled with no client grants on every new table; all access goes through the
-- SECURITY DEFINER functions below, which check the caller's role again. Nothing here edits or deletes
-- existing records. Dates for classes are Asia/Dhaka local dates; stored timestamps are UTC.

------------------------------------------------------------------------------------------------------
-- 1. Typed settings (feature flags and business rules). Defaults live in code (this migration); the
--    table stores only owner overrides. Every write is validated against a JSON schema, audited and
--    revision-checked. Security invariants are not settings.
------------------------------------------------------------------------------------------------------
create table public.coaching_settings(
 key text primary key,
 value jsonb not null,
 revision bigint not null default 1 check(revision>0),
 updated_by uuid not null references public.profiles(id) on delete restrict,
 updated_at timestamptz not null default now(),
 constraint coaching_settings_key check(key in ('attendance','studentId','questionBank','smartScan','papers')),
 constraint coaching_settings_object check(jsonb_typeof(value)='object' and octet_length(value::text)<=8000)
);
alter table public.coaching_settings enable row level security;
revoke all on public.coaching_settings from public,anon,authenticated;

create function public.coaching_settings_defaults() returns jsonb language sql immutable set search_path='' as $fn$
select $json${
 "attendance":{"enabled":true,"qrEnabled":true,"rosterEnabled":true,"graceMinutes":10,"checkInBeforeMinutes":30,"checkInAfterMinutes":90,
   "autoSelectSingleSession":true,"autoRecordOnScan":true,"excusedInDenominator":false,"soundOnScan":true,"vibrateOnScan":true},
 "studentId":{"publicVerification":true,"showAcademicLevel":true,"nameDisplay":"full","cardTitle":"Student ID Card","validityNote":""},
 "questionBank":{"enabled":true,"optionLabels":"bn","allowOptionImages":false,"maxImageKb":600},
 "smartScan":{"enabled":true,"defaultLanguage":"ben+eng","maxImages":10,"maxImageMb":12,"maxMegapixels":24,"lowConfidence":70,"keepSourcePages":false,"provider":"local"},
 "papers":{"setLabelStyle":"letters","optionLabels":"bn","fontSizePt":11,"bubbleSizeMm":4,"showStudentFields":true,"qrOnEveryPage":true,
   "headerTitle":"","instructions":"","marginMm":14,"manualGrading":true,"negativeMarkPercent":0}
}$json$::jsonb $fn$;
revoke all on function public.coaching_settings_defaults() from public,anon,authenticated;

create function public.coaching_settings_schema(p_key text) returns jsonb language sql immutable set search_path='' as $fn$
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
end $fn$;
revoke all on function public.coaching_settings_schema(text) from public,anon,authenticated;

-- Effective value: code defaults overlaid with the stored override (internal helper, no client grant).
create function public.coaching_setting(p_key text) returns jsonb language sql stable security definer set search_path='' as $fn$
 select (public.coaching_settings_defaults()->p_key)||coalesce((select s.value from public.coaching_settings s where s.key=p_key),'{}'::jsonb);
$fn$;
revoke all on function public.coaching_setting(text) from public,anon,authenticated;

-- Teacher read of every effective setting with revision; Students receive only the non-sensitive flags
-- their own screens need.
create function public.coaching_settings_read() returns jsonb language plpgsql stable security definer set search_path='' as $fn$
declare a uuid:=(select auth.uid());k text;result jsonb:='{}'::jsonb;
begin
 if a is null then raise exception 'FORBIDDEN';end if;
 if public.current_user_is_teacher() then
  foreach k in array array['attendance','studentId','questionBank','smartScan','papers'] loop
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

create function public.coaching_settings_write(p_key text,p_patch jsonb,p_expected_revision bigint,p_operation_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $fn$
declare a uuid:=(select auth.uid());prior record;payload jsonb;merged jsonb;current_rev bigint;result jsonb;
begin
 if a is null or not public.current_user_is_teacher() or not public.coaching_current_user_is_active() then raise exception 'FORBIDDEN';end if;
 if p_operation_id is null or p_key is null or public.coaching_settings_schema(p_key) is null or p_patch is null or jsonb_typeof(p_patch)<>'object'
  or p_expected_revision is null or p_expected_revision<0 then raise exception 'INVALID_SETTINGS';end if;
 payload:=pg_catalog.jsonb_build_object('key',p_key,'patch',p_patch,'revision',p_expected_revision);
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(a::text),pg_catalog.hashtext(p_operation_id::text));
 select m.operation_type,m.payload,m.result into prior from public.coaching_mutation_receipts m where m.actor_id=a and m.operation_id=p_operation_id for update;
 if found then
  if prior.operation_type<>'settings.write' or prior.payload<>payload then raise exception 'IDEMPOTENCY_CONFLICT';end if;
  return prior.result;
 end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('coaching_settings:'||p_key));
 current_rev:=coalesce((select s.revision from public.coaching_settings s where s.key=p_key),0);
 if current_rev<>p_expected_revision then raise exception 'SETTINGS_REVISION_CONFLICT';end if;
 merged:=public.coaching_setting(p_key)||p_patch;
 if not extensions.jsonb_matches_schema(public.coaching_settings_schema(p_key)::json,merged) then raise exception 'INVALID_SETTINGS';end if;
 insert into public.coaching_settings(key,value,revision,updated_by,updated_at) values(p_key,merged,1,a,pg_catalog.now())
  on conflict (key) do update set value=excluded.value,revision=public.coaching_settings.revision+1,updated_by=a,updated_at=pg_catalog.now();
 result:=pg_catalog.jsonb_build_object('key',p_key,'value',merged,'revision',current_rev+1);
 insert into public.audit_logs(actor_id,action,entity_id,details) values(a,'settings.'||p_key||'.updated',a,payload);
 insert into public.coaching_mutation_receipts(actor_id,operation_id,operation_type,payload,result) values(a,p_operation_id,'settings.write',payload,result);
 return result;
end;$fn$;
revoke all on function public.coaching_settings_write(text,jsonb,bigint,uuid) from public,anon,authenticated;
grant execute on function public.coaching_settings_write(text,jsonb,bigint,uuid) to authenticated;

------------------------------------------------------------------------------------------------------
-- 2. Student ID QR tokens (S02). One active opaque random token per Student; the QR encodes only
--    https://<site>/verify/student/<token>. Revoked tokens never become active again.
------------------------------------------------------------------------------------------------------
create function public.coaching_new_opaque_token() returns text language sql volatile set search_path='' as $fn$
 select pg_catalog.translate(pg_catalog.rtrim(pg_catalog.encode(pg_catalog.uuid_send(pg_catalog.gen_random_uuid())||pg_catalog.uuid_send(pg_catalog.gen_random_uuid()),'base64'),'='),'+/','-_');
$fn$;
revoke all on function public.coaching_new_opaque_token() from public,anon,authenticated;

create table public.student_id_tokens(
 id uuid primary key default gen_random_uuid(),
 student_id uuid not null references public.profiles(id) on delete restrict,
 token text not null unique check(token ~ '^[A-Za-z0-9_-]{40,64}$'),
 status text not null default 'active' check(status in ('active','revoked')),
 issued_by uuid references public.profiles(id) on delete restrict,
 issued_at timestamptz not null default now(),
 revoked_by uuid references public.profiles(id) on delete restrict,
 revoked_at timestamptz,
 revoke_reason text not null default '' check(char_length(revoke_reason)<=300),
 constraint student_id_token_state check((status='active' and revoked_at is null) or (status='revoked' and revoked_at is not null))
);
create unique index student_id_tokens_one_active on public.student_id_tokens(student_id) where status='active';
create index student_id_tokens_student on public.student_id_tokens(student_id,issued_at desc);
alter table public.student_id_tokens enable row level security;
revoke all on public.student_id_tokens from public,anon,authenticated;

-- Idempotent issuance: returns the active token, creating one only when none is active.
create function public.coaching_ensure_student_id_token(p_student_id uuid,p_actor uuid) returns text
language plpgsql security definer set search_path='' as $fn$
declare t text;
begin
 select token into t from public.student_id_tokens where student_id=p_student_id and status='active';
 if found then return t;end if;
 insert into public.student_id_tokens(student_id,token,issued_by) values(p_student_id,public.coaching_new_opaque_token(),p_actor)
  on conflict (student_id) where status='active' do nothing;
 select token into t from public.student_id_tokens where student_id=p_student_id and status='active';
 return t;
end;$fn$;
revoke all on function public.coaching_ensure_student_id_token(uuid,uuid) from public,anon,authenticated;

-- Backfill every existing Student record (offline records included) without touching anything else.
insert into public.student_id_tokens(student_id,token)
 select p.id,public.coaching_new_opaque_token() from public.profiles p
 where p.role='student' and not exists(select 1 from public.student_id_tokens t where t.student_id=p.id and t.status='active');

-- New Students receive a token automatically.
create function public.coaching_issue_token_for_new_student() returns trigger language plpgsql security definer set search_path='' as $fn$
begin
 if new.role='student' then perform public.coaching_ensure_student_id_token(new.id,null);
 elsif tg_op='UPDATE' and old.role='student' then
  update public.student_id_tokens set status='revoked',revoked_at=pg_catalog.now(),revoke_reason='Profile is no longer a Student' where student_id=new.id and status='active';
 end if;
 return new;
end;$fn$;
revoke all on function public.coaching_issue_token_for_new_student() from public,anon,authenticated;
create trigger profiles_issue_student_id_token after insert or update of role on public.profiles
 for each row execute function public.coaching_issue_token_for_new_student();

create function public.coaching_display_name(p_full_name text,p_mode text) returns text language sql immutable set search_path='' as $fn$
 select case p_mode
  when 'first' then pg_catalog.split_part(pg_catalog.btrim(coalesce(p_full_name,'')),' ',1)
  when 'initials' then coalesce((select pg_catalog.string_agg(pg_catalog.left(w,1)||'.','' ) from pg_catalog.regexp_split_to_table(pg_catalog.btrim(coalesce(p_full_name,'')),'\s+') w where w<>''),'')
  else pg_catalog.btrim(coalesce(p_full_name,'')) end;
$fn$;
revoke all on function public.coaching_display_name(text,text) from public,anon,authenticated;

-- Card data for a Teacher (any Student) or an active Student (own card only).
create function public.coaching_student_id_card(p_student_id uuid default null) returns jsonb
language plpgsql security definer set search_path='' as $fn$
declare a uuid:=(select auth.uid());s uuid:=coalesce(p_student_id,a);t boolean:=public.current_user_is_teacher();p record;tok text;cfg jsonb:=public.coaching_setting('studentId');
begin
 if a is null or (not t and (s<>a or not exists(select 1 from public.profiles where id=a and role='student' and account_status='active'))) then raise exception 'FORBIDDEN';end if;
 select pr.id,pr.full_name,pr.account_status,ad.admission_roll,d.class_name,d.photo_media_id into p
  from public.profiles pr left join public.student_admission_details ad on ad.student_id=pr.id left join public.student_details d on d.student_id=pr.id
  where pr.id=s and pr.role='student';
 if not found then raise exception 'STUDENT_NOT_FOUND';end if;
 tok:=public.coaching_ensure_student_id_token(s,case when t then a else null end);
 return pg_catalog.jsonb_build_object('studentId',s,'name',p.full_name,'studentNumber',coalesce(p.admission_roll,''),'className',coalesce(p.class_name,''),
  'photoMediaId',case when t then p.photo_media_id end,'accountStatus',p.account_status,'lifecycle',public.coaching_student_lifecycle_status(s),'token',tok,
  'issuedAt',(select issued_at from public.student_id_tokens where student_id=s and status='active'),
  'institution',coalesce((select published_content->>'siteTitle' from public.app_settings where id=1),''),
  'logoMediaId',(select published_content->>'logoMediaId' from public.app_settings where id=1),
  'batches',coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id',b.id,'name',b.name,'code',b.code,'level',coalesce(b.academic_level,'')) order by b.name)
    from public.enrollments e join public.batches b on b.id=e.batch_id where e.student_id=s and e.status='active'),'[]'::jsonb),
  'settings',cfg);
end;$fn$;
revoke all on function public.coaching_student_id_card(uuid) from public,anon,authenticated;
grant execute on function public.coaching_student_id_card(uuid) to authenticated;

-- Teacher: bulk card data for printing (active students of a batch, or all active students).
create function public.coaching_student_id_cards(p_batch_id uuid,p_limit integer,p_offset integer) returns jsonb
language plpgsql security definer set search_path='' as $fn$
declare a uuid:=(select auth.uid());
begin
 if a is null or not public.current_user_is_teacher() then raise exception 'FORBIDDEN';end if;
 if p_limit is null or p_limit not between 1 and 200 or p_offset is null or p_offset<0 then raise exception 'INVALID_FILTER';end if;
 perform public.coaching_ensure_student_id_token(p.id,a) from public.profiles p where p.role='student'
  and (p_batch_id is null or exists(select 1 from public.enrollments e where e.student_id=p.id and e.batch_id=p_batch_id and e.status='active'));
 return pg_catalog.jsonb_build_object('institution',coalesce((select published_content->>'siteTitle' from public.app_settings where id=1),''),
  'logoMediaId',(select published_content->>'logoMediaId' from public.app_settings where id=1),'settings',public.coaching_setting('studentId'),
  'cards',coalesce((select pg_catalog.jsonb_agg(c order by c->>'name') from (
   select pg_catalog.jsonb_build_object('studentId',p.id,'name',p.full_name,'studentNumber',coalesce(ad.admission_roll,''),'className',coalesce(d.class_name,''),'token',t.token,
     'batches',coalesce((select pg_catalog.jsonb_agg(b.name order by b.name) from public.enrollments e join public.batches b on b.id=e.batch_id where e.student_id=p.id and e.status='active'),'[]'::jsonb)) c
   from public.profiles p join public.student_id_tokens t on t.student_id=p.id and t.status='active'
   left join public.student_admission_details ad on ad.student_id=p.id left join public.student_details d on d.student_id=p.id
   where p.role='student' and public.coaching_student_lifecycle_status(p.id)='active'
    and (p_batch_id is null or exists(select 1 from public.enrollments e where e.student_id=p.id and e.batch_id=p_batch_id and e.status='active'))
   order by p.full_name limit p_limit offset p_offset) x),'[]'::jsonb));
end;$fn$;
revoke all on function public.coaching_student_id_cards(uuid,integer,integer) from public,anon,authenticated;
grant execute on function public.coaching_student_id_cards(uuid,integer,integer) to authenticated;

-- Teacher: revoke (lost card) or reissue (new token; the old one stays revoked forever).
create function public.coaching_student_id_token_write(p_student_id uuid,p_action text,p_reason text,p_operation_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $fn$
declare a uuid:=(select auth.uid());prior record;payload jsonb;result jsonb;v_reason text:=pg_catalog.btrim(coalesce(p_reason,''));tok text;
begin
 if a is null or not public.current_user_is_teacher() or not public.coaching_current_user_is_active() then raise exception 'FORBIDDEN';end if;
 if p_student_id is null or p_operation_id is null or p_action not in ('revoke','reissue') or char_length(v_reason) not between 3 and 300 then raise exception 'INVALID_INPUT';end if;
 payload:=pg_catalog.jsonb_build_object('studentId',p_student_id,'action',p_action,'reason',v_reason);
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(a::text),pg_catalog.hashtext(p_operation_id::text));
 select m.operation_type,m.payload,m.result into prior from public.coaching_mutation_receipts m where m.actor_id=a and m.operation_id=p_operation_id for update;
 if found then
  if prior.operation_type<>'student.id_token.write' or prior.payload<>payload then raise exception 'IDEMPOTENCY_CONFLICT';end if;
  return prior.result;
 end if;
 perform 1 from public.profiles where id=p_student_id and role='student' for update;
 if not found then raise exception 'STUDENT_NOT_FOUND';end if;
 update public.student_id_tokens set status='revoked',revoked_at=pg_catalog.now(),revoked_by=a,revoke_reason=v_reason where student_id=p_student_id and status='active';
 if p_action='reissue' then
  insert into public.student_id_tokens(student_id,token,issued_by) values(p_student_id,public.coaching_new_opaque_token(),a) returning token into tok;
 end if;
 result:=pg_catalog.jsonb_build_object('studentId',p_student_id,'action',p_action,'active',tok is not null);
 insert into public.audit_logs(actor_id,action,entity_id,details) values(a,'student.id_token.'||p_action,p_student_id,payload);
 insert into public.coaching_mutation_receipts(actor_id,operation_id,operation_type,payload,result) values(a,p_operation_id,'student.id_token.write',payload,result);
 return result;
end;$fn$;
revoke all on function public.coaching_student_id_token_write(uuid,text,text,uuid) from public,anon,authenticated;
grant execute on function public.coaching_student_id_token_write(uuid,text,text,uuid) to authenticated;

-- Public verification: allowlisted projection only. Unknown tokens get a generic state.
create function public.coaching_public_verify_student(p_token text) returns jsonb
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
  'maskedId',case when coalesce(r.admission_roll,'')='' then '' else pg_catalog.repeat('•',greatest(char_length(r.admission_roll)-4,0))||pg_catalog.right(r.admission_roll,4) end,
  'level',case when coalesce((cfg->>'showAcademicLevel')::boolean,true) then coalesce(r.class_name,'') else '' end,
  'validityNote',coalesce(cfg->>'validityNote',''));
end;$fn$;
revoke all on function public.coaching_public_verify_student(text) from public,anon,authenticated;
grant execute on function public.coaching_public_verify_student(text) to anon,authenticated;

-- Teacher: resolve a scanned token to the Student (for opening the profile from a scan).
create function public.coaching_resolve_student_token(p_token text) returns jsonb
language plpgsql stable security definer set search_path='' as $fn$
declare r record;
begin
 if (select auth.uid()) is null or not public.current_user_is_teacher() then raise exception 'FORBIDDEN';end if;
 if p_token is null or p_token !~ '^[A-Za-z0-9_-]{40,64}$' then raise exception 'TOKEN_INVALID';end if;
 select t.student_id,t.status,p.full_name,ad.admission_roll into r from public.student_id_tokens t join public.profiles p on p.id=t.student_id
  left join public.student_admission_details ad on ad.student_id=t.student_id where t.token=p_token and p.role='student';
 if not found then raise exception 'TOKEN_INVALID';end if;
 if r.status<>'active' then raise exception 'TOKEN_REVOKED';end if;
 return pg_catalog.jsonb_build_object('studentId',r.student_id,'name',r.full_name,'studentNumber',coalesce(r.admission_roll,''));
end;$fn$;
revoke all on function public.coaching_resolve_student_token(text) from public,anon,authenticated;
grant execute on function public.coaching_resolve_student_token(text) to authenticated;

------------------------------------------------------------------------------------------------------
-- 3. Unified attendance (S01 / V3-01). Two methods (roster, Student ID QR scan) write the same record.
--    One record per (class session, Student). Session completion is separate from attendance.
------------------------------------------------------------------------------------------------------
create table public.attendance_records(
 id uuid primary key default gen_random_uuid(),
 class_session_id uuid not null references public.class_sessions(id) on delete restrict,
 student_id uuid not null references public.profiles(id) on delete restrict,
 status text not null check(status in ('present','late','absent','excused')),
 source text not null check(source in ('manual','qr')),
 checked_at timestamptz not null default now(),
 recorded_by uuid not null references public.profiles(id) on delete restrict,
 note text not null default '' check(char_length(note)<=300),
 revision bigint not null default 1 check(revision>0),
 updated_at timestamptz not null default now(),
 constraint attendance_one_per_session unique(class_session_id,student_id)
);
create index attendance_records_student on public.attendance_records(student_id,checked_at desc);
create table public.attendance_session_states(
 class_session_id uuid primary key references public.class_sessions(id) on delete restrict,
 finalized_at timestamptz not null,
 finalized_by uuid not null references public.profiles(id) on delete restrict,
 unmarked_policy text not null check(unmarked_policy in ('keep','absent'))
);
create table public.attendance_events(
 id uuid primary key default gen_random_uuid(),
 class_session_id uuid not null references public.class_sessions(id) on delete restrict,
 student_id uuid references public.profiles(id) on delete restrict,
 event text not null check(event in ('mark','scan','correction','finalize')),
 from_status text,
 to_status text,
 source text not null default 'manual',
 reason text not null default '' check(char_length(reason)<=300),
 actor_id uuid not null references public.profiles(id) on delete restrict,
 created_at timestamptz not null default now()
);
create index attendance_events_session on public.attendance_events(class_session_id,created_at desc);
create table public.attendance_leaves(
 id uuid primary key default gen_random_uuid(),
 student_id uuid not null references public.profiles(id) on delete restrict,
 starts_on date not null,
 ends_on date not null,
 note text not null default '' check(char_length(note)<=300),
 status text not null default 'active' check(status in ('active','cancelled')),
 created_by uuid not null references public.profiles(id) on delete restrict,
 created_at timestamptz not null default now(),
 constraint attendance_leave_range check(ends_on>=starts_on and ends_on-starts_on<=180)
);
create index attendance_leaves_student on public.attendance_leaves(student_id,starts_on);
alter table public.attendance_records enable row level security;
alter table public.attendance_session_states enable row level security;
alter table public.attendance_events enable row level security;
alter table public.attendance_leaves enable row level security;
revoke all on public.attendance_records,public.attendance_session_states,public.attendance_events,public.attendance_leaves from public,anon,authenticated;

create function public.coaching_dhaka_now() returns timestamp language sql stable set search_path='' as $fn$ select (pg_catalog.now() at time zone 'Asia/Dhaka') $fn$;
revoke all on function public.coaching_dhaka_now() from public,anon,authenticated;

-- A Student is eligible for a session when actively enrolled in its batch (approved on or before the session
-- date) and their lifecycle is active.
create function public.coaching_attendance_eligible(p_session_id uuid,p_student_id uuid) returns boolean
language sql stable security definer set search_path='' as $fn$
 select exists(select 1 from public.class_sessions c join public.enrollments e on e.batch_id=c.batch_id and e.student_id=p_student_id
  where c.id=p_session_id and e.status='active' and (e.decided_at is null or (e.decided_at at time zone 'Asia/Dhaka')::date<=c.session_date))
  and public.coaching_student_lifecycle_status(p_student_id)='active';
$fn$;
revoke all on function public.coaching_attendance_eligible(uuid,uuid) from public,anon,authenticated;

create function public.coaching_session_json(p_session_id uuid) returns jsonb language sql stable security definer set search_path='' as $fn$
 select pg_catalog.jsonb_build_object('id',c.id,'batchId',c.batch_id,'batch',b.name,'batchCode',b.code,'subject',coalesce(s.title,''),'date',c.session_date,
  'startMinute',c.start_minute,'endMinute',c.end_minute,'status',c.status,'topic',c.topic,'location',c.location,
  'finalized',st.class_session_id is not null,'finalizedAt',st.finalized_at)
 from public.class_sessions c join public.batches b on b.id=c.batch_id left join public.academic_subjects s on s.id=c.subject_id
 left join public.attendance_session_states st on st.class_session_id=c.id where c.id=p_session_id;
$fn$;
revoke all on function public.coaching_session_json(uuid) from public,anon,authenticated;

-- Teacher: sessions on a Dhaka date with attendance counts.
create function public.coaching_attendance_day(p_date date) returns jsonb language plpgsql stable security definer set search_path='' as $fn$
begin
 if (select auth.uid()) is null or not public.current_user_is_teacher() then raise exception 'FORBIDDEN';end if;
 if p_date is null then raise exception 'INVALID_FILTER';end if;
 return pg_catalog.jsonb_build_object('date',p_date,'now',public.coaching_dhaka_now(),'settings',public.coaching_setting('attendance'),
  'sessions',coalesce((select pg_catalog.jsonb_agg(public.coaching_session_json(c.id)||pg_catalog.jsonb_build_object(
    'counts',(select pg_catalog.jsonb_build_object('present',count(*) filter(where r.status='present'),'late',count(*) filter(where r.status='late'),
       'absent',count(*) filter(where r.status='absent'),'excused',count(*) filter(where r.status='excused')) from public.attendance_records r where r.class_session_id=c.id),
    'eligible',(select count(*) from public.enrollments e where e.batch_id=c.batch_id and e.status='active' and public.coaching_attendance_eligible(c.id,e.student_id)))
   order by c.start_minute,b.name)
   from public.class_sessions c join public.batches b on b.id=c.batch_id where c.session_date=p_date and b.lifecycle_status not in ('archived','cancelled')),'[]'::jsonb));
end;$fn$;
revoke all on function public.coaching_attendance_day(date) from public,anon,authenticated;
grant execute on function public.coaching_attendance_day(date) to authenticated;

-- Teacher: roster of one session (eligible Students plus anyone already recorded).
create function public.coaching_attendance_roster(p_session_id uuid) returns jsonb language plpgsql stable security definer set search_path='' as $fn$
declare c record;
begin
 if (select auth.uid()) is null or not public.current_user_is_teacher() then raise exception 'FORBIDDEN';end if;
 select * into c from public.class_sessions where id=p_session_id;
 if not found then raise exception 'SESSION_NOT_FOUND';end if;
 return pg_catalog.jsonb_build_object('session',public.coaching_session_json(p_session_id),'now',public.coaching_dhaka_now(),'settings',public.coaching_setting('attendance'),
  'students',coalesce((select pg_catalog.jsonb_agg(x order by x->>'name') from (
   select pg_catalog.jsonb_build_object('studentId',p.id,'name',p.full_name,'studentNumber',coalesce(ad.admission_roll,''),'photoMediaId',d.photo_media_id,
    'status',r.status,'source',r.source,'checkedAt',r.checked_at,'revision',coalesce(r.revision,0),'note',coalesce(r.note,''),
    'eligible',public.coaching_attendance_eligible(p_session_id,p.id),
    'onLeave',exists(select 1 from public.attendance_leaves l where l.student_id=p.id and l.status='active' and c.session_date between l.starts_on and l.ends_on)) x
   from public.profiles p left join public.attendance_records r on r.student_id=p.id and r.class_session_id=p_session_id
   left join public.student_admission_details ad on ad.student_id=p.id left join public.student_details d on d.student_id=p.id
   where p.role='student' and (r.id is not null or public.coaching_attendance_eligible(p_session_id,p.id))) y),'[]'::jsonb));
end;$fn$;
revoke all on function public.coaching_attendance_roster(uuid) from public,anon,authenticated;
grant execute on function public.coaching_attendance_roster(uuid) to authenticated;

-- Teacher: one-tap roster marking (bulk). p_marks: [{studentId,status,expectedRevision}] (max 300).
-- After finalization, changes are corrections and need a reason. Stale revisions are reported, not applied.
create function public.coaching_attendance_mark(p_session_id uuid,p_marks jsonb,p_reason text,p_operation_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $fn$
declare a uuid:=(select auth.uid());prior record;payload jsonb;result jsonb;c record;m jsonb;sid uuid;st text;exp bigint;r record;finalized boolean;
 v_reason text:=pg_catalog.btrim(coalesce(p_reason,''));applied integer:=0;conflicts jsonb:='[]'::jsonb;cfg jsonb:=public.coaching_setting('attendance');
begin
 if a is null or not public.current_user_is_teacher() or not public.coaching_current_user_is_active() then raise exception 'FORBIDDEN';end if;
 if p_session_id is null or p_operation_id is null or p_marks is null or jsonb_typeof(p_marks)<>'array' or jsonb_array_length(p_marks) not between 1 and 300
  or char_length(v_reason)>300 then raise exception 'INVALID_ATTENDANCE';end if;
 if not coalesce((cfg->>'enabled')::boolean,true) or not coalesce((cfg->>'rosterEnabled')::boolean,true) then raise exception 'ATTENDANCE_DISABLED';end if;
 payload:=pg_catalog.jsonb_build_object('sessionId',p_session_id,'marks',p_marks,'reason',v_reason);
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(a::text),pg_catalog.hashtext(p_operation_id::text));
 select mr.operation_type,mr.payload,mr.result into prior from public.coaching_mutation_receipts mr where mr.actor_id=a and mr.operation_id=p_operation_id for update;
 if found then
  if prior.operation_type<>'attendance.mark' or prior.payload<>payload then raise exception 'IDEMPOTENCY_CONFLICT';end if;
  return prior.result;
 end if;
 select * into c from public.class_sessions where id=p_session_id for update;
 if not found then raise exception 'SESSION_NOT_FOUND';end if;
 if c.status='cancelled' then raise exception 'SESSION_CANCELLED';end if;
 if c.session_date>(public.coaching_dhaka_now())::date then raise exception 'SESSION_IN_FUTURE';end if;
 finalized:=exists(select 1 from public.attendance_session_states where class_session_id=p_session_id);
 if finalized and char_length(v_reason)<3 then raise exception 'CORRECTION_REASON_REQUIRED';end if;
 for m in select * from pg_catalog.jsonb_array_elements(p_marks) loop
  if jsonb_typeof(m)<>'object' or exists(select 1 from pg_catalog.jsonb_object_keys(m) k where k not in ('studentId','status','expectedRevision'))
   or (m->>'studentId') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' or (m->>'status') not in ('present','late','absent','excused')
   or (m ? 'expectedRevision' and jsonb_typeof(m->'expectedRevision')<>'number') then raise exception 'INVALID_ATTENDANCE';end if;
  sid:=(m->>'studentId')::uuid;st:=m->>'status';exp:=(m->>'expectedRevision')::bigint;
  select * into r from public.attendance_records where class_session_id=p_session_id and student_id=sid for update;
  if not found then
   if not public.coaching_attendance_eligible(p_session_id,sid) then raise exception 'STUDENT_NOT_ELIGIBLE';end if;
   if exp is not null and exp<>0 then conflicts:=conflicts||pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('studentId',sid,'reason','changed'));continue;end if;
   insert into public.attendance_records(class_session_id,student_id,status,source,recorded_by) values(p_session_id,sid,st,'manual',a);
   insert into public.attendance_events(class_session_id,student_id,event,from_status,to_status,source,reason,actor_id)
    values(p_session_id,sid,case when finalized then 'correction' else 'mark' end,null,st,'manual',v_reason,a);
   applied:=applied+1;
  else
   if exp is not null and exp<>r.revision then conflicts:=conflicts||pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('studentId',sid,'reason','changed','status',r.status,'revision',r.revision));continue;end if;
   if r.status=st then continue;end if;
   update public.attendance_records set status=st,source='manual',recorded_by=a,revision=r.revision+1,updated_at=pg_catalog.now(),
    note=case when finalized then v_reason else note end where id=r.id;
   insert into public.attendance_events(class_session_id,student_id,event,from_status,to_status,source,reason,actor_id)
    values(p_session_id,sid,case when finalized then 'correction' else 'mark' end,r.status,st,'manual',v_reason,a);
   applied:=applied+1;
  end if;
 end loop;
 result:=pg_catalog.jsonb_build_object('sessionId',p_session_id,'applied',applied,'conflicts',conflicts,'finalized',finalized);
 insert into public.audit_logs(actor_id,action,entity_id,details) values(a,'attendance.mark',p_session_id,pg_catalog.jsonb_build_object('count',jsonb_array_length(p_marks),'applied',applied,'correction',finalized));
 insert into public.coaching_mutation_receipts(actor_id,operation_id,operation_type,payload,result) values(a,p_operation_id,'attendance.mark',payload,result);
 return result;
end;$fn$;
revoke all on function public.coaching_attendance_mark(uuid,jsonb,text,uuid) from public,anon,authenticated;
grant execute on function public.coaching_attendance_mark(uuid,jsonb,text,uuid) to authenticated;

-- Today's sessions for a Student with check-in window state (current / upcoming / past).
create function public.coaching_student_sessions_today(p_student_id uuid) returns jsonb language sql stable security definer set search_path='' as $fn$
 with cfg as (select public.coaching_setting('attendance') v),now_l as (select public.coaching_dhaka_now() t)
 select coalesce(pg_catalog.jsonb_agg(public.coaching_session_json(c.id)||pg_catalog.jsonb_build_object('window',
   case when (select t from now_l) between c.session_date+pg_catalog.make_interval(mins=>c.start_minute-((select v from cfg)->>'checkInBeforeMinutes')::integer)
     and c.session_date+pg_catalog.make_interval(mins=>c.end_minute+((select v from cfg)->>'checkInAfterMinutes')::integer) then 'current'
    when (select t from now_l)<c.session_date+pg_catalog.make_interval(mins=>c.start_minute) then 'upcoming' else 'past' end,
   'recorded',(select r.status from public.attendance_records r where r.class_session_id=c.id and r.student_id=p_student_id)) order by c.start_minute),'[]'::jsonb)
 from public.class_sessions c join public.enrollments e on e.batch_id=c.batch_id and e.student_id=p_student_id and e.status='active'
 where c.session_date=((select t from now_l))::date and c.status<>'cancelled' and public.coaching_attendance_eligible(c.id,p_student_id);
$fn$;
revoke all on function public.coaching_student_sessions_today(uuid) from public,anon,authenticated;

-- Teacher: Student ID QR scan. With a session: validate and record (or report why not). Without a session:
-- return the Student's eligible sessions today; record automatically only when exactly one is current and
-- the setting allows it. Never marks several batches at once. Re-scans never change a recorded status
-- except an unfinalized 'absent' (the Student arrived after being marked absent).
create function public.coaching_attendance_scan(p_token text,p_session_id uuid,p_operation_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $fn$
declare a uuid:=(select auth.uid());prior record;payload jsonb;result jsonb;tok record;c record;r record;cfg jsonb:=public.coaching_setting('attendance');
 student jsonb;choices jsonb;current_ids uuid[];target uuid;st text;now_l timestamp:=public.coaching_dhaka_now();
begin
 if a is null or not public.current_user_is_teacher() or not public.coaching_current_user_is_active() then raise exception 'FORBIDDEN';end if;
 if not coalesce((cfg->>'enabled')::boolean,true) or not coalesce((cfg->>'qrEnabled')::boolean,true) then raise exception 'ATTENDANCE_DISABLED';end if;
 if p_operation_id is null or p_token is null or p_token !~ '^[A-Za-z0-9_-]{40,64}$' then raise exception 'TOKEN_INVALID';end if;
 payload:=pg_catalog.jsonb_build_object('token',pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(p_token,'UTF8')),'hex'),'sessionId',p_session_id);
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(a::text),pg_catalog.hashtext(p_operation_id::text));
 select mr.operation_type,mr.payload,mr.result into prior from public.coaching_mutation_receipts mr where mr.actor_id=a and mr.operation_id=p_operation_id for update;
 if found then
  if prior.operation_type<>'attendance.scan' or prior.payload<>payload then raise exception 'IDEMPOTENCY_CONFLICT';end if;
  return prior.result;
 end if;
 select t.student_id,t.status,p.full_name,ad.admission_roll,d.photo_media_id into tok from public.student_id_tokens t join public.profiles p on p.id=t.student_id
  left join public.student_admission_details ad on ad.student_id=t.student_id left join public.student_details d on d.student_id=t.student_id where t.token=p_token and p.role='student';
 if not found then raise exception 'TOKEN_INVALID';end if;
 if tok.status<>'active' then raise exception 'TOKEN_REVOKED';end if;
 student:=pg_catalog.jsonb_build_object('studentId',tok.student_id,'name',tok.full_name,'studentNumber',coalesce(tok.admission_roll,''),'photoMediaId',tok.photo_media_id);
 choices:=public.coaching_student_sessions_today(tok.student_id);
 if p_session_id is null then
  select coalesce(pg_catalog.array_agg((x->>'id')::uuid),'{}') into current_ids from pg_catalog.jsonb_array_elements(choices) x where x->>'window'='current';
  if pg_catalog.cardinality(current_ids)=1 and coalesce((cfg->>'autoSelectSingleSession')::boolean,true) and coalesce((cfg->>'autoRecordOnScan')::boolean,true) then
   target:=current_ids[1];
  else
   return pg_catalog.jsonb_build_object('outcome',case when jsonb_array_length(choices)=0 then 'no_session' else 'choose_session' end,'student',student,'sessions',choices);
  end if;
 else
  target:=p_session_id;
 end if;
 select * into c from public.class_sessions where id=target for update;
 if not found then raise exception 'SESSION_NOT_FOUND';end if;
 if not public.coaching_attendance_eligible(target,tok.student_id) then
  return pg_catalog.jsonb_build_object('outcome','not_eligible','reason','NOT_ENROLLED_IN_BATCH','student',student,'session',public.coaching_session_json(target),'sessions',choices);
 end if;
 if c.status='cancelled' then return pg_catalog.jsonb_build_object('outcome','not_eligible','reason','SESSION_CANCELLED','student',student,'session',public.coaching_session_json(target),'sessions',choices);end if;
 if now_l not between c.session_date+pg_catalog.make_interval(mins=>c.start_minute-(cfg->>'checkInBeforeMinutes')::integer)
   and c.session_date+pg_catalog.make_interval(mins=>c.end_minute+(cfg->>'checkInAfterMinutes')::integer) then
  return pg_catalog.jsonb_build_object('outcome','outside_window','student',student,'session',public.coaching_session_json(target),'sessions',choices);
 end if;
 st:=case when now_l>c.session_date+pg_catalog.make_interval(mins=>c.start_minute+(cfg->>'graceMinutes')::integer) then 'late' else 'present' end;
 select * into r from public.attendance_records where class_session_id=target and student_id=tok.student_id for update;
 if found then
  if r.status='absent' and not exists(select 1 from public.attendance_session_states where class_session_id=target) then
   update public.attendance_records set status=st,source='qr',checked_at=pg_catalog.now(),recorded_by=a,revision=r.revision+1,updated_at=pg_catalog.now() where id=r.id;
   insert into public.attendance_events(class_session_id,student_id,event,from_status,to_status,source,actor_id) values(target,tok.student_id,'scan','absent',st,'qr',a);
   result:=pg_catalog.jsonb_build_object('outcome','recorded','status',st,'student',student,'session',public.coaching_session_json(target));
  else
   result:=pg_catalog.jsonb_build_object('outcome','duplicate','status',r.status,'student',student,'session',public.coaching_session_json(target));
  end if;
 else
  if exists(select 1 from public.attendance_session_states where class_session_id=target) then
   return pg_catalog.jsonb_build_object('outcome','finalized','student',student,'session',public.coaching_session_json(target));
  end if;
  insert into public.attendance_records(class_session_id,student_id,status,source,recorded_by) values(target,tok.student_id,st,'qr',a);
  insert into public.attendance_events(class_session_id,student_id,event,from_status,to_status,source,actor_id) values(target,tok.student_id,'scan',null,st,'qr',a);
  result:=pg_catalog.jsonb_build_object('outcome','recorded','status',st,'student',student,'session',public.coaching_session_json(target));
 end if;
 insert into public.coaching_mutation_receipts(actor_id,operation_id,operation_type,payload,result) values(a,p_operation_id,'attendance.scan',payload,result);
 return result;
end;$fn$;
revoke all on function public.coaching_attendance_scan(text,uuid,uuid) from public,anon,authenticated;
grant execute on function public.coaching_attendance_scan(text,uuid,uuid) to authenticated;

-- Teacher: finalize a session. Unmarked Students stay unmarked ('keep') or become absent ('absent');
-- Students on an approved leave become excused instead of absent.
create function public.coaching_attendance_finalize(p_session_id uuid,p_unmarked text,p_operation_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $fn$
declare a uuid:=(select auth.uid());prior record;payload jsonb;result jsonb;c record;n integer:=0;
begin
 if a is null or not public.current_user_is_teacher() or not public.coaching_current_user_is_active() then raise exception 'FORBIDDEN';end if;
 if p_session_id is null or p_operation_id is null or p_unmarked not in ('keep','absent') then raise exception 'INVALID_ATTENDANCE';end if;
 payload:=pg_catalog.jsonb_build_object('sessionId',p_session_id,'unmarked',p_unmarked);
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(a::text),pg_catalog.hashtext(p_operation_id::text));
 select mr.operation_type,mr.payload,mr.result into prior from public.coaching_mutation_receipts mr where mr.actor_id=a and mr.operation_id=p_operation_id for update;
 if found then
  if prior.operation_type<>'attendance.finalize' or prior.payload<>payload then raise exception 'IDEMPOTENCY_CONFLICT';end if;
  return prior.result;
 end if;
 select * into c from public.class_sessions where id=p_session_id for update;
 if not found then raise exception 'SESSION_NOT_FOUND';end if;
 if c.status='cancelled' then raise exception 'SESSION_CANCELLED';end if;
 if c.session_date>(public.coaching_dhaka_now())::date then raise exception 'SESSION_IN_FUTURE';end if;
 if exists(select 1 from public.attendance_session_states where class_session_id=p_session_id) then raise exception 'ALREADY_FINALIZED';end if;
 if p_unmarked='absent' then
  with ins as (
   insert into public.attendance_records(class_session_id,student_id,status,source,recorded_by)
   select p_session_id,e.student_id,case when exists(select 1 from public.attendance_leaves l where l.student_id=e.student_id and l.status='active' and c.session_date between l.starts_on and l.ends_on) then 'excused' else 'absent' end,'manual',a
   from public.enrollments e where e.batch_id=c.batch_id and e.status='active' and public.coaching_attendance_eligible(p_session_id,e.student_id)
    and not exists(select 1 from public.attendance_records r where r.class_session_id=p_session_id and r.student_id=e.student_id)
   returning student_id,status)
  select count(*) into n from ins;
 end if;
 insert into public.attendance_session_states(class_session_id,finalized_at,finalized_by,unmarked_policy) values(p_session_id,pg_catalog.now(),a,p_unmarked);
 insert into public.attendance_events(class_session_id,event,to_status,reason,actor_id) values(p_session_id,'finalize',p_unmarked,'',a);
 result:=pg_catalog.jsonb_build_object('sessionId',p_session_id,'finalized',true,'markedFromUnmarked',n);
 insert into public.audit_logs(actor_id,action,entity_id,details) values(a,'attendance.finalize',p_session_id,payload||pg_catalog.jsonb_build_object('autoMarked',n));
 insert into public.coaching_mutation_receipts(actor_id,operation_id,operation_type,payload,result) values(a,p_operation_id,'attendance.finalize',payload,result);
 return result;
end;$fn$;
revoke all on function public.coaching_attendance_finalize(uuid,text,uuid) from public,anon,authenticated;
grant execute on function public.coaching_attendance_finalize(uuid,text,uuid) to authenticated;

-- Teacher: leave (excused) date ranges.
create function public.coaching_attendance_leave_write(p_action text,p_leave_id uuid,p_data jsonb,p_operation_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $fn$
declare a uuid:=(select auth.uid());prior record;payload jsonb;result jsonb;lid uuid;v_from date;v_to date;v_note text;
begin
 if a is null or not public.current_user_is_teacher() or not public.coaching_current_user_is_active() then raise exception 'FORBIDDEN';end if;
 if p_operation_id is null or p_action not in ('create','cancel') or p_data is null or jsonb_typeof(p_data)<>'object' then raise exception 'INVALID_INPUT';end if;
 payload:=pg_catalog.jsonb_build_object('action',p_action,'leaveId',p_leave_id,'data',p_data);
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(a::text),pg_catalog.hashtext(p_operation_id::text));
 select mr.operation_type,mr.payload,mr.result into prior from public.coaching_mutation_receipts mr where mr.actor_id=a and mr.operation_id=p_operation_id for update;
 if found then
  if prior.operation_type<>'attendance.leave' or prior.payload<>payload then raise exception 'IDEMPOTENCY_CONFLICT';end if;
  return prior.result;
 end if;
 if p_action='create' then
  if exists(select 1 from pg_catalog.jsonb_object_keys(p_data) k where k not in ('studentId','from','to','note')) then raise exception 'INVALID_INPUT';end if;
  v_from:=(p_data->>'from')::date;v_to:=(p_data->>'to')::date;v_note:=pg_catalog.btrim(coalesce(p_data->>'note',''));
  if v_from is null or v_to is null or v_to<v_from or v_to-v_from>180 or char_length(v_note)>300 then raise exception 'INVALID_INPUT';end if;
  if not exists(select 1 from public.profiles where id=(p_data->>'studentId')::uuid and role='student') then raise exception 'STUDENT_NOT_FOUND';end if;
  insert into public.attendance_leaves(student_id,starts_on,ends_on,note,created_by) values((p_data->>'studentId')::uuid,v_from,v_to,v_note,a) returning id into lid;
 else
  update public.attendance_leaves set status='cancelled' where id=p_leave_id and status='active' returning id into lid;
  if lid is null then raise exception 'NOT_FOUND';end if;
 end if;
 result:=pg_catalog.jsonb_build_object('id',lid,'action',p_action);
 insert into public.audit_logs(actor_id,action,entity_id,details) values(a,'attendance.leave.'||p_action,lid,payload);
 insert into public.coaching_mutation_receipts(actor_id,operation_id,operation_type,payload,result) values(a,p_operation_id,'attendance.leave',payload,result);
 return result;
end;$fn$;
revoke all on function public.coaching_attendance_leave_write(text,uuid,jsonb,uuid) from public,anon,authenticated;
grant execute on function public.coaching_attendance_leave_write(text,uuid,jsonb,uuid) to authenticated;

-- Attendance summary: Teacher (any Student) or the Student themself. Rate denominator: finalized or recorded
-- sessions with present/late/absent (+ excused when the setting says so); unmarked entries are not counted.
create function public.coaching_attendance_summary(p_student_id uuid default null) returns jsonb
language plpgsql stable security definer set search_path='' as $fn$
declare a uuid:=(select auth.uid());s uuid:=coalesce(p_student_id,a);t boolean:=public.current_user_is_teacher();ex boolean:=coalesce((public.coaching_setting('attendance')->>'excusedInDenominator')::boolean,false);
begin
 if a is null or (not t and (s<>a or not exists(select 1 from public.profiles where id=a and role='student' and account_status='active'))) then raise exception 'FORBIDDEN';end if;
 return pg_catalog.jsonb_build_object('studentId',s,'excusedInDenominator',ex,
  'batches',coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('batchId',b.id,'batch',b.name,'present',x.present,'late',x.late,'absent',x.absent,'excused',x.excused,
     'rate',case when (x.present+x.late+x.absent+case when ex then x.excused else 0 end)=0 then null
       else pg_catalog.round(100.0*(x.present+x.late)/(x.present+x.late+x.absent+case when ex then x.excused else 0 end),1) end) order by b.name)
   from public.batches b join lateral (select count(*) filter(where r.status='present') present,count(*) filter(where r.status='late') late,
     count(*) filter(where r.status='absent') absent,count(*) filter(where r.status='excused') excused
     from public.attendance_records r join public.class_sessions c on c.id=r.class_session_id where c.batch_id=b.id and r.student_id=s) x on true
   where exists(select 1 from public.enrollments e where e.student_id=s and e.batch_id=b.id)),'[]'::jsonb),
  'recent',coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('date',c.session_date,'startMinute',c.start_minute,'batch',b.name,'subject',coalesce(sj.title,''),
     'status',r.status,'source',r.source) order by c.session_date desc,c.start_minute desc)
   from (select * from public.attendance_records where student_id=s order by checked_at desc limit 30) r join public.class_sessions c on c.id=r.class_session_id
   join public.batches b on b.id=c.batch_id left join public.academic_subjects sj on sj.id=c.subject_id),'[]'::jsonb),
  'leaves',case when t then coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id',l.id,'from',l.starts_on,'to',l.ends_on,'note',l.note) order by l.starts_on desc)
   from public.attendance_leaves l where l.student_id=s and l.status='active'),'[]'::jsonb) else '[]'::jsonb end);
end;$fn$;
revoke all on function public.coaching_attendance_summary(uuid) from public,anon,authenticated;
grant execute on function public.coaching_attendance_summary(uuid) to authenticated;
notify pgrst,'reload schema';
