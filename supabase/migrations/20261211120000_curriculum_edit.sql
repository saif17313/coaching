-- Owner (2026-12-10): subjects and chapters/topics can be renamed and removed. Removal hides them everywhere
-- (lists, syllabus, progress, Student views) but keeps the rows, so exams, classes and materials that point at them
-- keep their history. Nothing is deleted.
alter table public.academic_subjects add column if not exists removed_at timestamptz;
alter table public.syllabus_units drop constraint if exists syllabus_status_valid;
alter table public.syllabus_units add constraint syllabus_status_valid check (status in ('planned','in_progress','completed','removed'));

alter policy subjects_teacher_read on public.academic_subjects using ((select public.current_user_is_teacher()) and removed_at is null);
alter policy subjects_student_enrolled_read on public.academic_subjects using (
  removed_at is null and (select public.coaching_current_user_is_active()) and exists
  (select 1 from public.enrollments e where e.student_id=(select auth.uid()) and e.batch_id=academic_subjects.batch_id and e.status='active'));
alter policy syllabus_teacher_read on public.syllabus_units using ((select public.current_user_is_teacher()) and status<>'removed');
alter policy syllabus_student_read on public.syllabus_units using (
  status<>'removed' and (select public.coaching_current_user_is_active()) and exists
  (select 1 from public.academic_subjects s join public.enrollments e on e.batch_id=s.batch_id
    where s.id=syllabus_units.subject_id and s.removed_at is null and e.student_id=(select auth.uid()) and e.status='active'));

create or replace function public.coaching_subject_write(p_action text,p_subject_id uuid,p_title text,p_code text,p_operation_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $fn$
declare a uuid:=(select auth.uid());s record;
begin
 if a is null or not public.current_user_is_teacher() or not public.coaching_current_user_is_active() then raise exception 'FORBIDDEN';end if;
 if p_action not in ('rename','remove') or p_subject_id is null or p_operation_id is null then raise exception 'INVALID_INPUT';end if;
 select * into s from public.academic_subjects where id=p_subject_id and removed_at is null for update;
 if not found then raise exception 'SUBJECT_NOT_FOUND';end if;
 if p_action='rename' then
  if char_length(pg_catalog.btrim(coalesce(p_title,''))) not between 2 and 120 then raise exception 'INVALID_INPUT';end if;
  if p_code is not null and pg_catalog.btrim(p_code)<>s.code then
   if exists(select 1 from public.academic_subjects where batch_id=s.batch_id and code=pg_catalog.btrim(p_code) and id<>s.id) then raise exception 'SUBJECT_CODE_EXISTS';end if;
   update public.academic_subjects set code=pg_catalog.btrim(p_code) where id=s.id;
  end if;
  update public.academic_subjects set title=pg_catalog.btrim(p_title) where id=s.id;
 else
  update public.academic_subjects set removed_at=pg_catalog.now() where id=s.id;
  update public.syllabus_units set status='removed',updated_at=pg_catalog.now() where subject_id=s.id and status<>'removed';
 end if;
 insert into public.audit_logs(actor_id,action,entity_id,details) values(a,'subject.'||p_action,s.id,pg_catalog.jsonb_build_object('title',p_title,'code',p_code,'batchId',s.batch_id));
 return pg_catalog.jsonb_build_object('id',s.id,'action',p_action);
end;$fn$;
revoke all on function public.coaching_subject_write(text,uuid,text,text,uuid) from public,anon,authenticated;
grant execute on function public.coaching_subject_write(text,uuid,text,text,uuid) to authenticated;

create or replace function public.coaching_syllabus_unit_remove(p_unit_id uuid,p_operation_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $fn$
declare a uuid:=(select auth.uid());u record;
begin
 if a is null or not public.current_user_is_teacher() or not public.coaching_current_user_is_active() then raise exception 'FORBIDDEN';end if;
 if p_unit_id is null or p_operation_id is null then raise exception 'INVALID_INPUT';end if;
 select * into u from public.syllabus_units where id=p_unit_id and status<>'removed' for update;
 if not found then raise exception 'UNIT_NOT_FOUND';end if;
 update public.syllabus_units set status='removed',updated_at=pg_catalog.now() where id=u.id or parent_id=u.id;
 insert into public.audit_logs(actor_id,action,entity_id,details) values(a,'syllabus.unit.removed',u.id,pg_catalog.jsonb_build_object('title',u.title,'subjectId',u.subject_id));
 return pg_catalog.jsonb_build_object('id',u.id,'removed',true);
end;$fn$;
revoke all on function public.coaching_syllabus_unit_remove(uuid,uuid) from public,anon,authenticated;
grant execute on function public.coaching_syllabus_unit_remove(uuid,uuid) to authenticated;

-- Progress and material chapter lists skip removed subjects and units.
create or replace function public.coaching_batch_syllabus_progress(p_batch_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $function$
declare a uuid:=(select auth.uid());
begin
 if a is null or not (public.current_user_is_teacher() or (
   exists(select 1 from public.profiles where id=a and role='student' and account_status='active')
   and exists(select 1 from public.enrollments where student_id=a and batch_id=p_batch_id and status='active'))) then raise exception 'FORBIDDEN';end if;
 if not exists(select 1 from public.batches where id=p_batch_id) then raise exception 'BATCH_NOT_FOUND';end if;
 return (with leaves as (
   select u.* from public.syllabus_units u join public.academic_subjects s on s.id=u.subject_id
   where s.batch_id=p_batch_id and s.removed_at is null and u.status<>'removed' and not exists(select 1 from public.syllabus_units c where c.parent_id=u.id and c.status<>'removed')
 ), per_subject as (
   select subject_id,sum(weight) total,sum(weight) filter(where status='completed') done,count(*) filter(where status='in_progress') active from leaves group by subject_id
 ), per_chapter as (
   select coalesce(parent_id,id) chapter_id,sum(weight) total,sum(weight) filter(where status='completed') done from leaves group by 1
 )
 select pg_catalog.jsonb_build_object('batchId',p_batch_id,
  'progressBasisPoints',coalesce((select (sum(done)*10000/nullif(sum(total),0))::integer from per_subject),0),
  'subjects',coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id',s.id,'code',s.code,'title',s.title,
    'progressBasisPoints',coalesce((ps.done*10000/nullif(ps.total,0))::integer,0),'inProgressTopics',coalesce(ps.active,0),
    'chapters',coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id',c.id,'title',c.title,'position',c.position,'status',c.status,'weight',c.weight,
       'plannedStart',c.planned_start,'plannedEnd',c.planned_end,'completedOn',c.completed_on,'notes',c.notes,
       'progressBasisPoints',coalesce((pc.done*10000/nullif(pc.total,0))::integer,0),
       'topics',coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id',t.id,'title',t.title,'position',t.position,'status',t.status,'weight',t.weight,
          'plannedStart',t.planned_start,'plannedEnd',t.planned_end,'completedOn',t.completed_on,'notes',t.notes) order by t.position) from public.syllabus_units t where t.parent_id=c.id and t.status<>'removed'),'[]'::jsonb))
      order by c.position) from public.syllabus_units c left join per_chapter pc on pc.chapter_id=c.id where c.subject_id=s.id and c.parent_id is null and c.status<>'removed'),'[]'::jsonb))
   order by s.title),'[]'::jsonb))
 from public.academic_subjects s left join per_subject ps on ps.subject_id=s.id where s.batch_id=p_batch_id and s.removed_at is null);
