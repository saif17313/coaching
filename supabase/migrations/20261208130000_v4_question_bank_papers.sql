-- V4 Slice 2/3: MCQ question bank (rich text + math as validated JSON, immutable versions, private images),
-- Smart Scan import drafts, randomized paper sets with immutable option mappings, set QR tokens, answer keys and
-- the optional manual grading assistant. Additive only; RLS on with no client grants; SECURITY DEFINER RPCs.
-- No answer-sheet recognition exists anywhere: the set QR only identifies a saved set.

------------------------------------------------------------------------------------------------------
-- Content schema. Rich text document v1: {v:1,blocks:[{t:'p',c:[inline]}|{t:'ul'|'ol',items:[[inline]]}]}
-- inline: {t:'text',v,m:[b|i|u|h|sup|sub]} | {t:'math',v:<restricted LaTeX>} | {t:'br'}
------------------------------------------------------------------------------------------------------
create function public.coaching_rich_inline_schema() returns jsonb language sql immutable set search_path='' as $fn$
 select $s${"type":"object","additionalProperties":false,"required":["t"],"properties":{"t":{"type":"string","enum":["text","math","br"]},
  "v":{"type":"string","maxLength":2000},"m":{"type":"array","maxItems":6,"items":{"type":"string","enum":["b","i","u","h","sup","sub"]}}}}$s$::jsonb $fn$;
create function public.coaching_rich_doc_schema() returns jsonb language sql immutable set search_path='' as $fn$
 select pg_catalog.jsonb_build_object('type','object','additionalProperties',false,'required',pg_catalog.jsonb_build_array('v','blocks'),'properties',pg_catalog.jsonb_build_object(
  'v',pg_catalog.jsonb_build_object('type','integer','enum',pg_catalog.jsonb_build_array(1)),
  'blocks',pg_catalog.jsonb_build_object('type','array','maxItems',40,'items',pg_catalog.jsonb_build_object('type','object','additionalProperties',false,'required',pg_catalog.jsonb_build_array('t'),
   'properties',pg_catalog.jsonb_build_object('t',pg_catalog.jsonb_build_object('type','string','enum',pg_catalog.jsonb_build_array('p','ul','ol')),
    'c',pg_catalog.jsonb_build_object('type','array','maxItems',200,'items',public.coaching_rich_inline_schema()),
    'items',pg_catalog.jsonb_build_object('type','array','maxItems',30,'items',pg_catalog.jsonb_build_object('type','array','maxItems',200,'items',public.coaching_rich_inline_schema())))))));
$fn$;
create function public.coaching_question_content_schema() returns jsonb language sql immutable set search_path='' as $fn$
 with d as (select public.coaching_rich_doc_schema() doc),
 media as (select $m${"type":"object","additionalProperties":false,"required":["id","alt"],"properties":{"id":{"type":"string","pattern":"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$"},"alt":{"type":"string","maxLength":200},"caption":{"type":"string","maxLength":200}}}$m$::jsonb m)
 select pg_catalog.jsonb_build_object('type','object','additionalProperties',false,'required',pg_catalog.jsonb_build_array('stem','options','answer'),'properties',pg_catalog.jsonb_build_object(
  'stimulus',(select doc from d),'stimulusMedia',pg_catalog.jsonb_build_object('type','array','maxItems',4,'items',(select m from media)),
  'stem',(select doc from d),'stemMedia',pg_catalog.jsonb_build_object('type','array','maxItems',2,'items',(select m from media)),
  'options',pg_catalog.jsonb_build_object('type','array','minItems',4,'maxItems',4,'items',pg_catalog.jsonb_build_object('type','object','additionalProperties',false,'required',pg_catalog.jsonb_build_array('id','body'),
   'properties',pg_catalog.jsonb_build_object('id',pg_catalog.jsonb_build_object('type','string','enum',pg_catalog.jsonb_build_array('a','b','c','d')),'body',(select doc from d),
    'media',(select m from media)))),
  'answer',pg_catalog.jsonb_build_object('type','string','enum',pg_catalog.jsonb_build_array('a','b','c','d','')),
  'answerSource',pg_catalog.jsonb_build_object('type','string','enum',pg_catalog.jsonb_build_array('teacher','printed_key')),
  'explanation',(select doc from d),'lockOptions',pg_catalog.jsonb_build_object('type','boolean')));
$fn$;
revoke all on function public.coaching_rich_inline_schema(),public.coaching_rich_doc_schema(),public.coaching_question_content_schema() from public,anon,authenticated;

-- Plain text of a rich document (text + math source), used for duplicate detection and search.
create function public.coaching_rich_plain(p_doc jsonb) returns text language sql immutable set search_path='' as $fn$
 select coalesce(pg_catalog.string_agg(coalesce(i->>'v',''),' '),'') from (
  select i from pg_catalog.jsonb_array_elements(coalesce(p_doc->'blocks','[]'::jsonb)) b, pg_catalog.jsonb_array_elements(coalesce(b->'c','[]'::jsonb)) i
  union all
  select i from pg_catalog.jsonb_array_elements(coalesce(p_doc->'blocks','[]'::jsonb)) b, pg_catalog.jsonb_array_elements(coalesce(b->'items','[]'::jsonb)) li, pg_catalog.jsonb_array_elements(li) i) x;
$fn$;
create function public.coaching_norm_text(p text) returns text language sql immutable set search_path='' as $fn$
 select pg_catalog.lower(pg_catalog.regexp_replace(pg_catalog.translate(coalesce(p,''),'০১২৩৪৫৬৭৮৯','0123456789'),'[[:space:][:punct:]।]+','','g'));
$fn$;
revoke all on function public.coaching_rich_plain(jsonb),public.coaching_norm_text(text) from public,anon,authenticated;

-- Readiness problems of a content object (empty array = complete). Answer confirmation is checked separately.
create function public.coaching_question_issues(p_content jsonb) returns text[] language plpgsql immutable set search_path='' as $fn$
declare issues text[]:='{}';ids text[];bodies text[];
begin
 if pg_catalog.btrim(public.coaching_rich_plain(p_content->'stem'))='' and jsonb_array_length(coalesce(p_content->'stemMedia','[]'::jsonb))=0 then issues:=pg_catalog.array_append(issues,'STEM_EMPTY'::text);end if;
 select pg_catalog.array_agg(o->>'id' order by o->>'id'),pg_catalog.array_agg(public.coaching_norm_text(public.coaching_rich_plain(o->'body'))||coalesce(o->'media'->>'id',''))
  into ids,bodies from pg_catalog.jsonb_array_elements(p_content->'options') o;
 if ids is distinct from array['a','b','c','d'] then issues:=pg_catalog.array_append(issues,'OPTION_IDS'::text);end if;
 if exists(select 1 from pg_catalog.unnest(bodies) x where x='') then issues:=pg_catalog.array_append(issues,'OPTION_EMPTY'::text);end if;
 if (select count(distinct x) from pg_catalog.unnest(bodies) x where x<>'')<(select count(*) from pg_catalog.unnest(bodies) x where x<>'') then issues:=pg_catalog.array_append(issues,'OPTION_DUPLICATE'::text);end if;
 if coalesce(p_content->>'answer','')='' then issues:=pg_catalog.array_append(issues,'ANSWER_UNSET'::text);end if;
 return issues;
end;$fn$;
revoke all on function public.coaching_question_issues(jsonb) from public,anon,authenticated;

------------------------------------------------------------------------------------------------------
-- Private question images (protected academic storage, never the public CMS gallery).
------------------------------------------------------------------------------------------------------
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
 values('educentre-question-media','educentre-question-media',false,2097152,array['image/jpeg','image/png','image/webp']) on conflict(id) do nothing;
create table public.question_media(
 id uuid primary key,
 storage_key text not null unique,
 content_type text not null check(content_type in ('image/jpeg','image/png','image/webp')),
 size_bytes integer not null check(size_bytes between 1 and 2097152),
 sha256 text not null check(sha256 ~ '^[0-9a-f]{64}$'),
 width integer not null check(width between 1 and 8000),
 height integer not null check(height between 1 and 8000),
 alt text not null default '' check(char_length(alt)<=200),
 created_by uuid not null references public.profiles(id) on delete restrict,
 created_at timestamptz not null default now()
);
alter table public.question_media enable row level security;
revoke all on public.question_media from public,anon,authenticated;
create policy question_media_teacher_insert on storage.objects for insert to authenticated with check(
 bucket_id='educentre-question-media' and public.current_user_is_teacher() and public.coaching_current_user_is_active()
 and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|png|webp)$' and pg_catalog.split_part(name,'/',1)=(select auth.uid())::text);
