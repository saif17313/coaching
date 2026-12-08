-- Dependency-checked permanent deletes for Students, batches and study materials.
-- Each function previews (p_confirm=false: what would be removed, or why it is blocked) and deletes only when
-- p_confirm=true and nothing blocks it. Payment receipts stay permanent: records that carry money are never
-- deleted, so a Student or batch with payments must be cancelled or archived instead.

create or replace function public.coaching_delete_guard(p_operation_id uuid,p_type text,p_payload jsonb)
 returns jsonb language plpgsql security definer set search_path='' as $function$
declare a uuid:=(select auth.uid());prior record;
begin
 if a is null or not public.current_user_is_teacher() or not public.coaching_current_user_is_active() then raise exception 'FORBIDDEN';end if;
 if p_operation_id is null then raise exception 'INVALID_INPUT';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(a::text),pg_catalog.hashtext(p_operation_id::text));
 select m.operation_type,m.payload,m.result into prior from public.coaching_mutation_receipts m where m.actor_id=a and m.operation_id=p_operation_id;
 if found then
  if prior.operation_type<>p_type or prior.payload<>p_payload then raise exception 'IDEMPOTENCY_CONFLICT';end if;
  return prior.result;
 end if;
 return null;
end;$function$;
revoke all on function public.coaching_delete_guard(uuid,text,jsonb) from public,anon,authenticated;

create or replace function public.coaching_delete_finish(p_operation_id uuid,p_type text,p_entity uuid,p_payload jsonb,p_result jsonb)
 returns void language plpgsql security definer set search_path='' as $function$
declare a uuid:=(select auth.uid());
begin
 insert into public.audit_logs(actor_id,action,entity_id,details) values(a,p_type,p_entity,p_payload||pg_catalog.jsonb_build_object('removed',p_result->'removes','name',p_result->>'name'));
 insert into public.coaching_mutation_receipts(actor_id,operation_id,operation_type,payload,result) values(a,p_operation_id,p_type,p_payload,p_result);
end;$function$;
revoke all on function public.coaching_delete_finish(uuid,text,uuid,jsonb,jsonb) from public,anon,authenticated;

-- Removes unpaid bills and everything hanging off them (discounts, breakdowns, unverified payment reports).
create or replace function public.coaching_delete_unpaid_dues(p_due_ids uuid[])
 returns integer language plpgsql security definer set search_path='' as $function$
declare n integer;adjustments uuid[];
begin
 if exists(select 1 from public.payments p where p.due_id=any(p_due_ids)) then raise exception 'DELETE_BLOCKED';end if;
 select coalesce(pg_catalog.array_agg(c.adjustment_id),'{}') into adjustments from public.concession_applications c where c.due_id=any(p_due_ids);
 delete from public.concession_applications where due_id=any(p_due_ids);
 delete from public.payment_adjustments where due_id=any(p_due_ids) or id=any(adjustments);
 delete from public.student_due_breakdowns where due_id=any(p_due_ids);
 delete from public.student_payment_claims where due_id=any(p_due_ids);
 update public.student_admission_details set admission_due_id=null where admission_due_id=any(p_due_ids);
 delete from public.monthly_dues where id=any(p_due_ids);
 get diagnostics n=row_count;return n;
end;$function$;
revoke all on function public.coaching_delete_unpaid_dues(uuid[]) from public,anon,authenticated;

-- ── Study material ─────────────────────────────────────────
create or replace function public.coaching_delete_material(p_material_id uuid,p_confirm boolean,p_operation_id uuid)
 returns jsonb language plpgsql security definer set search_path='' as $function$
