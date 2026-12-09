-- Owner (2026-12-10):
--  * A material can belong to a chapter (syllabus unit), stay visible only until a date, and be hidden from chosen
--    Students of the batch. Everyone else in the batch sees it as before.
--  * When an exam is published (or its time changes) every active Student of the batch gets a notification.
-- Additive: three columns, policy/function updates that only narrow what Students can see.

alter table public.batch_contents
 add column if not exists syllabus_unit_id uuid references public.syllabus_units(id) on delete restrict,
 add column if not exists available_until timestamptz;
alter table public.batch_contents drop constraint if exists batch_contents_window_valid;
alter table public.batch_contents add constraint batch_contents_window_valid check(available_until is null or release_at is null or available_until>release_at);
create index if not exists batch_contents_unit_idx on public.batch_contents(syllabus_unit_id) where syllabus_unit_id is not null;

alter table public.batch_contents add column if not exists excluded_student_ids uuid[] not null default '{}';
alter table public.batch_contents drop constraint if exists batch_contents_exclusions_size;
alter table public.batch_contents add constraint batch_contents_exclusions_size check(pg_catalog.cardinality(excluded_student_ids)<=500);

-- One rule for "can this Student see this material now?" used by the list policy, the download and storage checks.
create or replace function public.coaching_content_student_visible(p_content_id uuid,p_student_id uuid) returns boolean
language sql stable security definer set search_path='' as $fn$
 select exists(select 1 from public.batch_contents c join public.batches b on b.id=c.batch_id and not b.is_archived
  join public.enrollments e on e.batch_id=c.batch_id and e.student_id=p_student_id and e.status='active'
  where c.id=p_content_id and c.status='published' and (c.release_at is null or c.release_at<=pg_catalog.now())
   and (c.available_until is null or c.available_until>pg_catalog.now())
   and not (p_student_id=any(c.excluded_student_ids)));
$fn$;
revoke all on function public.coaching_content_student_visible(uuid,uuid) from public,anon,authenticated;
grant execute on function public.coaching_content_student_visible(uuid,uuid) to authenticated;

alter policy batch_contents_student_published_read on public.batch_contents using (
  (select public.coaching_current_user_is_active()) and public.coaching_content_student_visible(id,(select auth.uid())));

create or replace function public.coaching_learning_material_download(p_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 if (select auth.uid()) is null then raise exception 'FORBIDDEN';end if;
 select jsonb_build_object('id',c.id,'uploadId',u.id,'key',u.storage_key,'filename',u.filename,'contentType',u.content_type,'sizeBytes',u.size_bytes,'sha256',u.sha256) into result
 from public.batch_contents c join public.learning_material_uploads u on u.id=c.upload_id
 join public.profiles p on p.id=(select auth.uid()) and p.account_status='active'
 join public.batches b on b.id=c.batch_id and not b.is_archived
 where c.id=p_id and c.status<>'archived' and (p.role='teacher' or (p.role='student' and public.coaching_content_student_visible(c.id,p.id)));
 return result;
end;$$;
revoke all on function public.coaching_learning_material_download(uuid) from public,anon,authenticated;
grant execute on function public.coaching_learning_material_download(uuid) to authenticated;

create or replace function public.coaching_learning_storage_readable(p_key text)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.account_status='active' and (
  (p.role='teacher' and (split_part(p_key,'/',1)=p.id::text or exists(
   select 1 from public.learning_material_uploads u join public.batch_contents c on c.upload_id=u.id where u.storage_key=p_key)))
  or (p.role='student' and exists(select 1 from public.learning_material_uploads u join public.batch_contents c on c.upload_id=u.id
   where u.storage_key=p_key and public.coaching_content_student_visible(c.id,p.id)))));
$$;
revoke all on function public.coaching_learning_storage_readable(text) from public,anon,authenticated;
grant execute on function public.coaching_learning_storage_readable(text) to authenticated;

-- Staff: scope of every material in a batch (chapter, window, excluded Students) + the batch's chapters and roster.
create or replace function public.coaching_material_scope_read(p_batch_id uuid) returns jsonb language plpgsql stable security definer set search_path='' as $fn$
begin
 if (select auth.uid()) is null or not public.current_user_is_teacher() then raise exception 'FORBIDDEN';end if;
 return pg_catalog.jsonb_build_object(
  'materials',coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id',c.id,'title',c.title,'status',c.status,'releaseAt',c.release_at,'availableUntil',c.available_until,
    'unitId',c.syllabus_unit_id,'excluded',pg_catalog.to_jsonb(c.excluded_student_ids)) order by c.created_at desc)
   from public.batch_contents c where c.batch_id=p_batch_id and c.status<>'archived'),'[]'::jsonb),
  'units',coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id',u.id,'title',u.title,'subject',s.title,'parentId',u.parent_id) order by s.title,u.position)
   from public.syllabus_units u join public.academic_subjects s on s.id=u.subject_id where s.batch_id=p_batch_id),'[]'::jsonb),
  'students',coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id',p.id,'name',p.full_name,'studentNumber',coalesce(d.admission_roll,'')) order by p.full_name)
   from public.enrollments e join public.profiles p on p.id=e.student_id left join public.student_admission_details d on d.student_id=p.id where e.batch_id=p_batch_id and e.status='active'),'[]'::jsonb));