create policy question_media_teacher_select on storage.objects for select to authenticated using(
 bucket_id='educentre-question-media' and public.current_user_is_teacher());

create function public.coaching_question_media_register(p_id uuid,p_ext text,p_size integer,p_sha256 text,p_width integer,p_height integer,p_alt text,p_operation_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $fn$
declare a uuid:=(select auth.uid());prior record;payload jsonb;result jsonb;key text;ctype text;
begin
 if a is null or not public.current_user_is_teacher() or not public.coaching_current_user_is_active() then raise exception 'FORBIDDEN';end if;
 if p_id is null or p_operation_id is null or p_ext not in ('jpg','png','webp') or p_size not between 1 and 2097152 or p_sha256 !~ '^[0-9a-f]{64}$'
  or p_width not between 1 and 8000 or p_height not between 1 and 8000 or char_length(coalesce(p_alt,''))>200 then raise exception 'INVALID_MEDIA';end if;
 key:=a::text||'/'||p_id::text||'.'||p_ext;ctype:=case p_ext when 'jpg' then 'image/jpeg' when 'png' then 'image/png' else 'image/webp' end;
 payload:=pg_catalog.jsonb_build_object('id',p_id,'key',key,'size',p_size,'sha',p_sha256);
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(a::text),pg_catalog.hashtext(p_operation_id::text));
 select m.operation_type,m.payload,m.result into prior from public.coaching_mutation_receipts m where m.actor_id=a and m.operation_id=p_operation_id for update;
 if found then if prior.operation_type<>'question.media' or prior.payload<>payload then raise exception 'IDEMPOTENCY_CONFLICT';end if;return prior.result;end if;
 if not exists(select 1 from storage.objects where bucket_id='educentre-question-media' and name=key and metadata->>'size'=p_size::text) then raise exception 'MEDIA_STORAGE_NOT_VERIFIED';end if;
 insert into public.question_media(id,storage_key,content_type,size_bytes,sha256,width,height,alt,created_by) values(p_id,key,ctype,p_size,p_sha256,p_width,p_height,pg_catalog.btrim(coalesce(p_alt,'')),a);
 result:=pg_catalog.jsonb_build_object('id',p_id,'width',p_width,'height',p_height);
 insert into public.coaching_mutation_receipts(actor_id,operation_id,operation_type,payload,result) values(a,p_operation_id,'question.media',payload,result);
 return result;
end;$fn$;
revoke all on function public.coaching_question_media_register(uuid,text,integer,text,integer,integer,text,uuid) from public,anon,authenticated;
grant execute on function public.coaching_question_media_register(uuid,text,integer,text,integer,integer,text,uuid) to authenticated;

create function public.coaching_question_media_key(p_id uuid) returns jsonb language plpgsql stable security definer set search_path='' as $fn$
declare r record;
begin
 if (select auth.uid()) is null or not public.current_user_is_teacher() then raise exception 'FORBIDDEN';end if;
 select storage_key,content_type,width,height into r from public.question_media where id=p_id;
 if not found then raise exception 'MEDIA_NOT_FOUND';end if;
 return pg_catalog.jsonb_build_object('key',r.storage_key,'contentType',r.content_type,'width',r.width,'height',r.height);
end;$fn$;
revoke all on function public.coaching_question_media_key(uuid) from public,anon,authenticated;
grant execute on function public.coaching_question_media_key(uuid) to authenticated;

------------------------------------------------------------------------------------------------------
-- Questions with immutable versions.
------------------------------------------------------------------------------------------------------
create table public.question_imports(
 id uuid primary key default gen_random_uuid(),
 batch_id uuid not null references public.batches(id) on delete restrict,
 subject_id uuid not null,
 unit_id uuid references public.syllabus_units(id) on delete restrict,
 language text not null check(language in ('ben+eng','ben','eng')),
 engine text not null check(char_length(engine) between 1 and 80),
 summary jsonb not null default '{}' check(jsonb_typeof(summary)='object' and octet_length(summary::text)<=4000),
 created_by uuid not null references public.profiles(id) on delete restrict,
 created_at timestamptz not null default now(),
 constraint question_import_subject_fk foreign key(subject_id,batch_id) references public.academic_subjects(id,batch_id) on delete restrict
);
create table public.question_items(
 id uuid primary key default gen_random_uuid(),
 batch_id uuid not null references public.batches(id) on delete restrict,
 subject_id uuid not null,
 unit_id uuid references public.syllabus_units(id) on delete restrict,
 status text not null default 'draft' check(status in ('draft','active','archived')),
 current_version integer not null default 1 check(current_version>0),
 difficulty text check(difficulty is null or difficulty in ('easy','medium','hard')),
 marks numeric(5,2) not null default 1 check(marks>0 and marks<=100),
 source text not null default '' check(char_length(source)<=160),
 language text not null default 'ben+eng' check(language in ('ben+eng','ben','eng')),
 origin text not null default 'manual' check(origin in ('manual','scan')),
 import_id uuid references public.question_imports(id) on delete restrict,
 ready boolean not null default false,
 norm_hash text not null default '',
 created_by uuid not null references public.profiles(id) on delete restrict,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 constraint question_subject_fk foreign key(subject_id,batch_id) references public.academic_subjects(id,batch_id) on delete restrict,
 constraint question_active_ready check(status<>'active' or ready)
);
create index question_items_scope on public.question_items(batch_id,subject_id,unit_id,status);
create index question_items_hash on public.question_items(subject_id,norm_hash);
create table public.question_versions(
 id uuid primary key default gen_random_uuid(),
 question_id uuid not null references public.question_items(id) on delete restrict,
 version integer not null check(version>0),
 content jsonb not null,
 answer_confirmed boolean not null default false,
 content_hash text not null,
 created_by uuid not null references public.profiles(id) on delete restrict,
 created_at timestamptz not null default now(),
 constraint question_version_unique unique(question_id,version),
 constraint question_version_size check(octet_length(content::text)<=60000)
);
alter table public.question_imports enable row level security;
alter table public.question_items enable row level security;
alter table public.question_versions enable row level security;
revoke all on public.question_imports,public.question_items,public.question_versions from public,anon,authenticated;

create function public.coaching_question_norm_hash(p_content jsonb) returns text language sql immutable set search_path='' as $fn$
 select pg_catalog.md5(public.coaching_norm_text(public.coaching_rich_plain(p_content->'stem'))||'|'||coalesce((select pg_catalog.string_agg(x,'|' order by x) from (
  select public.coaching_norm_text(public.coaching_rich_plain(o->'body')) x from pg_catalog.jsonb_array_elements(p_content->'options') o) y),''));
$fn$;
revoke all on function public.coaching_question_norm_hash(jsonb) from public,anon,authenticated;

-- Validates content and media references for the acting teacher; raises on invalid structure.
create function public.coaching_question_validate(p_content jsonb) returns void language plpgsql stable security definer set search_path='' as $fn$
declare mid text;
begin
 if p_content is null or jsonb_typeof(p_content)<>'object' or octet_length(p_content::text)>60000
  or not extensions.jsonb_matches_schema(public.coaching_question_content_schema()::json,p_content) then raise exception 'INVALID_QUESTION';end if;
 if exists(select 1 from pg_catalog.jsonb_array_elements(p_content->'options') o group by o->>'id' having count(*)>1) then raise exception 'INVALID_QUESTION';end if;
 for mid in select x->>'id' from pg_catalog.jsonb_array_elements(coalesce(p_content->'stimulusMedia','[]')||coalesce(p_content->'stemMedia','[]')) x
   union all select o->'media'->>'id' from pg_catalog.jsonb_array_elements(p_content->'options') o where o ? 'media' loop
  if not exists(select 1 from public.question_media where id=mid::uuid) then raise exception 'MEDIA_NOT_FOUND';end if;
 end loop;
end;$fn$;
revoke all on function public.coaching_question_validate(jsonb) from public,anon,authenticated;

