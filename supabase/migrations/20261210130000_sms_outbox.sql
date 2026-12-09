-- SMS (owner, 2026-12-10): login details to the Student (or guardian when the Student has no mobile), the guardian
-- profile link to the guardian's primary number, and alert SMS. Every attempt is logged here; the body is stored with
-- any password masked. Sending itself happens on the server (gateway key in env); it is off until a key is set.
create table public.sms_outbox(
 id uuid primary key default gen_random_uuid(),
 kind text not null check(kind in ('login','guardian_link','alert','test')),
 student_id uuid references public.profiles(id) on delete restrict,
 alert_kind text not null default '' check(char_length(alert_kind)<=40),
 to_number text not null check(to_number ~ '^8801[3-9][0-9]{8}$'),
 body_redacted text not null check(char_length(body_redacted)<=1000),
 status text not null check(status in ('sent','failed','skipped')),
 provider text not null default '' check(char_length(provider)<=40),
 provider_ref text not null default '' check(char_length(provider_ref)<=200),
 error text not null default '' check(char_length(error)<=300),
 created_by uuid references public.profiles(id) on delete restrict,
 created_at timestamptz not null default now()
);
create index sms_outbox_recent on public.sms_outbox(created_at desc);
create index sms_outbox_student on public.sms_outbox(student_id,kind,alert_kind,created_at desc);
create index sms_outbox_creator on public.sms_outbox(created_by);
alter table public.sms_outbox enable row level security;
revoke all on public.sms_outbox from public,anon,authenticated;

-- Record one attempt (staff through their own session, or the server's scheduled job with the service role).
create or replace function public.coaching_sms_record(p_kind text,p_student_id uuid,p_alert_kind text,p_to text,p_body text,p_status text,p_provider text,p_ref text,p_error text)
returns uuid language plpgsql security definer set search_path='' as $fn$
declare a uuid:=(select auth.uid());v uuid;
begin
 if not ((select auth.jwt()->>'role')='service_role' or (a is not null and public.current_user_is_teacher() and public.coaching_current_user_is_active())) then raise exception 'FORBIDDEN';end if;
 insert into public.sms_outbox(kind,student_id,alert_kind,to_number,body_redacted,status,provider,provider_ref,error,created_by)
  values(p_kind,p_student_id,coalesce(p_alert_kind,''),p_to,left(coalesce(p_body,''),1000),p_status,left(coalesce(p_provider,''),40),left(coalesce(p_ref,''),200),left(coalesce(p_error,''),300),a) returning id into v;
 return v;
end;$fn$;
revoke all on function public.coaching_sms_record(text,uuid,text,text,text,text,text,text,text) from public,anon,authenticated;
grant execute on function public.coaching_sms_record(text,uuid,text,text,text,text,text,text,text) to authenticated,service_role;

-- Staff: recent SMS log.
create or replace function public.coaching_sms_log(p_limit integer default 50) returns jsonb language plpgsql stable security definer set search_path='' as $fn$
begin
 if (select auth.uid()) is null or not public.current_user_is_teacher() then raise exception 'FORBIDDEN';end if;
 return pg_catalog.jsonb_build_object('items',coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id',o.id,'kind',o.kind,'alertKind',o.alert_kind,'to',o.to_number,'body',o.body_redacted,
   'status',o.status,'error',o.error,'student',coalesce(p.full_name,''),'at',o.created_at) order by o.created_at desc)
  from (select * from public.sms_outbox order by created_at desc limit least(greatest(coalesce(p_limit,50),1),200)) o left join public.profiles p on p.id=o.student_id),'[]'::jsonb),
  'sentThisMonth',(select count(*) from public.sms_outbox where status='sent' and created_at>=pg_catalog.date_trunc('month',pg_catalog.now())));
end;$fn$;
revoke all on function public.coaching_sms_log(integer) from public,anon,authenticated;
grant execute on function public.coaching_sms_log(integer) to authenticated;

-- Scheduled job (service role only): alerts that still need an SMS. One SMS per Student and alert type per 7 days.
create or replace function public.coaching_alert_sms_candidates() returns jsonb language plpgsql stable security definer set search_path='' as $fn$
declare cfg jsonb:=public.coaching_setting('alerts');
begin
 if (select auth.jwt()->>'role') is distinct from 'service_role' then raise exception 'FORBIDDEN';end if;
 if not coalesce((cfg->>'smsGuardian')::boolean,true) and not coalesce((cfg->>'smsStudent')::boolean,false) then return '[]'::jsonb;end if;
 return coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('studentId',s.id,'name',s.full_name,'alert',x-'paused',
   'guardianMobile',case when coalesce((cfg->>'smsGuardian')::boolean,true) then coalesce(g.mobile,'') else '' end,
   'studentMobile',case when coalesce((cfg->>'smsStudent')::boolean,false) then coalesce(d.phone,'') else '' end))
  from public.profiles s join lateral pg_catalog.jsonb_array_elements(public.coaching_student_alert_list(s.id)) x on true
  left join public.student_guardians g on g.student_id=s.id left join public.student_details d on d.student_id=s.id
  where s.role='student' and s.account_status='active' and exists(select 1 from public.enrollments e where e.student_id=s.id and e.status='active')
   and not (x->>'paused')::boolean
   and not exists(select 1 from public.sms_outbox o where o.student_id=s.id and o.kind='alert' and o.alert_kind=x->>'kind' and o.status='sent' and o.created_at>pg_catalog.now()-interval '7 days')),'[]'::jsonb);
end;$fn$;
revoke all on function public.coaching_alert_sms_candidates() from public,anon,authenticated;
grant execute on function public.coaching_alert_sms_candidates() to service_role;

-- Guardian links sent at admission last for the academic year (up to 1 year; staff can revoke any time).
create or replace function public.coaching_guardian_share_write(p_action text,p_student_id uuid,p_link_id uuid,p_fields text[],p_hours integer,p_note text,p_operation_id uuid)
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
  if p_hours not in (24,72,168,720,2160,8760) or p_fields is null or pg_catalog.cardinality(p_fields)=0 or not (p_fields <@ array['attendance','results','routine','fees']::text[]) then raise exception 'INVALID_INPUT';end if;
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
