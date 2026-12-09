-- V4 U01 quick admission wizard support. Additive; no new tables.
-- The wizard reuses the existing commands (offline Student, admission details, enrollment request/decision,
-- application review, payment collection, login invitation). This migration only adds:
--  1. a duplicate check before a new Student is created,
--  2. the first charge for ONE new Student (monthly fee + optional admission fee) without billing the whole batch,
--  3. a read of the five admission gates with the next action, and the list of unfinished admissions (resume).

------------------------------------------------------------------------------------------------------
-- 1. Duplicate check. A shared guardian phone is a hint ("possible sibling"), never an identity match.
------------------------------------------------------------------------------------------------------
create function public.coaching_admission_dedupe(p_name text,p_phone text,p_guardian_mobile text) returns jsonb
language plpgsql stable security definer set search_path='' as $fn$
declare v_name text:=lower(regexp_replace(pg_catalog.btrim(coalesce(p_name,'')),'\s+',' ','g'));
 v_phone text:=right(regexp_replace(coalesce(p_phone,''),'[^0-9]','','g'),10);v_gm text:=right(regexp_replace(coalesce(p_guardian_mobile,''),'[^0-9]','','g'),10);
begin
 if (select auth.uid()) is null or not public.current_user_is_teacher() or not public.coaching_current_user_is_active() then raise exception 'FORBIDDEN';end if;
 if char_length(v_name)>160 or char_length(coalesce(p_phone,''))>30 or char_length(coalesce(p_guardian_mobile,''))>30 or v_name ~ '[[:cntrl:]]' then raise exception 'INVALID_INPUT';end if;
 return coalesce((select pg_catalog.jsonb_agg(x order by (x->>'score')::int desc,x->>'name') from (
  select pg_catalog.jsonb_build_object('studentId',p.id,'name',p.full_name,'studentNumber',coalesce(ad.admission_roll,''),'className',coalesce(sd.class_name,''),
   'guardianName',coalesce(g.full_name,''),'accountStatus',p.account_status,
   'reasons',pg_catalog.to_jsonb(array_remove(array[
     case when char_length(v_phone)>=10 and right(regexp_replace(coalesce(sd.phone,''),'[^0-9]','','g'),10)=v_phone then 'same_phone' end,
     case when char_length(v_name)>=3 and lower(regexp_replace(pg_catalog.btrim(p.full_name),'\s+',' ','g'))=v_name then 'same_name' end,
     case when char_length(v_gm)>=10 and right(regexp_replace(coalesce(g.mobile,''),'[^0-9]','','g'),10)=v_gm then 'same_guardian_mobile' end],null)),
   'score',(case when char_length(v_phone)>=10 and right(regexp_replace(coalesce(sd.phone,''),'[^0-9]','','g'),10)=v_phone then 2 else 0 end)
    +(case when char_length(v_name)>=3 and lower(regexp_replace(pg_catalog.btrim(p.full_name),'\s+',' ','g'))=v_name then 2 else 0 end)
    +(case when char_length(v_gm)>=10 and right(regexp_replace(coalesce(g.mobile,''),'[^0-9]','','g'),10)=v_gm then 1 else 0 end)) x
  from public.profiles p left join public.student_details sd on sd.student_id=p.id left join public.student_guardians g on g.student_id=p.id
   left join public.student_admission_details ad on ad.student_id=p.id
  where p.role='student' and (
   (char_length(v_phone)>=10 and right(regexp_replace(coalesce(sd.phone,''),'[^0-9]','','g'),10)=v_phone)
   or (char_length(v_name)>=3 and lower(regexp_replace(pg_catalog.btrim(p.full_name),'\s+',' ','g'))=v_name)
   or (char_length(v_gm)>=10 and right(regexp_replace(coalesce(g.mobile,''),'[^0-9]','','g'),10)=v_gm))
  limit 10) y),'[]'::jsonb);
