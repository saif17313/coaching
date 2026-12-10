-- Alerts for many Students in one pass (1000+ active Students): the rules are unchanged, but attendance, exams and dues
-- are each scanned once for the whole group instead of once per Student. coaching_student_alert_list (the Student's own
-- view), coaching_alerts_current (Alerts page) and coaching_alert_sms_candidates (SMS job) all use this one function.

create or replace function public.coaching__alerts_for(p_student_ids uuid[]) returns table(student_id uuid,alerts jsonb)
language sql stable security definer set search_path='' as $fn$
 with today as (select (public.coaching_dhaka_now())::date d),
 -- Materialized: the effective rule is computed once per Student (not once per field read below).
 eff as materialized (select s.sid,public.coaching_alert_effective(s.sid) c from (select distinct u sid from pg_catalog.unnest(p_student_ids) u) s),
 cfg as materialized (
  select s.sid,coalesce((x.c->>'enabled')::boolean,true) enabled,coalesce((x.c->>'absenceStreak')::int,3) n_abs,coalesce((x.c->>'missedExamStreak')::int,2) n_miss,
   coalesce((x.c->>'lowResultStreak')::int,2) n_low,coalesce((x.c->>'lowResultPercent')::numeric,40) low_pct,coalesce((x.c->>'lowAttendancePercent')::numeric,75) att_pct,
   coalesce((x.c->>'feeOverdue')::boolean,true) fee
  from eff x join lateral (select x.sid) s on true),
 att as (
  select r.student_id sid,r.status,c.session_date d,pg_catalog.row_number() over(partition by r.student_id order by c.session_date desc,c.start_minute desc) rn
  from public.attendance_records r join public.class_sessions c on c.id=r.class_session_id
  where r.student_id=any(p_student_ids) and c.status<>'cancelled'),
 att_sum as (
  select g.sid,count(*) filter(where a.rn<=g.n_abs) n,coalesce(bool_and(a.status='absent') filter(where a.rn<=g.n_abs),false) all_absent,max(a.d) filter(where a.rn<=g.n_abs) last,
   count(*) filter(where a.status in ('present','late')) pl,count(*) filter(where a.status='absent') ab
  from cfg g join att a on a.sid=g.sid group by g.sid),
 ex as (
  select en.student_id sid,pg_catalog.row_number() over(partition by en.student_id order by e.scheduled_at desc) rn,
   not exists(select 1 from public.exam_results r where r.exam_id=e.id and r.student_id=en.student_id and r.marks is not null and r.result_status='published') missed
  from public.exams e join public.enrollments en on en.batch_id=e.batch_id and en.status='active' and en.student_id=any(p_student_ids)
  where e.status='published' and e.scheduled_at<pg_catalog.now() and exists(select 1 from public.exam_results r2 where r2.exam_id=e.id and r2.result_status='published')),
 ex_sum as (select g.sid,count(*) filter(where x.rn<=g.n_miss) n,count(*) filter(where x.rn<=g.n_miss and x.missed) m from cfg g join ex x on x.sid=g.sid group by g.sid),
 lr as (
  select r.student_id sid,100.0*r.marks/e.max_marks pct,pg_catalog.row_number() over(partition by r.student_id order by e.scheduled_at desc) rn
  from public.exam_results r join public.exams e on e.id=r.exam_id
  where r.student_id=any(p_student_ids) and r.result_status='published' and r.marks is not null),
 lr_sum as (select g.sid,count(*) filter(where l.rn<=g.n_low) n,count(*) filter(where l.rn<=g.n_low and l.pct<g.low_pct) low,(min(l.pct) filter(where l.rn<=g.n_low))::bigint lowest
  from cfg g join lr l on l.sid=g.sid group by g.sid),
 od as (
  select x.sid,sum(x.o)::bigint total,min(x.due_on) since from (
   select d.student_id sid,public.coaching_due_outstanding(d.id) o,f.due_on from public.monthly_dues d join public.fee_plans f on f.id=d.fee_plan_id, today t
   where d.student_id=any(p_student_ids) and f.due_on<t.d) x where x.o>0 group by x.sid),
 found as (
  select g.sid,1 ord,pg_catalog.jsonb_build_object('kind','absence','count',g.n_abs,'since',a.last) a from cfg g join att_sum a on a.sid=g.sid where a.n=g.n_abs and a.all_absent
  union all select g.sid,2,pg_catalog.jsonb_build_object('kind','missed_exam','count',g.n_miss) from cfg g join ex_sum x on x.sid=g.sid where x.n=g.n_miss and x.m=g.n_miss
  union all select g.sid,3,pg_catalog.jsonb_build_object('kind','low_result','count',g.n_low,'belowPercent',g.low_pct,'lowestPercent',l.lowest) from cfg g join lr_sum l on l.sid=g.sid where l.n=g.n_low and l.low=g.n_low
  union all select g.sid,4,pg_catalog.jsonb_build_object('kind','low_attendance','ratePct',pg_catalog.round(100.0*a.pl/(a.pl+a.ab),1),'belowPercent',g.att_pct,'counted',a.pl+a.ab)
   from cfg g join att_sum a on a.sid=g.sid where a.pl+a.ab>=5 and 100.0*a.pl/(a.pl+a.ab)<g.att_pct
  union all select g.sid,5,pg_catalog.jsonb_build_object('kind','overdue_fees','overdueMinor',o.total::text,'dueSince',o.since) from cfg g join od o on o.sid=g.sid where g.fee),
 grouped as (select f.sid,pg_catalog.jsonb_agg(f.a||pg_catalog.jsonb_build_object('paused',public.coaching_alert_paused(f.sid,f.a->>'kind',t.d)) order by f.ord) alerts from found f, today t group by f.sid)
 select g.sid,coalesce(x.alerts,'[]'::jsonb) from cfg g left join grouped x on x.sid=g.sid where g.enabled;