create function public.coaching_question_json(p_id uuid,p_full boolean) returns jsonb language plpgsql stable security definer set search_path='' as $fn$
begin
 return (select pg_catalog.jsonb_build_object('id',q.id,'batchId',q.batch_id,'subjectId',q.subject_id,'subject',coalesce(s.title,''),'unitId',q.unit_id,'unit',coalesce(u.title,''),
  'status',q.status,'version',q.current_version,'difficulty',q.difficulty,'marks',q.marks,'source',q.source,'language',q.language,'origin',q.origin,'ready',q.ready,
  'answerConfirmed',v.answer_confirmed,'issues',pg_catalog.to_jsonb(public.coaching_question_issues(v.content)),'content',v.content,'updatedAt',q.updated_at,'createdAt',q.created_at,
  'usedInPapers',(select count(distinct ps.paper_id) from public.paper_set_items i join public.paper_sets ps on ps.id=i.set_id where i.question_id=q.id),
  'versions',case when p_full then (select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('version',x.version,'createdAt',x.created_at,'answerConfirmed',x.answer_confirmed) order by x.version desc)
    from public.question_versions x where x.question_id=q.id) end)
 from public.question_items q join public.question_versions v on v.question_id=q.id and v.version=q.current_version
 left join public.academic_subjects s on s.id=q.subject_id left join public.syllabus_units u on u.id=q.unit_id where q.id=p_id);
end;$fn$;
revoke all on function public.coaching_question_json(uuid,boolean) from public,anon,authenticated;

-- Teacher commands: create | update (new immutable version) | status | duplicate.
create function public.coaching_question_write(p_action text,p_question_id uuid,p_data jsonb,p_expected_version integer,p_operation_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $fn$
declare a uuid:=(select auth.uid());prior record;payload jsonb;result jsonb;q public.question_items%rowtype;qid uuid;v_content jsonb;v_confirmed boolean;v_ready boolean;
 v_batch uuid;v_subject uuid;v_unit uuid;v_status text;cfg jsonb:=public.coaching_setting('questionBank');dupes jsonb;nh text;
begin
 if a is null or not public.current_user_is_teacher() or not public.coaching_current_user_is_active() then raise exception 'FORBIDDEN';end if;
 if not coalesce((cfg->>'enabled')::boolean,true) then raise exception 'QUESTION_BANK_DISABLED';end if;
 if p_operation_id is null or p_action not in ('create','update','status','duplicate') or p_data is null or jsonb_typeof(p_data)<>'object' or octet_length(p_data::text)>64000 then raise exception 'INVALID_QUESTION';end if;
 payload:=pg_catalog.jsonb_build_object('action',p_action,'questionId',p_question_id,'data',p_data,'version',p_expected_version);
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(a::text),pg_catalog.hashtext(p_operation_id::text));
 select m.operation_type,m.payload,m.result into prior from public.coaching_mutation_receipts m where m.actor_id=a and m.operation_id=p_operation_id for update;
 if found then if prior.operation_type<>'question.write' or prior.payload<>payload then raise exception 'IDEMPOTENCY_CONFLICT';end if;return prior.result;end if;
 if exists(select 1 from pg_catalog.jsonb_object_keys(p_data) k where k not in ('batchId','subjectId','unitId','difficulty','marks','source','language','content','answerConfirmed','status')) then raise exception 'INVALID_QUESTION';end if;
 if p_action<>'create' then
  select * into q from public.question_items where id=p_question_id for update;
  if not found then raise exception 'QUESTION_NOT_FOUND';end if;
  if p_action in ('update','status') and p_expected_version is distinct from q.current_version then raise exception 'QUESTION_VERSION_CONFLICT';end if;
 end if;
 if p_action in ('create','update','duplicate') then
  v_content:=case when p_action='duplicate' then (select content from public.question_versions where question_id=q.id and version=q.current_version) else p_data->'content' end;
  perform public.coaching_question_validate(v_content);
  v_confirmed:=case when p_action='duplicate' then (select answer_confirmed from public.question_versions where question_id=q.id and version=q.current_version)
   else coalesce((p_data->>'answerConfirmed')::boolean,false) end;
  if coalesce(v_content->>'answer','')='' then v_confirmed:=false;end if;
  v_ready:=pg_catalog.cardinality(public.coaching_question_issues(v_content))=0 and v_confirmed;
  v_batch:=case when p_action='create' then (p_data->>'batchId')::uuid else q.batch_id end;
  v_subject:=case when p_action='create' then (p_data->>'subjectId')::uuid else q.subject_id end;
  v_unit:=case when p_data ? 'unitId' then nullif(p_data->>'unitId','')::uuid when p_action<>'create' then q.unit_id end;
  if v_batch is null or v_subject is null or not exists(select 1 from public.academic_subjects where id=v_subject and batch_id=v_batch) then raise exception 'SUBJECT_NOT_FOUND';end if;
  if v_unit is not null and not exists(select 1 from public.syllabus_units where id=v_unit and subject_id=v_subject) then raise exception 'UNIT_NOT_FOUND';end if;
  if (p_data ? 'difficulty' and nullif(p_data->>'difficulty','') is not null and p_data->>'difficulty' not in ('easy','medium','hard'))
   or (p_data ? 'marks' and ((p_data->>'marks')::numeric<=0 or (p_data->>'marks')::numeric>100))
   or char_length(coalesce(p_data->>'source',''))>160 or (p_data ? 'language' and p_data->>'language' not in ('ben+eng','ben','eng')) then raise exception 'INVALID_QUESTION';end if;
  v_status:=coalesce(p_data->>'status',case when p_action='update' then q.status else 'draft' end);
  if v_status not in ('draft','active') then raise exception 'INVALID_QUESTION';end if;
  if v_status='active' and not v_ready then raise exception 'QUESTION_NOT_READY';end if;
  nh:=public.coaching_question_norm_hash(v_content);
  if p_action in ('create','duplicate') then
   insert into public.question_items(batch_id,subject_id,unit_id,status,difficulty,marks,source,language,origin,ready,norm_hash,created_by)
    values(v_batch,v_subject,v_unit,case when p_action='duplicate' then 'draft' else v_status end,
     case when p_action='duplicate' then q.difficulty else nullif(p_data->>'difficulty','') end,
     case when p_action='duplicate' then q.marks else coalesce((p_data->>'marks')::numeric,1) end,
     case when p_action='duplicate' then q.source else pg_catalog.btrim(coalesce(p_data->>'source','')) end,
     case when p_action='duplicate' then q.language else coalesce(p_data->>'language','ben+eng') end,'manual',v_ready,nh,a) returning id into qid;
   insert into public.question_versions(question_id,version,content,answer_confirmed,content_hash,created_by) values(qid,1,v_content,v_confirmed,pg_catalog.md5(v_content::text),a);
  else
   qid:=q.id;
   insert into public.question_versions(question_id,version,content,answer_confirmed,content_hash,created_by) values(qid,q.current_version+1,v_content,v_confirmed,pg_catalog.md5(v_content::text),a);
   update public.question_items set current_version=q.current_version+1,unit_id=v_unit,status=v_status,ready=v_ready,norm_hash=nh,
    difficulty=case when p_data ? 'difficulty' then nullif(p_data->>'difficulty','') else q.difficulty end,
    marks=coalesce((p_data->>'marks')::numeric,q.marks),source=coalesce(pg_catalog.btrim(p_data->>'source'),q.source),language=coalesce(p_data->>'language',q.language),
    updated_at=pg_catalog.now() where id=qid;
  end if;
 else
  v_status:=p_data->>'status';
  if v_status not in ('draft','active','archived') or exists(select 1 from pg_catalog.jsonb_object_keys(p_data) k where k<>'status') then raise exception 'INVALID_QUESTION';end if;
  if v_status='active' and not q.ready then raise exception 'QUESTION_NOT_READY';end if;
  update public.question_items set status=v_status,updated_at=pg_catalog.now() where id=q.id;qid:=q.id;nh:=q.norm_hash;
 end if;
 select coalesce(pg_catalog.jsonb_agg(x.id),'[]'::jsonb) into dupes from (select o.id from public.question_items o where o.subject_id=coalesce(v_subject,q.subject_id) and o.norm_hash=nh and nh<>'' and o.id<>qid and o.status<>'archived' limit 5) x;
 result:=pg_catalog.jsonb_build_object('id',qid,'action',p_action,'version',(select current_version from public.question_items where id=qid),'ready',(select ready from public.question_items where id=qid),
  'status',(select status from public.question_items where id=qid),'possibleDuplicates',dupes);
 insert into public.audit_logs(actor_id,action,entity_id,details) values(a,'question.'||p_action,qid,pg_catalog.jsonb_build_object('version',result->'version','status',result->'status'));
 insert into public.coaching_mutation_receipts(actor_id,operation_id,operation_type,payload,result) values(a,p_operation_id,'question.write',payload,result);
 return result;
