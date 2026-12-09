-- Admin dashboard preferences: which quick actions the Today panel shows (and in what order) and which
-- dashboard sections are hidden. Stored as one more typed setting ("dashboard") in coaching_settings, so it
-- reuses the existing schema validation, revision check, idempotency receipt and audit log in
-- coaching_settings_write. Additive only: no existing row is edited or deleted.

alter table public.coaching_settings drop constraint coaching_settings_key;
alter table public.coaching_settings add constraint coaching_settings_key
 check(key in ('attendance','studentId','questionBank','smartScan','papers','dashboard'));

-- Shortcut ids must be unique (pg_jsonschema's uniqueItems is not relied on alone).
create function public.coaching_dashboard_settings_valid(p_value jsonb) returns boolean language sql immutable set search_path='' as $fn$
 select pg_catalog.jsonb_typeof(p_value->'quickActions')='array'
  and (select count(*) from pg_catalog.jsonb_array_elements_text(p_value->'quickActions'))
     =(select count(distinct x) from pg_catalog.jsonb_array_elements_text(p_value->'quickActions') x)
  and pg_catalog.jsonb_typeof(p_value->'hiddenSections')='array'
  and (select count(*) from pg_catalog.jsonb_array_elements_text(p_value->'hiddenSections'))
     =(select count(distinct x) from pg_catalog.jsonb_array_elements_text(p_value->'hiddenSections') x);
$fn$;
revoke all on function public.coaching_dashboard_settings_valid(jsonb) from public,anon,authenticated;
alter table public.coaching_settings add constraint coaching_settings_dashboard_unique
 check(key<>'dashboard' or public.coaching_dashboard_settings_valid(value));

create or replace function public.coaching_settings_defaults() returns jsonb language sql immutable set search_path='' as $fn$
select $json${
 "attendance":{"enabled":true,"qrEnabled":true,"rosterEnabled":true,"graceMinutes":10,"checkInBeforeMinutes":30,"checkInAfterMinutes":90,
   "autoSelectSingleSession":true,"autoRecordOnScan":true,"excusedInDenominator":false,"soundOnScan":true,"vibrateOnScan":true},
 "studentId":{"publicVerification":true,"showAcademicLevel":true,"nameDisplay":"full","cardTitle":"Student ID Card","validityNote":""},
 "questionBank":{"enabled":true,"optionLabels":"bn","allowOptionImages":false,"maxImageKb":600},
 "smartScan":{"enabled":true,"defaultLanguage":"ben+eng","maxImages":10,"maxImageMb":12,"maxMegapixels":24,"lowConfidence":70,"keepSourcePages":false,"provider":"local"},
 "papers":{"setLabelStyle":"letters","optionLabels":"bn","fontSizePt":11,"bubbleSizeMm":4,"showStudentFields":true,"qrOnEveryPage":true,
   "headerTitle":"","instructions":"","marginMm":14,"manualGrading":true,"negativeMarkPercent":0},
 "dashboard":{"quickActions":["attendance","questions","admission","students","collect","verify-payments","cashclose"],"hiddenSections":[]}
}$json$::jsonb $fn$;
revoke all on function public.coaching_settings_defaults() from public,anon,authenticated;

create or replace function public.coaching_settings_schema(p_key text) returns jsonb language sql immutable set search_path='' as $fn$
select case p_key
 when 'attendance' then $s${"type":"object","additionalProperties":false,"required":["enabled","qrEnabled","rosterEnabled","graceMinutes","checkInBeforeMinutes","checkInAfterMinutes","autoSelectSingleSession","autoRecordOnScan","excusedInDenominator","soundOnScan","vibrateOnScan"],
  "properties":{"enabled":{"type":"boolean"},"qrEnabled":{"type":"boolean"},"rosterEnabled":{"type":"boolean"},"graceMinutes":{"type":"integer","minimum":0,"maximum":120},
  "checkInBeforeMinutes":{"type":"integer","minimum":0,"maximum":240},"checkInAfterMinutes":{"type":"integer","minimum":0,"maximum":480},"autoSelectSingleSession":{"type":"boolean"},
  "autoRecordOnScan":{"type":"boolean"},"excusedInDenominator":{"type":"boolean"},"soundOnScan":{"type":"boolean"},"vibrateOnScan":{"type":"boolean"}}}$s$::jsonb
 when 'studentId' then $s${"type":"object","additionalProperties":false,"required":["publicVerification","showAcademicLevel","nameDisplay","cardTitle","validityNote"],
  "properties":{"publicVerification":{"type":"boolean"},"showAcademicLevel":{"type":"boolean"},"nameDisplay":{"type":"string","enum":["full","first","initials"]},
  "cardTitle":{"type":"string","maxLength":60},"validityNote":{"type":"string","maxLength":120}}}$s$::jsonb
 when 'questionBank' then $s${"type":"object","additionalProperties":false,"required":["enabled","optionLabels","allowOptionImages","maxImageKb"],
  "properties":{"enabled":{"type":"boolean"},"optionLabels":{"type":"string","enum":["bn","en"]},"allowOptionImages":{"type":"boolean"},"maxImageKb":{"type":"integer","minimum":50,"maximum":2000}}}$s$::jsonb
 when 'smartScan' then $s${"type":"object","additionalProperties":false,"required":["enabled","defaultLanguage","maxImages","maxImageMb","maxMegapixels","lowConfidence","keepSourcePages","provider"],
  "properties":{"enabled":{"type":"boolean"},"defaultLanguage":{"type":"string","enum":["ben+eng","ben","eng"]},"maxImages":{"type":"integer","minimum":1,"maximum":20},
  "maxImageMb":{"type":"integer","minimum":1,"maximum":25},"maxMegapixels":{"type":"integer","minimum":2,"maximum":40},"lowConfidence":{"type":"integer","minimum":0,"maximum":100},
  "keepSourcePages":{"type":"boolean"},"provider":{"type":"string","enum":["local"]}}}$s$::jsonb
 when 'papers' then $s${"type":"object","additionalProperties":false,"required":["setLabelStyle","optionLabels","fontSizePt","bubbleSizeMm","showStudentFields","qrOnEveryPage","headerTitle","instructions","marginMm","manualGrading","negativeMarkPercent"],
  "properties":{"setLabelStyle":{"type":"string","enum":["letters","numbers"]},"optionLabels":{"type":"string","enum":["bn","en"]},"fontSizePt":{"type":"integer","minimum":9,"maximum":14},
  "bubbleSizeMm":{"type":"integer","minimum":3,"maximum":7},"showStudentFields":{"type":"boolean"},"qrOnEveryPage":{"type":"boolean"},"headerTitle":{"type":"string","maxLength":120},
  "instructions":{"type":"string","maxLength":1000},"marginMm":{"type":"integer","minimum":8,"maximum":25},"manualGrading":{"type":"boolean"},"negativeMarkPercent":{"type":"integer","minimum":0,"maximum":100}}}$s$::jsonb
 when 'dashboard' then $s${"type":"object","additionalProperties":false,"required":["quickActions","hiddenSections"],
  "properties":{"quickActions":{"type":"array","minItems":1,"maxItems":11,"uniqueItems":true,"items":{"type":"string","enum":["attendance","questions","admission","students","collect","verify-payments","cashclose","alerts","announcements","idcards","ledger"]}},
  "hiddenSections":{"type":"array","maxItems":7,"uniqueItems":true,"items":{"type":"string","enum":["analytics","admissions","trend","activity","schedule","announcements","cashflow"]}}}}$s$::jsonb
end $fn$;
revoke all on function public.coaching_settings_schema(text) from public,anon,authenticated;

create or replace function public.coaching_settings_read() returns jsonb language plpgsql stable security definer set search_path='' as $fn$
declare a uuid:=(select auth.uid());k text;result jsonb:='{}'::jsonb;
begin
 if a is null then raise exception 'FORBIDDEN';end if;
 if public.current_user_is_teacher() then
  foreach k in array array['attendance','studentId','questionBank','smartScan','papers','dashboard'] loop
   result:=result||pg_catalog.jsonb_build_object(k,pg_catalog.jsonb_build_object('value',public.coaching_setting(k),
     'revision',coalesce((select s.revision from public.coaching_settings s where s.key=k),0),
     'updatedAt',(select s.updated_at from public.coaching_settings s where s.key=k)));
  end loop;
  return result;
 end if;
 if exists(select 1 from public.profiles where id=a and role='student' and account_status='active') then
  return pg_catalog.jsonb_build_object('studentId',pg_catalog.jsonb_build_object('value',public.coaching_setting('studentId')-'validityNote'||
    pg_catalog.jsonb_build_object('validityNote',public.coaching_setting('studentId')->>'validityNote')));
 end if;
 raise exception 'FORBIDDEN';
end;$fn$;
revoke all on function public.coaching_settings_read() from public,anon,authenticated;
grant execute on function public.coaching_settings_read() to authenticated;
