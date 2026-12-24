-- WhatsApp notices from the office's own phone, free and with no API (owner, 2026-12-24).
-- A notice (portal) gets a send list: one row per guardian WhatsApp number (the main guardian number and the extra
-- guardian numbers), the same number only once, batch by batch. The office opens each row as a wa.me link with the
-- text filled in, presses Send in WhatsApp and comes back for the next one. Each row remembers whether it was opened,
-- so sending can stop and carry on later, on a phone or a computer. Students with no valid number are kept apart.
-- Only adds: one new table and new functions. Nothing existing is changed or removed.

-- ---------- table ----------
create table if not exists public.notice_wa_queue(
 id uuid primary key default gen_random_uuid(),
 notice_id uuid not null references public.batch_notices(id) on delete restrict,
 batch_id uuid not null references public.batches(id) on delete restrict,
 position integer not null check(position>=1),
 student_id uuid not null references public.profiles(id) on delete restrict,       -- the first Student on this number
 student_ids uuid[] not null check(pg_catalog.cardinality(student_ids) between 1 and 20), -- everyone on this number (brothers and sisters)
 to_number text not null default '' check(to_number='' or to_number ~ '^8801[3-9][0-9]{8}$'),
 status text not null default 'waiting' check(status in ('waiting','opened','skipped','no_number')),
 opened_at timestamptz,
 created_by uuid not null references public.profiles(id) on delete restrict,
 created_at timestamptz not null default now(),
 updated_by uuid references public.profiles(id) on delete restrict,
 updated_at timestamptz not null default now(),
 check((to_number='')=(status='no_number'))
);
create unique index if not exists notice_wa_queue_number on public.notice_wa_queue(notice_id,to_number) where to_number<>'';
create unique index if not exists notice_wa_queue_missing on public.notice_wa_queue(notice_id,student_id) where to_number='';
create unique index if not exists notice_wa_queue_position on public.notice_wa_queue(notice_id,position);
create index if not exists notice_wa_queue_batch on public.notice_wa_queue(batch_id);
create index if not exists notice_wa_queue_student on public.notice_wa_queue(student_id);
create index if not exists notice_wa_queue_creator on public.notice_wa_queue(created_by);
create index if not exists notice_wa_queue_updater on public.notice_wa_queue(updated_by);
alter table public.notice_wa_queue enable row level security;
revoke all on public.notice_wa_queue from public,anon,authenticated;

-- ---------- helpers ----------
create or replace function public.coaching__notice_wa_counts(p_notice_id uuid) returns jsonb language sql stable security definer set search_path='' as $fn$
 select pg_catalog.jsonb_build_object('total',count(*) filter (where status<>'no_number'),'opened',count(*) filter (where status='opened'),
  'skipped',count(*) filter (where status='skipped'),'waiting',count(*) filter (where status='waiting'),'noNumber',count(*) filter (where status='no_number'))
 from public.notice_wa_queue where notice_id=p_notice_id $fn$;
revoke all on function public.coaching__notice_wa_counts(uuid) from public,anon,authenticated;

-- ---------- read: the send list ----------
-- Full numbers are returned here because the office needs them for the wa.me link (teachers only).
create or replace function public.coaching_notice_wa_queue(p_notice_id uuid) returns jsonb language plpgsql stable security definer set search_path='' as $fn$
declare n public.batch_notices;
begin
 if (select auth.uid()) is null or not public.current_user_is_teacher() then raise exception 'FORBIDDEN';end if;
 select * into n from public.batch_notices where id=p_notice_id;
 if not found then raise exception 'NOTICE_NOT_FOUND';end if;
 return pg_catalog.jsonb_build_object(
  'notice',pg_catalog.jsonb_build_object('id',n.id,'kind',n.kind,'from',n.from_date,'to',n.to_date,'title',n.title,'body',n.body,'status',n.status),
  'started',exists(select 1 from public.notice_wa_queue q where q.notice_id=n.id),
  'counts',public.coaching__notice_wa_counts(n.id),
  'batches',coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id',b.id,'name',b.name) order by x.first_position)
   from (select q.batch_id,min(q.position) first_position from public.notice_wa_queue q where q.notice_id=n.id group by q.batch_id) x
   join public.batches b on b.id=x.batch_id),'[]'::jsonb),
  'items',coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id',q.id,'batchId',q.batch_id,'position',q.position,'to',q.to_number,'status',q.status,
    'names',coalesce((select pg_catalog.jsonb_agg(p.full_name order by pg_catalog.array_position(q.student_ids,p.id)) from public.profiles p where p.id=any(q.student_ids)),'[]'::jsonb))
   order by q.position) from public.notice_wa_queue q where q.notice_id=n.id),'[]'::jsonb));
end;$fn$;
revoke all on function public.coaching_notice_wa_queue(uuid) from public,anon,authenticated;
grant execute on function public.coaching_notice_wa_queue(uuid) to authenticated;

-- Progress of every send list of the latest notices (for the Notices page).
create or replace function public.coaching_notice_wa_progress() returns jsonb language plpgsql stable security definer set search_path='' as $fn$
begin
 if (select auth.uid()) is null or not public.current_user_is_teacher() then raise exception 'FORBIDDEN';end if;
 return pg_catalog.jsonb_build_object('items',coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('noticeId',n.id)||public.coaching__notice_wa_counts(n.id) order by n.created_at desc)
  from (select bn.id,bn.created_at from public.batch_notices bn order by bn.created_at desc limit 100) n
  where exists(select 1 from public.notice_wa_queue q where q.notice_id=n.id)),'[]'::jsonb));