$fn$;
revoke all on function public.coaching__alerts_for(uuid[]) from public,anon,authenticated;

create or replace function public.coaching_student_alert_list(p_student_id uuid) returns jsonb
language sql stable security definer set search_path='' as $fn$
 select coalesce((select a.alerts from public.coaching__alerts_for(array[p_student_id]) a),'[]'::jsonb);
$fn$;
revoke all on function public.coaching_student_alert_list(uuid) from public,anon,authenticated;

create or replace function public.coaching_alerts_current() returns jsonb language plpgsql stable security definer set search_path='' as $fn$
declare today date:=(public.coaching_dhaka_now())::date;
begin
 if (select auth.uid()) is null or not public.current_user_is_teacher() then raise exception 'FORBIDDEN';end if;
 return (with active as (
   select distinct p.id,p.full_name,ad.admission_roll,g.mobile guardian_mobile,g.full_name guardian_name from public.profiles p
   join public.enrollments e on e.student_id=p.id and e.status='active' left join public.student_admission_details ad on ad.student_id=p.id
   left join public.student_guardians g on g.student_id=p.id where p.role='student' and public.coaching_student_lifecycle_status(p.id)='active'),
  alerts as (select l.student_id id,a from public.coaching__alerts_for(array(select id from active)) l cross join lateral pg_catalog.jsonb_array_elements(l.alerts) a)
  select pg_catalog.jsonb_build_object('date',today,
   'alerts',coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('studentId',s.id,'name',s.full_name,'studentNumber',coalesce(s.admission_roll,''),
     'guardianName',coalesce(s.guardian_name,''),'guardianMobile',coalesce(s.guardian_mobile,''),'kind',x.a->>'kind','detail',x.a-'kind'-'paused',
     'paused',(x.a->>'paused')::boolean) order by x.a->>'kind',s.full_name) from alerts x join active s on s.id=x.id),'[]'::jsonb),
   'pauses',coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id',p.id,'studentId',p.student_id,'name',pr.full_name,'type',p.alert_type,'from',p.starts_on,'to',p.ends_on,'reason',p.reason,
     'state',case when p.starts_on>today then 'scheduled' when p.ends_on is not null and p.ends_on<today then 'ended' else 'active' end) order by p.starts_on desc)
    from public.alert_pauses p join public.profiles pr on pr.id=p.student_id where p.cancelled_at is null and (p.ends_on is null or p.ends_on>=today-30)),'[]'::jsonb)));
