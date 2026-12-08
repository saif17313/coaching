-- Optional calendar event collection; preserves every existing page, item and field.
begin;
alter function public.coaching_cms_field_schema(text,boolean) rename to coaching_cms_field_schema_20261029;
revoke all on function public.coaching_cms_field_schema_20261029(text,boolean) from public,anon,authenticated;
create function public.coaching_cms_field_schema(p_key text,p_item boolean)
returns jsonb language sql immutable set search_path='' as $$
 select case when p_key='CALENDAR_CARD' and not p_item then pg_catalog.jsonb_set(base,'{properties}',(base->'properties')||$fields${"events":{"type":"array","title":"Calendar events","maxItems":100,"items":{"type":"object","additionalProperties":false,"required":["id","title","description","startDate","endDate","kind","batchId","batchName","startTime","endTime"],"properties":{"id":{"type":"string","pattern":"^[0-9a-f-]{36}$","maxLength":36},"title":{"type":"string","minLength":2,"maxLength":160},"description":{"type":"string","maxLength":2000},"startDate":{"type":"string","pattern":"^\\d{4}-\\d{2}-\\d{2}$","maxLength":10},"endDate":{"type":"string","pattern":"^\\d{4}-\\d{2}-\\d{2}$","maxLength":10},"kind":{"type":"string","enum":["holiday","exam","event","deadline"]},"batchId":{"type":"string","pattern":"^$|^[0-9a-f-]{36}$","maxLength":36},"batchName":{"type":"string","maxLength":160},"startTime":{"type":"string","pattern":"^$|^([01][0-9]|2[0-3]):[0-5][0-9]$","maxLength":5},"endTime":{"type":"string","pattern":"^$|^([01][0-9]|2[0-3]):[0-5][0-9]$","maxLength":5}}}}}$fields$::jsonb) else base end
 from (select public.coaching_cms_field_schema_20261029(p_key,p_item) as base) s;
$$;
revoke all on function public.coaching_cms_field_schema(text,boolean) from public,anon,authenticated;
commit;