end;$function$;
revoke all on function public.coaching_batch_syllabus_progress(uuid) from public,anon,authenticated;
grant execute on function public.coaching_batch_syllabus_progress(uuid) to authenticated;

create or replace function public.coaching_material_scope_read(p_batch_id uuid) returns jsonb language plpgsql stable security definer set search_path='' as $fn$
begin
 if (select auth.uid()) is null or not public.current_user_is_teacher() then raise exception 'FORBIDDEN';end if;
 return pg_catalog.jsonb_build_object(
  'materials',coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id',c.id,'title',c.title,'status',c.status,'releaseAt',c.release_at,'availableUntil',c.available_until,
    'unitId',c.syllabus_unit_id,'excluded',pg_catalog.to_jsonb(c.excluded_student_ids)) order by c.created_at desc)
   from public.batch_contents c where c.batch_id=p_batch_id and c.status<>'archived'),'[]'::jsonb),
  'units',coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id',u.id,'title',u.title,'subject',s.title,'parentId',u.parent_id) order by s.title,u.position)
   from public.syllabus_units u join public.academic_subjects s on s.id=u.subject_id where s.batch_id=p_batch_id and s.removed_at is null and u.status<>'removed'),'[]'::jsonb),
  'students',coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id',p.id,'name',p.full_name,'studentNumber',coalesce(d.admission_roll,'')) order by p.full_name)
   from public.enrollments e join public.profiles p on p.id=e.student_id left join public.student_admission_details d on d.student_id=p.id where e.batch_id=p_batch_id and e.status='active'),'[]'::jsonb));
end;$fn$;
revoke all on function public.coaching_material_scope_read(uuid) from public,anon,authenticated;
grant execute on function public.coaching_material_scope_read(uuid) to authenticated;
