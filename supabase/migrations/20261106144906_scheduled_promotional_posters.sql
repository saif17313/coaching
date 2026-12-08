create function public.coaching_valid_promotions(c jsonb) returns boolean
 language plpgsql immutable set search_path='' as $function$
declare p jsonb;ids text[]:='{}';k text;
begin
 if jsonb_typeof(c)<>'object' or (select count(*) from jsonb_object_keys(c))<>7
 or not c ?& array['enabled','delaySeconds','slideSeconds','transition','transitionMs','frequency','posters'] then return false;end if;
 if jsonb_typeof(c->'enabled')<>'boolean' or jsonb_typeof(c->'posters')<>'array' or jsonb_array_length(c->'posters')>12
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
  if char_length(btrim(p->>'title')) not between 2 and 120 or char_length(btrim(p->>'alt')) not between 2 and 250 or char_length(p->>'buttonLabel')>60 or char_length(p->>'link')>2048 then return false;end if;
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

create table public.website_promotions(
 id smallint primary key default 1 check(id=1),revision bigint not null default 0 check(revision between 0 and 1000000000),
 draft_config jsonb not null check(public.coaching_valid_promotions(draft_config)),
 published_revision bigint,published_config jsonb check(published_config is null or public.coaching_valid_promotions(published_config)),
 published_at timestamptz,updated_at timestamptz not null default now(),
 check((published_config is null and published_revision is null and published_at is null)or(published_config is not null and published_revision is not null and published_at is not null))
);
alter table public.website_promotions enable row level security;
revoke all on public.website_promotions from public,anon,authenticated;
insert into public.website_promotions(draft_config)values('{"enabled":false,"delaySeconds":1,"slideSeconds":6,"transition":"fade","transitionMs":400,"frequency":"session","posters":[]}');

create function public.coaching_promotions_read()returns jsonb language plpgsql stable security definer set search_path='' as $function$
begin
 if not public.coaching_media_actor_is_active_teacher()then raise exception 'FORBIDDEN';end if;
 return(select jsonb_build_object('revision',revision,'publishedRevision',published_revision,'publishedAt',published_at,'draft',draft_config,'published',published_config)from public.website_promotions where id=1);
end;$function$;
revoke all on function public.coaching_promotions_read()from public,anon,authenticated;
grant execute on function public.coaching_promotions_read()to authenticated;

create function public.coaching_promotions_write(p_action text,p_config jsonb,p_expected_revision bigint,p_operation_id uuid)returns jsonb language plpgsql security definer set search_path='' as $function$
declare a uuid:=(select auth.uid());s public.website_promotions%rowtype;prior record;payload jsonb;r jsonb;p jsonb;
begin
 if a is null or not public.coaching_media_actor_is_active_teacher()then raise exception 'FORBIDDEN';end if;
 if p_action is null or p_action not in('save','publish')or p_operation_id is null or p_expected_revision is null or p_expected_revision<0
 or(p_action='save' and not public.coaching_valid_promotions(p_config))or(p_action='publish' and p_config is not null)then raise exception 'INVALID_SETTINGS';end if;
 payload:=jsonb_build_object('action',p_action,'config',p_config,'revision',p_expected_revision);
 perform pg_advisory_xact_lock(hashtext(a::text),hashtext(p_operation_id::text));
 select m.operation_type,m.payload,m.result into prior from public.coaching_mutation_receipts m where m.actor_id=a and m.operation_id=p_operation_id;
 if found then if prior.operation_type<>'website.promotions' or prior.payload<>payload then raise exception 'IDEMPOTENCY_CONFLICT';end if;return prior.result;end if;
 -- Same lock as image archive: no image can be archived during save/publication.
 perform pg_advisory_xact_lock(572401,1);
 select * into s from public.website_promotions where id=1 for update;
 if s.revision<>p_expected_revision then raise exception 'REVISION_CONFLICT';end if;
 for p in select value from jsonb_array_elements(case when p_action='save' then p_config->'posters' else s.draft_config->'posters'end)loop
  if not exists(select 1 from public.media_assets m where m.id=(p->>'imageId')::uuid and m.status='ready')then raise exception 'MEDIA_NOT_VERIFIED';end if;
 end loop;
 if p_action='save' then
  if s.revision>=1000000000 then raise exception 'REVISION_LIMIT';end if;
  update public.website_promotions set draft_config=p_config,revision=revision+1,updated_at=now()where id=1;
 else
  if s.published_revision=s.revision then raise exception 'ALREADY_PUBLISHED';end if;
  update public.website_promotions set published_config=draft_config,published_revision=revision,published_at=now(),updated_at=now()where id=1;
 end if;
 r:=public.coaching_promotions_read();
 insert into public.audit_logs(actor_id,action,entity_id,details)values(a,'website.promotions.'||p_action,a,jsonb_build_object('revision',r->'revision'));
 insert into public.coaching_mutation_receipts(actor_id,operation_id,operation_type,payload,result)values(a,p_operation_id,'website.promotions',payload,r);
 return r;
