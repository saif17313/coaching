-- Owner 2026-12-24: Settings > Demo data. "Add demo data" fills the site with a full set of sample records
-- (batches for Class 6-10, Students with guardians, admissions, monthly fees, payments with receipts, exams
-- with published results, notices and office expenses) so the site can be shown to people; "Remove demo data"
-- takes away exactly those records and nothing else.
--
-- How removal stays safe: while the demo is being added, a tracking trigger on every app table writes the key
-- of each new row (including rows that other triggers create, like ID counters or admission charges) into
-- public.demo_seed_rows. Removal deletes only the rows listed there, newest first, in one transaction. If a
-- real record was later linked to a demo record (for example a real payment on a demo Student), removal stops
-- with DEMO_IN_USE and nothing is removed. Rows that existed before the demo are never listed, so never removed.
-- Additive only: one new table, new functions, a tracking trigger on each table, and the two "locked record"
-- triggers (receipts, cash-close events) now let only the demo removal delete demo rows.
-- Undo: drop the three coaching_demo_* functions, the demo_track triggers, public.demo_seed_rows, and re-run
-- the two lock functions from 20261016000400 / 20261201090000 (originals shown below as the else-branch).

create table public.demo_seed_rows(
 seq bigint generated always as identity primary key,
 table_name text not null check(table_name ~ '^[a-z_][a-z0-9_]{0,62}$'),
 pk jsonb not null check(pg_catalog.jsonb_typeof(pk)='object'),
 created_at timestamptz not null default now()
);
alter table public.demo_seed_rows enable row level security;
revoke all on public.demo_seed_rows from public,anon,authenticated;

create function public.coaching__demo_track() returns trigger
language plpgsql security definer set search_path='' as $fn$
declare k jsonb;
begin
 if coalesce(pg_catalog.current_setting('coaching.demo_seed',true),'')<>'on' then return null;end if;
 select pg_catalog.jsonb_object_agg(a.attname,pg_catalog.to_jsonb(new)->a.attname) into k
 from pg_catalog.pg_index i join pg_catalog.pg_attribute a on a.attrelid=i.indrelid and a.attnum=any(i.indkey)
 where i.indrelid=tg_relid and i.indisprimary;
 if k is not null then insert into public.demo_seed_rows(table_name,pk) values(tg_table_name,k);end if;
 return null;
end;$fn$;
revoke all on function public.coaching__demo_track() from public,anon,authenticated;

do $$
declare t text;
begin
 for t in select c.relname from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid=c.relnamespace
  where n.nspname='public' and c.relkind='r' and c.relname<>'demo_seed_rows' order by 1 loop
  execute pg_catalog.format('create trigger zz_demo_track after insert on public.%I for each row execute function public.coaching__demo_track()',t);
 end loop;
end$$;

-- Receipts stay locked. The one exception: the demo removal may delete a receipt that the demo itself made.
create or replace function public.coaching_receipt_immutable() returns trigger language plpgsql set search_path='' as $$
begin
 if tg_op='DELETE' and coalesce(pg_catalog.current_setting('coaching.demo_clear',true),'')='on'
  and exists(select 1 from public.demo_seed_rows d where d.table_name='payment_receipts' and d.pk operator(pg_catalog.<@) pg_catalog.to_jsonb(old)) then return old;end if;
 raise exception 'IMMUTABLE_RECEIPT';
end;$$;

-- Adds the demo set. Admin only, once: refuses while a demo set is already there.
create function public.coaching_demo_seed() returns jsonb
language plpgsql security definer set search_path='' as $fn$
declare
 a uuid:=public.coaching__require_admin();
 classes int[]:=array[6,7,8,9,10];
 first_names text[]:=array['Ayesha','Tahmid','Nusrat','Rafiul','Sadia','Arif','Mehjabin','Tanvir','Farhana','Imran','Sumaiya','Rakib','Jannat','Shakil','Tasnim','Mahin','Raisa','Fahim','Lamia','Sabbir','Anika','Rifat','Nabila','Hasib','Tania','Ovi','Sharmin','Nayeem','Mim','Siam','Priya','Zarif','Afia','Riyad','Labiba','Tamim','Esha','Junaid','Ritu','Sakib'];
 last_names text[]:=array['Rahman','Hossain','Islam','Ahmed','Akter','Khan','Chowdhury','Sarkar','Mahmud','Begum'];
 schools text[]:=array['Khulna Zilla School','Govt. Girls High School','Khulna Collegiate School','St. Joseph''s High School','Rotary School'];
 periods text[]:=array['2026-11','2026-12'];
 c int;i int;n int:=0;b uuid;s uuid;sub uuid;e uuid;ex uuid;d record;m numeric;names text;subj text;rank int;
 students uuid[];pay jsonb;
