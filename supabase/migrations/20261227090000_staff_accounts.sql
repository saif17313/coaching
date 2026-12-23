-- Owner (2026-12-23): two kinds of teacher account.
--   Admin: every existing teacher account. Sees and does everything, as today.
--   Staff: made by an admin (name, email, password). Admits Students, takes payments, runs batches and exams,
--          but cannot open Payment history, Payment verification, Monthly fee setup, Cashflow & reports,
--          Expenses, the Website, centre Settings or the Audit log. The app server enforces those limits.
-- A staff account is a teacher profile (so every existing teacher workflow keeps working) that has a row in
-- coaching_staff_accounts. Nothing existing is changed or removed: this file only adds a table, functions and triggers.
begin;

create table public.coaching_staff_accounts(
 id uuid primary key default gen_random_uuid(),
 email text not null,
 full_name text not null,
 user_id uuid unique references public.profiles(id) on delete restrict,
 created_by uuid not null references public.profiles(id) on delete restrict,
 created_at timestamptz not null default now(),
 linked_at timestamptz,
 cancelled_at timestamptz,
 constraint staff_email_format check(email=pg_catalog.lower(pg_catalog.btrim(email)) and email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' and char_length(email)<=254),
 constraint staff_name_length check(char_length(pg_catalog.btrim(full_name)) between 2 and 160),
 constraint staff_link_consistent check((user_id is null)=(linked_at is null)),
 constraint staff_linked_not_cancelled check(user_id is null or cancelled_at is null)
);
-- One open (not cancelled) staff record per email.
create unique index coaching_staff_accounts_open_email on public.coaching_staff_accounts(email) where cancelled_at is null;
alter table public.coaching_staff_accounts enable row level security;
revoke all on public.coaching_staff_accounts from public,anon,authenticated;

-- 'admin' | 'staff' for an active teacher, null for anyone else. The app server reads this on admin-only requests.
create function public.coaching_current_teacher_access() returns text
language sql stable security definer set search_path='' as $fn$
 select case when exists(select 1 from public.coaching_staff_accounts s where s.user_id=p.id) then 'staff' else 'admin' end
 from public.profiles p
 where p.id=(select auth.uid()) and p.role='teacher'::public.app_role and p.account_status='active'::public.account_status
$fn$;
revoke all on function public.coaching_current_teacher_access() from public,anon;
grant execute on function public.coaching_current_teacher_access() to authenticated;

create function public.coaching__require_admin() returns uuid
language plpgsql stable security definer set search_path='' as $fn$
begin
 if public.coaching_current_teacher_access() is distinct from 'admin' then raise exception 'FORBIDDEN';end if;
 return (select auth.uid());
end;$fn$;
revoke all on function public.coaching__require_admin() from public,anon,authenticated;

-- A new login whose email an admin has just prepared as staff becomes a staff teacher before the profile row is
-- written, so the Student-only triggers (Student ID, ID card token) never run for it and no Student ID is used up.
create function public.coaching_staff_profile_before_insert() returns trigger
language plpgsql security definer set search_path='' as $fn$
declare v_email text;v_name text;
begin
 select pg_catalog.lower(u.email) into v_email from auth.users u where u.id=new.id;
 if v_email is null then return new;end if;
 select s.full_name into v_name from public.coaching_staff_accounts s
  where s.email=v_email and s.user_id is null and s.cancelled_at is null and s.created_at>pg_catalog.now()-interval '30 minutes';
 if found then
  new.role:='teacher'::public.app_role;
  new.account_status:='active'::public.account_status;
  new.full_name:=v_name;
 end if;
 return new;
end;$fn$;
revoke all on function public.coaching_staff_profile_before_insert() from public,anon,authenticated;
create trigger coaching_staff_profile_before_insert before insert on public.profiles
 for each row execute function public.coaching_staff_profile_before_insert();

create function public.coaching_staff_profile_link() returns trigger
language plpgsql security definer set search_path='' as $fn$
declare v_email text;
begin
 if new.role<>'teacher'::public.app_role then return new;end if;
 select pg_catalog.lower(u.email) into v_email from auth.users u where u.id=new.id;
 if v_email is null then return new;end if;
 update public.coaching_staff_accounts set user_id=new.id,linked_at=pg_catalog.now()
  where email=v_email and user_id is null and cancelled_at is null and created_at>pg_catalog.now()-interval '30 minutes';
 return new;
end;$fn$;
revoke all on function public.coaching_staff_profile_link() from public,anon,authenticated;
create trigger coaching_staff_profile_link after insert on public.profiles
 for each row execute function public.coaching_staff_profile_link();

-- Admin step 1 (the server then creates the login with the Auth admin API).
create function public.coaching_staff_prepare(p_email text,p_full_name text) returns jsonb
language plpgsql security definer set search_path='' as $fn$
declare v_admin uuid:=public.coaching__require_admin();v_email text:=pg_catalog.lower(pg_catalog.btrim(coalesce(p_email,'')));
 v_name text:=pg_catalog.btrim(coalesce(p_full_name,''));v_id uuid;
begin
 if v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' or char_length(v_email)>254
  or char_length(v_name) not between 2 and 160 or v_name ~ '[[:cntrl:]]' then raise exception 'INVALID_INPUT';end if;
 if exists(select 1 from auth.users where pg_catalog.lower(email)=v_email) then raise exception 'EMAIL_ALREADY_REGISTERED';end if;
 -- An email kept for a Student's future login (offline admission) is not free either.
 if exists(select 1 from public.student_login_links where pg_catalog.lower(email)=v_email and status in ('pending','linked')) then raise exception 'EMAIL_ALREADY_REGISTERED';end if;
 -- An earlier attempt for this email that never became a login is closed first.
 update public.coaching_staff_accounts set cancelled_at=pg_catalog.now() where email=v_email and user_id is null and cancelled_at is null;
 insert into public.coaching_staff_accounts(email,full_name,created_by) values(v_email,v_name,v_admin) returning id into v_id;
 insert into public.audit_logs(actor_id,action,entity_id,details) values(v_admin,'staff.prepared',v_id,pg_catalog.jsonb_build_object('email',v_email));
 return pg_catalog.jsonb_build_object('id',v_id);
end;$fn$;
revoke all on function public.coaching_staff_prepare(text,text) from public,anon;
grant execute on function public.coaching_staff_prepare(text,text) to authenticated;

-- Admin: close a prepared record whose login could not be created.
create function public.coaching_staff_cancel(p_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $fn$
declare v_admin uuid:=public.coaching__require_admin();
begin
 update public.coaching_staff_accounts set cancelled_at=pg_catalog.now() where id=p_id and user_id is null and cancelled_at is null;
 if not found then raise exception 'NOT_FOUND';end if;
 insert into public.audit_logs(actor_id,action,entity_id,details) values(v_admin,'staff.cancelled',p_id,'{}'::jsonb);
 return pg_catalog.jsonb_build_object('id',p_id,'cancelled',true);
end;$fn$;
revoke all on function public.coaching_staff_cancel(uuid) from public,anon;
grant execute on function public.coaching_staff_cancel(uuid) to authenticated;

-- Admin: the staff accounts that have a login.
create function public.coaching_staff_list() returns jsonb
language plpgsql stable security definer set search_path='' as $fn$
begin
 perform public.coaching__require_admin();
 return coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('userId',p.id,'fullName',p.full_name,'email',s.email,
   'accountStatus',p.account_status,'createdAt',s.created_at) order by s.created_at desc)
  from public.coaching_staff_accounts s join public.profiles p on p.id=s.user_id),'[]'::jsonb);
