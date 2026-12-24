-- Fix for 20261228090300: "SSC <year>" is read only when the year follows SSC inside the same field (class or session).
-- Before, a batch with class "SSC" and session "2026-2027" read as SSC 2026, because the two fields were joined first.
-- Such a batch now has no readable SSC year and its new Students get the prefix ID, as for any batch without a class.
-- Replaces one function; no row is changed. Undo: re-create coaching__batch_ssc_year from 20261228090300.
begin;

create or replace function public.coaching__batch_ssc_year(p_batch_id uuid) returns integer
language plpgsql stable security definer set search_path='' as $fn$
declare b record;m text[];v_class integer;v_year integer;v_ssc integer;
begin
 select academic_level,academic_session,starts_on into b from public.batches where id=p_batch_id;
 if not found then return null;end if;
 m:=coalesce(pg_catalog.regexp_match(coalesce(b.academic_level,''),'ssc\s*[-/]?\s*(20[1-9][0-9])','i'),
  pg_catalog.regexp_match(coalesce(b.academic_session,''),'ssc\s*[-/]?\s*(20[1-9][0-9])','i'));
 if m is not null then
  v_ssc:=m[1]::integer;
 else
  m:=pg_catalog.regexp_match(coalesce(b.academic_level,''),'^\s*(?:class|grade)?\s*0*([0-9]{1,2})\s*$','i');
  if m is null then return null;end if;
  v_class:=m[1]::integer;
  if v_class not between 6 and 10 then return null;end if;
  m:=pg_catalog.regexp_match(coalesce(b.academic_session,''),'(20[1-9][0-9])');
  v_year:=coalesce(m[1]::integer,pg_catalog.date_part('year',b.starts_on)::integer,
   pg_catalog.date_part('year',pg_catalog.now() at time zone 'Asia/Dhaka')::integer);
  v_ssc:=v_year+11-v_class;
 end if;
 if v_ssc not between 2010 and 2099 then return null;end if;
 return v_ssc;
end;$fn$;
revoke all on function public.coaching__batch_ssc_year(uuid) from public,anon,authenticated;

commit;
notify pgrst,'reload schema';