end;$fn$;
revoke all on function public.coaching_question_write(text,uuid,jsonb,integer,uuid) from public,anon,authenticated;
grant execute on function public.coaching_question_write(text,uuid,jsonb,integer,uuid) to authenticated;

create function public.coaching_question_list(p_batch_id uuid,p_subject_id uuid,p_unit_id uuid,p_status text,p_ready text,p_search text,p_limit integer,p_offset integer)
returns jsonb language plpgsql stable security definer set search_path='' as $fn$
declare s text:=public.coaching_norm_text(coalesce(p_search,''));
begin
 if (select auth.uid()) is null or not public.current_user_is_teacher() then raise exception 'FORBIDDEN';end if;
 if p_batch_id is null or p_limit not between 1 and 100 or p_offset<0 or coalesce(p_status,'') not in ('','draft','active','archived') or coalesce(p_ready,'') not in ('','ready','incomplete') then raise exception 'INVALID_FILTER';end if;
 return pg_catalog.jsonb_build_object('total',(select count(*) from public.question_items q join public.question_versions v on v.question_id=q.id and v.version=q.current_version
   where q.batch_id=p_batch_id and (p_subject_id is null or q.subject_id=p_subject_id) and (p_unit_id is null or q.unit_id=p_unit_id)
   and (coalesce(p_status,'')='' and q.status<>'archived' or q.status=p_status) and (coalesce(p_ready,'')='' or q.ready=(p_ready='ready'))
   and (s='' or public.coaching_norm_text(public.coaching_rich_plain(v.content->'stem')) like '%'||s||'%')),
  'questions',coalesce((select pg_catalog.jsonb_agg(public.coaching_question_json(x.id,false) order by x.updated_at desc) from (
   select q.id,q.updated_at from public.question_items q join public.question_versions v on v.question_id=q.id and v.version=q.current_version
   where q.batch_id=p_batch_id and (p_subject_id is null or q.subject_id=p_subject_id) and (p_unit_id is null or q.unit_id=p_unit_id)
   and (coalesce(p_status,'')='' and q.status<>'archived' or q.status=p_status) and (coalesce(p_ready,'')='' or q.ready=(p_ready='ready'))
   and (s='' or public.coaching_norm_text(public.coaching_rich_plain(v.content->'stem')) like '%'||s||'%')
   order by q.updated_at desc limit p_limit offset p_offset) x),'[]'::jsonb),
  'counts',(select pg_catalog.jsonb_build_object('active',count(*) filter(where status='active'),'draft',count(*) filter(where status='draft'),'incomplete',count(*) filter(where not ready and status<>'archived'))
   from public.question_items where batch_id=p_batch_id and (p_subject_id is null or subject_id=p_subject_id)));
end;$fn$;
revoke all on function public.coaching_question_list(uuid,uuid,uuid,text,text,text,integer,integer) from public,anon,authenticated;
grant execute on function public.coaching_question_list(uuid,uuid,uuid,text,text,text,integer,integer) to authenticated;

create function public.coaching_question_get(p_question_id uuid) returns jsonb language plpgsql stable security definer set search_path='' as $fn$
declare r jsonb;
begin
 if (select auth.uid()) is null or not public.current_user_is_teacher() then raise exception 'FORBIDDEN';end if;
 r:=public.coaching_question_json(p_question_id,true);if r is null then raise exception 'QUESTION_NOT_FOUND';end if;return r;
end;$fn$;
revoke all on function public.coaching_question_get(uuid) from public,anon,authenticated;
grant execute on function public.coaching_question_get(uuid) to authenticated;

-- Duplicate candidates for a list of contents (import preview). Same subject, not archived.
create function public.coaching_question_duplicates(p_subject_id uuid,p_contents jsonb) returns jsonb language plpgsql stable security definer set search_path='' as $fn$
begin
 if (select auth.uid()) is null or not public.current_user_is_teacher() then raise exception 'FORBIDDEN';end if;
 if p_subject_id is null or jsonb_typeof(p_contents)<>'array' or jsonb_array_length(p_contents)>100 then raise exception 'INVALID_FILTER';end if;
 return coalesce((select pg_catalog.jsonb_agg(coalesce((select pg_catalog.jsonb_agg(q.id) from public.question_items q where q.subject_id=p_subject_id and q.status<>'archived'
   and q.norm_hash=public.coaching_question_norm_hash(c) and public.coaching_norm_text(public.coaching_rich_plain(c->'stem'))<>''),'[]'::jsonb) order by n)
  from pg_catalog.jsonb_array_elements(p_contents) with ordinality t(c,n)),'[]'::jsonb);
end;$fn$;
revoke all on function public.coaching_question_duplicates(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.coaching_question_duplicates(uuid,jsonb) to authenticated;

-- Smart Scan import: reviewed items become drafts (never published). Items whose answer was not confirmed
-- stay incomplete and cannot enter paper generation. Idempotent per operation id; per-item results returned.
create function public.coaching_question_import(p_batch_id uuid,p_subject_id uuid,p_unit_id uuid,p_items jsonb,p_meta jsonb,p_operation_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $fn$
declare a uuid:=(select auth.uid());prior record;payload jsonb;result jsonb;cfg jsonb:=public.coaching_setting('smartScan');imp uuid;it jsonb;n integer:=0;qid uuid;
 v_content jsonb;v_confirmed boolean;v_ready boolean;v_unit uuid;results jsonb:='[]'::jsonb;created integer:=0;
begin
 if a is null or not public.current_user_is_teacher() or not public.coaching_current_user_is_active() then raise exception 'FORBIDDEN';end if;
 if not coalesce((cfg->>'enabled')::boolean,true) or not coalesce((public.coaching_setting('questionBank')->>'enabled')::boolean,true) then raise exception 'SMART_SCAN_DISABLED';end if;
 if p_operation_id is null or p_batch_id is null or p_subject_id is null or jsonb_typeof(p_items)<>'array' or jsonb_array_length(p_items) not between 1 and 60
  or jsonb_typeof(p_meta)<>'object' or octet_length(p_items::text)>600000 then raise exception 'INVALID_IMPORT';end if;
 if exists(select 1 from pg_catalog.jsonb_object_keys(p_meta) k where k not in ('language','engine','pages','source','stats'))
  or coalesce(p_meta->>'language','') not in ('ben+eng','ben','eng') or char_length(coalesce(p_meta->>'engine',''))not between 1 and 80
  or char_length(coalesce(p_meta->>'source',''))>160 or octet_length(coalesce(p_meta->'stats','{}')::text)>3000 then raise exception 'INVALID_IMPORT';end if;
 payload:=pg_catalog.jsonb_build_object('batch',p_batch_id,'subject',p_subject_id,'unit',p_unit_id,'hash',pg_catalog.md5(p_items::text),'meta',p_meta);
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(a::text),pg_catalog.hashtext(p_operation_id::text));
 select m.operation_type,m.payload,m.result into prior from public.coaching_mutation_receipts m where m.actor_id=a and m.operation_id=p_operation_id for update;
 if found then if prior.operation_type<>'question.import' or prior.payload<>payload then raise exception 'IDEMPOTENCY_CONFLICT';end if;return prior.result;end if;
 if not exists(select 1 from public.academic_subjects where id=p_subject_id and batch_id=p_batch_id) then raise exception 'SUBJECT_NOT_FOUND';end if;
 if p_unit_id is not null and not exists(select 1 from public.syllabus_units where id=p_unit_id and subject_id=p_subject_id) then raise exception 'UNIT_NOT_FOUND';end if;
 insert into public.question_imports(batch_id,subject_id,unit_id,language,engine,summary,created_by)
  values(p_batch_id,p_subject_id,p_unit_id,p_meta->>'language',p_meta->>'engine',pg_catalog.jsonb_build_object('pages',p_meta->'pages','items',jsonb_array_length(p_items),'stats',coalesce(p_meta->'stats','{}')),a) returning id into imp;
 for it in select * from pg_catalog.jsonb_array_elements(p_items) loop
  n:=n+1;
  if jsonb_typeof(it)<>'object' or exists(select 1 from pg_catalog.jsonb_object_keys(it) k where k not in ('clientId','content','answerConfirmed','unitId','difficulty','marks')) then raise exception 'INVALID_IMPORT';end if;
  v_content:=it->'content';perform public.coaching_question_validate(v_content);
  v_confirmed:=coalesce((it->>'answerConfirmed')::boolean,false) and coalesce(v_content->>'answer','')<>'';
  v_ready:=pg_catalog.cardinality(public.coaching_question_issues(v_content))=0 and v_confirmed;
  v_unit:=coalesce(nullif(it->>'unitId','')::uuid,p_unit_id);
  if v_unit is not null and not exists(select 1 from public.syllabus_units where id=v_unit and subject_id=p_subject_id) then raise exception 'UNIT_NOT_FOUND';end if;
  if nullif(it->>'difficulty','') is not null and it->>'difficulty' not in ('easy','medium','hard') then raise exception 'INVALID_IMPORT';end if;
  insert into public.question_items(batch_id,subject_id,unit_id,status,difficulty,marks,source,language,origin,import_id,ready,norm_hash,created_by)
   values(p_batch_id,p_subject_id,v_unit,'draft',nullif(it->>'difficulty',''),least(greatest(coalesce((it->>'marks')::numeric,1),0.25),100),pg_catalog.btrim(coalesce(p_meta->>'source','')),
    p_meta->>'language','scan',imp,v_ready,public.coaching_question_norm_hash(v_content),a) returning id into qid;
  insert into public.question_versions(question_id,version,content,answer_confirmed,content_hash,created_by) values(qid,1,v_content,v_confirmed,pg_catalog.md5(v_content::text),a);
  created:=created+1;
  results:=results||pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('clientId',it->>'clientId','id',qid,'ready',v_ready,'issues',pg_catalog.to_jsonb(public.coaching_question_issues(v_content)),'answerConfirmed',v_confirmed));
 end loop;
 result:=pg_catalog.jsonb_build_object('importId',imp,'created',created,'ready',(select count(*) from pg_catalog.jsonb_array_elements(results) r where (r->>'ready')::boolean),'items',results);
 insert into public.audit_logs(actor_id,action,entity_id,details) values(a,'question.import',imp,pg_catalog.jsonb_build_object('created',created,'ready',result->'ready','engine',p_meta->>'engine','language',p_meta->>'language'));
 insert into public.coaching_mutation_receipts(actor_id,operation_id,operation_type,payload,result) values(a,p_operation_id,'question.import',payload,result);
 return result;