end;$fn$;
revoke all on function public.coaching_staff_list() from public,anon;
grant execute on function public.coaching_staff_list() to authenticated;

-- Admin: turn a staff login off or back on. Admin accounts can never be changed here.
create function public.coaching_staff_set_active(p_user_id uuid,p_active boolean) returns jsonb
language plpgsql security definer set search_path='' as $fn$
declare v_admin uuid:=public.coaching__require_admin();
begin
 if p_active is null then raise exception 'INVALID_INPUT';end if;
 if not exists(select 1 from public.coaching_staff_accounts where user_id=p_user_id) then raise exception 'NOT_FOUND';end if;
 update public.profiles set account_status=case when p_active then 'active' else 'disabled' end::public.account_status,updated_at=pg_catalog.now()
  where id=p_user_id and role='teacher'::public.app_role;
 insert into public.audit_logs(actor_id,action,entity_id,details) values(v_admin,case when p_active then 'staff.enabled' else 'staff.disabled' end,p_user_id,'{}'::jsonb);
 return pg_catalog.jsonb_build_object('userId',p_user_id,'accountStatus',case when p_active then 'active' else 'disabled' end);
end;$fn$;
revoke all on function public.coaching_staff_set_active(uuid,boolean) from public,anon;
grant execute on function public.coaching_staff_set_active(uuid,boolean) to authenticated;

commit;