end;$fn$;
revoke all on function public.coaching_admission_dedupe(text,text,text) from public,anon,authenticated;
grant execute on function public.coaching_admission_dedupe(text,text,text) to authenticated;

------------------------------------------------------------------------------------------------------
-- 2. First charge for one Student in one batch and month, from the batch fee rule in force for that month.
--    Creates the month's fee plan if the batch has none yet (plan only — other Students are not billed).
--    Amount = monthly fee + admission fee (optional); the split is kept in student_due_breakdowns.
------------------------------------------------------------------------------------------------------
create function public.coaching_admission_charge(p_student_id uuid,p_batch_id uuid,p_period text,p_include_admission boolean,p_operation_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $fn$
declare a uuid:=(select auth.uid());prior record;payload jsonb;result jsonb;b record;r record;plan record;v_due uuid;v_adm bigint;
begin
 if a is null or not public.current_user_is_teacher() or not public.coaching_current_user_is_active() then raise exception 'FORBIDDEN';end if;
 if p_operation_id is null or p_student_id is null or p_batch_id is null or p_include_admission is null or coalesce(p_period,'') !~ '^[0-9]{4}-(0[1-9]|1[0-2])$' then raise exception 'INVALID_INPUT';end if;
 payload:=pg_catalog.jsonb_build_object('studentId',p_student_id,'batchId',p_batch_id,'period',p_period,'includeAdmission',p_include_admission);
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(a::text),pg_catalog.hashtext(p_operation_id::text));
 select m.operation_type,m.payload,m.result into prior from public.coaching_mutation_receipts m where m.actor_id=a and m.operation_id=p_operation_id for update;
 if found then if prior.operation_type<>'admission.charge' or prior.payload<>payload then raise exception 'IDEMPOTENCY_CONFLICT';end if;return prior.result;end if;
 select * into b from public.batches where id=p_batch_id for update;
 if not found then raise exception 'BATCH_NOT_FOUND';end if;
 if b.is_archived or b.lifecycle_status not in ('open','running') then raise exception 'BATCH_NOT_BILLABLE';end if;
 if not exists(select 1 from public.profiles where id=p_student_id and role='student' and account_status='active') then raise exception 'STUDENT_NOT_ACTIVE';end if;
 if exists(select 1 from public.student_lifecycle l where l.student_id=p_student_id and l.status<>'active') then raise exception 'STUDENT_NOT_ACTIVE';end if;
 -- The Student must be applying to (or enrolled in) this batch; this is not a way to bill unrelated Students.
 if not exists(select 1 from public.enrollments e where e.student_id=p_student_id and e.batch_id=p_batch_id and e.status in ('pending','active')) then raise exception 'STUDENT_NOT_ENROLLED';end if;
 select * into r from public.batch_fee_rules where batch_id=p_batch_id and effective_from<=p_period order by effective_from desc limit 1;
 if not found then raise exception 'NO_FEE_RULE';end if;
 select * into plan from public.fee_plans where batch_id=p_batch_id and bill_period=p_period for update;
 if not found then
  insert into public.fee_plans(batch_id,bill_period,amount_minor,due_on,label,created_by)
   values(p_batch_id,p_period,r.monthly_fee_minor,pg_catalog.make_date(split_part(p_period,'-',1)::integer,split_part(p_period,'-',2)::integer,r.due_day),'Monthly tuition '||p_period,a)
   returning * into plan;
 end if;
 if exists(select 1 from public.monthly_dues where student_id=p_student_id and batch_id=p_batch_id and bill_period=p_period) then raise exception 'CHARGE_ALREADY_ASSIGNED';end if;
 v_adm:=case when p_include_admission then r.admission_fee_minor else 0 end;
 insert into public.monthly_dues(fee_plan_id,student_id,batch_id,bill_period,amount_minor) values(plan.id,p_student_id,p_batch_id,p_period,plan.amount_minor+v_adm) returning id into v_due;
 insert into public.student_due_breakdowns(due_id,admission_minor,tuition_minor,other_minor,created_by) values(v_due,v_adm,plan.amount_minor,0,a);
 if v_adm>0 then update public.student_admission_details set admission_due_id=v_due where student_id=p_student_id and admission_due_id is null;end if;
 result:=pg_catalog.jsonb_build_object('dueId',v_due,'planId',plan.id,'period',p_period,'tuitionMinor',plan.amount_minor::text,'admissionMinor',v_adm::text,'amountMinor',(plan.amount_minor+v_adm)::text);
 insert into public.audit_logs(actor_id,action,entity_id,details) values(a,'admission.charge',p_student_id,payload||result);
 insert into public.coaching_mutation_receipts(actor_id,operation_id,operation_type,payload,result) values(a,p_operation_id,'admission.charge',payload,result);
 return result;
