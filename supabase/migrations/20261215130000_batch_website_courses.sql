-- Owner (2026-12-15): courses are added in the Teacher panel (batches); the Website Admin only chooses which existing
-- batches appear on the public website. Additive: three presentation columns on batches, a staff command to set them,
-- a public read of the chosen batches (safe fields only) and their cover images becoming publicly servable.
begin;

alter table public.batches
 add column if not exists website_visible boolean not null default false,
 add column if not exists website_featured boolean not null default false,
 add column if not exists website_order smallint not null default 0 check(website_order between 0 and 999);

-- Staff: show / hide / feature / order one batch on the public website.
create or replace function public.coaching_set_batch_website(p_batch_id uuid,p_visible boolean,p_featured boolean,p_order smallint)
returns jsonb language plpgsql security definer set search_path='' as $fn$
declare a uuid:=(select auth.uid());b record;
begin
 if a is null or not public.current_user_is_teacher() or not public.coaching_current_user_is_active() then raise exception 'FORBIDDEN';end if;
 if p_batch_id is null or p_visible is null or p_featured is null or p_order is null or p_order not between 0 and 999 then raise exception 'INVALID_INPUT';end if;
 select id,is_archived into b from public.batches where id=p_batch_id for update;
 if not found then raise exception 'BATCH_NOT_FOUND';end if;
 if p_visible and b.is_archived then raise exception 'BATCH_ARCHIVED';end if;
 update public.batches set website_visible=p_visible,website_featured=p_visible and p_featured,website_order=p_order,updated_at=pg_catalog.now() where id=p_batch_id;
 insert into public.audit_logs(actor_id,action,entity_id,details) values(a,'batch.website',p_batch_id,pg_catalog.jsonb_build_object('visible',p_visible,'featured',p_visible and p_featured,'order',p_order));
 return pg_catalog.jsonb_build_object('batchId',p_batch_id,'visible',p_visible,'featured',p_visible and p_featured,'order',p_order);
end;$fn$;
revoke all on function public.coaching_set_batch_website(uuid,boolean,boolean,smallint) from public,anon,authenticated;
grant execute on function public.coaching_set_batch_website(uuid,boolean,boolean,smallint) to authenticated;

-- Staff: every batch that could be shown, with its website state (Website Admin → Courses on website).
create or replace function public.coaching_website_course_choices()
returns jsonb language plpgsql stable security definer set search_path='' as $fn$
begin
 if (select auth.uid()) is null or not public.current_user_is_teacher() or not public.coaching_current_user_is_active() then raise exception 'FORBIDDEN';end if;
 return coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id',b.id,'code',b.code,'name',b.name,'subject',b.subject,'level',b.academic_level,
  'session',b.academic_session,'coverMediaId',b.cover_media_id,'status',b.lifecycle_status,'admissionOpen',b.admission_open,'scheduleDays',pg_catalog.to_jsonb(b.schedule_days),
  'classStartMinute',b.class_start_minute,'classEndMinute',b.class_end_minute,'visible',b.website_visible,'featured',b.website_featured,'order',b.website_order)
  order by b.website_visible desc,b.website_order,b.name) from public.batches b where not b.is_archived),'[]'::jsonb);
end;$fn$;
revoke all on function public.coaching_website_course_choices() from public,anon,authenticated;
grant execute on function public.coaching_website_course_choices() to authenticated;

-- Public: the chosen batches, presentation fields only (no Students, no enrolment counts, no internal codes).
create or replace function public.coaching_public_courses()
returns jsonb language sql stable security definer set search_path='' as $fn$
 select coalesce(pg_catalog.jsonb_agg(row order by (row->>'order')::int,row->>'name'),'[]'::jsonb) from (
  select pg_catalog.jsonb_build_object('id',b.id,'name',b.name,'subject',b.subject,'level',b.academic_level,'session',b.academic_session,
   'description',b.description,'coverMediaId',b.cover_media_id,'scheduleDays',pg_catalog.to_jsonb(b.schedule_days),'classStartMinute',b.class_start_minute,
   'classEndMinute',b.class_end_minute,'startsOn',b.starts_on,'endsOn',b.ends_on,'admissionOpen',b.admission_open,'status',b.lifecycle_status,
   'featured',b.website_featured,'order',b.website_order,
   'monthlyFeeMinor',f.monthly_fee_minor,'admissionFeeMinor',f.admission_fee_minor) as row
  from public.batches b
  left join lateral (select r.monthly_fee_minor,r.admission_fee_minor from public.batch_fee_rules r where r.batch_id=b.id
   and r.effective_from<=pg_catalog.to_char(pg_catalog.timezone('Asia/Dhaka',pg_catalog.now()),'YYYY-MM') order by r.effective_from desc,r.created_at desc limit 1) f on true
  where b.website_visible and not b.is_archived and b.lifecycle_status not in ('cancelled','archived','draft')
 ) x;
$fn$;
revoke all on function public.coaching_public_courses() from public,anon,authenticated;
grant execute on function public.coaching_public_courses() to anon,authenticated;

-- Cover images of website batches are publicly servable (the same check the public media route already uses).
create or replace function public.coaching_media_is_published_path(p_name text)returns boolean language sql stable security definer set search_path='' as $function$
 select exists(select 1 from public.media_assets a where a.storage_key=p_name and a.status='ready'and(
  public.coaching_promotion_media_is_published(a.id)
  or exists(select 1 from public.app_settings s where s.published_revision is not null and s.published_content->>'logoMediaId'=a.id::text)
  or exists(select 1 from public.batches b where b.website_visible and not b.is_archived and b.lifecycle_status not in ('cancelled','archived','draft') and b.cover_media_id=a.id)
  or exists(select 1 from public.site_pages p where p.status='published'and(
   exists(select 1 from jsonb_array_elements(coalesce(p.published_snapshot->'sections','[]'::jsonb))s,
    jsonb_array_elements(coalesce(s.value->'items','[]'::jsonb))i where i.value->>'mediaId'=a.id::text)
   or a.id in(select * from public.coaching_cms_content_media_ids(p.published_snapshot))))));
$function$;

commit;
notify pgrst,'reload schema';
