-- WhatsApp (owner, 2026-12-14): the same messages now also go by WhatsApp, logged in sms_outbox with provider
-- 'whatsapp'. The staff log now returns the provider so the two channels can be told apart. Read-only change.
-- Staff: recent SMS log.
create or replace function public.coaching_sms_log(p_limit integer default 50) returns jsonb language plpgsql stable security definer set search_path='' as $fn$
begin
 if (select auth.uid()) is null or not public.current_user_is_teacher() then raise exception 'FORBIDDEN';end if;
 return pg_catalog.jsonb_build_object('items',coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id',o.id,'kind',o.kind,'alertKind',o.alert_kind,'to',o.to_number,'body',o.body_redacted,
   'status',o.status,'error',o.error,'provider',o.provider,'student',coalesce(p.full_name,''),'at',o.created_at) order by o.created_at desc)
  from (select * from public.sms_outbox order by created_at desc limit least(greatest(coalesce(p_limit,50),1),200)) o left join public.profiles p on p.id=o.student_id),'[]'::jsonb),
  'sentThisMonth',(select count(*) from public.sms_outbox where status='sent' and created_at>=pg_catalog.date_trunc('month',pg_catalog.now())));
end;$fn$;
revoke all on function public.coaching_sms_log(integer) from public,anon,authenticated;
grant execute on function public.coaching_sms_log(integer) to authenticated;