declare payload jsonb:=pg_catalog.jsonb_build_object('materialId',p_material_id);prior jsonb;m record;blockers jsonb:='[]';result jsonb;keys text[]:='{}';shared boolean;
begin
 prior:=public.coaching_delete_guard(p_operation_id,'material.deleted',payload);
 if prior is not null then return prior;end if;
 select c.id,c.title,c.status,c.upload_id,b.id batch_id,b.name batch_name,b.lifecycle_status into m
  from public.batch_contents c join public.batches b on b.id=c.batch_id where c.id=p_material_id for update of c;
 if not found then raise exception 'MATERIAL_NOT_FOUND';end if;
 -- A material Students can or could open stays until its batch is closed; a draft was never visible.
 if m.status<>'draft' and m.lifecycle_status not in ('completed','archived','cancelled') then
  blockers:=blockers||pg_catalog.jsonb_build_object('code','MATERIAL_IN_ACTIVE_BATCH','count',1,'detail',m.batch_name||' is still '||m.lifecycle_status);
 end if;
 select exists(select 1 from public.batch_contents o where o.upload_id=m.upload_id and o.id<>m.id) into shared;
 result:=pg_catalog.jsonb_build_object('kind','material','id',m.id,'name',m.title,'allowed',pg_catalog.jsonb_array_length(blockers)=0,'blockers',blockers,
  'removes',pg_catalog.jsonb_build_object('materials',1,'files',case when shared then 0 else 1 end),'deleted',false,'storageKeys','[]'::jsonb);
 if not coalesce(p_confirm,false) then return result;end if;
 if pg_catalog.jsonb_array_length(blockers)>0 then raise exception 'DELETE_BLOCKED';end if;
 delete from public.batch_contents where id=m.id;
 if not shared then
  select coalesce(pg_catalog.array_agg(u.storage_key),'{}') into keys from public.learning_material_uploads u where u.id=m.upload_id;
  delete from public.learning_material_uploads where id=m.upload_id;
 end if;
 result:=result||pg_catalog.jsonb_build_object('deleted',true,'storageKeys',pg_catalog.to_jsonb(keys));
 perform public.coaching_delete_finish(p_operation_id,'material.deleted',m.id,payload||pg_catalog.jsonb_build_object('batchId',m.batch_id),result);
 return result;
exception when foreign_key_violation then raise exception 'DELETE_BLOCKED_BY_RECORDS';
end;$function$;

-- ── Student ────────────────────────────────────────────────
create or replace function public.coaching_delete_student(p_student_id uuid,p_confirm boolean,p_operation_id uuid)
 returns jsonb language plpgsql security definer set search_path='' as $function$
declare payload jsonb:=pg_catalog.jsonb_build_object('studentId',p_student_id);prior jsonb;s record;blockers jsonb:='[]';result jsonb;
 open_batches text;payments integer;dues uuid[];has_login boolean;removes jsonb;
begin
 prior:=public.coaching_delete_guard(p_operation_id,'student.deleted',payload);
 if prior is not null then return prior;end if;
 select p.id,p.full_name,a.admission_roll into s from public.profiles p left join public.student_admission_details a on a.student_id=p.id
  where p.id=p_student_id and p.role='student' for update of p;
 if not found then raise exception 'STUDENT_NOT_FOUND';end if;
 -- Still sitting in a batch that is being prepared or taught: remove the Student from it first.
 select pg_catalog.string_agg(b.name,', ' order by b.name) into open_batches from public.enrollments e join public.batches b on b.id=e.batch_id
  where e.student_id=s.id and e.status in ('active','pending') and b.lifecycle_status in ('draft','open','running');
 if open_batches is not null then blockers:=blockers||pg_catalog.jsonb_build_object('code','STUDENT_IN_ACTIVE_BATCH','count',1,'detail',open_batches);end if;
 -- Money received is a permanent record (receipts are immutable).
 select (select pg_catalog.count(*) from public.payments x where x.student_id=s.id)+(select pg_catalog.count(*) from public.payment_receipts r where r.student_id=s.id) into payments;
 if payments>0 then blockers:=blockers||pg_catalog.jsonb_build_object('code','STUDENT_HAS_PAYMENTS','count',payments,'detail','');end if;
 select coalesce(pg_catalog.array_agg(d.id),'{}') into dues from public.monthly_dues d where d.student_id=s.id;
 select exists(select 1 from auth.users u where u.id=s.id) into has_login;
 removes:=pg_catalog.jsonb_build_object(
  'enrollments',(select pg_catalog.count(*) from public.enrollments e where e.student_id=s.id),
  'dues',pg_catalog.cardinality(dues),
  'results',(select pg_catalog.count(*) from public.exam_results r where r.student_id=s.id),
  'submissions',(select pg_catalog.count(*) from public.assignment_submissions x where x.student_id=s.id),
  'notifications',(select pg_catalog.count(*) from public.notifications n where n.recipient_id=s.id),
  'login',case when has_login then 1 else 0 end);
 result:=pg_catalog.jsonb_build_object('kind','student','id',s.id,'name',coalesce(nullif(s.full_name,''),'Student')||coalesce(' · '||s.admission_roll,''),
  'allowed',pg_catalog.jsonb_array_length(blockers)=0,'blockers',blockers,'removes',removes,'deleted',false,'storageKeys','[]'::jsonb);
 if not coalesce(p_confirm,false) then return result;end if;
 if pg_catalog.jsonb_array_length(blockers)>0 then raise exception 'DELETE_BLOCKED';end if;
 perform public.coaching_delete_unpaid_dues(dues);
 delete from public.student_fee_concessions where student_id=s.id;
 delete from public.exam_results where student_id=s.id;
 delete from public.assignment_submissions where student_id=s.id;
 delete from public.notifications where recipient_id=s.id;
 delete from public.enrollments where student_id=s.id;
 update public.demo_workspaces set student_user_id=null where student_user_id=s.id;
 delete from public.student_login_links where student_id=s.id;
 delete from public.student_lifecycle_events where student_id=s.id;
 delete from public.student_lifecycle where student_id=s.id;
 delete from public.student_application_workflows where student_id=s.id;
 delete from public.student_guardians where student_id=s.id;
 delete from public.student_details where student_id=s.id;
 delete from public.student_admission_details where student_id=s.id;
 delete from public.profiles where id=s.id;
 delete from auth.users where id=s.id;
 result:=result||pg_catalog.jsonb_build_object('deleted',true);
 perform public.coaching_delete_finish(p_operation_id,'student.deleted',s.id,payload,result);
 return result;