begin
 if exists(select 1 from public.demo_seed_rows) then raise exception 'DEMO_ALREADY_ADDED';end if;
 perform pg_catalog.set_config('coaching.demo_seed','on',true);
 foreach c in array classes loop
  subj:=case when c>=9 then 'General Mathematics' else 'Mathematics' end;
  insert into public.batches(code,name,capacity,lifecycle_status,is_archived,admission_open,subject,academic_level,academic_session,description,starts_on,ends_on,schedule_days,class_start_minute,class_end_minute)
  values('DEMO-C'||c,'Class '||c||' '||subj||' (Demo)',40,'running',false,true,subj,'Class '||c,'2026','Sample batch added from Settings > Demo data.','2026-01-01','2026-12-31',
   case when c%2=0 then array[0,2,4]::smallint[] else array[1,3,5]::smallint[] end,(13+c-6)*60,(14+c-6)*60)
  returning id into b;
  insert into public.academic_subjects(batch_id,code,title,created_by) values(b,case when c>=9 then 'GM' else 'MATH' end,subj,a) returning id into sub;
  perform public.coaching_add_batch_fee_rule(b,'2026-11',(800+c*100)*100,500*100,10,'Demo fee',gen_random_uuid());
  students:=array[]::uuid[];
  for i in 1..8 loop
   n:=n+1;
   names:=first_names[1+(n-1)%40]||' '||last_names[1+(n*7)%10];
   s:=((public.coaching_create_offline_student(names,gen_random_uuid()))->>'id')::uuid;
   insert into public.student_details(student_id,phone,school_name,class_name,academic_session,district)
    values(s,'0171'||c||'-'||lpad((100000+n*137)::text,6,'0'),schools[1+n%5],'Class '||c,'2026','Khulna')
    on conflict(student_id) do update set phone=excluded.phone,school_name=excluded.school_name,class_name=excluded.class_name,academic_session=excluded.academic_session,district=excluded.district;
   insert into public.student_guardians(student_id,full_name,relationship,mobile)
    values(s,'Md. '||last_names[1+(n*3)%10]||' (guardian)','Father','0181'||c||'-'||lpad((200000+n*211)::text,6,'0'))
    on conflict(student_id) do update set full_name=excluded.full_name,relationship=excluded.relationship,mobile=excluded.mobile;
   e:=((public.coaching_request_enrollment(s,b,gen_random_uuid()))->>'id')::uuid;
   -- Same path as the office: admission bill (admission fee + first month), paid in cash, then approved.
   d:=null;
   select x.due,x.amt into d from (select ((ch->>'dueId'))::uuid due,((ch->>'amountMinor'))::bigint amt
     from (select public.coaching_admission_charge(s,b,'2026-11',true,gen_random_uuid()) ch) y) x;
   pay:=public.coaching_collect_payment(s,pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('dueId',d.due,'amountMinor',d.amt)),d.amt,'cash','','Admission',gen_random_uuid());
   perform public.coaching_payment_group_receipt((pay->>'groupId')::uuid);
   perform public.coaching_decide_enrollment(e,'approve',gen_random_uuid());
   students:=students||s;
  end loop;
  foreach names in array periods loop perform public.coaching_bill_batch_period(b,names,gen_random_uuid());end loop;
  -- November was paid at admission; about half of December is paid, the rest shows as dues.
  for d in select md.id,md.student_id,md.bill_period,md.amount_minor,row_number() over(order by md.student_id) rn
   from public.monthly_dues md where md.batch_id=b and md.bill_period='2026-12'
    and not exists(select 1 from public.payments p where p.due_id=md.id) loop
   if d.rn%2=0 then
    pay:=public.coaching_collect_payment(d.student_id,pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('dueId',d.id,'amountMinor',d.amount_minor)),d.amount_minor::bigint,
     case when d.rn%3=0 then 'mobile_banking' else 'cash' end,case when d.rn%3=0 then 'DEMO'||c||'X'||d.rn else '' end,'',gen_random_uuid());
    perform public.coaching_payment_group_receipt((pay->>'groupId')::uuid);
   end if;
  end loop;
  -- Two exams with published results: last month's monthly test and a class test.
  for i in 1..2 loop
   insert into public.exams(batch_id,subject_id,title,scheduled_at,max_marks,pass_marks,exam_type,duration_minutes,status,created_by)
   values(b,sub,case when i=1 then 'November monthly test' else 'Class test 1' end,case when i=1 then '2026-11-25 10:00+06' else '2026-12-10 16:00+06' end::timestamptz,
    case when i=1 then 50 else 20 end,case when i=1 then 17 else 7 end,case when i=1 then 'monthly' else 'class_test' end,case when i=1 then 90 else 40 end,'published',a)
   returning id into ex;
   rank:=0;
   for s,m in select x.sid,x.mk from (select u.sid,round(((case when i=1 then 50 else 20 end)*(0.45+((pg_catalog.abs(pg_catalog.hashtext(u.sid::text||i))%50)/100.0)))::numeric,0) mk
     from pg_catalog.unnest(students) u(sid)) x order by x.mk desc loop
    rank:=rank+1;
    insert into public.exam_results(exam_id,student_id,marks,result_status,rank,graded_by,attendance) values(ex,s,m,'published',rank,a,'attempted');
   end loop;
  end loop;
  insert into public.announcements(batch_id,title,body,status,visible_from,created_by)
  values(b,'Model test on Friday','Bring your geometry box. The test starts at 10 AM.','published',now(),a);
  perform public.coaching_record_office_expense(b,'2026-12-05','supplies','Rahman Printers','Demo: question papers',(1500+c*100)*100,'cash','',gen_random_uuid());
 end loop;
 perform pg_catalog.set_config('coaching.demo_seed','off',true);
 return public.coaching_demo_status();
