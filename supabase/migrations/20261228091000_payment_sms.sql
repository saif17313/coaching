-- Payment SMS (owner, 2026-12-24): when a fee payment is recorded (office collection, a verified payment report or an
-- online payment), the guardian's main number gets one short Bangla SMS, e.g.
--   "Basic Math: ID 28001, ডিসেম্বর ফি ৳1000 জমা হয়েছে। ধন্যবাদ"
-- One SMS per payment (a receipt that pays several months is one SMS). Notices never go by SMS.
-- How: a trigger on payments puts the payment in payment_sms ('pending'); the server sends pending ones through
-- BulkSMSBD right after the payment and again in the daily job. With no SMS key on the server nothing is sent and
-- nothing fails; payments that waited more than 2 days are never sent later (marked 'skipped', TOO_OLD).
-- Settings → SMS: an on/off switch (admin) and a short log. The trigger never stops a payment: any error inside it is
-- swallowed. Demo data never gets an SMS.
-- Only adds: two new tables, one trigger and new functions. Nothing existing is changed or removed.

-- ---------- tables ----------
create table if not exists public.payment_sms_settings(
 id boolean primary key default true check(id),
 enabled boolean not null default true,
 updated_by uuid references public.profiles(id) on delete restrict,
 updated_at timestamptz not null default now()
);
create index if not exists payment_sms_settings_updater on public.payment_sms_settings(updated_by);
alter table public.payment_sms_settings enable row level security;
revoke all on public.payment_sms_settings from public,anon,authenticated;
insert into public.payment_sms_settings(id) values(true) on conflict(id) do nothing;

-- A log, so no foreign keys: it must never block removing demo data or anything else.
create table if not exists public.payment_sms(
 id uuid primary key default gen_random_uuid(),
 event_key uuid not null unique,                 -- the payment group (receipt), or the payment itself when it has none
 student_id uuid not null,
 student_number text not null default '' check(char_length(student_number)<=30),
 to_number text not null check(to_number ~ '^8801[3-9][0-9]{8}$'),
 periods text[] not null default '{}' check(pg_catalog.cardinality(periods)<=36),
 amount_minor bigint not null check(amount_minor between 1 and 100000000000),
 body text not null default '' check(char_length(body)<=400),
 status text not null default 'pending' check(status in ('pending','sending','sent','failed','skipped')),
 provider text not null default '' check(char_length(provider)<=40),
 provider_ref text not null default '' check(char_length(provider_ref)<=200),
 error text not null default '' check(char_length(error)<=120),
 attempts smallint not null default 0,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create index if not exists payment_sms_waiting on public.payment_sms(status,created_at);
create index if not exists payment_sms_recent on public.payment_sms(created_at desc);
create index if not exists payment_sms_student on public.payment_sms(student_id);
alter table public.payment_sms enable row level security;
revoke all on public.payment_sms from public,anon,authenticated;

-- ---------- trigger: every new payment ----------
create or replace function public.coaching__payment_sms_enqueue() returns trigger language plpgsql security definer set search_path='' as $fn$
declare v_to text;v_number text;v_period text;
begin
 begin
  if coalesce(pg_catalog.current_setting('coaching.demo_seed',true),'')='on' then return null;end if;
  if not coalesce((select s.enabled from public.payment_sms_settings s where s.id),false) then return null;end if;
  if exists(select 1 from public.demo_seed_rows d where d.table_name='profiles' and d.pk->>'id'=new.student_id::text) then return null;end if;
  select public.coaching__bd_mobile(g.mobile) into v_to from public.student_guardians g where g.student_id=new.student_id;
  if coalesce(v_to,'')='' then return null;end if;
  select ad.admission_roll into v_number from public.student_admission_details ad where ad.student_id=new.student_id;
  select pg_catalog.btrim(d.bill_period) into v_period from public.monthly_dues d where d.id=new.due_id;
  insert into public.payment_sms(event_key,student_id,student_number,to_number,periods,amount_minor)
   values(coalesce(new.payment_group_id,new.id),new.student_id,left(coalesce(v_number,''),30),v_to,
    case when v_period ~ '^[0-9]{4}-[0-9]{2}$' then array[v_period] else '{}'::text[] end,new.amount_minor)
   on conflict(event_key) do update set amount_minor=public.payment_sms.amount_minor+excluded.amount_minor,
    periods=(select coalesce(pg_catalog.array_agg(distinct p order by p),'{}'::text[]) from pg_catalog.unnest(public.payment_sms.periods||excluded.periods) p),
    updated_at=pg_catalog.now()
   where public.payment_sms.status='pending';
 exception when others then null;   -- an SMS problem never stops a payment
 end;
 return null;
end;$fn$;
revoke all on function public.coaching__payment_sms_enqueue() from public,anon,authenticated;
create or replace trigger payment_sms_enqueue after insert on public.payments for each row execute function public.coaching__payment_sms_enqueue();

-- ---------- server (service role only): take pending SMS, then record what happened ----------
create or replace function public.coaching_payment_sms_claim(p_limit integer) returns jsonb
language plpgsql security definer set search_path='' as $fn$
declare v jsonb;
begin
 if coalesce((select auth.jwt()->>'role'),'')<>'service_role' then raise exception 'FORBIDDEN';end if;
 update public.payment_sms set status='skipped',error='TOO_OLD',updated_at=pg_catalog.now() where status='pending' and created_at<pg_catalog.now()-interval '2 days';
 update public.payment_sms set status='pending',updated_at=pg_catalog.now() where status='sending' and updated_at<pg_catalog.now()-interval '10 minutes' and attempts<3;
 with picked as (select p.id from public.payment_sms p where p.status='pending' and p.attempts<3 order by p.created_at,p.id
   limit least(greatest(coalesce(p_limit,20),1),50) for update skip locked),
  upd as (update public.payment_sms p set status='sending',attempts=p.attempts+1,updated_at=pg_catalog.now() from picked where p.id=picked.id
   returning p.id,p.to_number,p.student_number,p.periods,p.amount_minor,p.created_at)
 select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id',u.id,'to',u.to_number,'studentNumber',u.student_number,'periods',pg_catalog.to_jsonb(u.periods),
   'amountMinor',u.amount_minor::text) order by u.created_at),'[]'::jsonb) into v from upd u;
 return pg_catalog.jsonb_build_object('items',v);
