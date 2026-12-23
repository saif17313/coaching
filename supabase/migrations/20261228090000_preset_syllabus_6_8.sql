-- Preset syllabus, Class 6-8 (owner 2026-12-23): class > book > chapter > topic > subtopic, picked from lists.
-- Adds the classes ষষ্ঠ, সপ্তম, অষ্টম শ্রেণি with their NCTB 2026 books গণিত and বিজ্ঞান to the shared syllabus list
-- (the same list the question bank uses; নবম-দশম সাধারণ গণিত and উচ্চতর গণিত are already there from
-- 20261226090400_qb_ssc_math_taxonomy.sql), and a new subtopic level under topics.
-- Purely additive: one new table (qb_subtopics) and new rows only; nothing existing is changed or removed.
-- Safe to run twice (existing names are skipped). Written by supabase/seed-src/build-preset-syllabus.mjs.
-- Sources:
--   Class 6 গণিত: https://nctbbooks.com/book/mathematics-class-six/ , https://www.studyzonebd.com/math/class-six-math-book-solution-lessons/
--   Class 7 গণিত: https://nctbbooks.com/book/mathematics-class-seven/ , https://www.studyzonebd.com/math/class-seven-math-book-solution-lessons/
--   Class 8 গণিত: https://nctbbooks.com/book/mathematics-class-eight/ , https://www.schoolmathbd.com/p/jscclass-eight-8-math.html
--   Class 6 বিজ্ঞান: https://nctbbooks.com/book/science-class-six/
--   Class 7 বিজ্ঞান: https://nctbbooks.com/book/science-class-seven/
--   Class 8 বিজ্ঞান: https://nctbbooks.com/book/science-class-eight/
--   NCTB 2026 book list: https://nctb.gov.bd/pages/static-pages/695b987ac4774958d7b7040b
-- Undo (by hand, only if no question uses them): remove the qb_subtopics table and the rows of the three new classes.
begin;

create table if not exists public.qb_subtopics (
  id uuid primary key default gen_random_uuid(),
  topic_id uuid not null references public.qb_topics(id) on delete restrict,
  name text not null check (char_length(btrim(name)) between 1 and 120),
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint qb_subtopics_unique_name unique (topic_id, name)
);
create index if not exists idx_qb_subtopics_topic on public.qb_subtopics(topic_id);
drop trigger if exists set_qb_subtopics_updated_at on public.qb_subtopics;
create trigger set_qb_subtopics_updated_at before update on public.qb_subtopics
  for each row execute function public.coaching_xs_touch();
alter table public.qb_subtopics enable row level security;
revoke all on public.qb_subtopics from anon, authenticated;
grant select, insert, update, delete on public.qb_subtopics to service_role;


-- ষষ্ঠ শ্রেণি
insert into public.qb_classes(name,sort_order) values('ষষ্ঠ শ্রেণি',-3) on conflict (name) do nothing;
insert into public.qb_subjects(class_id,name,sort_order) select (select id from public.qb_classes where name='ষষ্ঠ শ্রেণি'),'গণিত',1 on conflict (class_id,name) do nothing;
insert into public.qb_chapters(subject_id,name,chapter_no,sort_order) select (select s.id from public.qb_subjects s where s.class_id=(select id from public.qb_classes where name='ষষ্ঠ শ্রেণি') and s.name='গণিত'),v.name,v.no,v.no from (values
 ('স্বাভাবিক সংখ্যা ও ভগ্নাংশ',1),
 ('অনুপাত ও শতকরা',2),
 ('পূর্ণসংখ্যা',3),
 ('বীজগণিতীয় রাশি',4),
 ('সরল সমীকরণ',5),
 ('জ্যামিতির মৌলিক ধারণা',6),
 ('ব্যবহারিক জ্যামিতি',7),
 ('তথ্য ও উপাত্ত',8)) as v(name,no)
on conflict (subject_id,name) do nothing;
insert into public.qb_topics(chapter_id,name,sort_order) select (select h.id from public.qb_chapters h where h.subject_id=(select s.id from public.qb_subjects s where s.class_id=(select id from public.qb_classes where name='ষষ্ঠ শ্রেণি') and s.name='গণিত') and h.name='স্বাভাবিক সংখ্যা ও ভগ্নাংশ'),v.name,v.ord from (values
 ('১.১ সংখ্যা লেখা, স্থানীয় মান, বৃহত্তম ও ক্ষুদ্রতম সংখ্যা',1),
 ('১.২ মৌলিক, যৌগিক ও সহমৌলিক সংখ্যা, বিভাজ্যতা',2),
 ('১.৩ গ.সা.গু. ও ল.সা.গু.',3),
 ('১.৪ ভগ্নাংশ',4),
 ('১.৫ ভগ্নাংশের গুণ, ভাগ, গুণনীয়ক, গুণিতক ও সরলীকরণ',5),
 ('১.৬ দশমিক ভগ্নাংশের যোগ, বিয়োগ, গুণ, ভাগ, ল.সা.গু. ও গ.সা.গু.',6)) as v(name,ord)