end;$fn$;
revoke all on function public.coaching_admission_charge(uuid,uuid,text,boolean,uuid) from public,anon,authenticated;
grant execute on function public.coaching_admission_charge(uuid,uuid,text,boolean,uuid) to authenticated;

------------------------------------------------------------------------------------------------------
-- 3. Gates. "Admitted" is only ever reported when an enrollment is actually active.
--    Gates: application review · enrollment approval · fees (per batch policy) · account active · portal login.
------------------------------------------------------------------------------------------------------
create function public.coaching_admission_status(p_student_id uuid) returns jsonb language plpgsql stable security definer set search_path='' as $fn$
declare p record;w record;login jsonb;v_batches jsonb;v_missing text[]:='{}';v_life text;v_period text:=pg_catalog.to_char(public.coaching_dhaka_now(),'YYYY-MM');
begin
 if (select auth.uid()) is null or not public.current_user_is_teacher() or not public.coaching_current_user_is_active() then raise exception 'FORBIDDEN';end if;
 select pr.id,pr.full_name,pr.account_status,coalesce(ad.admission_roll,'') roll,ad.created_at,coalesce(sd.class_name,'') class_name,coalesce(sd.phone,'') phone,
  coalesce(g.full_name,'') guardian_name,coalesce(g.mobile,'') guardian_mobile into p
  from public.profiles pr left join public.student_admission_details ad on ad.student_id=pr.id left join public.student_details sd on sd.student_id=pr.id
  left join public.student_guardians g on g.student_id=pr.id where pr.id=p_student_id and pr.role='student';
 if not found then raise exception 'STUDENT_NOT_FOUND';end if;
 select * into w from public.student_application_workflows where student_id=p_student_id;
 select status into v_life from public.student_lifecycle where student_id=p_student_id;
 if char_length(btrim(p.class_name))=0 then v_missing:=v_missing||'className'::text;end if;
 if char_length(btrim(p.guardian_name))<2 then v_missing:=v_missing||'guardianName'::text;end if;
 if char_length(regexp_replace(p.guardian_mobile,'[^0-9]','','g'))<7 then v_missing:=v_missing||'guardianMobile'::text;end if;
 login:=public.coaching_student_login_state(p_student_id);
 select coalesce(pg_catalog.jsonb_agg(x order by x->>'batchName'),'[]'::jsonb) into v_batches from (
  select pg_catalog.jsonb_build_object('enrollmentId',e.id,'batchId',b.id,'batchName',b.name,'status',e.status,
   'batchOpen',not b.is_archived and b.lifecycle_status in ('open','running'),'admissionOpen',b.admission_open,
   'capacity',b.capacity,'activeCount',(select count(*) from public.enrollments x where x.batch_id=b.id and x.status='active'),
   'hasFeeRule',exists(select 1 from public.batch_fee_rules r where r.batch_id=b.id and r.effective_from<=v_period),
   'feeRule',(select pg_catalog.jsonb_build_object('monthlyFeeMinor',r.monthly_fee_minor::text,'admissionFeeMinor',r.admission_fee_minor::text,'dueDay',r.due_day) from public.batch_fee_rules r where r.batch_id=b.id and r.effective_from<=v_period order by r.effective_from desc limit 1),
   'policy',pg_catalog.jsonb_build_object('requireReview',coalesce(pol.require_review,false),'requireSettled',coalesce(pol.require_settled,false),'minimumPaidMinor',coalesce(pol.minimum_paid_minor,0)::text),
   'chargedMinor',coalesce((select sum(d.amount_minor) from public.monthly_dues d where d.student_id=p_student_id and d.batch_id=b.id),0)::text,
   'dueCount',(select count(*) from public.monthly_dues d where d.student_id=p_student_id and d.batch_id=b.id),
   'paidMinor',coalesce((select sum(pm.amount_minor) from public.payments pm join public.monthly_dues d on d.id=pm.due_id where d.student_id=p_student_id and d.batch_id=b.id),0)::text,
   'outstandingMinor',coalesce((select sum(greatest(0,public.coaching_due_outstanding(d.id))) from public.monthly_dues d where d.student_id=p_student_id and d.batch_id=b.id),0)::text,
   'pendingClaimMinor',coalesce((select sum(c.amount_minor) from public.student_payment_claims c join public.monthly_dues d on d.id=c.due_id where c.status='pending' and d.student_id=p_student_id and d.batch_id=b.id),0)::text) x
  from public.enrollments e join public.batches b on b.id=e.batch_id left join public.batch_admission_policies pol on pol.batch_id=b.id where e.student_id=p_student_id) y;
 return pg_catalog.jsonb_build_object('studentId',p.id,'name',p.full_name,'studentNumber',p.roll,'className',p.class_name,'phone',p.phone,'guardianName',p.guardian_name,'guardianMobile',p.guardian_mobile,
  'createdAt',p.created_at,'missing',pg_catalog.to_jsonb(v_missing),'lifecycle',coalesce(v_life,'active'),
  'gates',pg_catalog.jsonb_build_object(
   'review',pg_catalog.jsonb_build_object('status',coalesce(w.review_status,'draft'),'reason',coalesce(w.review_reason,''),'revision',coalesce(w.revision,0)),
   'account',pg_catalog.jsonb_build_object('status',p.account_status),
   'login',login),
  'batches',v_batches,
  'admitted',exists(select 1 from public.enrollments e where e.student_id=p_student_id and e.status='active'));