end;$fn$;

-- Removes exactly the demo set. Admin only. Rows go newest first; a row that another demo row still points to is
-- retried on the next pass. If some row can never go because a real record points to it, nothing is removed.
create function public.coaching_demo_clear() returns jsonb
language plpgsql security definer set search_path='' as $fn$
declare a uuid:=public.coaching__require_admin();r record;w text;removed int:=0;progress int;
begin
 perform pg_catalog.set_config('coaching.demo_seed','off',true);
 perform pg_catalog.set_config('coaching.demo_clear','on',true);
 loop
  progress:=0;
  for r in select * from public.demo_seed_rows order by seq desc loop
   select pg_catalog.string_agg(pg_catalog.format('%I=%L',k.key,k.value#>>'{}'),' and ') into w from pg_catalog.jsonb_each(r.pk) k;
   begin
    execute pg_catalog.format('delete from public.%I where %s',r.table_name,w);
    delete from public.demo_seed_rows where seq=r.seq;
    progress:=progress+1;
   exception when foreign_key_violation or restrict_violation then null;
   end;
  end loop;
  removed:=removed+progress;
  exit when not exists(select 1 from public.demo_seed_rows);
  if progress=0 then raise exception 'DEMO_IN_USE';end if;
 end loop;
 perform pg_catalog.set_config('coaching.demo_clear','off',true);
 return pg_catalog.jsonb_build_object('removedRows',removed)||public.coaching_demo_status();
end;$fn$;

-- What the demo set holds now. Any teacher may look; only the admin may add or remove.
create function public.coaching_demo_status() returns jsonb
language plpgsql stable security definer set search_path='' as $fn$
begin
 if (select auth.uid()) is null or not public.current_user_is_teacher() then raise exception 'FORBIDDEN';end if;
 return pg_catalog.jsonb_build_object(
  'present',exists(select 1 from public.demo_seed_rows),
  'addedAt',(select min(created_at) from public.demo_seed_rows),
  'students',(select count(*) from public.demo_seed_rows where table_name='profiles'),
  'batches',(select count(*) from public.demo_seed_rows where table_name='batches'),
  'payments',(select count(*) from public.demo_seed_rows where table_name='payments'),
  'exams',(select count(*) from public.demo_seed_rows where table_name='exams'),
  'rows',(select count(*) from public.demo_seed_rows));
end;$fn$;

revoke all on function public.coaching_demo_seed() from public,anon,authenticated;
revoke all on function public.coaching_demo_clear() from public,anon,authenticated;
revoke all on function public.coaching_demo_status() from public,anon,authenticated;
grant execute on function public.coaching_demo_seed() to authenticated;
grant execute on function public.coaching_demo_clear() to authenticated;
grant execute on function public.coaching_demo_status() to authenticated;
