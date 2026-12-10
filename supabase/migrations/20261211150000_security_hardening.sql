-- Security hardening: the btree_gist extension lived in the public schema, which exposed ~170 helper
-- functions to anonymous callers through the API (Supabase advisor "extension in public"). Its operator
-- classes keep working for existing exclusion constraints after the move (they are referenced by id).
do $$
begin
 if exists(select 1 from pg_extension e join pg_namespace n on n.oid=e.extnamespace where e.extname='btree_gist' and n.nspname='public') then
  create schema if not exists extensions;
  alter extension btree_gist set schema extensions;
 end if;
end$$;
