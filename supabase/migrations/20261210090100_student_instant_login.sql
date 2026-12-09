-- Owner decision (2026-12-10): when admission is complete the office opens the Student's portal login at once.
-- Login ID = Student ID; first password = last word of the Student's name + Student ID (e.g. Saif1000001003).
-- The same rule applies to a staff password reset. That password is only a first-login key: the Student must choose a
-- private password before using the portal (it travels by SMS and is easy to guess from the ID card).
-- Nothing is stored in plain text: Auth keeps a per-operation server secret; the typed name+ID only unlocks it.

-- 1) The trusted login route also needs the Student's name to check the typed first-login password.
create or replace function public.coaching_student_temporary_login(p_student_number text)
returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('studentId',p.id,'operationId',u.raw_app_meta_data->>'student_reset_operation','fullName',p.full_name)
 from public.profiles p join public.student_admission_details d on d.student_id=p.id join auth.users u on u.id=p.id
 where (select auth.jwt()->>'role')='service_role' and p.role='student' and p.account_status='active'
 and d.admission_roll=p_student_number and u.raw_app_meta_data->>'must_change_password'='true'
 and u.raw_app_meta_data->>'student_reset_operation' is not null;
$$;
revoke all on function public.coaching_student_temporary_login(text) from public,anon,authenticated;
grant execute on function public.coaching_student_temporary_login(text) to service_role;

-- 2) Reset now also returns the name, so staff can tell the Student their first-login password.
create or replace function public.coaching_student_password_reset(p_student_id uuid,p_operation_id uuid,p_complete boolean default false)
returns jsonb language plpgsql security definer set search_path='' as $$
declare a uuid:=(select auth.uid()); r public.student_password_resets%rowtype; n text; v_name text;
begin
 if a is null or not public.current_user_is_teacher() or not public.coaching_current_user_is_active() then raise exception 'FORBIDDEN'; end if;
 if p_operation_id is null then raise exception 'INVALID_OPERATION';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(p_student_id::text));
 select d.admission_roll,p.full_name into n,v_name from public.profiles p join public.student_admission_details d on d.student_id=p.id
 join auth.users u on u.id=p.id where p.id=p_student_id and p.role='student' and p.account_status='active' and u.email_confirmed_at is not null;
 if n is null or n !~ '^[1-9][0-9]{9}$' then raise exception 'STUDENT_LOGIN_REQUIRED';end if;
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

-- 3) Open a Student-ID login for a Student who has none yet (no email needed). Idempotent per operation.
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
 if n !~ '^[1-9][0-9]{9}$' then raise exception 'STUDENT_ID_REQUIRED';end if;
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
