-- Batch term (owner 2026-12-16): a batch's term is starts_on → ends_on (the portal sets 12 months by default).
-- After the last day of the term, open/running batches become Completed. Run daily by the existing cron (service role).
-- Additive: one new function; no table, column or data is removed. Extending the term from Manage reopens the batch.
create or replace function public.coaching_complete_ended_batches()
returns jsonb language plpgsql security definer set search_path='' as $function$
declare v_today date:=(pg_catalog.now() at time zone 'Asia/Dhaka')::date;v_ids uuid[];
begin
 with ended as (
  update public.batches set lifecycle_status='completed',updated_at=pg_catalog.now()
   where lifecycle_status in ('open','running') and ends_on is not null and ends_on<v_today
   returning id)
 select coalesce(pg_catalog.array_agg(id),'{}') into v_ids from ended;
 return pg_catalog.jsonb_build_object('completed',pg_catalog.cardinality(v_ids),'batchIds',pg_catalog.to_jsonb(v_ids));
end;$function$;
revoke all on function public.coaching_complete_ended_batches() from public,anon,authenticated;
grant execute on function public.coaching_complete_ended_batches() to service_role;