exception when foreign_key_violation then raise exception 'DELETE_BLOCKED_BY_RECORDS';
end;$function$;

-- ── Batch ──────────────────────────────────────────────────
create or replace function public.coaching_delete_batch(p_batch_id uuid,p_confirm boolean,p_operation_id uuid)
 returns jsonb language plpgsql security definer set search_path='' as $function$
declare payload jsonb:=pg_catalog.jsonb_build_object('batchId',p_batch_id);prior jsonb;b record;blockers jsonb:='[]';result jsonb;
 dues uuid[];subjects uuid[];exams uuid[];assignments uuid[];uploads uuid[];keys text[];events uuid[];n integer;removes jsonb;
begin
 prior:=public.coaching_delete_guard(p_operation_id,'batch.deleted',payload);
 if prior is not null then return prior;end if;
 select x.id,x.name,x.code,x.lifecycle_status into b from public.batches x where x.id=p_batch_id for update;
 if not found then raise exception 'BATCH_NOT_FOUND';end if;
 if b.lifecycle_status in ('open','running') then
  blockers:=blockers||pg_catalog.jsonb_build_object('code','BATCH_STILL_RUNNING','count',1,'detail',b.lifecycle_status);
 end if;
 select pg_catalog.count(*) into n from public.enrollments e where e.batch_id=b.id and e.status in ('active','pending') and b.lifecycle_status in ('draft','open','running');
 if n>0 then blockers:=blockers||pg_catalog.jsonb_build_object('code','BATCH_HAS_STUDENTS','count',n,'detail','');end if;
 select pg_catalog.count(*) into n from public.payments p join public.monthly_dues d on d.id=p.due_id where d.batch_id=b.id;
 if n>0 then blockers:=blockers||pg_catalog.jsonb_build_object('code','BATCH_HAS_PAYMENTS','count',n,'detail','');end if;
 select pg_catalog.count(*) into n from public.office_expenses o where o.batch_id=b.id;
 if n>0 then blockers:=blockers||pg_catalog.jsonb_build_object('code','BATCH_HAS_EXPENSES','count',n,'detail','');end if;
 select coalesce(pg_catalog.array_agg(id),'{}') into dues from public.monthly_dues where batch_id=b.id;
 select coalesce(pg_catalog.array_agg(id),'{}') into subjects from public.academic_subjects where batch_id=b.id;
 select coalesce(pg_catalog.array_agg(id),'{}') into exams from public.exams where batch_id=b.id;
 select coalesce(pg_catalog.array_agg(id),'{}') into assignments from public.academic_assignments where batch_id=b.id;
 select coalesce(pg_catalog.array_agg(id),'{}') into uploads from public.learning_material_uploads where batch_id=b.id;
 select coalesce(pg_catalog.array_agg(event_id),'{}') into events from public.notification_dispatches where batch_id=b.id;
 removes:=pg_catalog.jsonb_build_object(
  'enrollments',(select pg_catalog.count(*) from public.enrollments e where e.batch_id=b.id),
  'dues',pg_catalog.cardinality(dues),'subjects',pg_catalog.cardinality(subjects),
  'exams',pg_catalog.cardinality(exams),'results',(select pg_catalog.count(*) from public.exam_results r where r.exam_id=any(exams)),
  'assignments',pg_catalog.cardinality(assignments),'submissions',(select pg_catalog.count(*) from public.assignment_submissions x where x.assignment_id=any(assignments)),
  'materials',(select pg_catalog.count(*) from public.batch_contents c where c.batch_id=b.id),
  'announcements',(select pg_catalog.count(*) from public.announcements a where a.batch_id=b.id),
  'classes',(select pg_catalog.count(*) from public.class_sessions c where c.batch_id=b.id)+(select pg_catalog.count(*) from public.routine_slots r where r.batch_id=b.id));
 result:=pg_catalog.jsonb_build_object('kind','batch','id',b.id,'name',b.name||' · '||b.code,'allowed',pg_catalog.jsonb_array_length(blockers)=0,
  'blockers',blockers,'removes',removes,'deleted',false,'storageKeys','[]'::jsonb);
 if not coalesce(p_confirm,false) then return result;end if;
 if pg_catalog.jsonb_array_length(blockers)>0 then raise exception 'DELETE_BLOCKED';end if;
 delete from public.notifications where event_id=any(events);
 delete from public.notification_dispatches where batch_id=b.id;
 delete from public.announcements where batch_id=b.id;
 select coalesce(pg_catalog.array_agg(storage_key),'{}') into keys from public.learning_material_uploads where id=any(uploads);
 delete from public.batch_contents where batch_id=b.id;
 delete from public.learning_material_uploads where id=any(uploads);
 delete from public.exam_results where exam_id=any(exams);
 delete from public.assignment_submissions where assignment_id=any(assignments);
 delete from public.class_sessions where batch_id=b.id;
 delete from public.exams where id=any(exams);
 delete from public.academic_assignments where id=any(assignments);
 delete from public.routine_slots where batch_id=b.id;
 delete from public.syllabus_units where subject_id=any(subjects) and parent_id is not null;
 delete from public.syllabus_units where subject_id=any(subjects);
 delete from public.academic_subjects where id=any(subjects);
 perform public.coaching_delete_unpaid_dues(dues);
 delete from public.student_fee_concessions where batch_id=b.id;
 delete from public.fee_plans where batch_id=b.id;
 delete from public.batch_fee_rules where batch_id=b.id;
 delete from public.batch_admission_policies where batch_id=b.id;
 delete from public.enrollments where batch_id=b.id;
 delete from public.batches where id=b.id;
 result:=result||pg_catalog.jsonb_build_object('deleted',true,'storageKeys',pg_catalog.to_jsonb(keys));
 perform public.coaching_delete_finish(p_operation_id,'batch.deleted',b.id,payload||pg_catalog.jsonb_build_object('code',b.code),result);
 return result;