end;$fn$;
revoke all on function public.coaching_alerts_current() from public,anon,authenticated;
grant execute on function public.coaching_alerts_current() to authenticated;

create or replace function public.coaching_alert_sms_candidates() returns jsonb language plpgsql stable security definer set search_path='' as $fn$
begin
 if (select auth.jwt()->>'role') is distinct from 'service_role' then raise exception 'FORBIDDEN';end if;
 return coalesce((with targets as (
   select s.id,s.full_name from public.profiles s
   where s.role='student' and s.account_status='active' and exists(select 1 from public.enrollments e where e.student_id=s.id and e.status='active'))
  select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('studentId',t.id,'name',t.full_name,'alert',x-'paused',
   'guardianMobile',case when coalesce((c.cfg->>'smsGuardian')::boolean,true) then coalesce(g.mobile,'') else '' end,
   'studentMobile',case when coalesce((c.cfg->>'smsStudent')::boolean,false) then coalesce(d.phone,'') else '' end))
  from public.coaching__alerts_for(array(select id from targets)) l join targets t on t.id=l.student_id
  cross join lateral pg_catalog.jsonb_array_elements(l.alerts) x cross join lateral (select public.coaching_alert_effective(t.id) cfg) c
  left join public.student_guardians g on g.student_id=t.id left join public.student_details d on d.student_id=t.id
  where not (x->>'paused')::boolean
   and not exists(select 1 from public.sms_outbox o where o.student_id=t.id and o.kind='alert' and o.alert_kind=x->>'kind' and o.status='sent' and o.created_at>pg_catalog.now()-interval '7 days')),'[]'::jsonb);
end;$fn$;
revoke all on function public.coaching_alert_sms_candidates() from public,anon,authenticated;
grant execute on function public.coaching_alert_sms_candidates() to service_role;