end;$fn$;
revoke all on function public.coaching_admission_status(uuid) from public,anon,authenticated;
grant execute on function public.coaching_admission_status(uuid) to authenticated;

-- Unfinished admissions (resume on any device): Students admitted in the last 60 days with no active enrollment.
create function public.coaching_admission_unfinished() returns jsonb language plpgsql stable security definer set search_path='' as $fn$
begin
 if (select auth.uid()) is null or not public.current_user_is_teacher() or not public.coaching_current_user_is_active() then raise exception 'FORBIDDEN';end if;
 return coalesce((select pg_catalog.jsonb_agg(x order by x->>'createdAt' desc) from (
  select pg_catalog.jsonb_build_object('studentId',p.id,'name',p.full_name,'studentNumber',coalesce(ad.admission_roll,''),'createdAt',ad.created_at,
   'pendingBatches',(select count(*) from public.enrollments e where e.student_id=p.id and e.status='pending'),
   'reviewStatus',coalesce((select w.review_status from public.student_application_workflows w where w.student_id=p.id),'draft')) x
  from public.profiles p join public.student_admission_details ad on ad.student_id=p.id
  where p.role='student' and p.account_status='active' and ad.created_at>pg_catalog.now()-interval '60 days'
   and not exists(select 1 from public.enrollments e where e.student_id=p.id and e.status='active')
   and not exists(select 1 from public.student_lifecycle l where l.student_id=p.id and l.status in ('cancelled','completed'))
  order by ad.created_at desc limit 30) y),'[]'::jsonb);
end;$fn$;
revoke all on function public.coaching_admission_unfinished() from public,anon,authenticated;
grant execute on function public.coaching_admission_unfinished() to authenticated;
