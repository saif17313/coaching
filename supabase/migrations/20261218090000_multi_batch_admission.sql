-- Owner (2026-12-16), plan v3 phase 3: one Student in several batches, and an admission-fee choice per batch.
--  * Default "one batch per Student" is now off: a Student can be admitted to several batches at once. The
--    Settings → Admission rules switch still turns the old rule back on (a saved setting always wins).
--  * At admission the office picks, for each batch, the admission fee: full, a discount (৳ or %), or none.
--    The choice is kept in enrollment_fee_choices. It is applied once, as an audited waiver, as soon as that
--    batch's admission fee is on a bill (whichever way the fee is added), or at once if it is already billed.
--    "Full" (or no choice) keeps today's behaviour. Payments and receipts are never changed.
--  * A read for the admission screen: where this Student's admission fees were already charged.
-- Additive only: new table, new functions, a new trigger; the settings defaults are wrapped (same pattern as
-- 20261215140000), nothing is dropped or deleted.
begin;

-- ---------- default: several batches allowed ----------
alter function public.coaching_settings_defaults() rename to coaching_settings_defaults_20261218;
revoke all on function public.coaching_settings_defaults_20261218() from public,anon,authenticated;
create function public.coaching_settings_defaults() returns jsonb language sql immutable set search_path='' as $fn$
 select pg_catalog.jsonb_set(d,'{admission}',(d->'admission')||'{"oneBatchPerStudent":false}'::jsonb) from (select public.coaching_settings_defaults_20261218() d) x $fn$;
revoke all on function public.coaching_settings_defaults() from public,anon,authenticated;

-- ---------- the choice ----------
create table if not exists public.enrollment_fee_choices(
 student_id uuid not null references public.profiles(id) on delete restrict,
 batch_id uuid not null references public.batches(id) on delete restrict,
 mode text not null check(mode in ('full','discount','waive')),
 value_kind text check(value_kind in ('amount','percent')),
 value_minor bigint,
 reason text not null default '' check(char_length(reason)<=300),
 created_by uuid not null references public.profiles(id) on delete restrict,
 created_at timestamptz not null default now(),
 applied_due_id uuid references public.monthly_dues(id) on delete restrict,
 applied_minor bigint,
 applied_at timestamptz,
 primary key(student_id,batch_id),
 check((mode in ('full','waive') and value_kind is null and value_minor is null)
  or (mode='discount' and ((value_kind='amount' and value_minor between 1 and 100000000000) or (value_kind='percent' and value_minor between 1 and 100)))),
 check(mode='full' or char_length(pg_catalog.btrim(reason)) between 5 and 300)
);
create index if not exists enrollment_fee_choices_batch on public.enrollment_fee_choices(batch_id);
create index if not exists enrollment_fee_choices_creator on public.enrollment_fee_choices(created_by);
create index if not exists enrollment_fee_choices_due on public.enrollment_fee_choices(applied_due_id);
alter table public.enrollment_fee_choices enable row level security;
revoke all on public.enrollment_fee_choices from public,anon,authenticated;

-- Applies a saved discount / none to the first bill that carries this batch's admission fee. Runs once.
create or replace function public.coaching__apply_admission_choice(p_student_id uuid,p_batch_id uuid) returns bigint
language plpgsql security definer set search_path='' as $fn$
declare c record;d record;v_amt bigint;
begin
 select * into c from public.enrollment_fee_choices where student_id=p_student_id and batch_id=p_batch_id for update;
 if not found or c.mode='full' or c.applied_at is not null then return 0;end if;
 select md.id,x.admission_minor into d from public.monthly_dues md join public.student_due_breakdowns x on x.due_id=md.id
  where md.student_id=p_student_id and md.batch_id=p_batch_id and x.admission_minor>0 order by md.bill_period limit 1;
 if not found then return 0;end if;
 v_amt:=case when c.mode='waive' then d.admission_minor
  when c.value_kind='percent' then pg_catalog.round(d.admission_minor*c.value_minor/100.0)::bigint
  else least(c.value_minor,d.admission_minor) end;
 v_amt:=least(v_amt,greatest(0,public.coaching_due_outstanding(d.id)));
 if v_amt>0 then
  perform public.coaching__waive_internal(d.id,v_amt,'Admission fee '||case when c.mode='waive' then 'waived' else 'discount' end||': '||pg_catalog.btrim(c.reason),
   pg_catalog.md5('afc:'||p_student_id::text||':'||p_batch_id::text)::uuid,c.created_by);
 end if;
 update public.enrollment_fee_choices set applied_due_id=d.id,applied_minor=greatest(v_amt,0),applied_at=now() where student_id=p_student_id and batch_id=p_batch_id;
 return greatest(v_amt,0);
end;$fn$;
revoke all on function public.coaching__apply_admission_choice(uuid,uuid) from public,anon,authenticated;

-- Whenever an admission fee lands on a bill (auto fee on enrollment, quick admission charge, "Add admission fee").
create or replace function public.coaching_breakdown_admission_choice() returns trigger language plpgsql security definer set search_path='' as $fn$
declare d record;
begin
 if coalesce(new.admission_minor,0)<=0 or (tg_op='UPDATE' and coalesce(old.admission_minor,0)>0) then return null;end if;
 select student_id,batch_id into d from public.monthly_dues where id=new.due_id;
 if found then perform public.coaching__apply_admission_choice(d.student_id,d.batch_id);end if;
 return null;