-- Payment ledger: totals over many months used four look-ups per due; grouped joins give the same numbers in one pass.
create or replace function public.coaching_teacher_payment_ledger(p_period text default '',p_batch_id uuid default null,p_status text default '',p_method text default '',p_search text default '',p_student_id uuid default null,p_limit integer default 50,p_offset integer default 0)
returns jsonb language plpgsql stable security definer set search_path='' as $function$
declare result jsonb;today date:=(pg_catalog.now() at time zone 'Asia/Dhaka')::date;
begin
 if (select auth.uid()) is null or not public.current_user_is_teacher() then raise exception 'FORBIDDEN';end if;
 if p_period is null or (p_period<>'' and p_period !~ '^[0-9]{4}(-(0[1-9]|1[0-2]))?$') or p_status is null or p_status not in ('','paid','partial','unpaid','waived','overdue','refunded')
  or p_method is null or p_method not in ('','cash','bank','mobile_banking') or p_search is null or char_length(p_search)>100 or p_search ~ '[[:cntrl:]]'
  or p_limit is null or p_limit not between 1 and 100 or p_offset is null or p_offset not between 0 and 100000 then raise exception 'INVALID_FILTER';end if;
 with base as (
  select d.id,d.bill_period,d.amount_minor,d.batch_id,d.student_id,f.due_on,f.label,b.name batch_name,b.code batch_code,p.full_name,n.admission_roll,
   coalesce(pp.paid,0) paid,coalesce(aa.refunded,0) refunded,coalesce(aa.waived,0) waived,coalesce(aa.corrected,0) corrected
  from public.monthly_dues d join public.fee_plans f on f.id=d.fee_plan_id join public.batches b on b.id=d.batch_id join public.profiles p on p.id=d.student_id
  left join (select x.due_id,sum(x.amount_minor) paid from public.payments x group by x.due_id) pp on pp.due_id=d.id
  left join (select x.due_id,sum(x.amount_minor) filter(where x.kind='refund') refunded,sum(x.amount_minor) filter(where x.kind='waiver') waived,
   sum(x.amount_minor) filter(where x.kind='correction') corrected from public.payment_adjustments x group by x.due_id) aa on aa.due_id=d.id
  left join public.student_admission_details n on n.student_id=d.student_id
  where (p_period='' or d.bill_period=p_period or (char_length(p_period)=4 and left(d.bill_period,4)=p_period))
   and (p_batch_id is null or d.batch_id=p_batch_id) and (p_student_id is null or d.student_id=p_student_id)
   and (p_search='' or position(lower(p_search) in lower(concat_ws(' ',p.full_name,n.admission_roll,b.name,b.code)))>0)
   and (p_method='' or exists(select 1 from public.payments x where x.due_id=d.id and x.method=p_method))
 ), calc as (
  select *,amount_minor-paid-waived+refunded-corrected outstanding,paid-refunded net_paid from base
 ), labelled as (
  select *,case when outstanding<=0 and net_paid<=0 and waived>0 then 'waived' when outstanding<=0 then 'paid' when net_paid>0 then 'partial' else 'unpaid' end status,
   outstanding>0 and due_on<today overdue from calc
 ), filtered as (
  select * from labelled where p_status='' or status=p_status or (p_status='overdue' and overdue) or (p_status='refunded' and refunded>0)
 ), selected as (select * from filtered order by bill_period desc,due_on desc,full_name,id limit p_limit offset p_offset)
 select pg_catalog.jsonb_build_object(
  'rows',coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('dueId',s.id,'period',s.bill_period,'dueOn',s.due_on,'label',s.label,
    'batchId',s.batch_id,'batchName',s.batch_name,'batchCode',s.batch_code,'studentId',s.student_id,'studentName',s.full_name,'admissionRoll',s.admission_roll,
    'amountMinor',s.amount_minor::text,'paidMinor',s.net_paid::text,'waivedMinor',s.waived::text,'refundedMinor',s.refunded::text,'correctedMinor',s.corrected::text,
    'outstandingMinor',greatest(0,s.outstanding)::text,'status',s.status,'overdue',s.overdue,
    'payments',coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id',x.id,'amountMinor',x.amount_minor::text,'method',x.method,'reference',x.reference,'createdAt',x.created_at,
       'receiptNumber',(select r.receipt_number from public.payment_receipts r where r.payment_id=x.id)) order by x.created_at) from public.payments x where x.due_id=s.id),'[]'::jsonb))
   order by s.bill_period desc,s.due_on desc,s.full_name,s.id) from selected s),'[]'::jsonb),
  'total',(select count(*) from filtered),'limit',p_limit,'offset',p_offset,
  'summary',pg_catalog.jsonb_build_object(
   'expectedMinor',(select coalesce(sum(amount_minor),0) from filtered)::text,
   'collectedMinor',(select coalesce(sum(net_paid),0) from filtered)::text,
   'waivedMinor',(select coalesce(sum(waived),0) from filtered)::text,
   'outstandingMinor',(select coalesce(sum(greatest(0,outstanding)),0) from filtered)::text,
   'paid',(select count(*) from filtered where status='paid'),'partial',(select count(*) from filtered where status='partial'),
   'unpaid',(select count(*) from filtered where status='unpaid'),'waived',(select count(*) from filtered where status='waived'),
   'overdue',(select count(*) from filtered where overdue),
   'methods',pg_catalog.jsonb_build_object(
     'cash',(select coalesce(sum(x.amount_minor),0) from public.payments x join filtered f on f.id=x.due_id where x.method='cash')::text,
     'bank',(select coalesce(sum(x.amount_minor),0) from public.payments x join filtered f on f.id=x.due_id where x.method='bank')::text,
     'mobileBanking',(select coalesce(sum(x.amount_minor),0) from public.payments x join filtered f on f.id=x.due_id where x.method='mobile_banking')::text))) into result;
 return result;
end;$function$;
