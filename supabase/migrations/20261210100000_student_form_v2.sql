-- Student admission details v2 (owner, 2026-12-10). Additive.
-- * Guardian may have up to 3 more mobile numbers; the first (guardianMobile) stays the primary number for SMS.
-- * The office enters admission details; a Student sees them and may only add/change the optional email.
alter table public.student_form_profiles add column if not exists guardian_mobiles_extra text[] not null default '{}'
 check(pg_catalog.cardinality(guardian_mobiles_extra)<=3 and pg_catalog.array_to_string(guardian_mobiles_extra,',') !~ '[^0-9+ ,-]');

create or replace function public.coaching_student_form_read(p_student_id uuid default null) returns jsonb language plpgsql stable security definer set search_path='' as $fn$
declare a uuid:=(select auth.uid());t boolean:=public.current_user_is_teacher();s uuid:=coalesce(p_student_id,(select auth.uid()));p record;f record;u record;v_filled int:=0;v_total int:=12;
begin
 if a is null or (not t and (s<>a or not exists(select 1 from public.profiles where id=a and role='student' and account_status='active'))) or (t and not public.coaching_current_user_is_active()) then raise exception 'FORBIDDEN';end if;
 select pr.id,pr.full_name,pr.account_status,coalesce(ad.admission_roll,'') roll,ad.revision,coalesce(sd.phone,'') phone,coalesce(sd.present_address,'') address,coalesce(sd.school_name,'') school,
  coalesce(sd.class_name,'') class_name,sd.photo_media_id,sd.date_of_birth,coalesce(g.full_name,'') guardian_name,coalesce(g.mobile,'') guardian_mobile,coalesce(g.relationship,'') relationship into p
  from public.profiles pr left join public.student_admission_details ad on ad.student_id=pr.id left join public.student_details sd on sd.student_id=pr.id
  left join public.student_guardians g on g.student_id=pr.id where pr.id=s and pr.role='student';
 if not found then raise exception 'STUDENT_NOT_FOUND';end if;
 select * into f from public.student_form_profiles where student_id=s;
 select email into u from auth.users where id=s;
 v_filled:=(case when char_length(btrim(p.full_name))>=2 then 1 else 0 end)+(case when p.guardian_name<>'' then 1 else 0 end)+(case when coalesce(f.guardian_occupation,'')<>'' then 1 else 0 end)
  +(case when p.address<>'' then 1 else 0 end)+(case when p.guardian_mobile<>'' then 1 else 0 end)+(case when p.phone<>'' then 1 else 0 end)+(case when p.school<>'' then 1 else 0 end)
  +(case when p.class_name<>'' then 1 else 0 end)+(case when coalesce(f.school_roll,'')<>'' then 1 else 0 end)+(case when coalesce(f.shift,'')<>'' then 1 else 0 end)
  +(case when coalesce(f.section,'')<>'' then 1 else 0 end)+(case when p.photo_media_id is not null then 1 else 0 end);
 return pg_catalog.jsonb_build_object('studentId',s,'studentNumber',p.roll,'revision',coalesce(p.revision,0),'accountStatus',p.account_status,
  'form',pg_catalog.jsonb_build_object('fullName',p.full_name,'guardianName',p.guardian_name,'guardianOccupation',coalesce(f.guardian_occupation,''),'relationship',p.relationship,
   'presentAddress',p.address,'guardianMobile',p.guardian_mobile,'phone',p.phone,'schoolName',p.school,'className',p.class_name,'schoolRoll',coalesce(f.school_roll,''),
   'shift',coalesce(f.shift,''),'section',coalesce(f.section,''),'email',coalesce(f.contact_email,''),'guardianMobilesExtra',coalesce(pg_catalog.to_jsonb(f.guardian_mobiles_extra),'[]'::jsonb),'dateOfBirth',p.date_of_birth,'photoMediaId',p.photo_media_id),
  'exams',coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('exam',e.exam,'institution',e.institution,'board',e.board,'passingYear',e.passing_year,'gpa',e.gpa::text) order by case e.exam when 'JSC' then 1 when 'SSC' then 2 else 3 end)
   from public.student_exam_records e where e.student_id=s and e.removed_at is null),'[]'::jsonb),
  'guardianLocked',not t,'staffOnly',not t,
  'login',pg_catalog.jsonb_build_object('hasLogin',u.email is not null,'idLogin',coalesce(u.email,'') like '%@'||public.coaching_internal_login_domain()),
  'office',pg_catalog.jsonb_build_object('regNo',p.roll,'batches',coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('name',b.name,'status',e.status,'scheduleDays',pg_catalog.to_jsonb(b.schedule_days),
    'classStartMinute',b.class_start_minute,'classEndMinute',b.class_end_minute,
    'monthlyFeeMinor',(select r.monthly_fee_minor::text from public.batch_fee_rules r where r.batch_id=b.id and r.effective_from<=pg_catalog.to_char(public.coaching_dhaka_now(),'YYYY-MM') order by r.effective_from desc limit 1)) order by b.name)
   from public.enrollments e join public.batches b on b.id=e.batch_id where e.student_id=s and e.status in ('pending','active')),'[]'::jsonb)),
  'completion',pg_catalog.jsonb_build_object('filled',v_filled,'total',v_total));