end;$fn$;
revoke all on function public.coaching_question_import(uuid,uuid,uuid,jsonb,jsonb,uuid) from public,anon,authenticated;
grant execute on function public.coaching_question_import(uuid,uuid,uuid,jsonb,jsonb,uuid) to authenticated;

------------------------------------------------------------------------------------------------------
-- Papers and sets. Snapshots point at immutable question versions and store the printed option order
-- and the printed correct position, so later question edits never change a saved or printed set.
------------------------------------------------------------------------------------------------------
create table public.exam_papers(
 id uuid primary key default gen_random_uuid(),
 batch_id uuid not null references public.batches(id) on delete restrict,
 subject_id uuid not null,
 exam_id uuid references public.exams(id) on delete restrict,
 title text not null check(char_length(pg_catalog.btrim(title)) between 2 and 160),
 status text not null default 'draft' check(status in ('draft','final','archived')),
 blueprint jsonb not null check(jsonb_typeof(blueprint)='object' and octet_length(blueprint::text)<=20000),
 header jsonb not null check(jsonb_typeof(header)='object' and octet_length(header::text)<=6000),
 seed text not null check(seed ~ '^[0-9a-f]{32}$'),
 created_by uuid not null references public.profiles(id) on delete restrict,
 created_at timestamptz not null default now(),
 finalized_at timestamptz,
 constraint exam_paper_subject_fk foreign key(subject_id,batch_id) references public.academic_subjects(id,batch_id) on delete restrict
);
create index exam_papers_batch on public.exam_papers(batch_id,created_at desc);
create table public.paper_sets(
 id uuid primary key default gen_random_uuid(),
 paper_id uuid not null references public.exam_papers(id) on delete restrict,
 ordinal integer not null check(ordinal between 1 and 500),
 label text not null check(char_length(label) between 1 and 20),
 token text not null unique check(token ~ '^[A-Za-z0-9_-]{40,64}$'),
 code text not null unique check(code ~ '^[A-Z0-9]{10}$'),
 status text not null default 'active' check(status in ('active','revoked')),
 order_hash text not null,
 revoked_at timestamptz,
 revoke_reason text not null default '' check(char_length(revoke_reason)<=300),
 created_at timestamptz not null default now(),
 constraint paper_set_ordinal unique(paper_id,ordinal)
);
create table public.paper_set_items(
 set_id uuid not null references public.paper_sets(id) on delete restrict,
 ordinal integer not null check(ordinal between 1 and 300),
 question_id uuid not null references public.question_items(id) on delete restrict,
 question_version_id uuid not null references public.question_versions(id) on delete restrict,
 option_order text[] not null check(pg_catalog.array_length(option_order,1)=4),
 correct_index smallint not null check(correct_index between 0 and 3),
 marks numeric(5,2) not null check(marks>0),
 primary key(set_id,ordinal),
 constraint paper_item_unique_question unique(set_id,question_id)
);
create table public.paper_gradings(
 id uuid primary key default gen_random_uuid(),
 set_id uuid not null references public.paper_sets(id) on delete restrict,
 exam_id uuid not null references public.exams(id) on delete restrict,
 student_id uuid not null references public.profiles(id) on delete restrict,
 answers text[] not null,
 correct integer not null,wrong integer not null,blank integer not null,
 score numeric(7,2) not null,
 negative_percent integer not null,
 submitted_to_marks boolean not null default false,
 created_by uuid not null references public.profiles(id) on delete restrict,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 constraint paper_grading_one_per_exam unique(exam_id,student_id)
);
alter table public.exam_papers enable row level security;
alter table public.paper_sets enable row level security;
alter table public.paper_set_items enable row level security;
alter table public.paper_gradings enable row level security;
revoke all on public.exam_papers,public.paper_sets,public.paper_set_items,public.paper_gradings from public,anon,authenticated;

create function public.coaching_set_label(p_n integer,p_style text) returns text language plpgsql immutable set search_path='' as $fn$
declare s text:='';n integer:=p_n;
begin
 if p_style='numbers' then return 'Set '||pg_catalog.lpad(p_n::text,2,'0');end if;
 while n>0 loop s:=pg_catalog.chr(65+((n-1)%26))||s;n:=(n-1)/26;end loop;return s;
end;$fn$;
revoke all on function public.coaching_set_label(integer,text) from public,anon,authenticated;

-- Eligible pool overview before generating (ready + active questions only).
create function public.coaching_paper_pool(p_batch_id uuid,p_subject_id uuid) returns jsonb language plpgsql stable security definer set search_path='' as $fn$
begin
 if (select auth.uid()) is null or not public.current_user_is_teacher() then raise exception 'FORBIDDEN';end if;
 return pg_catalog.jsonb_build_object('units',coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('unitId',x.unit_id,'unit',coalesce(u.title,'No chapter'),'ready',x.ready,
   'easy',x.easy,'medium',x.medium,'hard',x.hard,'notReady',x.not_ready) order by u.title nulls last)
  from (select q.unit_id,count(*) filter(where q.status='active' and q.ready) ready,count(*) filter(where q.status='active' and q.ready and q.difficulty='easy') easy,
     count(*) filter(where q.status='active' and q.ready and q.difficulty='medium') medium,count(*) filter(where q.status='active' and q.ready and q.difficulty='hard') hard,
     count(*) filter(where q.status<>'archived' and not (q.status='active' and q.ready)) not_ready
    from public.question_items q where q.batch_id=p_batch_id and q.subject_id=p_subject_id group by q.unit_id) x left join public.syllabus_units u on u.id=x.unit_id),'[]'::jsonb),
  'settings',public.coaching_setting('papers'));
end;$fn$;
revoke all on function public.coaching_paper_pool(uuid,uuid) from public,anon,authenticated;
grant execute on function public.coaching_paper_pool(uuid,uuid) to authenticated;

