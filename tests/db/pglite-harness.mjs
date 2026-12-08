// DB scenario harness (dev only): replays every supabase/migrations file on PGlite (WASM Postgres)
// with small stand-ins for Supabase's auth/storage schemas and pg_jsonschema. It never touches a hosted database.
// Local migration harness: replays supabase/migrations on PGlite (WASM Postgres) with Supabase stubs.
import {PGlite} from '@electric-sql/pglite';
import {pgcrypto} from '@electric-sql/pglite/contrib/pgcrypto';
import {btree_gist} from '@electric-sql/pglite/contrib/btree_gist';
import {readdirSync,readFileSync} from 'node:fs';
import {join} from 'node:path';

import {fileURLToPath} from 'node:url';
export const ROOT = process.env.COACHING_ROOT || fileURLToPath(new URL('../..',import.meta.url));
const PREAMBLE = `
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
create schema auth; create schema extensions; create schema storage;
create table auth.users(id uuid primary key default gen_random_uuid(), email text, encrypted_password text, email_confirmed_at timestamptz,
 raw_user_meta_data jsonb default '{}'::jsonb, raw_app_meta_data jsonb default '{}'::jsonb, created_at timestamptz default now(), updated_at timestamptz default now(),
 last_sign_in_at timestamptz, banned_until timestamptz, deleted_at timestamptz, is_anonymous boolean default false, phone text);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
create function auth.role() returns text language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claim.role',true),''),'anon') $$;
create function auth.jwt() returns jsonb language sql stable as $$ select jsonb_build_object('role',auth.role(),'sub',auth.uid()) $$;
create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[],owner uuid,created_at timestamptz default now(),updated_at timestamptz default now());
create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text,owner uuid,owner_id text,metadata jsonb,created_at timestamptz default now(),updated_at timestamptz default now(),last_accessed_at timestamptz,version text,path_tokens text[]);
alter table storage.objects enable row level security;
create function storage.foldername(name text) returns text[] language sql immutable as $$ select string_to_array(name,'/') $$;
-- pg_jsonschema stub: structural JSON-schema subset (type/object/required/additionalProperties/enum/min/max/maxLength/items).
create function extensions.jsonb_matches_schema(schema json, instance jsonb) returns boolean language plpgsql immutable as $$
declare s jsonb:=schema::jsonb; k text; v jsonb; t text:=s->>'type';
begin
 if s ? 'enum' and not (s->'enum') @> jsonb_build_array(instance) then return false; end if;
 if t='object' then
  if jsonb_typeof(instance)<>'object' then return false; end if;
  if s ? 'required' then for k in select jsonb_array_elements_text(s->'required') loop if not instance ? k then return false; end if; end loop; end if;
  if s ? 'maxProperties' and (select count(*) from jsonb_object_keys(instance))>(s->>'maxProperties')::int then return false; end if;
  for k,v in select * from jsonb_each(instance) loop
   if s->'properties' ? k then if not extensions.jsonb_matches_schema((s->'properties'->k)::json,v) then return false; end if;
   elsif s ? 'patternProperties' then
    if not exists(select 1 from jsonb_each(s->'patternProperties') p where k ~ p.key and extensions.jsonb_matches_schema(p.value::json,v)) then return false; end if;
   elsif jsonb_typeof(s->'additionalProperties')='object' then if not extensions.jsonb_matches_schema((s->'additionalProperties')::json,v) then return false; end if;
   elsif (s->>'additionalProperties')='false' then return false; end if;
  end loop; return true;
 elsif t='array' then
  if jsonb_typeof(instance)<>'array' then return false; end if;
  if s ? 'maxItems' and jsonb_array_length(instance)>(s->>'maxItems')::int then return false; end if;
  if s ? 'minItems' and jsonb_array_length(instance)<(s->>'minItems')::int then return false; end if;
  if s ? 'items' then for v in select * from jsonb_array_elements(instance) loop if not extensions.jsonb_matches_schema((s->'items')::json,v) then return false; end if; end loop; end if;
  return true;
 elsif t='string' then
  if jsonb_typeof(instance)<>'string' then return false; end if;
  if s ? 'maxLength' and char_length(instance#>>'{}')>(s->>'maxLength')::int then return false; end if;
  if s ? 'minLength' and char_length(instance#>>'{}')<(s->>'minLength')::int then return false; end if;
  if s ? 'pattern' and not (instance#>>'{}') ~ (s->>'pattern') then return false; end if;
  return true;
 elsif t='integer' or t='number' then
  if jsonb_typeof(instance)<>'number' then return false; end if;
  if t='integer' and (instance#>>'{}')::numeric<>trunc((instance#>>'{}')::numeric) then return false; end if;
  if s ? 'minimum' and (instance#>>'{}')::numeric<(s->>'minimum')::numeric then return false; end if;
  if s ? 'maximum' and (instance#>>'{}')::numeric>(s->>'maximum')::numeric then return false; end if;
  return true;
 elsif t='boolean' then return jsonb_typeof(instance)='boolean';
 elsif t='null' then return jsonb_typeof(instance)='null';
 end if;
 if s ? 'anyOf' then return exists(select 1 from jsonb_array_elements(s->'anyOf') x where extensions.jsonb_matches_schema(x::json,instance)); end if;
 return true;
end $$;
`;

export async function freshDb({until}={}){
 const db = new PGlite({extensions:{pgcrypto,btree_gist}});
 await db.exec(PREAMBLE);
 const dir = join(ROOT,'supabase','migrations');
 const files = readdirSync(dir).filter(f=>f.endsWith('.sql')).sort().filter(f=>!until||f<until);
 for (const f of files){
  const sql = readFileSync(join(dir,f),'utf8').replace(/^\s*notify\s+pgrst[^;]*;/gim,'').replace(/create extension if not exists pg_jsonschema[^;]*;/gi,'');
  try { await db.exec(sql); }
  catch(e){ throw new Error(`Migration ${f} failed: ${e.message}${e.position?` @${e.position}: `+JSON.stringify(sql.slice(Math.max(0,e.position-120),e.position+80)):''}`); }
 }
 return {db,files};
}

// Run SQL as a given auth user (role authenticated) inside its own transaction.
export async function as(db,userId,sql,params=[]){
 await db.exec('begin');
 try{
  await db.query(`select set_config('request.jwt.claim.sub',$1,true), set_config('request.jwt.claim.role',$2,true)`,[userId??'',userId?'authenticated':'anon']);
  await db.exec(`set local role ${userId?'authenticated':'anon'}`);
  const r = await db.query(sql,params);
  await db.exec('commit');
  return r.rows;
 }catch(e){ await db.exec('rollback'); throw e; }
}