on conflict (chapter_id,name) do nothing;
insert into public.qb_subtopics(topic_id,name,sort_order) select (select t.id from public.qb_topics t where t.chapter_id=(select h.id from public.qb_chapters h where h.subject_id=(select s.id from public.qb_subjects s where s.class_id=(select id from public.qb_classes where name='ষষ্ঠ শ্রেণি') and s.name='গণিত') and h.name='স্বাভাবিক সংখ্যা ও ভগ্নাংশ') and t.name='১.১ সংখ্যা লেখা, স্থানীয় মান, বৃহত্তম ও ক্ষুদ্রতম সংখ্যা'),v.name,v.ord from (values ('সংখ্যা লেখা',1),('স্থানীয় মান',2),('বৃহত্তম ও ক্ষুদ্রতম সংখ্যা',3)) as v(name,ord) on conflict (topic_id,name) do nothing;
insert into public.qb_subtopics(topic_id,name,sort_order) select (select t.id from public.qb_topics t where t.chapter_id=(select h.id from public.qb_chapters h where h.subject_id=(select s.id from public.qb_subjects s where s.class_id=(select id from public.qb_classes where name='ষষ্ঠ শ্রেণি') and s.name='গণিত') and h.name='স্বাভাবিক সংখ্যা ও ভগ্নাংশ') and t.name='১.২ মৌলিক, যৌগিক ও সহমৌলিক সংখ্যা, বিভাজ্যতা'),v.name,v.ord from (values ('মৌলিক, যৌগিক ও সহমৌলিক সংখ্যা',1),('বিভাজ্যতা',2)) as v(name,ord) on conflict (topic_id,name) do nothing;
insert into public.qb_subtopics(topic_id,name,sort_order) select (select t.id from public.qb_topics t where t.chapter_id=(select h.id from public.qb_chapters h where h.subject_id=(select s.id from public.qb_subjects s where s.class_id=(select id from public.qb_classes where name='ষষ্ঠ শ্রেণি') and s.name='গণিত') and h.name='স্বাভাবিক সংখ্যা ও ভগ্নাংশ') and t.name='১.৩ গ.সা.গু. ও ল.সা.গু.'),v.name,v.ord from (values ('গ.সা.গু.',1),('ল.সা.গু.',2)) as v(name,ord) on conflict (topic_id,name) do nothing;
insert into public.qb_subtopics(topic_id,name,sort_order) select (select t.id from public.qb_topics t where t.chapter_id=(select h.id from public.qb_chapters h where h.subject_id=(select s.id from public.qb_subjects s where s.class_id=(select id from public.qb_classes where name='ষষ্ঠ শ্রেণি') and s.name='গণিত') and h.name='স্বাভাবিক সংখ্যা ও ভগ্নাংশ') and t.name='১.৫ ভগ্নাংশের গুণ, ভাগ, গুণনীয়ক, গুণিতক ও সরলীকরণ'),v.name,v.ord from (values ('ভগ্নাংশের গুণ',1),('ভগ্নাংশের ভাগ',2),('গুণনীয়ক ও গুণিতক',3),('সরলীকরণ',4)) as v(name,ord) on conflict (topic_id,name) do nothing;
insert into public.qb_subtopics(topic_id,name,sort_order) select (select t.id from public.qb_topics t where t.chapter_id=(select h.id from public.qb_chapters h where h.subject_id=(select s.id from public.qb_subjects s where s.class_id=(select id from public.qb_classes where name='ষষ্ঠ শ্রেণি') and s.name='গণিত') and h.name='স্বাভাবিক সংখ্যা ও ভগ্নাংশ') and t.name='১.৬ দশমিক ভগ্নাংশের যোগ, বিয়োগ, গুণ, ভাগ, ল.সা.গু. ও গ.সা.গু.'),v.name,v.ord from (values ('দশমিক ভগ্নাংশের যোগ ও বিয়োগ',1),('দশমিক ভগ্নাংশের গুণ ও ভাগ',2),('দশমিক ভগ্নাংশের ল.সা.গু. ও গ.সা.গু.',3)) as v(name,ord) on conflict (topic_id,name) do nothing;
insert into public.qb_topics(chapter_id,name,sort_order) select (select h.id from public.qb_chapters h where h.subject_id=(select s.id from public.qb_subjects s where s.class_id=(select id from public.qb_classes where name='ষষ্ঠ শ্রেণি') and s.name='গণিত') and h.name='অনুপাত ও শতকরা'),v.name,v.ord from (values
 ('২.১ বিভিন্ন প্রকারের অনুপাত',1),
 ('২.২ অনুপাত ও শতকরার সম্পর্ক',2),
 ('২.৩ ঐকিক নিয়ম',3)) as v(name,ord)
on conflict (chapter_id,name) do nothing;
insert into public.qb_topics(chapter_id,name,sort_order) select (select h.id from public.qb_chapters h where h.subject_id=(select s.id from public.qb_subjects s where s.class_id=(select id from public.qb_classes where name='ষষ্ঠ শ্রেণি') and s.name='গণিত') and h.name='পূর্ণসংখ্যা'),v.name,v.ord from (values
 ('৩.১ ঋণাত্মক পূর্ণসংখ্যা ও সংখ্যারেখায় স্থাপন',1),
 ('৩.২ সংখ্যারেখায় পূর্ণসংখ্যার যোগ',2),
 ('৩.৩ সংখ্যারেখায় পূর্ণসংখ্যার বিয়োগ',3)) as v(name,ord)
on conflict (chapter_id,name) do nothing;
insert into public.qb_subtopics(topic_id,name,sort_order) select (select t.id from public.qb_topics t where t.chapter_id=(select h.id from public.qb_chapters h where h.subject_id=(select s.id from public.qb_subjects s where s.class_id=(select id from public.qb_classes where name='ষষ্ঠ শ্রেণি') and s.name='গণিত') and h.name='পূর্ণসংখ্যা') and t.name='৩.১ ঋণাত্মক পূর্ণসংখ্যা ও সংখ্যারেখায় স্থাপন'),v.name,v.ord from (values ('ঋণাত্মক পূর্ণসংখ্যা',1),('সংখ্যারেখায় স্থাপন',2)) as v(name,ord) on conflict (topic_id,name) do nothing;
insert into public.qb_topics(chapter_id,name,sort_order) select (select h.id from public.qb_chapters h where h.subject_id=(select s.id from public.qb_subjects s where s.class_id=(select id from public.qb_classes where name='ষষ্ঠ শ্রেণি') and s.name='গণিত') and h.name='বীজগণিতীয় রাশি'),v.name,v.ord from (values
 ('৪.১ বীজগণিতীয় প্রতীক, চলক, সহগ, সূচক, রাশি ও পদ',1),
 ('৪.২ সূচক',2),
 ('৪.৩ সদৃশ ও বিসদৃশ পদ, বীজগণিতীয় রাশির যোগ ও বিয়োগ',3)) as v(name,ord)
