-- V4: per-page header background images (desktop/mobile media, focal point, overlay, tone, alignment, visibility,
-- credit) for every interior page hero. Additive: wraps the current schema function; existing content stays valid.
begin;
alter function public.coaching_cms_field_schema(text,boolean) rename to coaching_cms_field_schema_20261208;
revoke all on function public.coaching_cms_field_schema_20261208(text,boolean) from public,anon,authenticated;
create function public.coaching_cms_field_schema(p_key text,p_item boolean)
returns jsonb language sql immutable set search_path='' as $$
 select case when p_key in ('ABOUT_HERO','COURSES_HERO','GALLERY_HERO','RESULTS_HERO','MATERIALS_HERO','CALENDAR_HERO','ROUTINE_HERO','NEWS_EVENTS_HERO','REVIEWS_HERO','CONTACT_HERO') and not p_item then pg_catalog.jsonb_set(base,'{properties}',(base->'properties')||$fields${"headerShowImage":{"type":"boolean","title":"Show header background image"},"headerImage":{"type":"string","title":"Header background image (desktop)","maxLength":36,"pattern":"^$|^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$","media":true},"headerImageMobile":{"type":"string","title":"Header background image (mobile, optional)","maxLength":36,"pattern":"^$|^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$","media":true},"headerImageAlt":{"type":"string","title":"Image description (leave empty if purely decorative)","maxLength":200,"pattern":"^[^\\u0000-\\u0008\\u000b\\u000c\\u000e-\\u001f\\u007f]*$"},"headerFocalX":{"type":"integer","title":"Focal point — horizontal %","minimum":0,"maximum":100},"headerFocalY":{"type":"integer","title":"Focal point — vertical %","minimum":0,"maximum":100},"headerOverlay":{"type":"integer","title":"Overlay strength % (text readability)","minimum":0,"maximum":90},"headerTone":{"type":"string","title":"Overlay colour","enum":["navy","teal","ink","warm"]},"headerAlign":{"type":"string","title":"Text alignment","enum":["left","center"]},"headerCredit":{"type":"string","title":"Photo credit / source (shown small)","maxLength":200,"pattern":"^[^\\u0000-\\u0008\\u000b\\u000c\\u000e-\\u001f\\u007f]*$"}}$fields$::jsonb) else base end
 from (select public.coaching_cms_field_schema_20261208(p_key,p_item) as base) s;
$$;
revoke all on function public.coaching_cms_field_schema(text,boolean) from public,anon,authenticated;
-- Header images count as published media references (public media route + media usage guards).
create or replace function public.coaching_cms_content_media_ids(p_content jsonb)
returns setof uuid language sql immutable set search_path='' as $$
 with recursive nodes(value,key) as (
  select p_content,''::text
  union all
  select child.value,child.key from nodes n cross join lateral (
   select e.value,e.key from pg_catalog.jsonb_each(case when pg_catalog.jsonb_typeof(n.value)='object' then n.value else '{}'::jsonb end) e
   union all
   select a.value,n.key from pg_catalog.jsonb_array_elements(case when pg_catalog.jsonb_typeof(n.value)='array' then n.value else '[]'::jsonb end) a
  ) child
 ) select distinct (value#>>'{}')::uuid from nodes where key in ('teacherImage','imageMediaId','mediaId','imageUrl','logoUrl','coverImage','certificateUrl','headerImage','headerImageMobile')
 and pg_catalog.jsonb_typeof(value)='string' and (value#>>'{}')<>'';
$$;
revoke all on function public.coaching_cms_content_media_ids(jsonb) from public,anon,authenticated;
commit;
notify pgrst,'reload schema';