-- Generate a paper with N sets atomically. data: {batchId,subjectId,examId?,title,unitIds[],count,quotas{unitId:n}?,
-- includeIds[],excludeIds[],setCount,mode('same_pool'|'different_pools'),shuffleOptions,header{date,durationMinutes,fullMarks,instructions,venue}}
create function public.coaching_paper_generate(p_data jsonb,p_operation_id uuid) returns jsonb language plpgsql security definer set search_path='' as $fn$
declare a uuid:=(select auth.uid());prior record;payload jsonb;result jsonb;cfg jsonb:=public.coaching_setting('papers');pid uuid;sid uuid;seed text;v_count integer;v_sets integer;
 v_batch uuid;v_subject uuid;v_mode text;v_shuffle boolean;pool uuid[];chosen uuid[];k integer;salt integer;ohash text;q record;ord integer;opt text[];
 units uuid[];inc uuid[];exc uuid[];avail integer;quota record;fact numeric:=1;
begin
 if a is null or not public.current_user_is_teacher() or not public.coaching_current_user_is_active() then raise exception 'FORBIDDEN';end if;
 if p_operation_id is null or jsonb_typeof(p_data)<>'object' or octet_length(p_data::text)>20000
  or exists(select 1 from pg_catalog.jsonb_object_keys(p_data) x where x not in ('batchId','subjectId','examId','title','unitIds','count','quotas','includeIds','excludeIds','setCount','mode','shuffleOptions','header')) then raise exception 'INVALID_PAPER';end if;
 payload:=pg_catalog.jsonb_build_object('data',p_data);
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(a::text),pg_catalog.hashtext(p_operation_id::text));
 select m.operation_type,m.payload,m.result into prior from public.coaching_mutation_receipts m where m.actor_id=a and m.operation_id=p_operation_id for update;
 if found then if prior.operation_type<>'paper.generate' or prior.payload<>payload then raise exception 'IDEMPOTENCY_CONFLICT';end if;return prior.result;end if;
 v_batch:=(p_data->>'batchId')::uuid;v_subject:=(p_data->>'subjectId')::uuid;v_count:=(p_data->>'count')::integer;v_sets:=(p_data->>'setCount')::integer;
 v_mode:=coalesce(p_data->>'mode','same_pool');v_shuffle:=coalesce((p_data->>'shuffleOptions')::boolean,false);
 if v_batch is null or v_subject is null or not exists(select 1 from public.academic_subjects where id=v_subject and batch_id=v_batch) then raise exception 'SUBJECT_NOT_FOUND';end if;
 if v_count is null or v_count not between 1 and 200 or v_sets is null or v_sets not between 1 and 200 or v_mode not in ('same_pool','different_pools')
  or char_length(pg_catalog.btrim(coalesce(p_data->>'title',''))) not between 2 and 160 then raise exception 'INVALID_PAPER';end if;
 if p_data ? 'examId' and nullif(p_data->>'examId','') is not null and not exists(select 1 from public.exams e where e.id=(p_data->>'examId')::uuid and e.batch_id=v_batch) then raise exception 'EXAM_NOT_FOUND';end if;
 if jsonb_typeof(coalesce(p_data->'header','{}'))<>'object' or exists(select 1 from pg_catalog.jsonb_object_keys(coalesce(p_data->'header','{}')) x where x not in ('date','durationMinutes','fullMarks','instructions','venue'))
  or char_length(coalesce(p_data->'header'->>'instructions',''))>1000 or char_length(coalesce(p_data->'header'->>'venue',''))>120 then raise exception 'INVALID_PAPER';end if;
 select coalesce(pg_catalog.array_agg(x::uuid),'{}') into units from pg_catalog.jsonb_array_elements_text(coalesce(p_data->'unitIds','[]')) x;
 select coalesce(pg_catalog.array_agg(x::uuid),'{}') into inc from pg_catalog.jsonb_array_elements_text(coalesce(p_data->'includeIds','[]')) x;
 select coalesce(pg_catalog.array_agg(x::uuid),'{}') into exc from pg_catalog.jsonb_array_elements_text(coalesce(p_data->'excludeIds','[]')) x;
 seed:=pg_catalog.md5(p_operation_id::text||pg_catalog.clock_timestamp()::text||pg_catalog.gen_random_uuid()::text);
 -- Eligible pool: active, complete and teacher-confirmed questions of this batch/subject (and chosen chapters).
 select coalesce(pg_catalog.array_agg(qp.id),'{}') into pool from public.question_items qp
  where qp.batch_id=v_batch and qp.subject_id=v_subject and qp.status='active' and qp.ready
   and (pg_catalog.cardinality(units)=0 or qp.unit_id=any(units)) and not qp.id=any(exc);
 if exists(select 1 from pg_catalog.unnest(inc) i where not i=any(pool)) then raise exception 'INCLUDED_QUESTION_NOT_ELIGIBLE';end if;
 avail:=pg_catalog.cardinality(pool);
 if avail<v_count or pg_catalog.cardinality(inc)>v_count then raise exception 'INSUFFICIENT_QUESTIONS';end if;
 if v_mode='different_pools' and avail<v_count*least(v_sets,2) then raise exception 'INSUFFICIENT_QUESTIONS';end if;
 for k in 1..least(v_count,20) loop fact:=fact*k;end loop;
 if v_mode='same_pool' and not v_shuffle and v_sets>fact then raise exception 'SETS_EXCEED_PERMUTATIONS';end if;
 insert into public.exam_papers(batch_id,subject_id,exam_id,title,blueprint,header,seed,created_by)
  values(v_batch,v_subject,nullif(p_data->>'examId','')::uuid,pg_catalog.btrim(p_data->>'title'),p_data-'header'-'title',
   coalesce(p_data->'header','{}')||pg_catalog.jsonb_build_object('settings',cfg),seed,a) returning id into pid;
 for k in 1..v_sets loop
  -- Question selection: includes first, then quota per chapter, then fill; deterministic by seed (and set for different pools).
  chosen:=inc;
  if p_data ? 'quotas' and jsonb_typeof(p_data->'quotas')='object' then
   for quota in select key::uuid unit_id,value::integer n from pg_catalog.jsonb_each_text(p_data->'quotas') loop
    chosen:=chosen||coalesce((select pg_catalog.array_agg(t.id) from (select qq.id from public.question_items qq where qq.id=any(pool) and qq.unit_id=quota.unit_id and not qq.id=any(chosen)
     order by pg_catalog.md5(seed||':pool:'||case when v_mode='different_pools' then k else 0 end||':'||qq.id) limit greatest(quota.n-(select count(*) from public.question_items z where z.id=any(inc) and z.unit_id=quota.unit_id),0)) t),'{}');
   end loop;
  end if;
  if pg_catalog.cardinality(chosen)<v_count then
   chosen:=chosen||coalesce((select pg_catalog.array_agg(t.qid0) from (select pq.qid0 from pg_catalog.unnest(pool) pq(qid0) where not pq.qid0=any(chosen)
    order by (case when v_mode='different_pools' then (select count(*) from public.paper_set_items i join public.paper_sets ps on ps.id=i.set_id where ps.paper_id=pid and i.question_id=pq.qid0) else 0 end),
     pg_catalog.md5(seed||':pool:'||case when v_mode='different_pools' then k else 0 end||':'||pq.qid0) limit v_count-pg_catalog.cardinality(chosen)) t),'{}');
  end if;
  if pg_catalog.cardinality(chosen)<>v_count then raise exception 'INSUFFICIENT_QUESTIONS';end if;
  -- Order within the set; re-salt if the same order already exists in this paper (bounded attempts).
  salt:=0;
  loop
   select pg_catalog.md5(pg_catalog.string_agg(x::text,',' order by pg_catalog.md5(seed||':order:'||k||':'||salt||':'||x))) into ohash from pg_catalog.unnest(chosen) x;
   exit when not exists(select 1 from public.paper_sets where paper_id=pid and order_hash=ohash) or salt>=50;
   salt:=salt+1;
  end loop;
  if exists(select 1 from public.paper_sets where paper_id=pid and order_hash=ohash) and not v_shuffle then raise exception 'SETS_EXCEED_PERMUTATIONS';end if;
  insert into public.paper_sets(paper_id,ordinal,label,token,code,order_hash)
   values(pid,k,public.coaching_set_label(k,cfg->>'setLabelStyle'),public.coaching_new_opaque_token(),
    pg_catalog.upper(pg_catalog.substr(pg_catalog.translate(pg_catalog.encode(pg_catalog.uuid_send(pg_catalog.gen_random_uuid()),'base64'),'+/=','XYZ'),1,10)),ohash) returning id into sid;
  ord:=0;
  for q in select qi.id,qi.marks,v.id vid,v.content from pg_catalog.unnest(chosen) x join public.question_items qi on qi.id=x join public.question_versions v on v.question_id=qi.id and v.version=qi.current_version
    order by pg_catalog.md5(seed||':order:'||k||':'||salt||':'||x) loop
   ord:=ord+1;
   if v_shuffle and not coalesce((q.content->>'lockOptions')::boolean,false) then
    select pg_catalog.array_agg(o order by pg_catalog.md5(seed||':opt:'||k||':'||q.id||':'||o)) into opt from pg_catalog.unnest(array['a','b','c','d']) o;
   else opt:=array['a','b','c','d'];end if;
   insert into public.paper_set_items(set_id,ordinal,question_id,question_version_id,option_order,correct_index,marks)
    values(sid,ord,q.id,q.vid,opt,pg_catalog.array_position(opt,q.content->>'answer')-1,q.marks);
  end loop;
 end loop;
 result:=pg_catalog.jsonb_build_object('paperId',pid,'sets',v_sets,'questions',v_count,'available',avail);
 insert into public.audit_logs(actor_id,action,entity_id,details) values(a,'paper.generate',pid,pg_catalog.jsonb_build_object('sets',v_sets,'questions',v_count,'mode',v_mode,'shuffleOptions',v_shuffle));
 insert into public.coaching_mutation_receipts(actor_id,operation_id,operation_type,payload,result) values(a,p_operation_id,'paper.generate',payload,result);
 return result;
