-- Teacher-authorized, audited password reset. No password or token is stored here.
create table public.student_password_resets (
 operation_id uuid primary key, student_id uuid not null references public.profiles(id),
 actor_id uuid not null references public.profiles(id), created_at timestamptz not null default now(),
 completed_at timestamptz
);
alter table public.student_password_resets enable row level security;
revoke all on public.student_password_resets from public,anon,authenticated;

create function public.coaching_student_password_reset(p_student_id uuid,p_operation_id uuid,p_complete boolean default false)
returns jsonb language plpgsql security definer set search_path='' as $$
declare a uuid:=(select auth.uid()); r public.student_password_resets%rowtype; n text;
begin
 if a is null or not public.current_user_is_teacher() or not public.coaching_current_user_is_active() then raise exception 'FORBIDDEN'; end if;
 if p_operation_id is null then raise exception 'INVALID_OPERATION';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(p_student_id::text));
 select d.admission_roll into n from public.profiles p join public.student_admission_details d on d.student_id=p.id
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
 return jsonb_build_object('studentId',p_student_id,'studentNumber',n,'completed',r.completed_at is not null);
end;$$;
revoke all on function public.coaching_student_password_reset(uuid,uuid,boolean) from public,anon;
grant execute on function public.coaching_student_password_reset(uuid,uuid,boolean) to authenticated;

-- Disable the retired practice feature even for direct RPC clients.
revoke execute on function public.coaching_demo_read() from authenticated;
revoke execute on function public.coaching_demo_command(text,jsonb,bigint,uuid) from authenticated;
