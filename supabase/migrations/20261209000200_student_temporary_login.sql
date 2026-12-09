-- Only the trusted server can resolve a temporary portal credential. No password is stored.
create function public.coaching_student_temporary_login(p_student_number text)
returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('studentId',p.id,'operationId',u.raw_app_meta_data->>'student_reset_operation')
 from public.profiles p join public.student_admission_details d on d.student_id=p.id join auth.users u on u.id=p.id
 where (select auth.jwt()->>'role')='service_role' and p.role='student' and p.account_status='active'
 and d.admission_roll=p_student_number and u.raw_app_meta_data->>'must_change_password'='true'
 and u.raw_app_meta_data->>'student_reset_operation' is not null;
$$;
revoke all on function public.coaching_student_temporary_login(text) from public,anon,authenticated;
grant execute on function public.coaching_student_temporary_login(text) to service_role;
