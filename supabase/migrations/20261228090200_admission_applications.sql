-- Website admission applications (owner 2026-12-23): a guardian fills a form on the website with no login and
-- picks a batch; it waits in the office's "Website applications" list. The office admits the Student with the usual
-- admission form (Student ID, batch, fees and payment as always) and the application is marked admitted, or the
-- office rejects it. No payment is taken online. Nothing here creates a Student, a bill or an enrollment.
-- The submit function is called only by the server (service role) after rate limiting and bot checks.
-- Purely additive; safe to run twice. Undo (by hand): remove the two tables and four functions below.
begin;

create table if not exists public.admission_intake(
 id boolean primary key default true check(id),
 open boolean not null default true,
 updated_by uuid references public.profiles(id) on delete set null,
 updated_at timestamptz not null default now()
);
insert into public.admission_intake(id,open) values(true,true) on conflict(id) do nothing;
alter table public.admission_intake enable row level security;
revoke all on public.admission_intake from public,anon,authenticated;

create table if not exists public.admission_applications(
 id uuid primary key default gen_random_uuid(),
 student_name text not null check(char_length(btrim(student_name)) between 2 and 120),
 gender text not null check(gender in ('male','female','other')),
 class_name text not null check(char_length(btrim(class_name)) between 1 and 40),
 school_name text not null default '' check(char_length(school_name)<=160),
 student_phone text not null default '' check(student_phone='' or student_phone ~ '^01[3-9][0-9]{8}$'),
 guardian_name text not null check(char_length(btrim(guardian_name)) between 2 and 120),
 relationship text not null check(relationship in ('Father','Mother','Brother','Sister','Other')),
 guardian_mobile text not null check(guardian_mobile ~ '^01[3-9][0-9]{8}$'),
 batch_id uuid not null references public.batches(id) on delete restrict,
 note text not null default '' check(char_length(note)<=500),
 status text not null default 'pending' check(status in ('pending','admitted','rejected')),
 student_id uuid references public.profiles(id) on delete set null,
 decision_reason text not null default '' check(char_length(decision_reason)<=300),
 source_hash text not null check(source_hash ~ '^[0-9a-f]{64}$'),
 created_at timestamptz not null default now(),
 decided_at timestamptz,
 decided_by uuid references public.profiles(id) on delete set null
);
create index if not exists admission_applications_status_idx on public.admission_applications(status,created_at desc);
create index if not exists admission_applications_source_idx on public.admission_applications(source_hash,created_at desc);
alter table public.admission_applications enable row level security;
revoke all on public.admission_applications from public,anon,authenticated;

-- Website form (server only). The batch must be shown on the website and open for admission.
create or replace function public.coaching_admission_apply(p_student_name text,p_gender text,p_class_name text,p_school_name text,p_student_phone text,
 p_guardian_name text,p_relationship text,p_guardian_mobile text,p_batch_id uuid,p_note text,p_source_hash text)
returns jsonb language plpgsql security definer set search_path='' as $fn$
declare v_id uuid;
begin
 if not (select open from public.admission_intake where id) then raise exception 'APPLICATIONS_CLOSED';end if;
 if p_student_name is null or char_length(pg_catalog.btrim(p_student_name)) not between 2 and 120
  or p_gender is null or p_gender not in ('male','female','other')
  or p_class_name is null or char_length(pg_catalog.btrim(p_class_name)) not between 1 and 40
  or char_length(coalesce(p_school_name,''))>160
  or not (coalesce(p_student_phone,'')='' or p_student_phone ~ '^01[3-9][0-9]{8}$')
  or p_guardian_name is null or char_length(pg_catalog.btrim(p_guardian_name)) not between 2 and 120
  or p_relationship is null or p_relationship not in ('Father','Mother','Brother','Sister','Other')
  or coalesce(p_guardian_mobile,'')!~'^01[3-9][0-9]{8}$'
  or p_batch_id is null or char_length(coalesce(p_note,''))>500 or coalesce(p_source_hash,'')!~'^[0-9a-f]{64}$'
  or pg_catalog.concat(p_student_name,p_class_name,p_school_name,p_guardian_name) ~ '[[:cntrl:]]' or coalesce(p_note,'') ~ '[\x01-\x08\x0b\x0c\x0e-\x1f\x7f]'
 then raise exception 'INVALID_APPLICATION';end if;
 if not exists(select 1 from public.batches b where b.id=p_batch_id and b.website_visible and b.admission_open and not b.is_archived
  and b.lifecycle_status in ('open','running')) then raise exception 'BATCH_NOT_ACCEPTING';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('admission-apply'));
 if (select count(*) from public.admission_applications where source_hash=p_source_hash and created_at>now()-interval '1 day')>=3 then raise exception 'TOO_MANY_APPLICATIONS';end if;
 if (select count(*) from public.admission_applications where guardian_mobile=p_guardian_mobile and status='pending'
  and pg_catalog.lower(pg_catalog.btrim(student_name))=pg_catalog.lower(pg_catalog.btrim(p_student_name)) and batch_id=p_batch_id)>0 then raise exception 'ALREADY_APPLIED';end if;
 if (select count(*) from public.admission_applications where status='pending')>=300 then raise exception 'APPLICATION_QUEUE_FULL';end if;
 insert into public.admission_applications(student_name,gender,class_name,school_name,student_phone,guardian_name,relationship,guardian_mobile,batch_id,note,source_hash)
  values(pg_catalog.btrim(p_student_name),p_gender,pg_catalog.btrim(p_class_name),pg_catalog.btrim(coalesce(p_school_name,'')),coalesce(p_student_phone,''),
   pg_catalog.btrim(p_guardian_name),p_relationship,p_guardian_mobile,p_batch_id,pg_catalog.btrim(coalesce(p_note,'')),p_source_hash)
  returning id into v_id;
 return pg_catalog.jsonb_build_object('id',v_id,'status','pending');
