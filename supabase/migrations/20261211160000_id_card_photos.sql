-- ID cards: bulk print includes each Student's photo (the card shows a placeholder when there is none).
create or replace function public.coaching_student_id_cards(p_batch_id uuid,p_limit integer,p_offset integer) returns jsonb
language plpgsql security definer set search_path='' as $fn$
declare a uuid:=(select auth.uid());
begin
 if a is null or not public.current_user_is_teacher() then raise exception 'FORBIDDEN';end if;
 if p_limit is null or p_limit not between 1 and 200 or p_offset is null or p_offset<0 then raise exception 'INVALID_FILTER';end if;
 perform public.coaching_ensure_student_id_token(p.id,a) from public.profiles p where p.role='student'
  and (p_batch_id is null or exists(select 1 from public.enrollments e where e.student_id=p.id and e.batch_id=p_batch_id and e.status='active'));
 return pg_catalog.jsonb_build_object('institution',coalesce((select published_content->>'siteTitle' from public.app_settings where id=1),''),
  'logoMediaId',(select published_content->>'logoMediaId' from public.app_settings where id=1),'settings',public.coaching_setting('studentId'),
  'cards',coalesce((select pg_catalog.jsonb_agg(c order by c->>'name') from (
   select pg_catalog.jsonb_build_object('studentId',p.id,'name',p.full_name,'studentNumber',coalesce(ad.admission_roll,''),'className',coalesce(d.class_name,''),'token',t.token,'photoMediaId',d.photo_media_id,
     'batches',coalesce((select pg_catalog.jsonb_agg(b.name order by b.name) from public.enrollments e join public.batches b on b.id=e.batch_id where e.student_id=p.id and e.status='active'),'[]'::jsonb)) c
   from public.profiles p join public.student_id_tokens t on t.student_id=p.id and t.status='active'
   left join public.student_admission_details ad on ad.student_id=p.id left join public.student_details d on d.student_id=p.id
   where p.role='student' and public.coaching_student_lifecycle_status(p.id)='active'
    and (p_batch_id is null or exists(select 1 from public.enrollments e where e.student_id=p.id and e.batch_id=p_batch_id and e.status='active'))
   order by p.full_name limit p_limit offset p_offset) x),'[]'::jsonb));
end;$fn$;
revoke all on function public.coaching_student_id_cards(uuid,integer,integer) from public,anon,authenticated;
grant execute on function public.coaching_student_id_cards(uuid,integer,integer) to authenticated;