on conflict (chapter_id,name) do nothing;
insert into public.qb_subtopics(topic_id,name,sort_order) select (select t.id from public.qb_topics t where t.chapter_id=(select h.id from public.qb_chapters h where h.subject_id=(select s.id from public.qb_subjects s where s.class_id=(select id from public.qb_classes where name='ষষ্ঠ শ্রেণি') and s.name='গণিত') and h.name='বীজগণিতীয় রাশি') and t.name='৪.১ বীজগণিতীয় প্রতীক, চলক, সহগ, সূচক, রাশি ও পদ'),v.name,v.ord from (values ('বীজগণিতীয় প্রতীক',1),('চলক',2),('সহগ',3),('সূচক',4),('রাশি ও পদ',5)) as v(name,ord) on conflict (topic_id,name) do nothing;
insert into public.qb_subtopics(topic_id,name,sort_order) select (select t.id from public.qb_topics t where t.chapter_id=(select h.id from public.qb_chapters h where h.subject_id=(select s.id from public.qb_subjects s where s.class_id=(select id from public.qb_classes where name='ষষ্ঠ শ্রেণি') and s.name='গণিত') and h.name='বীজগণিতীয় রাশি') and t.name='৪.৩ সদৃশ ও বিসদৃশ পদ, বীজগণিতীয় রাশির যোগ ও বিয়োগ'),v.name,v.ord from (values ('সদৃশ ও বিসদৃশ পদ',1),('বীজগণিতীয় রাশির যোগ',2),('বীজগণিতীয় রাশির বিয়োগ',3)) as v(name,ord) on conflict (topic_id,name) do nothing;
insert into public.qb_topics(chapter_id,name,sort_order) select (select h.id from public.qb_chapters h where h.subject_id=(select s.id from public.qb_subjects s where s.class_id=(select id from public.qb_classes where name='ষষ্ঠ শ্রেণি') and s.name='গণিত') and h.name='সরল সমীকরণ'),v.name,v.ord from (values
 ('৫ সমীকরণ ও সরল সমীকরণ',1)) as v(name,ord)
on conflict (chapter_id,name) do nothing;
insert into public.qb_subtopics(topic_id,name,sort_order) select (select t.id from public.qb_topics t where t.chapter_id=(select h.id from public.qb_chapters h where h.subject_id=(select s.id from public.qb_subjects s where s.class_id=(select id from public.qb_classes where name='ষষ্ঠ শ্রেণি') and s.name='গণিত') and h.name='সরল সমীকরণ') and t.name='৫ সমীকরণ ও সরল সমীকরণ'),v.name,v.ord from (values ('সমীকরণ',1),('সরল সমীকরণ',2)) as v(name,ord) on conflict (topic_id,name) do nothing;
insert into public.qb_topics(chapter_id,name,sort_order) select (select h.id from public.qb_chapters h where h.subject_id=(select s.id from public.qb_subjects s where s.class_id=(select id from public.qb_classes where name='ষষ্ঠ শ্রেণি') and s.name='গণিত') and h.name='জ্যামিতির মৌলিক ধারণা'),v.name,v.ord from (values
 ('৬.১ স্থান, তল, রেখা, বিন্দু, রেখাংশ, রশ্মি, কোণ',1),
 ('৬.২ ত্রিভুজ, চতুর্ভুজ',2)) as v(name,ord)
on conflict (chapter_id,name) do nothing;
insert into public.qb_subtopics(topic_id,name,sort_order) select (select t.id from public.qb_topics t where t.chapter_id=(select h.id from public.qb_chapters h where h.subject_id=(select s.id from public.qb_subjects s where s.class_id=(select id from public.qb_classes where name='ষষ্ঠ শ্রেণি') and s.name='গণিত') and h.name='জ্যামিতির মৌলিক ধারণা') and t.name='৬.১ স্থান, তল, রেখা, বিন্দু, রেখাংশ, রশ্মি, কোণ'),v.name,v.ord from (values ('স্থান',1),('তল',2),('রেখা',3),('বিন্দু',4),('রেখাংশ',5),('রশ্মি',6),('কোণ',7)) as v(name,ord) on conflict (topic_id,name) do nothing;
insert into public.qb_subtopics(topic_id,name,sort_order) select (select t.id from public.qb_topics t where t.chapter_id=(select h.id from public.qb_chapters h where h.subject_id=(select s.id from public.qb_subjects s where s.class_id=(select id from public.qb_classes where name='ষষ্ঠ শ্রেণি') and s.name='গণিত') and h.name='জ্যামিতির মৌলিক ধারণা') and t.name='৬.২ ত্রিভুজ, চতুর্ভুজ'),v.name,v.ord from (values ('ত্রিভুজ',1),('চতুর্ভুজ',2)) as v(name,ord) on conflict (topic_id,name) do nothing;
insert into public.qb_topics(chapter_id,name,sort_order) select (select h.id from public.qb_chapters h where h.subject_id=(select s.id from public.qb_subjects s where s.class_id=(select id from public.qb_classes where name='ষষ্ঠ শ্রেণি') and s.name='গণিত') and h.name='ব্যবহারিক জ্যামিতি'),v.name,v.ord from (values
 ('৭ রেখা, লম্ব ও কোণ অঙ্কন',1)) as v(name,ord)