end;$fn$;
revoke all on function public.coaching_breakdown_admission_choice() from public,anon,authenticated;
drop trigger if exists breakdown_admission_choice on public.student_due_breakdowns;
create trigger breakdown_admission_choice after insert or update of admission_minor on public.student_due_breakdowns
 for each row execute function public.coaching_breakdown_admission_choice();

-- Office: save the admission-fee choice for one Student and batch (before or after the batch is added).
create or replace function public.coaching_set_admission_fee_choice(p_student_id uuid,p_batch_id uuid,p_mode text,p_value_kind text,p_value_minor bigint,p_reason text,p_operation_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $fn$
declare a uuid:=(select auth.uid());c record;v_reason text:=pg_catalog.btrim(coalesce(p_reason,''));v_applied bigint;
begin
 if a is null or not public.current_user_is_teacher() or not public.coaching_current_user_is_active() then raise exception 'FORBIDDEN';end if;
 if p_operation_id is null or p_student_id is null or p_batch_id is null or p_mode not in ('full','discount','waive') then raise exception 'INVALID_INPUT';end if;
 if p_mode in ('full','waive') and (p_value_kind is not null or p_value_minor is not null) then raise exception 'INVALID_INPUT';end if;
 if p_mode='discount' and not ((p_value_kind='amount' and p_value_minor between 1 and 100000000000) or (p_value_kind='percent' and p_value_minor between 1 and 100)) then raise exception 'INVALID_AMOUNT';end if;
 if p_mode<>'full' and char_length(v_reason) not between 5 and 300 then raise exception 'INVALID_INPUT';end if;
 if not exists(select 1 from public.batches where id=p_batch_id) then raise exception 'BATCH_NOT_FOUND';end if;
 if not exists(select 1 from public.profiles where id=p_student_id and role='student') then raise exception 'STUDENT_NOT_FOUND';end if;
 select * into c from public.enrollment_fee_choices where student_id=p_student_id and batch_id=p_batch_id for update;
 if found and c.applied_at is not null then
  -- Already on the bill: the same choice again is a retry; a different one goes through Admission fee → Waive / Discount.
  if c.mode=p_mode and c.value_kind is not distinct from p_value_kind and c.value_minor is not distinct from p_value_minor then
   return pg_catalog.jsonb_build_object('mode',c.mode,'applied',true,'waivedMinor',coalesce(c.applied_minor,0)::text);
  end if;
  raise exception 'ADMISSION_CHOICE_APPLIED';
 end if;
 insert into public.enrollment_fee_choices(student_id,batch_id,mode,value_kind,value_minor,reason,created_by)
  values(p_student_id,p_batch_id,p_mode,p_value_kind,p_value_minor,v_reason,a)
  on conflict(student_id,batch_id) do update set mode=excluded.mode,value_kind=excluded.value_kind,value_minor=excluded.value_minor,reason=excluded.reason,created_by=excluded.created_by,created_at=now();
 insert into public.audit_logs(actor_id,action,entity_id,details) values(a,'admission.fee.choice',p_student_id,
  pg_catalog.jsonb_build_object('batchId',p_batch_id,'mode',p_mode,'valueKind',p_value_kind,'valueMinor',p_value_minor,'reason',v_reason));
 v_applied:=public.coaching__apply_admission_choice(p_student_id,p_batch_id);
 select * into c from public.enrollment_fee_choices where student_id=p_student_id and batch_id=p_batch_id;
 return pg_catalog.jsonb_build_object('mode',c.mode,'applied',c.applied_at is not null,'waivedMinor',v_applied::text);
end;$fn$;
revoke all on function public.coaching_set_admission_fee_choice(uuid,uuid,text,text,bigint,text,uuid) from public,anon,authenticated;
grant execute on function public.coaching_set_admission_fee_choice(uuid,uuid,text,text,bigint,text,uuid) to authenticated;

-- Office: the admission fees already on this Student's bills, one row per batch (for the admission screen).
create or replace function public.coaching_student_admission_fees(p_student_id uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $fn$
begin
 if (select auth.uid()) is null or not public.current_user_is_teacher() or not public.coaching_current_user_is_active() then raise exception 'FORBIDDEN';end if;
 return coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('batchId',b.id,'batchName',b.name,'batchCode',b.code,'period',f.bill_period,
   'admissionMinor',f.admission_minor::text,'waivedMinor',f.waived::text,'dueOutstandingMinor',f.outstanding::text) order by f.bill_period,b.name)
  from (select distinct on (md.batch_id) md.batch_id,md.bill_period,x.admission_minor,greatest(0,public.coaching_due_outstanding(md.id)) outstanding,
     coalesce((select sum(pa.amount_minor) from public.payment_adjustments pa where pa.due_id=md.id and pa.kind='waiver' and pa.reason like 'Admission fee %'),0) waived
    from public.monthly_dues md join public.student_due_breakdowns x on x.due_id=md.id
    where md.student_id=p_student_id and x.admission_minor>0 order by md.batch_id,md.bill_period) f
  join public.batches b on b.id=f.batch_id),'[]'::jsonb);
end;$fn$;
revoke all on function public.coaching_student_admission_fees(uuid) from public,anon,authenticated;
grant execute on function public.coaching_student_admission_fees(uuid) to authenticated;

commit;
notify pgrst,'reload schema';
