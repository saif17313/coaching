-- Validate database-direct writes as strictly as the browser API.
create or replace function public.coaching_valid_promotions(c jsonb) returns boolean
 language plpgsql immutable set search_path='' as $function$
declare p jsonb;ids text[]:='{}';k text;
begin
 if jsonb_typeof(c)<>'object' or (select count(*) from jsonb_object_keys(c))<>7
 or not c ?& array['enabled','delaySeconds','slideSeconds','transition','transitionMs','frequency','posters'] then return false;end if;
 if jsonb_typeof(c->'transition')<>'string' or jsonb_typeof(c->'frequency')<>'string' or jsonb_typeof(c->'enabled')<>'boolean' or jsonb_typeof(c->'posters')<>'array' or jsonb_array_length(c->'posters')>12
 or c->>'transition' not in('fade','slide','none') or c->>'frequency' not in('visit','session','day') then return false;end if;
 for k in select unnest(array['delaySeconds','slideSeconds','transitionMs']) loop
  if jsonb_typeof(c->k)<>'number' or c->>k !~ '^[0-9]+$' then return false;end if;
 end loop;
 if (c->>'delaySeconds')::int not between 0 and 30 or (c->>'slideSeconds')::int not between 3 and 60 or (c->>'transitionMs')::int not between 0 and 2000 then return false;end if;
 for p in select value from jsonb_array_elements(c->'posters') loop
  if jsonb_typeof(p)<>'object' or (select count(*)from jsonb_object_keys(p))<>9 or not p ?& array['id','title','imageId','alt','link','buttonLabel','startsAt','endsAt','enabled'] then return false;end if;
  if p->>'id' !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
  or p->>'imageId' !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
  or (p->>'id')=any(ids) or jsonb_typeof(p->'enabled')<>'boolean' then return false;end if;
  for k in select unnest(array['id','title','imageId','alt','link','buttonLabel']) loop
   if jsonb_typeof(p->k)<>'string' or p->>k ~ '[[:cntrl:]]' then return false;end if;
  end loop;
  if char_length(p->>'title')>120 or char_length(p->>'alt')>250 or char_length(btrim(p->>'title')) not between 2 and 120 or char_length(btrim(p->>'alt')) not between 2 and 250 or char_length(p->>'buttonLabel')>60 or char_length(p->>'link')>2048 then return false;end if;
  if p->>'link'<>'' and (p->>'link' ~ '[[:space:]\\]' or not (p->>'link' ~ '^/([^/]|$)' or p->>'link' ~ '^https://[^/@]+([/?#]|$)')) then return false;end if;
  for k in select unnest(array['startsAt','endsAt']) loop
   if jsonb_typeof(p->k)<>'null' then
    if jsonb_typeof(p->k)<>'string' or p->>k !~ '^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d{1,3})?Z$' or not isfinite((p->>k)::timestamptz) then return false;end if;
   end if;
  end loop;
  if p->>'startsAt' is not null and p->>'endsAt' is not null and (p->>'startsAt')::timestamptz>=(p->>'endsAt')::timestamptz then return false;end if;
  ids:=array_append(ids,p->>'id');
 end loop;
 if (c->>'enabled')::boolean and not exists(select 1 from jsonb_array_elements(c->'posters')entry where (entry->>'enabled')::boolean)then return false;end if;
 return true;
exception when others then return false;
end;$function$;
revoke all on function public.coaching_valid_promotions(jsonb) from public,anon,authenticated;