on conflict (chapter_id,name) do nothing;
insert into public.qb_subtopics(topic_id,name,sort_order) select (select t.id from public.qb_topics t where t.chapter_id=(select h.id from public.qb_chapters h where h.subject_id=(select s.id from public.qb_subjects s where s.class_id=(select id from public.qb_classes where name='ষষ্ঠ শ্রেণি') and s.name='গণিত') and h.name='ব্যবহারিক জ্যামিতি') and t.name='৭ রেখা, লম্ব ও কোণ অঙ্কন'),v.name,v.ord from (values ('রেখা অঙ্কন',1),('লম্ব অঙ্কন',2),('কোণ অঙ্কন',3)) as v(name,ord) on conflict (topic_id,name) do nothing;
insert into public.qb_topics(chapter_id,name,sort_order) select (select h.id from public.qb_chapters h where h.subject_id=(select s.id from public.qb_subjects s where s.class_id=(select id from public.qb_classes where name='ষষ্ঠ শ্রেণি') and s.name='গণিত') and h.name='তথ্য ও উপাত্ত'),v.name,v.ord from (values
 ('৮ তথ্য, উপাত্ত, গড়, মধ্যক, প্রচুরক ও রেখাচিত্র',1)) as v(name,ord)
on conflict (chapter_id,name) do nothing;
insert into public.qb_subtopics(topic_id,name,sort_order) select (select t.id from public.qb_topics t where t.chapter_id=(select h.id from public.qb_chapters h where h.subject_id=(select s.id from public.qb_subjects s where s.class_id=(select id from public.qb_classes where name='ষষ্ঠ শ্রেণি') and s.name='গণিত') and h.name='তথ্য ও উপাত্ত') and t.name='৮ তথ্য, উপাত্ত, গড়, মধ্যক, প্রচুরক ও রেখাচিত্র'),v.name,v.ord from (values ('তথ্য ও উপাত্ত',1),('গড়',2),('মধ্যক',3),('প্রচুরক',4),('রেখাচিত্র',5)) as v(name,ord) on conflict (topic_id,name) do nothing;
insert into public.qb_subjects(class_id,name,sort_order) select (select id from public.qb_classes where name='ষষ্ঠ শ্রেণি'),'বিজ্ঞান',2 on conflict (class_id,name) do nothing;
insert into public.qb_chapters(subject_id,name,chapter_no,sort_order) select (select s.id from public.qb_subjects s where s.class_id=(select id from public.qb_classes where name='ষষ্ঠ শ্রেণি') and s.name='বিজ্ঞান'),v.name,v.no,v.no from (values
 ('বৈজ্ঞানিক প্রক্রিয়া ও পরিমাপ',1),
 ('জীবজগৎ',2),
 ('উদ্ভিদ ও প্রাণীর কোষীয় সংগঠন',3),
 ('উদ্ভিদের বাহ্যিক বৈশিষ্ট্য',4),
 ('সালোকসংশ্লেষণ',5),
 ('সংবেদি অঙ্গ',6),
 ('পদার্থের বৈশিষ্ট্য এবং বাহ্যিক প্রভাব',7),
 ('মিশ্রণ',8),
 ('আলোর ঘটনা',9),
 ('গতি',10),
 ('বল ও সরল যন্ত্র',11),
 ('পৃথিবীর উৎপত্তি ও গঠন',12),
 ('খাদ্য ও পুষ্টি',13),
 ('পরিবেশের ভারসাম্য ও আমাদের জীবন',14)) as v(name,no)
on conflict (subject_id,name) do nothing;

-- সপ্তম শ্রেণি
insert into public.qb_classes(name,sort_order) values('সপ্তম শ্রেণি',-2) on conflict (name) do nothing;
insert into public.qb_subjects(class_id,name,sort_order) select (select id from public.qb_classes where name='সপ্তম শ্রেণি'),'গণিত',1 on conflict (class_id,name) do nothing;
insert into public.qb_chapters(subject_id,name,chapter_no,sort_order) select (select s.id from public.qb_subjects s where s.class_id=(select id from public.qb_classes where name='সপ্তম শ্রেণি') and s.name='গণিত'),v.name,v.no,v.no from (values
 ('মূলদ ও অমূলদ সংখ্যা',1),
 ('সমানুপাত ও লাভ-ক্ষতি',2),
 ('পরিমাপ',3),
 ('বীজগণিতীয় রাশির গুণ ও ভাগ',4),
 ('বীজগণিতীয় সূত্রাবলি ও প্রয়োগ',5),
 ('বীজগণিতীয় ভগ্নাংশ',6),
 ('সরল সমীকরণ',7),
 ('সমান্তরাল সরলরেখা',8),
 ('ত্রিভুজ',9),
 ('সর্বসমতা ও সদৃশতা',10),
 ('তথ্য ও উপাত্ত',11)) as v(name,no)
on conflict (subject_id,name) do nothing;
insert into public.qb_topics(chapter_id,name,sort_order) select (select h.id from public.qb_chapters h where h.subject_id=(select s.id from public.qb_subjects s where s.class_id=(select id from public.qb_classes where name='সপ্তম শ্রেণি') and s.name='গণিত') and h.name='মূলদ ও অমূলদ সংখ্যা'),v.name,v.ord from (values
 ('১.১ বর্গ ও বর্গমূল, পূর্ণবর্গ, ভাগের সাহায্যে বর্গমূল নির্ণয়',1),
 ('১.২ বর্গমূল',2)) as v(name,ord)
