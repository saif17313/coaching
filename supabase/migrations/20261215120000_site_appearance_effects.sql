-- Look & effects (owner request 2026-12-15): optional website appearance fields for the opening animation, logo style,
-- heading font, scroll effects, hero 3D object and smooth scrolling. Additive: wraps the current schema function;
-- existing content stays valid and no data changes.
begin;
alter function public.coaching_cms_field_schema(text,boolean) rename to coaching_cms_field_schema_20261215;
revoke all on function public.coaching_cms_field_schema_20261215(text,boolean) from public,anon,authenticated;
create function public.coaching_cms_field_schema(p_key text,p_item boolean)
returns jsonb language sql immutable set search_path='' as $$
 select case when p_key='GLOBAL_FOOTER' and not p_item and base ? 'properties' then pg_catalog.jsonb_set(base,'{properties,appearance}',
  pg_catalog.jsonb_set(coalesce(base#>'{properties,appearance}','{"type":"object","title":"Website appearance","properties":{},"additionalProperties":false}'::jsonb),'{properties}',
   coalesce(base#>'{properties,appearance,properties}','{}'::jsonb)||$fields${"introStyle":{"type":"string","title":"Opening animation","enum":["monogram","classic","off"]},"introWords":{"type":"array","title":"Opening words","items":{"type":"string","title":"Word","maxLength":40,"pattern":"^[^\\u0000-\\u0008\\u000b\\u000c\\u000e-\\u001f\\u007f]*$"},"maxItems":6},"logoStyle":{"type":"string","title":"Logo style","enum":["monogram","classic"]},"headingFont":{"type":"string","title":"Heading font","enum":["editorial","classic","modern"]},"effectLevel":{"type":"string","title":"Scroll effects","enum":["cinematic","gentle"]},"hero3d":{"type":"string","title":"Hero 3D object","enum":["geometry","atom","off"]},"smoothScroll":{"type":"boolean","title":"Smooth scrolling"}}$fields$::jsonb))
 else base end
 from (select public.coaching_cms_field_schema_20261215(p_key,p_item) as base) s;
$$;
revoke all on function public.coaching_cms_field_schema(text,boolean) from public,anon,authenticated;
commit;
notify pgrst,'reload schema';
