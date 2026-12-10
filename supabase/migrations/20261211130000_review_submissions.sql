-- Public review submissions: anyone can send a review from the website; nothing is shown until a Teacher approves it.
-- The submit function is called only by the server (service role) after rate limiting and bot checks. The contact
-- number is private: the public read never returns it.

create table if not exists public.review_intake(
 id boolean primary key default true check(id),
 open boolean not null default true,
 updated_by uuid references public.profiles(id) on delete set null,
 updated_at timestamptz not null default now()
);
insert into public.review_intake(id,open) values(true,true) on conflict(id) do nothing;
alter table public.review_intake enable row level security;
revoke all on public.review_intake from public,anon,authenticated;

create table if not exists public.review_submissions(
 id uuid primary key default gen_random_uuid(),
 author text not null check(char_length(btrim(author)) between 2 and 80),
 relationship text not null check(relationship in ('Student','Father','Mother','Guardian','Parent')),
 student_context text not null default '' check(char_length(student_context)<=80),
 rating smallint not null check(rating between 1 and 5),
 title text not null default '' check(char_length(title)<=100),
 body text not null check(char_length(btrim(body)) between 20 and 800),
 contact text not null default '' check(char_length(contact)<=30),
 status text not null default 'pending' check(status in ('pending','approved','rejected','hidden')),
 featured boolean not null default false,
 source_hash text not null check(source_hash ~ '^[0-9a-f]{64}$'),
 created_at timestamptz not null default now(),
 decided_at timestamptz,
 decided_by uuid references public.profiles(id) on delete set null
);
create index if not exists review_submissions_status_idx on public.review_submissions(status,created_at desc);
create index if not exists review_submissions_source_idx on public.review_submissions(source_hash,created_at desc);
alter table public.review_submissions enable row level security;
revoke all on public.review_submissions from public,anon,authenticated;

create or replace function public.coaching_review_submit(p_author text,p_relationship text,p_student_context text,p_rating integer,p_title text,p_body text,p_contact text,p_source_hash text)
returns jsonb language plpgsql security definer set search_path='' as $fn$
declare v_id uuid;
begin
 if not (select open from public.review_intake where id) then raise exception 'REVIEWS_CLOSED';end if;
 if p_author is null or char_length(pg_catalog.btrim(p_author)) not between 2 and 80
  or p_relationship is null or p_relationship not in ('Student','Father','Mother','Guardian','Parent')
  or char_length(coalesce(p_student_context,''))>80 or p_rating is null or p_rating not between 1 and 5
  or char_length(coalesce(p_title,''))>100 or p_body is null or char_length(pg_catalog.btrim(p_body)) not between 20 and 800
  or char_length(coalesce(p_contact,''))>30 or coalesce(p_source_hash,'')!~'^[0-9a-f]{64}$'
  or pg_catalog.concat(p_author,p_student_context,p_title,p_contact) ~ '[[:cntrl:]]' or p_body ~ '[\x01-\x08\x0b\x0c\x0e-\x1f\x7f]'
 then raise exception 'INVALID_REVIEW';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('review-submit'));
 if (select count(*) from public.review_submissions where source_hash=p_source_hash and created_at>now()-interval '1 day')>=3 then raise exception 'TOO_MANY_REVIEWS';end if;
 if (select count(*) from public.review_submissions where status='pending')>=300 then raise exception 'REVIEW_QUEUE_FULL';end if;
 insert into public.review_submissions(author,relationship,student_context,rating,title,body,contact,source_hash)
  values(pg_catalog.btrim(p_author),p_relationship,pg_catalog.btrim(coalesce(p_student_context,'')),p_rating,pg_catalog.btrim(coalesce(p_title,'')),pg_catalog.btrim(p_body),pg_catalog.btrim(coalesce(p_contact,'')),p_source_hash)
  returning id into v_id;
 return pg_catalog.jsonb_build_object('id',v_id,'status','pending');
end;$fn$;
revoke all on function public.coaching_review_submit(text,text,text,integer,text,text,text,text) from public,anon,authenticated;
grant execute on function public.coaching_review_submit(text,text,text,integer,text,text,text,text) to service_role;