on conflict (chapter_id,name) do nothing;
insert into public.qb_subtopics(topic_id,name,sort_order) select (select t.id from public.qb_topics t where t.chapter_id=(select h.id from public.qb_chapters h where h.subject_id=(select s.id from public.qb_subjects s where s.class_id=(select id from public.qb_classes where name='সপ্তম শ্রেণি') and s.name='গণিত') and h.name='মূলদ ও অমূলদ সংখ্যা') and t.name='১.১ বর্গ ও বর্গমূল, পূর্ণবর্গ, ভাগের সাহায্যে বর্গমূল নির্ণয়'),v.name,v.ord from (values ('বর্গ ও বর্গমূল',1),('পূর্ণবর্গ',2),('ভাগের সাহায্যে বর্গমূল নির্ণয়',3)) as v(name,ord) on conflict (topic_id,name) do nothing;
insert into public.qb_topics(chapter_id,name,sort_order) select (select h.id from public.qb_chapters h where h.subject_id=(select s.id from public.qb_subjects s where s.class_id=(select id from public.qb_classes where name='সপ্তম শ্রেণি') and s.name='গণিত') and h.name='সমানুপাত ও লাভ-ক্ষতি'),v.name,v.ord from (values
 ('২.১ বহুরাশির অনুপাত ও ধারাবাহিক অনুপাত, সমানুপাত, সমানুপাতিক ভাগ',1),
 ('২.২ লাভ-ক্ষতি',2),
 ('২.৩ গতি বিষয়ক সমস্যা',3)) as v(name,ord)
on conflict (chapter_id,name) do nothing;
insert into public.qb_subtopics(topic_id,name,sort_order) select (select t.id from public.qb_topics t where t.chapter_id=(select h.id from public.qb_chapters h where h.subject_id=(select s.id from public.qb_subjects s where s.class_id=(select id from public.qb_classes where name='সপ্তম শ্রেণি') and s.name='গণিত') and h.name='সমানুপাত ও লাভ-ক্ষতি') and t.name='২.১ বহুরাশির অনুপাত ও ধারাবাহিক অনুপাত, সমানুপাত, সমানুপাতিক ভাগ'),v.name,v.ord from (values ('বহুরাশির অনুপাত ও ধারাবাহিক অনুপাত',1),('সমানুপাত',2),('সমানুপাতিক ভাগ',3)) as v(name,ord) on conflict (topic_id,name) do nothing;
insert into public.qb_topics(chapter_id,name,sort_order) select (select h.id from public.qb_chapters h where h.subject_id=(select s.id from public.qb_subjects s where s.class_id=(select id from public.qb_classes where name='সপ্তম শ্রেণি') and s.name='গণিত') and h.name='পরিমাপ'),v.name,v.ord from (values
 ('৩ দৈর্ঘ্য, ক্ষেত্রফল ও তরল পদার্থের আয়তন পরিমাপ',1)) as v(name,ord)
on conflict (chapter_id,name) do nothing;
insert into public.qb_subtopics(topic_id,name,sort_order) select (select t.id from public.qb_topics t where t.chapter_id=(select h.id from public.qb_chapters h where h.subject_id=(select s.id from public.qb_subjects s where s.class_id=(select id from public.qb_classes where name='সপ্তম শ্রেণি') and s.name='গণিত') and h.name='পরিমাপ') and t.name='৩ দৈর্ঘ্য, ক্ষেত্রফল ও তরল পদার্থের আয়তন পরিমাপ'),v.name,v.ord from (values ('দৈর্ঘ্য পরিমাপ',1),('ক্ষেত্রফল পরিমাপ',2),('তরল পদার্থের আয়তন পরিমাপ',3)) as v(name,ord) on conflict (topic_id,name) do nothing;
insert into public.qb_topics(chapter_id,name,sort_order) select (select h.id from public.qb_chapters h where h.subject_id=(select s.id from public.qb_subjects s where s.class_id=(select id from public.qb_classes where name='সপ্তম শ্রেণি') and s.name='গণিত') and h.name='বীজগণিতীয় রাশির গুণ ও ভাগ'),v.name,v.ord from (values
 ('৪.১ বীজগণিতীয় রাশির গুণ',1),
 ('৪.২ বীজগণিতীয় রাশির ভাগ',2),
 ('৪.৩ বন্ধনীর ব্যবহার ও সরলীকরণ',3)) as v(name,ord)
on conflict (chapter_id,name) do nothing;
insert into public.qb_subtopics(topic_id,name,sort_order) select (select t.id from public.qb_topics t where t.chapter_id=(select h.id from public.qb_chapters h where h.subject_id=(select s.id from public.qb_subjects s where s.class_id=(select id from public.qb_classes where name='সপ্তম শ্রেণি') and s.name='গণিত') and h.name='বীজগণিতীয় রাশির গুণ ও ভাগ') and t.name='৪.৩ বন্ধনীর ব্যবহার ও সরলীকরণ'),v.name,v.ord from (values ('বন্ধনীর ব্যবহার',1),('সরলীকরণ',2)) as v(name,ord) on conflict (topic_id,name) do nothing;
insert into public.qb_topics(chapter_id,name,sort_order) select (select h.id from public.qb_chapters h where h.subject_id=(select s.id from public.qb_subjects s where s.class_id=(select id from public.qb_classes where name='সপ্তম শ্রেণি') and s.name='গণিত') and h.name='বীজগণিতীয় সূত্রাবলি ও প্রয়োগ'),v.name,v.ord from (values
 ('৫.১ সূত্রের সাহায্যে বর্গ ও মান নির্ণয়',1),
 ('৫.২ সূত্রের সাহায্যে গুণফল নির্ণয়',2),
 ('৫.৩ উৎপাদকে বিশ্লেষণ',3),
 ('৫.৪ গ.সা.গু. ও ল.সা.গু.',4)) as v(name,ord)