end;$fn$;
revoke all on function public.coaching_notice_wa_progress() from public,anon,authenticated;
grant execute on function public.coaching_notice_wa_progress() to authenticated;

-- ---------- write: make the send list (once per notice; calling again returns the same list) ----------
-- Who: the notice's Students as the portal notice counts them now (active, not on a break on the first day).
-- Order: batches by name, Students by name, main guardian number before the extra ones. A number shared by
-- brothers and sisters gets one message that names all of them.
create or replace function public.coaching_notice_wa_start(p_notice_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $fn$
declare a uuid:=(select auth.uid());n public.batch_notices;v uuid[];v_numbers int:=0;v_missing int:=0;
begin
 if a is null or not public.current_user_is_teacher() or not public.coaching_current_user_is_active() then raise exception 'FORBIDDEN';end if;
 if p_notice_id is null then raise exception 'INVALID_INPUT';end if;
 select * into n from public.batch_notices where id=p_notice_id for update;
 if not found then raise exception 'NOTICE_NOT_FOUND';end if;
 if not exists(select 1 from public.notice_wa_queue q where q.notice_id=n.id) then
  if n.status<>'active' then raise exception 'NOTICE_NOT_ACTIVE';end if;
  v:=array(select x.batch_id from public.batch_notice_batches x join public.batches b on b.id=x.batch_id where x.notice_id=n.id order by b.name,b.id);
  with r as (select * from public.coaching__notice_recipients(v,n.from_date)),
  nums as (
   select r.student_id,r.batch_id,r.full_name,x.num,x.o from r cross join lateral (
    select r.guardian_mobile num,0::bigint o
    union all
    select public.coaching__bd_mobile(e.m),e.i from public.student_form_profiles f cross join lateral pg_catalog.unnest(f.guardian_mobiles_extra) with ordinality e(m,i)
    where f.student_id=r.student_id) x
   where x.num<>''),
  firsts as (select distinct on (s.num) s.num,s.student_id,s.batch_id,s.full_name,s.o from nums s
   order by s.num,pg_catalog.array_position(v,s.batch_id),s.full_name,s.student_id,s.o),
  numbered as (select f.*,pg_catalog.row_number() over (order by pg_catalog.array_position(v,f.batch_id),f.full_name,f.student_id,f.o,f.num) pos from firsts f)
  insert into public.notice_wa_queue(notice_id,batch_id,position,student_id,student_ids,to_number,status,created_by)
  select n.id,k.batch_id,k.pos,k.student_id,
   (array[k.student_id]||array(select s2.student_id from (select distinct on (s.student_id) s.student_id,s.full_name from nums s where s.num=k.num and s.student_id<>k.student_id order by s.student_id) s2 order by s2.full_name,s2.student_id))[1:20],
   k.num,'waiting',a
  from numbered k;
  get diagnostics v_numbers=row_count;
  insert into public.notice_wa_queue(notice_id,batch_id,position,student_id,student_ids,to_number,status,created_by)
  select n.id,r.batch_id,v_numbers+pg_catalog.row_number() over (order by pg_catalog.array_position(v,r.batch_id),r.full_name,r.student_id),r.student_id,array[r.student_id],'','no_number',a
  from public.coaching__notice_recipients(v,n.from_date) r
  where r.guardian_mobile='' and not exists(select 1 from public.student_form_profiles f cross join lateral pg_catalog.unnest(f.guardian_mobiles_extra) e(m)
   where f.student_id=r.student_id and public.coaching__bd_mobile(e.m)<>'');
  get diagnostics v_missing=row_count;
  insert into public.audit_logs(actor_id,action,entity_id,details) values(a,'notice.whatsapp_list',n.id,pg_catalog.jsonb_build_object('numbers',v_numbers,'noNumber',v_missing));
 end if;
 return public.coaching_notice_wa_queue(n.id);
end;$fn$;
revoke all on function public.coaching_notice_wa_start(uuid) from public,anon,authenticated;
grant execute on function public.coaching_notice_wa_start(uuid) to authenticated;

-- ---------- write: one row opened / skipped / back to waiting ----------
create or replace function public.coaching_notice_wa_mark(p_item_id uuid,p_status text) returns jsonb
language plpgsql security definer set search_path='' as $fn$
declare a uuid:=(select auth.uid());q public.notice_wa_queue;v_notice_status text;
begin
 if a is null or not public.current_user_is_teacher() or not public.coaching_current_user_is_active() then raise exception 'FORBIDDEN';end if;
 if p_item_id is null or p_status is null or p_status not in ('opened','skipped','waiting') then raise exception 'INVALID_INPUT';end if;
 select * into q from public.notice_wa_queue where id=p_item_id for update;
 if not found then raise exception 'NOTICE_NOT_FOUND';end if;
 if q.status='no_number' then raise exception 'INVALID_INPUT';end if;
 select status into v_notice_status from public.batch_notices where id=q.notice_id;
 if p_status='opened' and v_notice_status<>'active' then raise exception 'NOTICE_NOT_ACTIVE';end if;
 update public.notice_wa_queue set status=p_status,
  opened_at=case when p_status='opened' then coalesce(opened_at,pg_catalog.now()) when p_status='waiting' then null else opened_at end,
  updated_by=a,updated_at=pg_catalog.now() where id=p_item_id;
 return pg_catalog.jsonb_build_object('id',p_item_id,'status',p_status,'counts',public.coaching__notice_wa_counts(q.notice_id));
end;$fn$;
revoke all on function public.coaching_notice_wa_mark(uuid,text) from public,anon,authenticated;
grant execute on function public.coaching_notice_wa_mark(uuid,text) to authenticated;

notify pgrst,'reload schema';