end;$fn$;
revoke all on function public.coaching_paper_generate(jsonb,uuid) from public,anon,authenticated;
grant execute on function public.coaching_paper_generate(jsonb,uuid) to authenticated;

create function public.coaching_paper_list(p_batch_id uuid) returns jsonb language plpgsql stable security definer set search_path='' as $fn$
begin
 if (select auth.uid()) is null or not public.current_user_is_teacher() then raise exception 'FORBIDDEN';end if;
 return coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id',p.id,'title',p.title,'status',p.status,'subject',coalesce(s.title,''),'subjectId',p.subject_id,'examId',p.exam_id,
   'createdAt',p.created_at,'finalizedAt',p.finalized_at,'sets',(select count(*) from public.paper_sets x where x.paper_id=p.id),
   'questions',(select count(*) from public.paper_set_items i join public.paper_sets x on x.id=i.set_id where x.paper_id=p.id and x.ordinal=1),'header',p.header) order by p.created_at desc)
  from public.exam_papers p left join public.academic_subjects s on s.id=p.subject_id where p.batch_id=p_batch_id),'[]'::jsonb);
end;$fn$;
revoke all on function public.coaching_paper_list(uuid) from public,anon,authenticated;
grant execute on function public.coaching_paper_list(uuid) to authenticated;

-- Full paper for preview/PDF (Teacher only). Each item carries the printed option order and correct position.
create function public.coaching_paper_get(p_paper_id uuid,p_set_ids uuid[]) returns jsonb language plpgsql stable security definer set search_path='' as $fn$
declare p record;
begin
 if (select auth.uid()) is null or not public.current_user_is_teacher() then raise exception 'FORBIDDEN';end if;
 select * into p from public.exam_papers where id=p_paper_id;if not found then raise exception 'PAPER_NOT_FOUND';end if;
 return pg_catalog.jsonb_build_object('id',p.id,'title',p.title,'status',p.status,'header',p.header,'blueprint',p.blueprint,'createdAt',p.created_at,
  'batch',(select name from public.batches where id=p.batch_id),'subject',(select title from public.academic_subjects where id=p.subject_id),
  'institution',coalesce(nullif(p.header->'settings'->>'headerTitle',''),(select published_content->>'siteTitle' from public.app_settings where id=1),''),
  'exam',(select pg_catalog.jsonb_build_object('id',e.id,'title',e.title,'scheduledAt',e.scheduled_at,'maxMarks',e.max_marks) from public.exams e where e.id=p.exam_id),
  'sets',coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id',s.id,'ordinal',s.ordinal,'label',s.label,'token',s.token,'code',s.code,'status',s.status,
    'items',(select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('n',i.ordinal,'questionId',i.question_id,'version',v.version,'optionOrder',pg_catalog.to_jsonb(i.option_order),
      'correctIndex',i.correct_index,'marks',i.marks,'content',v.content) order by i.ordinal) from public.paper_set_items i join public.question_versions v on v.id=i.question_version_id where i.set_id=s.id))
   order by s.ordinal) from public.paper_sets s where s.paper_id=p.id and (p_set_ids is null or s.id=any(p_set_ids))),'[]'::jsonb));
end;$fn$;
revoke all on function public.coaching_paper_get(uuid,uuid[]) from public,anon,authenticated;
grant execute on function public.coaching_paper_get(uuid,uuid[]) to authenticated;

create function public.coaching_paper_status(p_paper_id uuid,p_status text,p_operation_id uuid) returns jsonb language plpgsql security definer set search_path='' as $fn$
declare a uuid:=(select auth.uid());prior record;payload jsonb;result jsonb;p record;
begin
 if a is null or not public.current_user_is_teacher() or not public.coaching_current_user_is_active() then raise exception 'FORBIDDEN';end if;
 if p_paper_id is null or p_operation_id is null or p_status not in ('final','archived') then raise exception 'INVALID_PAPER';end if;
 payload:=pg_catalog.jsonb_build_object('paperId',p_paper_id,'status',p_status);
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(a::text),pg_catalog.hashtext(p_operation_id::text));
 select m.operation_type,m.payload,m.result into prior from public.coaching_mutation_receipts m where m.actor_id=a and m.operation_id=p_operation_id for update;
 if found then if prior.operation_type<>'paper.status' or prior.payload<>payload then raise exception 'IDEMPOTENCY_CONFLICT';end if;return prior.result;end if;
 select * into p from public.exam_papers where id=p_paper_id for update;if not found then raise exception 'PAPER_NOT_FOUND';end if;
 if p.status=p_status or (p.status='archived') then raise exception 'INVALID_PAPER_TRANSITION';end if;
 update public.exam_papers set status=p_status,finalized_at=case when p_status='final' then pg_catalog.now() else finalized_at end where id=p_paper_id;
 result:=pg_catalog.jsonb_build_object('paperId',p_paper_id,'status',p_status);
 insert into public.audit_logs(actor_id,action,entity_id,details) values(a,'paper.'||p_status,p_paper_id,payload);
 insert into public.coaching_mutation_receipts(actor_id,operation_id,operation_type,payload,result) values(a,p_operation_id,'paper.status',payload,result);
 return result;
end;$fn$;
revoke all on function public.coaching_paper_status(uuid,text,uuid) from public,anon,authenticated;
grant execute on function public.coaching_paper_status(uuid,text,uuid) to authenticated;

create function public.coaching_paper_set_revoke(p_set_id uuid,p_reason text,p_operation_id uuid) returns jsonb language plpgsql security definer set search_path='' as $fn$
declare a uuid:=(select auth.uid());prior record;payload jsonb;result jsonb;r text:=pg_catalog.btrim(coalesce(p_reason,''));
begin
 if a is null or not public.current_user_is_teacher() or not public.coaching_current_user_is_active() then raise exception 'FORBIDDEN';end if;
 if p_set_id is null or p_operation_id is null or char_length(r) not between 3 and 300 then raise exception 'INVALID_INPUT';end if;
 payload:=pg_catalog.jsonb_build_object('setId',p_set_id,'reason',r);
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(a::text),pg_catalog.hashtext(p_operation_id::text));
 select m.operation_type,m.payload,m.result into prior from public.coaching_mutation_receipts m where m.actor_id=a and m.operation_id=p_operation_id for update;
 if found then if prior.operation_type<>'paper.set.revoke' or prior.payload<>payload then raise exception 'IDEMPOTENCY_CONFLICT';end if;return prior.result;end if;
 update public.paper_sets set status='revoked',revoked_at=pg_catalog.now(),revoke_reason=r where id=p_set_id and status='active';
 if not found then raise exception 'NOT_FOUND';end if;
 result:=pg_catalog.jsonb_build_object('setId',p_set_id,'status','revoked');
 insert into public.audit_logs(actor_id,action,entity_id,details) values(a,'paper.set.revoke',p_set_id,payload);
 insert into public.coaching_mutation_receipts(actor_id,operation_id,operation_type,payload,result) values(a,p_operation_id,'paper.set.revoke',payload,result);
 return result;
