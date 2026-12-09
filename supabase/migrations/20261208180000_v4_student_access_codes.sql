-- V4 U02 (supported part): office-issued one-time recovery code → Student sets a new password without email access.
-- Supabase Auth cannot create a sign-in identity without an email or phone ("Cannot create a user without either an
-- email or phone"), so activation for a Student who has NO login yet stays on the existing email invitation; we do not
-- invent emails or mark unverified contacts as verified. Recovery applies to Students whose login is already verified.
-- Codes: 12 characters from a 31-symbol alphabet (~59 bits), stored only as SHA-256, valid 2 hours, 5 attempts,
-- one active per Student, single use. The password change itself is done server-side through the Auth admin API,
-- which also ends every existing session of that user.

create table public.student_access_codes(
 id uuid primary key default gen_random_uuid(),
 student_id uuid not null references public.profiles(id) on delete restrict,
 code_hash text not null unique check(code_hash ~ '^[0-9a-f]{64}$'),
 purpose text not null default 'recovery' check(purpose in ('recovery')),
 status text not null default 'active' check(status in ('active','redeeming','used','revoked','expired','locked')),
 attempts integer not null default 0 check(attempts between 0 and 5),
 expires_at timestamptz not null,
 identity_note text not null check(char_length(btrim(identity_note)) between 3 and 200),
 created_by uuid not null references public.profiles(id) on delete restrict,
 created_at timestamptz not null default now(),
 redeeming_at timestamptz,
 used_at timestamptz,
 closed_reason text not null default '' check(char_length(closed_reason)<=200)
);
create unique index student_access_codes_one_active on public.student_access_codes(student_id) where status in ('active','redeeming');
create index student_access_codes_student on public.student_access_codes(student_id,created_at desc);
create index student_access_codes_creator on public.student_access_codes(created_by);
alter table public.student_access_codes enable row level security;
revoke all on public.student_access_codes from public,anon,authenticated;

create function public.coaching_access_code_hash(p_code text) returns text language sql immutable set search_path='' as $fn$
 select pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(upper(regexp_replace(coalesce(p_code,''),'[^A-Za-z0-9]','','g')),'UTF8')),'hex');
$fn$;
revoke all on function public.coaching_access_code_hash(text) from public,anon,authenticated;

-- Teacher: state for one Student (never the code itself).
create function public.coaching_access_code_state(p_student_id uuid) returns jsonb language plpgsql stable security definer set search_path='' as $fn$
declare c record;
begin
 if (select auth.uid()) is null or not public.current_user_is_teacher() or not public.coaching_current_user_is_active() then raise exception 'FORBIDDEN';end if;
 select * into c from public.student_access_codes where student_id=p_student_id order by created_at desc limit 1;
 return pg_catalog.jsonb_build_object('login',public.coaching_student_login_state(p_student_id),
  'latest',case when c.id is null then null else pg_catalog.jsonb_build_object('status',case when c.status='active' and c.expires_at<pg_catalog.now() then 'expired' else c.status end,
   'expiresAt',c.expires_at,'attempts',c.attempts,'createdAt',c.created_at,'usedAt',c.used_at,'createdBy',(select full_name from public.profiles where id=c.created_by)) end);
end;$fn$;
revoke all on function public.coaching_access_code_state(uuid) from public,anon,authenticated;
grant execute on function public.coaching_access_code_state(uuid) to authenticated;