end;$fn$;
revoke all on function public.coaching_student_form_read(uuid) from public,anon,authenticated;
grant execute on function public.coaching_student_form_read(uuid) to authenticated;

create or replace function public.coaching_student_form_write(p_student_id uuid,p_data jsonb,p_expected_revision bigint,p_operation_id uuid) returns jsonb language plpgsql security definer set search_path='' as $fn$
declare a uuid:=(select auth.uid());t boolean:=public.current_user_is_teacher();s uuid:=coalesce(p_student_id,(select auth.uid()));prior record;payload jsonb;result jsonb;n record;g record;k text;v jsonb;x jsonb;
 v_max integer;v_seen text[]:='{}';v_year int;v_gpa numeric;
 allowed constant text[]:=array['fullName','phone','presentAddress','schoolName','className','guardianName','guardianOccupation','guardianMobile','relationship','schoolRoll','shift','section','email','exams','guardianMobilesExtra'];
begin
 if a is null or (not t and (s<>a or not exists(select 1 from public.profiles where id=a and role='student' and account_status='active'))) or (t and not public.coaching_current_user_is_active()) then raise exception 'FORBIDDEN';end if;
 if p_operation_id is null or p_expected_revision is null or pg_catalog.jsonb_typeof(p_data)<>'object' or p_data='{}'::jsonb or char_length(p_data::text)>12000 then raise exception 'INVALID_INPUT';end if;
 for k,v in select * from pg_catalog.jsonb_each(p_data) loop
  if not (k=any(allowed)) then raise exception 'INVALID_INPUT';end if;
  if k in ('exams','guardianMobilesExtra') then continue;end if;
  v_max:=case k when 'fullName' then 160 when 'presentAddress' then 1000 when 'schoolName' then 200 when 'guardianName' then 160 when 'guardianOccupation' then 100 when 'email' then 254
   when 'className' then 80 when 'relationship' then 80 when 'phone' then 30 when 'guardianMobile' then 30 else 30 end;
  if pg_catalog.jsonb_typeof(v)<>'string' or char_length(p_data->>k)>v_max or (p_data->>k) ~ '[[:cntrl:]]' then raise exception 'INVALID_INPUT';end if;
 end loop;
 -- Owner rule (2026-12-10): the office enters the admission details; a Student may only add or change the optional email.
 if not t and exists(select 1 from pg_catalog.jsonb_object_keys(p_data) kk where kk<>'email') then raise exception 'STAFF_ONLY_FIELD';end if;
 if p_data?'guardianMobilesExtra' and (pg_catalog.jsonb_typeof(p_data->'guardianMobilesExtra')<>'array' or pg_catalog.jsonb_array_length(p_data->'guardianMobilesExtra')>3
   or exists(select 1 from pg_catalog.jsonb_array_elements(p_data->'guardianMobilesExtra') m where pg_catalog.jsonb_typeof(m)<>'string' or (m#>>'{}') !~ '^[+]?[0-9][0-9 -]{5,19}$')) then raise exception 'INVALID_MOBILE';end if;
 if p_data?'fullName' and char_length(btrim(p_data->>'fullName'))<2 then raise exception 'INVALID_INPUT';end if;
 if p_data?'email' and btrim(p_data->>'email')<>'' and btrim(p_data->>'email') !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then raise exception 'INVALID_EMAIL';end if;
 if p_data?'exams' then
  if pg_catalog.jsonb_typeof(p_data->'exams')<>'array' or pg_catalog.jsonb_array_length(p_data->'exams')>3 then raise exception 'INVALID_INPUT';end if;
  for x in select * from pg_catalog.jsonb_array_elements(p_data->'exams') loop
   if pg_catalog.jsonb_typeof(x)<>'object' or (select pg_catalog.array_agg(kk order by kk) from pg_catalog.jsonb_object_keys(x) kk) is distinct from array['board','exam','gpa','institution','passingYear']
    or (x->>'exam') not in ('JSC','SSC','HSC') or (x->>'exam')=any(v_seen) or pg_catalog.jsonb_typeof(x->'institution')<>'string' or pg_catalog.jsonb_typeof(x->'board')<>'string'
    or char_length(x->>'institution')>200 or char_length(x->>'board')>60 or (x->>'institution') ~ '[[:cntrl:]]' or (x->>'board') ~ '[[:cntrl:]]'
    or pg_catalog.jsonb_typeof(x->'passingYear') not in ('number','null') or pg_catalog.jsonb_typeof(x->'gpa') not in ('string','null') then raise exception 'INVALID_EXAM';end if;
   v_seen:=v_seen||(x->>'exam');
   if x->>'passingYear' is not null then v_year:=(x->>'passingYear')::numeric;if v_year::numeric<>(x->>'passingYear')::numeric or v_year not between 1990 and extract(year from public.coaching_dhaka_now())::int then raise exception 'INVALID_EXAM';end if;end if;
   if x->>'gpa' is not null and (x->>'gpa')<>'' then if (x->>'gpa') !~ '^[0-5](\.[0-9]{1,2})?$' then raise exception 'INVALID_EXAM';end if;v_gpa:=(x->>'gpa')::numeric;if v_gpa>5 then raise exception 'INVALID_EXAM';end if;end if;
  end loop;
 end if;
 payload:=pg_catalog.jsonb_build_object('studentId',s,'data',p_data,'expectedRevision',p_expected_revision);
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(a::text),pg_catalog.hashtext(p_operation_id::text));
 select m.operation_type,m.payload,m.result into prior from public.coaching_mutation_receipts m where m.actor_id=a and m.operation_id=p_operation_id for update;
 if found then if prior.operation_type<>'student.form.write' or prior.payload<>payload then raise exception 'IDEMPOTENCY_CONFLICT';end if;return prior.result;end if;
 perform 1 from public.profiles where id=s and role='student' for update;
 if not found then raise exception 'STUDENT_NOT_FOUND';end if;
 select * into n from public.student_admission_details where student_id=s for update;
 if n.student_id is null then raise exception 'ADMISSION_NOT_CREATED';end if;
 if n.revision<>p_expected_revision then raise exception 'REVISION_CONFLICT';end if;
 select * into g from public.student_guardians where student_id=s for update;
 -- Students fill the guardian contact once; afterwards only staff change it (alerts and verification use it).
 if not t and (p_data?'guardianMobile' or p_data?'guardianName') and coalesce(g.mobile,'')<>''
   and ((p_data?'guardianMobile' and p_data->>'guardianMobile' is distinct from g.mobile) or (p_data?'guardianName' and p_data->>'guardianName' is distinct from g.full_name)) then raise exception 'GUARDIAN_LOCKED';end if;
 update public.student_admission_details set revision=revision+1,updated_at=pg_catalog.now() where student_id=s;
 insert into public.student_details(student_id) values(s) on conflict(student_id) do nothing;
 insert into public.student_guardians(student_id) values(s) on conflict(student_id) do nothing;
 insert into public.student_form_profiles(student_id) values(s) on conflict(student_id) do nothing;
 if p_data?'fullName' then update public.profiles set full_name=btrim(p_data->>'fullName'),updated_at=pg_catalog.now() where id=s;end if;
 update public.student_details set phone=case when p_data?'phone' then btrim(p_data->>'phone') else phone end,present_address=case when p_data?'presentAddress' then btrim(p_data->>'presentAddress') else present_address end,
  school_name=case when p_data?'schoolName' then btrim(p_data->>'schoolName') else school_name end,class_name=case when p_data?'className' then btrim(p_data->>'className') else class_name end where student_id=s;
 update public.student_guardians set full_name=case when p_data?'guardianName' then btrim(p_data->>'guardianName') else full_name end,mobile=case when p_data?'guardianMobile' then btrim(p_data->>'guardianMobile') else mobile end,
  relationship=case when p_data?'relationship' then btrim(p_data->>'relationship') else relationship end,updated_at=pg_catalog.now() where student_id=s;
 update public.student_form_profiles set guardian_occupation=case when p_data?'guardianOccupation' then btrim(p_data->>'guardianOccupation') else guardian_occupation end,
  school_roll=case when p_data?'schoolRoll' then btrim(p_data->>'schoolRoll') else school_roll end,shift=case when p_data?'shift' then btrim(p_data->>'shift') else shift end,
  section=case when p_data?'section' then btrim(p_data->>'section') else section end,
  guardian_mobiles_extra=case when p_data?'guardianMobilesExtra' then array(select btrim(m#>>'{}') from pg_catalog.jsonb_array_elements(p_data->'guardianMobilesExtra') m) else guardian_mobiles_extra end,contact_email=case when p_data?'email' then lower(btrim(p_data->>'email')) else contact_email end,
  updated_by=a,updated_at=pg_catalog.now() where student_id=s;
 if p_data?'exams' then
  -- Unticked exams are marked removed (no deletes in management migrations); ticking again restores the row.
  update public.student_exam_records set removed_at=pg_catalog.now() where student_id=s and removed_at is null and not (exam=any(v_seen));
  insert into public.student_exam_records(student_id,exam,institution,board,passing_year,gpa)
   select s,je.value->>'exam',btrim(je.value->>'institution'),btrim(je.value->>'board'),(je.value->>'passingYear')::smallint,nullif(je.value->>'gpa','')::numeric from pg_catalog.jsonb_array_elements(p_data->'exams') je
   on conflict(student_id,exam) do update set institution=excluded.institution,board=excluded.board,passing_year=excluded.passing_year,gpa=excluded.gpa,removed_at=null,updated_at=pg_catalog.now();
 end if;
 insert into public.audit_logs(actor_id,action,entity_id,details) values(a,'student.form.write',s,pg_catalog.jsonb_build_object('fields',(select pg_catalog.jsonb_agg(kk) from pg_catalog.jsonb_object_keys(p_data) kk),'by',case when t then 'staff' else 'student' end));
 result:=pg_catalog.jsonb_build_object('studentId',s,'revision',n.revision+1);
 insert into public.coaching_mutation_receipts(actor_id,operation_id,operation_type,payload,result) values(a,p_operation_id,'student.form.write',payload,result);
 return result;
end;$fn$;
revoke all on function public.coaching_student_form_write(uuid,jsonb,bigint,uuid) from public,anon,authenticated;
grant execute on function public.coaching_student_form_write(uuid,jsonb,bigint,uuid) to authenticated;