end;$fn$;
revoke all on function public.coaching_admission_apply(text,text,text,text,text,text,text,text,uuid,text,text) from public,anon,authenticated;
grant execute on function public.coaching_admission_apply(text,text,text,text,text,text,text,text,uuid,text,text) to service_role;

-- Office list (admin and staff): one status at a time, newest first, with counts.
create or replace function public.coaching_admission_application_list(p_status text,p_limit integer,p_offset integer) returns jsonb
language plpgsql stable security definer set search_path='' as $fn$
begin
 if (select auth.uid()) is null or not public.current_user_is_teacher() or not public.coaching_current_user_is_active() then raise exception 'FORBIDDEN';end if;
 if p_status not in ('pending','admitted','rejected') or p_limit not between 1 and 50 or p_offset not between 0 and 100000 then raise exception 'INVALID_FILTER';end if;
 return pg_catalog.jsonb_build_object(
  'open',(select open from public.admission_intake where id),
  'counts',(select pg_catalog.jsonb_build_object('pending',count(*) filter(where status='pending'),'admitted',count(*) filter(where status='admitted'),
   'rejected',count(*) filter(where status='rejected')) from public.admission_applications),
  'items',coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id',a.id,'studentName',a.student_name,'gender',a.gender,'className',a.class_name,
   'schoolName',a.school_name,'studentPhone',a.student_phone,'guardianName',a.guardian_name,'relationship',a.relationship,'guardianMobile',a.guardian_mobile,
   'batchId',a.batch_id,'batchName',b.name,'note',a.note,'status',a.status,'studentId',a.student_id,'reason',a.decision_reason,'createdAt',a.created_at,'decidedAt',a.decided_at)
   order by a.created_at desc)
   from (select * from public.admission_applications where status=p_status order by created_at desc limit p_limit offset p_offset) a
   left join public.batches b on b.id=a.batch_id),'[]'::jsonb));
end;$fn$;
revoke all on function public.coaching_admission_application_list(text,integer,integer) from public,anon;
grant execute on function public.coaching_admission_application_list(text,integer,integer) to authenticated;

-- Office decision: 'admitted' links the Student made with the usual admission form; 'rejected' needs a reason;
-- 'reopen' puts a decided application back in the list.
create or replace function public.coaching_admission_application_decide(p_application_id uuid,p_action text,p_student_id uuid,p_reason text,p_operation_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $fn$
declare a uuid:=(select auth.uid());r record;
begin
 if a is null or not public.current_user_is_teacher() or not public.coaching_current_user_is_active() then raise exception 'FORBIDDEN';end if;
 if p_application_id is null or p_operation_id is null or p_action not in ('admitted','rejected','reopen')
  or char_length(coalesce(p_reason,''))>300 or coalesce(p_reason,'') ~ '[[:cntrl:]]' then raise exception 'INVALID_INPUT';end if;
 if p_action='admitted' and (p_student_id is null or not exists(select 1 from public.profiles where id=p_student_id and role='student')) then raise exception 'STUDENT_NOT_FOUND';end if;
 if p_action='rejected' and char_length(pg_catalog.btrim(coalesce(p_reason,'')))<3 then raise exception 'REASON_REQUIRED';end if;
 select * into r from public.admission_applications where id=p_application_id for update;
 if not found then raise exception 'APPLICATION_NOT_FOUND';end if;
 if p_action<>'reopen' and r.status<>'pending' then raise exception 'APPLICATION_ALREADY_DECIDED';end if;
 update public.admission_applications set
  status=case p_action when 'reopen' then 'pending' else p_action end,
  student_id=case p_action when 'admitted' then p_student_id when 'reopen' then null else student_id end,
  decision_reason=case p_action when 'rejected' then pg_catalog.btrim(p_reason) else '' end,
  decided_at=case p_action when 'reopen' then null else now() end,
  decided_by=case p_action when 'reopen' then null else a end
 where id=p_application_id returning * into r;
 insert into public.audit_logs(actor_id,action,entity_id,details) values(a,'admission_application.'||p_action,p_application_id,
  pg_catalog.jsonb_build_object('status',r.status,'studentId',r.student_id,'operationId',p_operation_id));
 return pg_catalog.jsonb_build_object('id',r.id,'status',r.status,'studentId',r.student_id);
end;$fn$;
revoke all on function public.coaching_admission_application_decide(uuid,text,uuid,text,uuid) from public,anon;
grant execute on function public.coaching_admission_application_decide(uuid,text,uuid,text,uuid) to authenticated;

-- Office can stop and start taking website applications.
create or replace function public.coaching_admission_intake_set(p_open boolean) returns jsonb
language plpgsql security definer set search_path='' as $fn$
declare a uuid:=(select auth.uid());
begin
 if a is null or not public.current_user_is_teacher() or not public.coaching_current_user_is_active() then raise exception 'FORBIDDEN';end if;
 if p_open is null then raise exception 'INVALID_INPUT';end if;
 update public.admission_intake set open=p_open,updated_by=a,updated_at=now() where id;
 insert into public.audit_logs(actor_id,action,entity_id,details) values(a,'admission_application.intake',a,pg_catalog.jsonb_build_object('open',p_open));
 return pg_catalog.jsonb_build_object('open',p_open);
end;$fn$;
revoke all on function public.coaching_admission_intake_set(boolean) from public,anon;
grant execute on function public.coaching_admission_intake_set(boolean) to authenticated;

commit;