-- Teacher: issue (replaces any active code) or revoke. The plain code is returned once and never stored or logged.
create function public.coaching_access_code_write(p_action text,p_student_id uuid,p_identity_note text,p_operation_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $fn$
declare a uuid:=(select auth.uid());prior record;payload jsonb;result jsonb;v_note text:=pg_catalog.btrim(coalesce(p_identity_note,''));
 alphabet constant text:='23456789ABCDEFGHJKMNPQRSTUVWXYZ';v_code text:='';v_bytes bytea;i integer;v_exp timestamptz;v_login jsonb;
begin
 if a is null or not public.current_user_is_teacher() or not public.coaching_current_user_is_active() then raise exception 'FORBIDDEN';end if;
 if p_operation_id is null or p_student_id is null or p_action not in ('issue','revoke') or char_length(v_note)>200 or v_note ~ '[[:cntrl:]]' then raise exception 'INVALID_INPUT';end if;
 payload:=pg_catalog.jsonb_build_object('action',p_action,'studentId',p_student_id,'note',v_note);
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(a::text),pg_catalog.hashtext(p_operation_id::text));
 select m.operation_type,m.payload,m.result into prior from public.coaching_mutation_receipts m where m.actor_id=a and m.operation_id=p_operation_id for update;
 -- A replay never re-reveals a code: the receipt holds only the expiry.
 if found then if prior.operation_type<>'access.code' or prior.payload<>payload then raise exception 'IDEMPOTENCY_CONFLICT';end if;return prior.result;end if;
 if not exists(select 1 from public.profiles where id=p_student_id and role='student') then raise exception 'STUDENT_NOT_FOUND';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('access.code'),pg_catalog.hashtext(p_student_id::text));
 update public.student_access_codes set status='revoked',closed_reason=case when p_action='issue' then 'replaced' else 'revoked by staff' end
  where student_id=p_student_id and status in ('active','redeeming');
 if p_action='issue' then
  if char_length(v_note)<3 then raise exception 'IDENTITY_NOTE_REQUIRED';end if;
  if not exists(select 1 from public.profiles where id=p_student_id and role='student' and account_status='active') then raise exception 'STUDENT_NOT_ACTIVE';end if;
  v_login:=public.coaching_student_login_state(p_student_id);
  if v_login->>'state'<>'linked' then raise exception 'LOGIN_NOT_LINKED';end if;
  v_bytes:=pg_catalog.uuid_send(pg_catalog.gen_random_uuid())||pg_catalog.uuid_send(pg_catalog.gen_random_uuid());
  -- Rejection sampling (uniform over 31 symbols, no modulo bias), skipping the fixed UUID version/variant bytes 6, 8, 22, 24.
  i:=0;while char_length(v_code)<12 loop if i>=32 then v_bytes:=pg_catalog.uuid_send(pg_catalog.gen_random_uuid())||pg_catalog.uuid_send(pg_catalog.gen_random_uuid());i:=0;end if;
   if i not in (6,8,22,24) and get_byte(v_bytes,i)<248 then v_code:=v_code||substr(alphabet,(get_byte(v_bytes,i)%31)+1,1);end if;i:=i+1;end loop;
  v_exp:=pg_catalog.now()+interval '2 hours';
  insert into public.student_access_codes(student_id,code_hash,expires_at,identity_note,created_by) values(p_student_id,public.coaching_access_code_hash(v_code),v_exp,v_note,a);
  result:=pg_catalog.jsonb_build_object('expiresAt',v_exp);
  insert into public.audit_logs(actor_id,action,entity_id,details) values(a,'access.code.issue',p_student_id,payload);
  insert into public.coaching_mutation_receipts(actor_id,operation_id,operation_type,payload,result) values(a,p_operation_id,'access.code',payload,result);
  return result||pg_catalog.jsonb_build_object('code',substr(v_code,1,4)||'-'||substr(v_code,5,4)||'-'||substr(v_code,9,4));
 end if;
 result:=pg_catalog.jsonb_build_object('revoked',true);
 insert into public.audit_logs(actor_id,action,entity_id,details) values(a,'access.code.revoke',p_student_id,payload);
 insert into public.coaching_mutation_receipts(actor_id,operation_id,operation_type,payload,result) values(a,p_operation_id,'access.code',payload,result);
 return result;
end;$fn$;
revoke all on function public.coaching_access_code_write(text,uuid,text,uuid) from public,anon,authenticated;
grant execute on function public.coaching_access_code_write(text,uuid,text,uuid) to authenticated;

-- Server only (service role): check Student ID + code. Success moves the code to 'redeeming' and returns the Student id;
-- the server then changes the password and calls finish. Any failure returns the same generic result.
create function public.coaching_access_code_redeem(p_student_number text,p_code text) returns jsonb language plpgsql security definer set search_path='' as $fn$
declare s uuid;c record;v_ok boolean;
begin
 if (select auth.jwt()->>'role') is distinct from 'service_role' then raise exception 'FORBIDDEN';end if;
 if p_student_number is null or p_student_number !~ '^[1-9][0-9]{9}$' or p_code is null or char_length(p_code)>40 then return pg_catalog.jsonb_build_object('ok',false);end if;
 select a.student_id into s from public.student_admission_details a join public.profiles p on p.id=a.student_id and p.role='student' and p.account_status='active' where a.admission_roll=p_student_number;
 if s is null then return pg_catalog.jsonb_build_object('ok',false);end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('access.code'),pg_catalog.hashtext(s::text));
 -- A redemption that never finished (server crash) becomes usable again after 5 minutes.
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
 update public.student_access_codes set status='redeeming',redeeming_at=pg_catalog.now() where id=c.id;
 return pg_catalog.jsonb_build_object('ok',true,'studentId',s,'codeId',c.id);
end;$fn$;
revoke all on function public.coaching_access_code_redeem(text,text) from public,anon,authenticated;
grant execute on function public.coaching_access_code_redeem(text,text) to service_role;

create function public.coaching_access_code_finish(p_code_id uuid,p_success boolean) returns boolean language plpgsql security definer set search_path='' as $fn$
declare c record;
begin
 if (select auth.jwt()->>'role') is distinct from 'service_role' then raise exception 'FORBIDDEN';end if;
 select * into c from public.student_access_codes where id=p_code_id and status='redeeming' for update;
 if c.id is null then return false;end if;
 if p_success then
  update public.student_access_codes set status='used',used_at=pg_catalog.now() where id=c.id;
  insert into public.audit_logs(actor_id,action,entity_id,details) values(c.student_id,'access.code.used',c.student_id,pg_catalog.jsonb_build_object('codeId',c.id,'sessionsEnded',true));
 else
  update public.student_access_codes set status='active',redeeming_at=null where id=c.id;
 end if;
 return true;
end;$fn$;
revoke all on function public.coaching_access_code_finish(uuid,boolean) from public,anon,authenticated;
grant execute on function public.coaching_access_code_finish(uuid,boolean) to service_role;