exception when foreign_key_violation then raise exception 'DELETE_BLOCKED_BY_RECORDS';
end;$function$;

revoke all on function public.coaching_delete_material(uuid,boolean,uuid) from public,anon;
revoke all on function public.coaching_delete_student(uuid,boolean,uuid) from public,anon;
revoke all on function public.coaching_delete_batch(uuid,boolean,uuid) from public,anon;
grant execute on function public.coaching_delete_material(uuid,boolean,uuid) to authenticated;
grant execute on function public.coaching_delete_student(uuid,boolean,uuid) to authenticated;
grant execute on function public.coaching_delete_batch(uuid,boolean,uuid) to authenticated;

-- A Teacher may remove a stored PDF only after its database record is gone (so a live material is never orphaned).
create or replace function public.coaching_learning_storage_unreferenced(p_name text)
 returns boolean language sql stable security definer set search_path='' as $function$
 select not exists(select 1 from public.learning_material_uploads u where u.storage_key=p_name);
$function$;
revoke all on function public.coaching_learning_storage_unreferenced(text) from public,anon;
grant execute on function public.coaching_learning_storage_unreferenced(text) to authenticated;
create policy learning_teacher_delete_unreferenced on storage.objects for delete to authenticated
 using (bucket_id='educentre-learning-materials' and public.coaching_media_actor_is_active_teacher() and public.coaching_learning_storage_unreferenced(name));