end;$fn$;
revoke all on function public.coaching_material_scope_read(uuid) from public,anon,authenticated;
grant execute on function public.coaching_material_scope_read(uuid) to authenticated;

create or replace function public.coaching_material_scope_write(p_content_id uuid,p_unit_id uuid,p_available_until timestamptz,p_excluded uuid[],p_operation_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $fn$
declare a uuid:=(select auth.uid());c record;prior record;payload jsonb;result jsonb;
begin
 if a is null or not public.current_user_is_teacher() or not public.coaching_current_user_is_active() then raise exception 'FORBIDDEN';end if;
 if p_content_id is null or p_operation_id is null or pg_catalog.cardinality(coalesce(p_excluded,'{}'))>500 then raise exception 'INVALID_INPUT';end if;
 payload:=pg_catalog.jsonb_build_object('contentId',p_content_id,'unitId',p_unit_id,'availableUntil',p_available_until,'excluded',pg_catalog.to_jsonb(coalesce(p_excluded,'{}')));
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(a::text),pg_catalog.hashtext(p_operation_id::text));
 select m.operation_type,m.payload,m.result into prior from public.coaching_mutation_receipts m where m.actor_id=a and m.operation_id=p_operation_id for update;
 if found then if prior.operation_type<>'material.scope' or prior.payload<>payload then raise exception 'IDEMPOTENCY_CONFLICT';end if;return prior.result;end if;
 select * into c from public.batch_contents where id=p_content_id for update;
 if not found then raise exception 'MATERIAL_NOT_FOUND';end if;
 if p_unit_id is not null and not exists(select 1 from public.syllabus_units u join public.academic_subjects s on s.id=u.subject_id where u.id=p_unit_id and s.batch_id=c.batch_id) then raise exception 'INVALID_UNIT';end if;
 if p_available_until is not null and (p_available_until<=pg_catalog.now() - interval '1 minute' or (c.release_at is not null and p_available_until<=c.release_at)) then raise exception 'INVALID_WINDOW';end if;
 if exists(select 1 from pg_catalog.unnest(coalesce(p_excluded,'{}')) s where not exists(select 1 from public.enrollments e where e.batch_id=c.batch_id and e.student_id=s)) then raise exception 'STUDENT_NOT_ENROLLED';end if;
 update public.batch_contents set syllabus_unit_id=p_unit_id,available_until=p_available_until,excluded_student_ids=(select coalesce(pg_catalog.array_agg(distinct s),'{}') from pg_catalog.unnest(coalesce(p_excluded,'{}')) s),updated_at=pg_catalog.now() where id=p_content_id;
 result:=pg_catalog.jsonb_build_object('id',p_content_id,'excluded',pg_catalog.cardinality(coalesce(p_excluded,'{}')));
 insert into public.audit_logs(actor_id,action,entity_id,details) values(a,'material.scope',p_content_id,payload);
 insert into public.coaching_mutation_receipts(actor_id,operation_id,operation_type,payload,result) values(a,p_operation_id,'material.scope',payload,result);
 return result;
end;$fn$;
revoke all on function public.coaching_material_scope_write(uuid,uuid,timestamptz,uuid[],uuid) from public,anon,authenticated;
grant execute on function public.coaching_material_scope_write(uuid,uuid,timestamptz,uuid[],uuid) to authenticated;

-- Exam published or re-timed → notify every active Student of the batch (Dhaka time in the text).
create or replace function public.coaching_exam_notify() returns trigger language plpgsql security definer set search_path='' as $fn$
declare ev uuid;actor uuid:=coalesce((select auth.uid()),new.created_by);t text;b text;sub text;when_text text;
begin
 if new.status<>'published' then return new;end if;
 if tg_op='UPDATE' and old.status='published' and old.scheduled_at=new.scheduled_at then return new;end if;
 if new.scheduled_at<pg_catalog.now() then return new;end if;
 select name into b from public.batches where id=new.batch_id;select title into sub from public.academic_subjects where id=new.subject_id;
 when_text:=pg_catalog.to_char(new.scheduled_at at time zone 'Asia/Dhaka','Dy DD Mon YYYY, HH12:MI AM');
 t:=case when tg_op='UPDATE' and old.status='published' then 'Exam time changed: ' else 'Exam: ' end||left(new.title,140);
 ev:=pg_catalog.gen_random_uuid();
 if not exists(select 1 from public.profiles where id=actor) then actor:=new.created_by;end if;
 insert into public.notification_dispatches(event_id,batch_id,created_by) values(ev,new.batch_id,actor);
 insert into public.notifications(event_id,recipient_id,title,body)
  select ev,e.student_id,t,left(when_text||coalesce(case when new.duration_minutes is not null then ' · '||new.duration_minutes||' min' end,'')||' · '||coalesce(nullif(sub,''),'Exam')||' · '||coalesce(b,''),2000)
  from public.enrollments e where e.batch_id=new.batch_id and e.status='active';
 return new;
end;$fn$;
revoke all on function public.coaching_exam_notify() from public,anon,authenticated;
drop trigger if exists exam_notify on public.exams;
create trigger exam_notify after insert or update of status,scheduled_at on public.exams for each row execute function public.coaching_exam_notify();