on conflict (chapter_id,name) do nothing;
insert into public.qb_subtopics(topic_id,name,sort_order) select (select t.id from public.qb_topics t where t.chapter_id=(select h.id from public.qb_chapters h where h.subject_id=(select s.id from public.qb_subjects s where s.class_id=(select id from public.qb_classes where name='সপ্তম শ্রেণি') and s.name='গণিত') and h.name='বীজগণিতীয় সূত্রাবলি ও প্রয়োগ') and t.name='৫.৪ গ.সা.গু. ও ল.সা.গু.'),v.name,v.ord from (values ('গ.সা.গু.',1),('ল.সা.গু.',2)) as v(name,ord) on conflict (topic_id,name) do nothing;
insert into public.qb_topics(chapter_id,name,sort_order) select (select h.id from public.qb_chapters h where h.subject_id=(select s.id from public.qb_subjects s where s.class_id=(select id from public.qb_classes where name='সপ্তম শ্রেণি') and s.name='গণিত') and h.name='বীজগণিতীয় ভগ্নাংশ'),v.name,v.ord from (values
 ('৬.১ লঘিষ্ঠ আকারে প্রকাশ ও সাধারণ হরবিশিষ্ট ভগ্নাংশে প্রকাশ',1),
 ('৬.২ বীজগণিতীয় ভগ্নাংশের যোগ-বিয়োগ',2)) as v(name,ord)
on conflict (chapter_id,name) do nothing;
insert into public.qb_subtopics(topic_id,name,sort_order) select (select t.id from public.qb_topics t where t.chapter_id=(select h.id from public.qb_chapters h where h.subject_id=(select s.id from public.qb_subjects s where s.class_id=(select id from public.qb_classes where name='সপ্তম শ্রেণি') and s.name='গণিত') and h.name='বীজগণিতীয় ভগ্নাংশ') and t.name='৬.১ লঘিষ্ঠ আকারে প্রকাশ ও সাধারণ হরবিশিষ্ট ভগ্নাংশে প্রকাশ'),v.name,v.ord from (values ('লঘিষ্ঠ আকারে প্রকাশ',1),('সাধারণ হরবিশিষ্ট ভগ্নাংশে প্রকাশ',2)) as v(name,ord) on conflict (topic_id,name) do nothing;
insert into public.qb_topics(chapter_id,name,sort_order) select (select h.id from public.qb_chapters h where h.subject_id=(select s.id from public.qb_subjects s where s.class_id=(select id from public.qb_classes where name='সপ্তম শ্রেণি') and s.name='গণিত') and h.name='সরল সমীকরণ'),v.name,v.ord from (values
 ('৭.১ সমীকরণ সমাধান',1),
 ('৭.২ সমীকরণ গঠন করে সমাধান',2),
 ('৭.৩ লেখচিত্রের মাধ্যমে সমাধান',3)) as v(name,ord)
on conflict (chapter_id,name) do nothing;
insert into public.qb_topics(chapter_id,name,sort_order) select (select h.id from public.qb_chapters h where h.subject_id=(select s.id from public.qb_subjects s where s.class_id=(select id from public.qb_classes where name='সপ্তম শ্রেণি') and s.name='গণিত') and h.name='সমান্তরাল সরলরেখা'),v.name,v.ord from (values
 ('৮ সমান্তরাল সরলরেখা হতে জ্যামিতিক যুক্তি',1)) as v(name,ord)
on conflict (chapter_id,name) do nothing;
insert into public.qb_topics(chapter_id,name,sort_order) select (select h.id from public.qb_chapters h where h.subject_id=(select s.id from public.qb_subjects s where s.class_id=(select id from public.qb_classes where name='সপ্তম শ্রেণি') and s.name='গণিত') and h.name='ত্রিভুজ'),v.name,v.ord from (values
 ('৯.১ ত্রিভুজের মধ্যমা, উচ্চতা ও কোণ',1),
 ('৯.২ ত্রিভুজের বাহু ও কোণের সম্পর্ক',2),
 ('৯.৩ ত্রিভুজ অঙ্কন',3)) as v(name,ord)
on conflict (chapter_id,name) do nothing;
insert into public.qb_subtopics(topic_id,name,sort_order) select (select t.id from public.qb_topics t where t.chapter_id=(select h.id from public.qb_chapters h where h.subject_id=(select s.id from public.qb_subjects s where s.class_id=(select id from public.qb_classes where name='সপ্তম শ্রেণি') and s.name='গণিত') and h.name='ত্রিভুজ') and t.name='৯.১ ত্রিভুজের মধ্যমা, উচ্চতা ও কোণ'),v.name,v.ord from (values ('মধ্যমা',1),('উচ্চতা',2),('কোণ',3)) as v(name,ord) on conflict (topic_id,name) do nothing;
insert into public.qb_topics(chapter_id,name,sort_order) select (select h.id from public.qb_chapters h where h.subject_id=(select s.id from public.qb_subjects s where s.class_id=(select id from public.qb_classes where name='সপ্তম শ্রেণি') and s.name='গণিত') and h.name='সর্বসমতা ও সদৃশতা'),v.name,v.ord from (values
 ('১০.১ সর্বসমতা',1),
 ('১০.২ কোণ-বাহু-কোণ ও বাহু-বাহু-বাহু সমতা',2),
 ('১০.৩ সদৃশতা',3)) as v(name,ord)
on conflict (chapter_id,name) do nothing;
insert into public.qb_subtopics(topic_id,name,sort_order) select (select t.id from public.qb_topics t where t.chapter_id=(select h.id from public.qb_chapters h where h.subject_id=(select s.id from public.qb_subjects s where s.class_id=(select id from public.qb_classes where name='সপ্তম শ্রেণি') and s.name='গণিত') and h.name='সর্বসমতা ও সদৃশতা') and t.name='১০.২ কোণ-বাহু-কোণ ও বাহু-বাহু-বাহু সমতা'),v.name,v.ord from (values ('কোণ-বাহু-কোণ সমতা',1),('বাহু-বাহু-বাহু সমতা',2)) as v(name,ord) on conflict (topic_id,name) do nothing;
insert into public.qb_topics(chapter_id,name,sort_order) select (select h.id from public.qb_chapters h where h.subject_id=(select s.id from public.qb_subjects s where s.class_id=(select id from public.qb_classes where name='সপ্তম শ্রেণি') and s.name='গণিত') and h.name='তথ্য ও উপাত্ত'),v.name,v.ord from (values
 ('১১ তথ্য-উপাত্ত ও আয়তলেখ',1)) as v(name,ord)