-- Teacher inbox: one status at a time, newest first, with counts for the tabs.
create or replace function public.coaching_review_inbox(p_status text,p_limit integer,p_offset integer) returns jsonb
language plpgsql stable security definer set search_path='' as $fn$
begin
 if (select auth.uid()) is null or not public.current_user_is_teacher() or not public.coaching_current_user_is_active() then raise exception 'FORBIDDEN';end if;
 if p_status not in ('pending','approved','rejected','hidden') or p_limit not between 1 and 50 or p_offset not between 0 and 100000 then raise exception 'INVALID_FILTER';end if;
 return pg_catalog.jsonb_build_object(
  'open',(select open from public.review_intake where id),
  'counts',(select pg_catalog.jsonb_build_object('pending',count(*) filter(where status='pending'),'approved',count(*) filter(where status='approved'),
   'rejected',count(*) filter(where status='rejected'),'hidden',count(*) filter(where status='hidden')) from public.review_submissions),
  'items',coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id',r.id,'author',r.author,'relationship',r.relationship,'studentContext',r.student_context,
   'rating',r.rating,'title',r.title,'body',r.body,'contact',r.contact,'status',r.status,'featured',r.featured,'createdAt',r.created_at,'decidedAt',r.decided_at) order by r.created_at desc)
   from (select * from public.review_submissions where status=p_status order by created_at desc limit p_limit offset p_offset) r),'[]'::jsonb));
end;$fn$;
revoke all on function public.coaching_review_inbox(text,integer,integer) from public,anon;
grant execute on function public.coaching_review_inbox(text,integer,integer) to authenticated;

create or replace function public.coaching_review_decide(p_review_id uuid,p_action text,p_operation_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $fn$
declare a uuid:=(select auth.uid());r record;
begin
 if a is null or not public.current_user_is_teacher() or not public.coaching_current_user_is_active() then raise exception 'FORBIDDEN';end if;
 if p_review_id is null or p_operation_id is null or p_action not in ('approve','reject','hide','feature','unfeature') then raise exception 'INVALID_INPUT';end if;
 select * into r from public.review_submissions where id=p_review_id for update;
 if not found then raise exception 'REVIEW_NOT_FOUND';end if;
 if p_action in ('feature','unfeature') and r.status<>'approved' then raise exception 'REVIEW_NOT_APPROVED';end if;
 update public.review_submissions set
  status=case p_action when 'approve' then 'approved' when 'reject' then 'rejected' when 'hide' then 'hidden' else status end,
  featured=case p_action when 'feature' then true when 'unfeature' then false when 'approve' then featured else false end,
  decided_at=now(),decided_by=a
 where id=p_review_id returning * into r;
 insert into public.audit_logs(actor_id,action,entity_id,details) values(a,'review.'||p_action,p_review_id,pg_catalog.jsonb_build_object('status',r.status,'featured',r.featured,'operationId',p_operation_id));
 return pg_catalog.jsonb_build_object('id',r.id,'status',r.status,'featured',r.featured);
end;$fn$;
revoke all on function public.coaching_review_decide(uuid,text,uuid) from public,anon;
grant execute on function public.coaching_review_decide(uuid,text,uuid) to authenticated;

create or replace function public.coaching_review_intake_set(p_open boolean) returns jsonb
language plpgsql security definer set search_path='' as $fn$
declare a uuid:=(select auth.uid());
begin
 if a is null or not public.current_user_is_teacher() or not public.coaching_current_user_is_active() then raise exception 'FORBIDDEN';end if;
 if p_open is null then raise exception 'INVALID_INPUT';end if;
 update public.review_intake set open=p_open,updated_by=a,updated_at=now() where id;
 insert into public.audit_logs(actor_id,action,entity_id,details) values(a,'review.intake',a,pg_catalog.jsonb_build_object('open',p_open));
 return pg_catalog.jsonb_build_object('open',p_open);
end;$fn$;
revoke all on function public.coaching_review_intake_set(boolean) from public,anon;
grant execute on function public.coaching_review_intake_set(boolean) to authenticated;

-- Website: approved reviews only (featured first), without the private contact number.
create or replace function public.coaching_public_reviews(p_limit integer) returns jsonb
language sql stable security definer set search_path='' as $fn$
 select pg_catalog.jsonb_build_object('open',(select open from public.review_intake where id),'items',coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id',r.id,'author',r.author,'relationship',r.relationship,
  'studentContext',r.student_context,'rating',r.rating,'title',r.title,'body',r.body,'date',pg_catalog.to_char(r.created_at at time zone 'Asia/Dhaka','YYYY-MM-DD'),'featured',r.featured)
  order by r.featured desc,r.decided_at desc),'[]'::jsonb))
 from (select * from public.review_submissions where status='approved' order by featured desc,decided_at desc limit least(greatest(coalesce(p_limit,30),1),60)) r;
$fn$;
revoke all on function public.coaching_public_reviews(integer) from public;
grant execute on function public.coaching_public_reviews(integer) to anon,authenticated;