end;$function$;
revoke all on function public.coaching_promotions_write(text,jsonb,bigint,uuid)from public,anon,authenticated;
grant execute on function public.coaching_promotions_write(text,jsonb,bigint,uuid)to authenticated;

create function public.coaching_promotions_public()returns jsonb language sql stable security definer set search_path='' as $function$
 select jsonb_build_object('revision',s.published_revision,'config',jsonb_set(s.published_config,'{posters}',coalesce((
  select jsonb_agg(p.value order by p.ordinality)from jsonb_array_elements(s.published_config->'posters')with ordinality p(value,ordinality)
  where(p.value->>'enabled')::boolean and(p.value->>'startsAt'is null or(p.value->>'startsAt')::timestamptz<=now())and(p.value->>'endsAt'is null or(p.value->>'endsAt')::timestamptz>now())
 ),'[]'::jsonb)))from public.website_promotions s where s.id=1 and s.published_revision is not null and(s.published_config->>'enabled')::boolean;
$function$;
revoke all on function public.coaching_promotions_public()from public,anon,authenticated;
grant execute on function public.coaching_promotions_public()to anon,authenticated;

create function public.coaching_promotion_media_is_published(p_media_id uuid)returns boolean language sql stable security definer set search_path='' as $function$
 select exists(select 1 from public.website_promotions s,jsonb_array_elements(s.published_config->'posters')p
 where s.published_revision is not null and(s.published_config->>'enabled')::boolean and(p->>'enabled')::boolean
 and p->>'imageId'=p_media_id::text and(p->>'startsAt'is null or(p->>'startsAt')::timestamptz<=now())and(p->>'endsAt'is null or(p->>'endsAt')::timestamptz>now()));
$function$;
revoke all on function public.coaching_promotion_media_is_published(uuid)from public,anon,authenticated;

create or replace function public.coaching_media_is_published_path(p_name text)returns boolean language sql stable security definer set search_path='' as $function$
 select exists(select 1 from public.media_assets a where a.storage_key=p_name and a.status='ready'and(
  public.coaching_promotion_media_is_published(a.id)
  or exists(select 1 from public.app_settings s where s.published_revision is not null and s.published_content->>'logoMediaId'=a.id::text)
  or exists(select 1 from public.site_pages p where p.status='published'and(
   exists(select 1 from jsonb_array_elements(coalesce(p.published_snapshot->'sections','[]'::jsonb))s,
    jsonb_array_elements(coalesce(s.value->'items','[]'::jsonb))i where i.value->>'mediaId'=a.id::text)
   or a.id in(select * from public.coaching_cms_content_media_ids(p.published_snapshot))))));
$function$;

create function public.coaching_guard_promotion_media()returns trigger language plpgsql security definer set search_path='' as $function$
begin
 if new.status='archived' and old.status<>'archived'then
  perform pg_advisory_xact_lock(572401,1);
  if exists(select 1 from public.website_promotions s,jsonb_array_elements(s.published_config->'posters')p where p->>'imageId'=old.id::text)then raise exception 'MEDIA_PUBLIC_IN_USE';end if;
  if exists(select 1 from public.website_promotions s,jsonb_array_elements(s.draft_config->'posters')p where p->>'imageId'=old.id::text)then raise exception 'MEDIA_DRAFT_IN_USE';end if;
 end if;
 return new;
end;$function$;
revoke all on function public.coaching_guard_promotion_media()from public,anon,authenticated;
create trigger guard_promotion_media before update of status on public.media_assets for each row execute function public.coaching_guard_promotion_media();