on conflict (chapter_id,name) do nothing;
insert into public.qb_subtopics(topic_id,name,sort_order) select (select t.id from public.qb_topics t where t.chapter_id=(select h.id from public.qb_chapters h where h.subject_id=(select s.id from public.qb_subjects s where s.class_id=(select id from public.qb_classes where name='সপ্তম শ্রেণি') and s.name='গণিত') and h.name='তথ্য ও উপাত্ত') and t.name='১১ তথ্য-উপাত্ত ও আয়তলেখ'),v.name,v.ord from (values ('তথ্য-উপাত্ত',1),('আয়তলেখ',2)) as v(name,ord) on conflict (topic_id,name) do nothing;
insert into public.qb_subjects(class_id,name,sort_order) select (select id from public.qb_classes where name='সপ্তম শ্রেণি'),'বিজ্ঞান',2 on conflict (class_id,name) do nothing;
insert into public.qb_chapters(subject_id,name,chapter_no,sort_order) select (select s.id from public.qb_subjects s where s.class_id=(select id from public.qb_classes where name='সপ্তম শ্রেণি') and s.name='বিজ্ঞান'),v.name,v.no,v.no from (values
 ('নিম্নশ্রেণির জীব',1),
 ('উদ্ভিদ ও প্রাণীর কোষীয় সংগঠন',2),
 ('উদ্ভিদের বাহ্যিক বৈশিষ্ট্য',3),
 ('শ্বসন',4),
 ('পরিপাকতন্ত্র এবং রক্ত সংবহনতন্ত্র',5),
 ('পদার্থের গঠন',6),
 ('শক্তির ব্যবহার',7),
 ('শব্দের কথা',8),
 ('তাপ ও তাপমাত্রা',9),
 ('বিদ্যুৎ ও চুম্বকের ঘটনা',10),
 ('পারিপার্শ্বিক পরিবর্তন ও বিভিন্ন ঘটনা',11),
 ('সৌরজগৎ ও আমাদের পৃথিবী',12),
 ('প্রাকৃতিক পরিবেশ এবং দূষণ',13),
 ('জলবায়ু পরিবর্তন',14)) as v(name,no)
on conflict (subject_id,name) do nothing;

-- অষ্টম শ্রেণি
insert into public.qb_classes(name,sort_order) values('অষ্টম শ্রেণি',-1) on conflict (name) do nothing;
insert into public.qb_subjects(class_id,name,sort_order) select (select id from public.qb_classes where name='অষ্টম শ্রেণি'),'গণিত',1 on conflict (class_id,name) do nothing;
insert into public.qb_chapters(subject_id,name,chapter_no,sort_order) select (select s.id from public.qb_subjects s where s.class_id=(select id from public.qb_classes where name='অষ্টম শ্রেণি') and s.name='গণিত'),v.name,v.no,v.no from (values
 ('প্যাটার্ন',1),
 ('মুনাফা',2),
 ('পরিমাপ',3),
 ('বীজগণিতীয় সূত্রাবলি ও প্রয়োগ',4),
 ('বীজগণিতীয় ভগ্নাংশ',5),
 ('সরল সহসমীকরণ',6),
 ('সেট',7),
 ('চতুর্ভুজ',8),
 ('পিথাগোরাসের উপপাদ্য',9),
 ('বৃত্ত',10),
 ('তথ্য ও উপাত্ত',11)) as v(name,no)
on conflict (subject_id,name) do nothing;
insert into public.qb_topics(chapter_id,name,sort_order) select (select h.id from public.qb_chapters h where h.subject_id=(select s.id from public.qb_subjects s where s.class_id=(select id from public.qb_classes where name='অষ্টম শ্রেণি') and s.name='গণিত') and h.name='মুনাফা'),v.name,v.ord from (values
 ('২.১ মুনাফা',1),
 ('২.২ চক্রবৃদ্ধি মুনাফা',2)) as v(name,ord)
on conflict (chapter_id,name) do nothing;
insert into public.qb_topics(chapter_id,name,sort_order) select (select h.id from public.qb_chapters h where h.subject_id=(select s.id from public.qb_subjects s where s.class_id=(select id from public.qb_classes where name='অষ্টম শ্রেণি') and s.name='গণিত') and h.name='বীজগণিতীয় সূত্রাবলি ও প্রয়োগ'),v.name,v.ord from (values
 ('৪.১ বীজগণিতীয় সূত্রাবলি ও প্রয়োগ',1),
 ('৪.২ ঘনকের সূত্রাবলি',2),
 ('৪.৩ উৎপাদকে বিশ্লেষণ',3),
 ('৪.৪ বীজগণিতীয় রাশির গ.সা.গু. ও ল.সা.গু.',4)) as v(name,ord)
on conflict (chapter_id,name) do nothing;
insert into public.qb_subtopics(topic_id,name,sort_order) select (select t.id from public.qb_topics t where t.chapter_id=(select h.id from public.qb_chapters h where h.subject_id=(select s.id from public.qb_subjects s where s.class_id=(select id from public.qb_classes where name='অষ্টম শ্রেণি') and s.name='গণিত') and h.name='বীজগণিতীয় সূত্রাবলি ও প্রয়োগ') and t.name='৪.৪ বীজগণিতীয় রাশির গ.সা.গু. ও ল.সা.গু.'),v.name,v.ord from (values ('গ.সা.গু.',1),('ল.সা.গু.',2)) as v(name,ord) on conflict (topic_id,name) do nothing;
insert into public.qb_topics(chapter_id,name,sort_order) select (select h.id from public.qb_chapters h where h.subject_id=(select s.id from public.qb_subjects s where s.class_id=(select id from public.qb_classes where name='অষ্টম শ্রেণি') and s.name='গণিত') and h.name='বীজগণিতীয় ভগ্নাংশ'),v.name,v.ord from (values
 ('৫.১ বীজগণিতীয় ভগ্নাংশের লঘিষ্ঠকরণ, যোগ ও বিয়োগ',1),
 ('৫.২ ভগ্নাংশের গুণ ও ভাগ',2)) as v(name,ord)
