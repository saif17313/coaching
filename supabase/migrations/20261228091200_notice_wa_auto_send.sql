-- WhatsApp notices sent automatically through a WhatsApp API (owner, 2026-12-26: waland.dev, a one-month trial).
-- The send list stays the one made for the office's own phone (notice_wa_queue): the same numbers, the same order,
-- batch by batch. With the API set up on the server, the page asks the server to send the next number; the server
-- takes one waiting row here, sends it, and records the answer. A sent row becomes "opened" (done) and a refused one
-- "skipped", so the office can still open it by hand (wa.me) later. Each try is kept with its reason.
-- Against a ban: at most one message every 4 seconds for the whole centre, checked here, whatever page asks.
-- Only adds: one new table and two new functions. Nothing existing is changed or removed.
-- Undo (by hand, only if ever needed): remove the two functions first, then the table notice_wa_sends.

create table if not exists public.notice_wa_sends(
 id uuid primary key default gen_random_uuid(),
 notice_id uuid not null references public.batch_notices(id) on delete cascade,
 item_id uuid not null references public.notice_wa_queue(id) on delete cascade,
 to_number text not null check(to_number ~ '^8801[3-9][0-9]{8}$'),
 status text not null default 'sending' check(status in ('sending','sent','failed')),
 provider text not null default '' check(char_length(provider)<=40),
 provider_ref text not null default '' check(char_length(provider_ref)<=200),
 error text not null default '' check(char_length(error)<=120),
 created_by uuid not null references public.profiles(id) on delete restrict,
 created_at timestamptz not null default now(),
 finished_at timestamptz
);
create index if not exists notice_wa_sends_item on public.notice_wa_sends(item_id);
create index if not exists notice_wa_sends_notice on public.notice_wa_sends(notice_id);
create index if not exists notice_wa_sends_created on public.notice_wa_sends(created_at desc);
create index if not exists notice_wa_sends_creator on public.notice_wa_sends(created_by);
alter table public.notice_wa_sends enable row level security;
revoke all on public.notice_wa_sends from public,anon,authenticated;

-- ---------- take the next number to send ----------
-- Returns {item:null} when nothing is waiting. Raises WA_TOO_FAST when the centre's last try was under 4 seconds ago.
-- A row whose try started under 2 minutes ago and has no answer yet is left alone, so two pages never send it twice.
create or replace function public.coaching_notice_wa_auto_next(p_notice_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $fn$
declare a uuid:=(select auth.uid());n public.batch_notices;q public.notice_wa_queue;v_send uuid;v_last timestamptz;
begin
 if a is null or not public.current_user_is_teacher() or not public.coaching_current_user_is_active() then raise exception 'FORBIDDEN';end if;
 if p_notice_id is null then raise exception 'INVALID_INPUT';end if;
 -- One taker at a time for the whole centre (the 4-second gap is for the sending number, not for one notice).
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('coaching.notice_wa_auto'));
 select * into n from public.batch_notices where id=p_notice_id;
 if not found then raise exception 'NOTICE_NOT_FOUND';end if;
 if n.status<>'active' then raise exception 'NOTICE_NOT_ACTIVE';end if;
 select max(created_at) into v_last from public.notice_wa_sends;
 if v_last is not null and v_last>pg_catalog.now()-interval '4 seconds' then raise exception 'WA_TOO_FAST';end if;
 select * into q from public.notice_wa_queue x where x.notice_id=n.id and x.status='waiting'
  and not exists(select 1 from public.notice_wa_sends s where s.item_id=x.id and s.status='sending' and s.created_at>pg_catalog.now()-interval '2 minutes')
  order by x.position limit 1 for update skip locked;
 if not found then return pg_catalog.jsonb_build_object('item',null,'counts',public.coaching__notice_wa_counts(n.id));end if;
 insert into public.notice_wa_sends(notice_id,item_id,to_number,created_by) values(n.id,q.id,q.to_number,a) returning id into v_send;
 return pg_catalog.jsonb_build_object('sendId',v_send,'body',n.body,'counts',public.coaching__notice_wa_counts(n.id),
  'item',pg_catalog.jsonb_build_object('id',q.id,'batchId',q.batch_id,'position',q.position,'to',q.to_number,
   'names',coalesce((select pg_catalog.jsonb_agg(p.full_name order by pg_catalog.array_position(q.student_ids,p.id)) from public.profiles p where p.id=any(q.student_ids)),'[]'::jsonb)));
end;$fn$;
revoke all on function public.coaching_notice_wa_auto_next(uuid) from public,anon,authenticated;
grant execute on function public.coaching_notice_wa_auto_next(uuid) to authenticated;

-- ---------- record the API's answer ----------
-- sent: the row is done ("opened"); failed: the row is "skipped" with the reason kept, so it can be opened by hand.
create or replace function public.coaching_notice_wa_auto_record(p_send_id uuid,p_status text,p_provider text,p_ref text,p_error text) returns jsonb
language plpgsql security definer set search_path='' as $fn$
declare a uuid:=(select auth.uid());s public.notice_wa_sends;
begin
 if a is null or not public.current_user_is_teacher() or not public.coaching_current_user_is_active() then raise exception 'FORBIDDEN';end if;
 if p_send_id is null or p_status is null or p_status not in ('sent','failed') then raise exception 'INVALID_INPUT';end if;
 select * into s from public.notice_wa_sends where id=p_send_id for update;
 if not found then raise exception 'NOTICE_NOT_FOUND';end if;
 if s.status<>'sending' then raise exception 'INVALID_INPUT';end if;
 update public.notice_wa_sends set status=p_status,provider=left(coalesce(p_provider,''),40),provider_ref=left(coalesce(p_ref,''),200),
  error=left(coalesce(p_error,''),120),finished_at=pg_catalog.now() where id=p_send_id;
 update public.notice_wa_queue set status=case when p_status='sent' then 'opened' else 'skipped' end,
  opened_at=case when p_status='sent' then coalesce(opened_at,pg_catalog.now()) else opened_at end,
  updated_by=a,updated_at=pg_catalog.now() where id=s.item_id and status='waiting';
 return pg_catalog.jsonb_build_object('id',s.item_id,'status',p_status,'error',left(coalesce(p_error,''),120),'counts',public.coaching__notice_wa_counts(s.notice_id));
end;$fn$;
revoke all on function public.coaching_notice_wa_auto_record(uuid,text,text,text,text) from public,anon,authenticated;
grant execute on function public.coaching_notice_wa_auto_record(uuid,text,text,text,text) to authenticated;

notify pgrst,'reload schema';