end;$fn$;
revoke all on function public.coaching_payment_sms_claim(integer) from public,anon,authenticated;
grant execute on function public.coaching_payment_sms_claim(integer) to service_role;

-- p_results: [{id,status:'sent'|'failed'|'skipped',provider,ref,error,body}]
create or replace function public.coaching_payment_sms_record(p_results jsonb) returns integer
language plpgsql security definer set search_path='' as $fn$
declare r jsonb;v_done int:=0;
begin
 if coalesce((select auth.jwt()->>'role'),'')<>'service_role' then raise exception 'FORBIDDEN';end if;
 if p_results is null or pg_catalog.jsonb_typeof(p_results)<>'array' or pg_catalog.jsonb_array_length(p_results)>50 then raise exception 'INVALID_INPUT';end if;
 for r in select * from pg_catalog.jsonb_array_elements(p_results) loop
  if coalesce(r->>'status','') not in ('sent','failed','skipped') or coalesce(r->>'id','') !~ '^[0-9a-f-]{36}$' then raise exception 'INVALID_INPUT';end if;
  update public.payment_sms set status=r->>'status',provider=left(coalesce(r->>'provider',''),40),provider_ref=left(coalesce(r->>'ref',''),200),
   error=left(coalesce(r->>'error',''),120),body=left(coalesce(r->>'body',body),400),updated_at=pg_catalog.now()
   where id=(r->>'id')::uuid and status='sending';
  if found then v_done:=v_done+1;end if;
 end loop;
 return v_done;
end;$fn$;
revoke all on function public.coaching_payment_sms_record(jsonb) from public,anon,authenticated;
grant execute on function public.coaching_payment_sms_record(jsonb) to service_role;

-- ---------- admin: the switch and the log ----------
create or replace function public.coaching_payment_sms_log(p_limit integer default 30) returns jsonb language plpgsql stable security definer set search_path='' as $fn$
begin
 perform public.coaching__require_admin();
 return pg_catalog.jsonb_build_object(
  'enabled',coalesce((select s.enabled from public.payment_sms_settings s where s.id),true),
  'sentThisMonth',(select count(*) from public.payment_sms where status='sent' and created_at>=pg_catalog.date_trunc('month',pg_catalog.now())),
  'waiting',(select count(*) from public.payment_sms where status in ('pending','sending')),
  'items',coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id',o.id,'student',coalesce(pr.full_name,''),'studentNumber',o.student_number,
    'to',pg_catalog.right(o.to_number,4),'periods',pg_catalog.to_jsonb(o.periods),'amountMinor',o.amount_minor::text,'body',o.body,'status',o.status,'error',o.error,'at',o.created_at)
    order by o.created_at desc)
   from (select * from public.payment_sms order by created_at desc limit least(greatest(coalesce(p_limit,30),1),100)) o left join public.profiles pr on pr.id=o.student_id),'[]'::jsonb));
end;$fn$;
revoke all on function public.coaching_payment_sms_log(integer) from public,anon,authenticated;
grant execute on function public.coaching_payment_sms_log(integer) to authenticated;

create or replace function public.coaching_payment_sms_switch(p_enabled boolean) returns jsonb language plpgsql security definer set search_path='' as $fn$
declare a uuid:=public.coaching__require_admin();
begin
 if p_enabled is null then raise exception 'INVALID_INPUT';end if;
 insert into public.payment_sms_settings(id,enabled,updated_by,updated_at) values(true,p_enabled,a,pg_catalog.now())
  on conflict(id) do update set enabled=excluded.enabled,updated_by=excluded.updated_by,updated_at=excluded.updated_at;
 insert into public.audit_logs(actor_id,action,entity_id,details) values(a,'sms.payment_switch',a,pg_catalog.jsonb_build_object('enabled',p_enabled));
 return pg_catalog.jsonb_build_object('enabled',p_enabled);
end;$fn$;
revoke all on function public.coaching_payment_sms_switch(boolean) from public,anon,authenticated;
grant execute on function public.coaching_payment_sms_switch(boolean) to authenticated;

notify pgrst,'reload schema';
