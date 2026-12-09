-- Owner (2026-12-10): Students who were enrolled before the admission-fee rule never got the batch admission fee
-- charged. Staff can now add it — for one Student or for every Student of a batch who is missing it.
-- The fee is added to this month's bill for that batch (created if it does not exist yet), shown separately in the
-- bill breakdown (admission vs tuition). A Student is never charged the admission fee twice for the same batch.

create or replace function public.coaching__charge_admission_fee(p_student_id uuid,p_batch_id uuid,p_actor uuid) returns jsonb
language plpgsql security definer set search_path='' as $fn$
declare v_period text:=pg_catalog.to_char(public.coaching_dhaka_now(),'YYYY-MM');r record;plan record;d record;v_fee bigint;v_due uuid;
begin
 if not exists(select 1 from public.enrollments e where e.student_id=p_student_id and e.batch_id=p_batch_id and e.status in ('pending','active')) then raise exception 'STUDENT_NOT_ENROLLED';end if;
 select * into r from public.batch_fee_rules where batch_id=p_batch_id and effective_from<=v_period order by effective_from desc limit 1;
 if not found or coalesce(r.admission_fee_minor,0)<=0 then raise exception 'NO_ADMISSION_FEE';end if;
 v_fee:=r.admission_fee_minor;
 if exists(select 1 from public.monthly_dues md join public.student_due_breakdowns x on x.due_id=md.id where md.student_id=p_student_id and md.batch_id=p_batch_id and x.admission_minor>0)
  then raise exception 'ADMISSION_FEE_ALREADY_CHARGED';end if;
 select * into d from public.monthly_dues where student_id=p_student_id and batch_id=p_batch_id and bill_period=v_period for update;
 if found then
  update public.monthly_dues set amount_minor=amount_minor+v_fee where id=d.id;
  insert into public.student_due_breakdowns(due_id,admission_minor,tuition_minor,other_minor,created_by) values(d.id,v_fee,d.amount_minor,0,p_actor)
   on conflict(due_id) do update set admission_minor=public.student_due_breakdowns.admission_minor+v_fee;
  v_due:=d.id;
 else
  select * into plan from public.fee_plans where batch_id=p_batch_id and bill_period=v_period for update;
  if not found then
   insert into public.fee_plans(batch_id,bill_period,amount_minor,due_on,label,created_by)
    values(p_batch_id,v_period,r.monthly_fee_minor,pg_catalog.make_date(split_part(v_period,'-',1)::integer,split_part(v_period,'-',2)::integer,r.due_day),'Monthly tuition '||v_period,p_actor) returning * into plan;
  end if;
  insert into public.monthly_dues(fee_plan_id,student_id,batch_id,bill_period,amount_minor) values(plan.id,p_student_id,p_batch_id,v_period,plan.amount_minor+v_fee) returning id into v_due;
  insert into public.student_due_breakdowns(due_id,admission_minor,tuition_minor,other_minor,created_by) values(v_due,v_fee,plan.amount_minor,0,p_actor);
 end if;
 update public.student_admission_details set admission_due_id=v_due where student_id=p_student_id and admission_due_id is null;
 insert into public.audit_logs(actor_id,action,entity_id,details) values(p_actor,'admission.fee.added',p_student_id,pg_catalog.jsonb_build_object('batchId',p_batch_id,'dueId',v_due,'admissionMinor',v_fee,'period',v_period));
 return pg_catalog.jsonb_build_object('studentId',p_student_id,'dueId',v_due,'admissionMinor',v_fee::text,'period',v_period);
end;$fn$;
revoke all on function public.coaching__charge_admission_fee(uuid,uuid,uuid) from public,anon,authenticated;

-- One Student, or (p_student_id null) every pending/active Student of the batch who has not been charged yet.
create or replace function public.coaching_add_admission_fee(p_batch_id uuid,p_student_id uuid,p_operation_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $fn$
declare a uuid:=(select auth.uid());prior record;payload jsonb;result jsonb;s record;v_rows jsonb:='[]'::jsonb;v_skipped int:=0;
begin
 if a is null or not public.current_user_is_teacher() or not public.coaching_current_user_is_active() then raise exception 'FORBIDDEN';end if;
 if p_batch_id is null or p_operation_id is null then raise exception 'INVALID_INPUT';end if;
 payload:=pg_catalog.jsonb_build_object('batchId',p_batch_id,'studentId',p_student_id);
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(a::text),pg_catalog.hashtext(p_operation_id::text));
 select m.operation_type,m.payload,m.result into prior from public.coaching_mutation_receipts m where m.actor_id=a and m.operation_id=p_operation_id for update;
 if found then if prior.operation_type<>'admission.fee' or prior.payload<>payload then raise exception 'IDEMPOTENCY_CONFLICT';end if;return prior.result;end if;
 perform 1 from public.batches where id=p_batch_id and not is_archived for update;
 if not found then raise exception 'BATCH_UNAVAILABLE';end if;
 if p_student_id is not null then
  v_rows:=pg_catalog.jsonb_build_array(public.coaching__charge_admission_fee(p_student_id,p_batch_id,a));
 else
  for s in select e.student_id from public.enrollments e join public.profiles p on p.id=e.student_id where e.batch_id=p_batch_id and e.status in ('pending','active') order by p.full_name loop
   if exists(select 1 from public.monthly_dues md join public.student_due_breakdowns x on x.due_id=md.id where md.student_id=s.student_id and md.batch_id=p_batch_id and x.admission_minor>0) then v_skipped:=v_skipped+1;continue;end if;
   v_rows:=v_rows||pg_catalog.jsonb_build_array(public.coaching__charge_admission_fee(s.student_id,p_batch_id,a));
  end loop;
 end if;
 result:=pg_catalog.jsonb_build_object('charged',v_rows,'count',pg_catalog.jsonb_array_length(v_rows),'alreadyCharged',v_skipped);
 insert into public.coaching_mutation_receipts(actor_id,operation_id,operation_type,payload,result) values(a,p_operation_id,'admission.fee',payload,result);
 return result;
end;$fn$;
revoke all on function public.coaching_add_admission_fee(uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.coaching_add_admission_fee(uuid,uuid,uuid) to authenticated;

-- Staff: how many Students of a batch still have no admission fee charged (for the batch page button).
create or replace function public.coaching_admission_fee_status(p_batch_id uuid) returns jsonb language plpgsql stable security definer set search_path='' as $fn$
declare v_period text:=pg_catalog.to_char(public.coaching_dhaka_now(),'YYYY-MM');
begin
 if (select auth.uid()) is null or not public.current_user_is_teacher() then raise exception 'FORBIDDEN';end if;
 return pg_catalog.jsonb_build_object(
  'admissionFeeMinor',coalesce((select r.admission_fee_minor from public.batch_fee_rules r where r.batch_id=p_batch_id and r.effective_from<=v_period order by r.effective_from desc limit 1),0)::text,
  'missing',coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('studentId',p.id,'name',p.full_name) order by p.full_name) from public.enrollments e join public.profiles p on p.id=e.student_id
   where e.batch_id=p_batch_id and e.status in ('pending','active')
    and not exists(select 1 from public.monthly_dues md join public.student_due_breakdowns x on x.due_id=md.id where md.student_id=e.student_id and md.batch_id=p_batch_id and x.admission_minor>0)),'[]'::jsonb));
end;$fn$;
revoke all on function public.coaching_admission_fee_status(uuid) from public,anon,authenticated;
grant execute on function public.coaching_admission_fee_status(uuid) to authenticated;