on conflict (chapter_id,name) do nothing;
insert into public.qb_subtopics(topic_id,name,sort_order) select (select t.id from public.qb_topics t where t.chapter_id=(select h.id from public.qb_chapters h where h.subject_id=(select s.id from public.qb_subjects s where s.class_id=(select id from public.qb_classes where name='অষ্টম শ্রেণি') and s.name='গণিত') and h.name='বীজগণিতীয় ভগ্নাংশ') and t.name='৫.১ বীজগণিতীয় ভগ্নাংশের লঘিষ্ঠকরণ, যোগ ও বিয়োগ'),v.name,v.ord from (values ('লঘিষ্ঠকরণ',1),('যোগ',2),('বিয়োগ',3)) as v(name,ord) on conflict (topic_id,name) do nothing;
insert into public.qb_subtopics(topic_id,name,sort_order) select (select t.id from public.qb_topics t where t.chapter_id=(select h.id from public.qb_chapters h where h.subject_id=(select s.id from public.qb_subjects s where s.class_id=(select id from public.qb_classes where name='অষ্টম শ্রেণি') and s.name='গণিত') and h.name='বীজগণিতীয় ভগ্নাংশ') and t.name='৫.২ ভগ্নাংশের গুণ ও ভাগ'),v.name,v.ord from (values ('গুণ',1),('ভাগ',2)) as v(name,ord) on conflict (topic_id,name) do nothing;
insert into public.qb_topics(chapter_id,name,sort_order) select (select h.id from public.qb_chapters h where h.subject_id=(select s.id from public.qb_subjects s where s.class_id=(select id from public.qb_classes where name='অষ্টম শ্রেণি') and s.name='গণিত') and h.name='সরল সহসমীকরণ'),v.name,v.ord from (values
 ('৬.১ সরল সহসমীকরণ',1),
 ('৬.২ বাস্তবভিত্তিক সমস্যার সহসমীকরণ',2)) as v(name,ord)
on conflict (chapter_id,name) do nothing;
insert into public.qb_topics(chapter_id,name,sort_order) select (select h.id from public.qb_chapters h where h.subject_id=(select s.id from public.qb_subjects s where s.class_id=(select id from public.qb_classes where name='অষ্টম শ্রেণি') and s.name='গণিত') and h.name='চতুর্ভুজ'),v.name,v.ord from (values
 ('৮.১ চতুর্ভুজ',1),
 ('৮.২ চতুর্ভুজ অঙ্কন',2)) as v(name,ord)
on conflict (chapter_id,name) do nothing;
insert into public.qb_topics(chapter_id,name,sort_order) select (select h.id from public.qb_chapters h where h.subject_id=(select s.id from public.qb_subjects s where s.class_id=(select id from public.qb_classes where name='অষ্টম শ্রেণি') and s.name='গণিত') and h.name='বৃত্ত'),v.name,v.ord from (values
 ('১০.১ বৃত্ত',1),
 ('১০.২ বৃত্তের উপপাদ্য: জ্যা সম্পর্কিত',2),
 ('১০.৩ বৃত্তের পরিধি, ব্যাস, ক্ষেত্রফল ও বেলন',3)) as v(name,ord)
on conflict (chapter_id,name) do nothing;
insert into public.qb_subtopics(topic_id,name,sort_order) select (select t.id from public.qb_topics t where t.chapter_id=(select h.id from public.qb_chapters h where h.subject_id=(select s.id from public.qb_subjects s where s.class_id=(select id from public.qb_classes where name='অষ্টম শ্রেণি') and s.name='গণিত') and h.name='বৃত্ত') and t.name='১০.৩ বৃত্তের পরিধি, ব্যাস, ক্ষেত্রফল ও বেলন'),v.name,v.ord from (values ('পরিধি',1),('ব্যাস',2),('ক্ষেত্রফল',3),('বেলন',4)) as v(name,ord) on conflict (topic_id,name) do nothing;
insert into public.qb_subjects(class_id,name,sort_order) select (select id from public.qb_classes where name='অষ্টম শ্রেণি'),'বিজ্ঞান',2 on conflict (class_id,name) do nothing;
insert into public.qb_chapters(subject_id,name,chapter_no,sort_order) select (select s.id from public.qb_subjects s where s.class_id=(select id from public.qb_classes where name='অষ্টম শ্রেণি') and s.name='বিজ্ঞান'),v.name,v.no,v.no from (values
 ('প্রাণিজগতের শ্রেণিবিন্যাস',1),
 ('জীবের বৃদ্ধি ও বংশগতি',2),
 ('ব্যাপন, অভিস্রবণ ও প্রস্বেদন',3),
 ('উদ্ভিদে বংশবৃদ্ধি',4),
 ('সমন্বয় ও নিঃসরণ',5),
 ('পরমাণুর গঠন',6),
 ('পৃথিবী ও মহাকর্ষ',7),
 ('রাসায়নিক বিক্রিয়া',8),
 ('বর্তনী ও চলবিদ্যুৎ',9),
 ('অম্ল, ক্ষারক ও লবণ',10),
 ('আলো',11),
 ('মহাকাশ ও উপগ্রহ',12)) as v(name,no)
on conflict (subject_id,name) do nothing;

commit;