end;$fn$;
revoke all on function public.coaching_paper_set_revoke(uuid,text,uuid) from public,anon,authenticated;
grant execute on function public.coaching_paper_set_revoke(uuid,text,uuid) to authenticated;

-- Public scan of a set QR: limited, non-sensitive verification only. Never any answer data.
create function public.coaching_public_verify_paper_set(p_token text) returns jsonb language plpgsql stable security definer set search_path='' as $fn$
declare r record;inst text:=coalesce((select published_content->>'siteTitle' from public.app_settings where id=1),'');
begin
 if p_token is null or p_token !~ '^[A-Za-z0-9_-]{40,64}$' then return pg_catalog.jsonb_build_object('status','invalid','institution',inst);end if;
 select s.status,s.label,s.code into r from public.paper_sets s where s.token=p_token;
 if not found then return pg_catalog.jsonb_build_object('status','invalid','institution',inst);end if;
 return pg_catalog.jsonb_build_object('status',case when r.status='active' then 'valid' else 'revoked' end,'institution',inst,'setLabel',r.label,'setCode',r.code);
end;$fn$;
revoke all on function public.coaching_public_verify_paper_set(text) from public,anon,authenticated;
grant execute on function public.coaching_public_verify_paper_set(text) to anon,authenticated;

-- Teacher answer key of exactly one set, by QR token or human-readable set code.
create function public.coaching_paper_set_key(p_token text,p_code text) returns jsonb language plpgsql stable security definer set search_path='' as $fn$
declare s record;
begin
 if (select auth.uid()) is null or not public.current_user_is_teacher() then raise exception 'FORBIDDEN';end if;
 select ps.*,p.title,p.status paper_status,p.exam_id,p.batch_id into s from public.paper_sets ps join public.exam_papers p on p.id=ps.paper_id
  where (p_token is not null and ps.token=p_token) or (p_code is not null and ps.code=pg_catalog.upper(pg_catalog.btrim(p_code)));
 if not found then raise exception 'SET_NOT_FOUND';end if;
 return pg_catalog.jsonb_build_object('setId',s.id,'paperId',s.paper_id,'title',s.title,'label',s.label,'code',s.code,'status',s.status,'paperStatus',s.paper_status,'examId',s.exam_id,'batchId',s.batch_id,
  'settings',public.coaching_setting('papers'),
  'items',(select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('n',i.ordinal,'correctIndex',i.correct_index,'marks',i.marks,'optionOrder',pg_catalog.to_jsonb(i.option_order),
     'correctBody',(select o->'body' from pg_catalog.jsonb_array_elements(v.content->'options') o where o->>'id'=v.content->>'answer'),'explanation',v.content->'explanation','stem',v.content->'stem') order by i.ordinal)
   from public.paper_set_items i join public.question_versions v on v.id=i.question_version_id where i.set_id=s.id));
end;$fn$;
revoke all on function public.coaching_paper_set_key(text,text) from public,anon,authenticated;
grant execute on function public.coaching_paper_set_key(text,text) to authenticated;

-- Optional manual grading assistant: the teacher copies the Student's choices from paper (display index 0..3 or
-- -1 blank). Score from the immutable set key; negative marking from settings. Saved separately; only when
-- p_submit is true it is sent to the existing exam marks draft (coaching_record_exam_attendance), never published.
create function public.coaching_paper_grade(p_set_id uuid,p_exam_id uuid,p_student_id uuid,p_answers integer[],p_submit boolean,p_operation_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $fn$
declare a uuid:=(select auth.uid());prior record;payload jsonb;result jsonb;cfg jsonb:=public.coaching_setting('papers');neg integer;n integer;i record;
 c integer:=0;w integer:=0;b integer:=0;score numeric:=0;maxm numeric;g record;
begin
 if a is null or not public.current_user_is_teacher() or not public.coaching_current_user_is_active() then raise exception 'FORBIDDEN';end if;
 if not coalesce((cfg->>'manualGrading')::boolean,true) then raise exception 'GRADING_DISABLED';end if;
 if p_set_id is null or p_exam_id is null or p_student_id is null or p_operation_id is null or p_answers is null then raise exception 'INVALID_GRADING';end if;
 payload:=pg_catalog.jsonb_build_object('setId',p_set_id,'examId',p_exam_id,'studentId',p_student_id,'answers',pg_catalog.to_jsonb(p_answers),'submit',coalesce(p_submit,false));
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(a::text),pg_catalog.hashtext(p_operation_id::text));
 select m.operation_type,m.payload,m.result into prior from public.coaching_mutation_receipts m where m.actor_id=a and m.operation_id=p_operation_id for update;
 if found then if prior.operation_type<>'paper.grade' or prior.payload<>payload then raise exception 'IDEMPOTENCY_CONFLICT';end if;return prior.result;end if;
 select count(*) into n from public.paper_set_items where set_id=p_set_id;
 if n=0 then raise exception 'SET_NOT_FOUND';end if;
 if pg_catalog.cardinality(p_answers)<>n or exists(select 1 from pg_catalog.unnest(p_answers) x where x not between -1 and 3) then raise exception 'INVALID_GRADING';end if;
 select max_marks into maxm from public.exams where id=p_exam_id and batch_id=(select p.batch_id from public.exam_papers p join public.paper_sets s on s.paper_id=p.id where s.id=p_set_id);
 if not found then raise exception 'EXAM_NOT_FOUND';end if;
 if not exists(select 1 from public.enrollments where student_id=p_student_id and batch_id=(select batch_id from public.exams where id=p_exam_id)) then raise exception 'STUDENT_NOT_ENROLLED';end if;
 neg:=coalesce((cfg->>'negativeMarkPercent')::integer,0);
 for i in select ordinal,correct_index,marks from public.paper_set_items where set_id=p_set_id order by ordinal loop
  if p_answers[i.ordinal]=-1 then b:=b+1;elsif p_answers[i.ordinal]=i.correct_index then c:=c+1;score:=score+i.marks;else w:=w+1;score:=score-i.marks*neg/100.0;end if;
 end loop;
 score:=greatest(pg_catalog.round(score,2),0);
 if score>maxm then raise exception 'MARKS_EXCEED_MAX';end if;
 select * into g from public.paper_gradings where exam_id=p_exam_id and student_id=p_student_id for update;
 if found and g.submitted_to_marks then raise exception 'GRADING_ALREADY_SUBMITTED';end if;
 insert into public.paper_gradings(set_id,exam_id,student_id,answers,correct,wrong,blank,score,negative_percent,submitted_to_marks,created_by)
  values(p_set_id,p_exam_id,p_student_id,(select pg_catalog.array_agg(x::text) from pg_catalog.unnest(p_answers) x),c,w,b,score,neg,coalesce(p_submit,false),a)
  on conflict(exam_id,student_id) do update set set_id=excluded.set_id,answers=excluded.answers,correct=excluded.correct,wrong=excluded.wrong,blank=excluded.blank,
   score=excluded.score,negative_percent=excluded.negative_percent,submitted_to_marks=excluded.submitted_to_marks,updated_at=pg_catalog.now();
 if coalesce(p_submit,false) then
  perform public.coaching_record_exam_attendance(p_exam_id,p_student_id,'attempted',score,'MCQ set '||(select label from public.paper_sets where id=p_set_id)||' (manual grading)',
   pg_catalog.md5(p_operation_id::text||':marks')::uuid);
 end if;
 result:=pg_catalog.jsonb_build_object('correct',c,'wrong',w,'blank',b,'score',score,'negativePercent',neg,'submitted',coalesce(p_submit,false));
 insert into public.audit_logs(actor_id,action,entity_id,details) values(a,'paper.grade',p_set_id,payload-'answers'||result);
 insert into public.coaching_mutation_receipts(actor_id,operation_id,operation_type,payload,result) values(a,p_operation_id,'paper.grade',payload,result);
 return result;
end;$fn$;
revoke all on function public.coaching_paper_grade(uuid,uuid,uuid,integer[],boolean,uuid) from public,anon,authenticated;
grant execute on function public.coaching_paper_grade(uuid,uuid,uuid,integer[],boolean,uuid) to authenticated;
notify pgrst,'reload schema';
