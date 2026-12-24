// Writes supabase/migrations/20261228090000_preset_syllabus_6_8.sql from preset-syllabus-6-8.mjs.
import {writeFileSync} from 'node:fs';
import {CLASSES,SOURCES} from './preset-syllabus-6-8.mjs';
const q=s=>`'${String(s).replaceAll("'","''")}'`;
const out=[];
out.push(`-- Preset syllabus, Class 6-8 (owner 2026-12-23): class > book > chapter > topic > subtopic, picked from lists.
-- Adds the classes ষষ্ঠ, সপ্তম, অষ্টম শ্রেণি with their NCTB 2026 books গণিত and বিজ্ঞান to the shared syllabus list
-- (the same list the question bank uses; নবম-দশম সাধারণ গণিত and উচ্চতর গণিত are already there from
-- 20261226090400_qb_ssc_math_taxonomy.sql), and a new subtopic level under topics.
-- Purely additive: one new table (qb_subtopics) and new rows only; nothing existing is changed or removed.
-- Safe to run twice (existing names are skipped). Written by supabase/seed-src/build-preset-syllabus.mjs.
-- Sources:
${Object.entries(SOURCES).map(([k,v])=>`--   ${k}: ${v.join(' , ')}`).join('\n')}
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
`);
const cls=c=>`(select id from public.qb_classes where name=${q(c)})`;
const sub=(c,b)=>`(select s.id from public.qb_subjects s where s.class_id=${cls(c)} and s.name=${q(b)})`;
const chap=(c,b,ch)=>`(select h.id from public.qb_chapters h where h.subject_id=${sub(c,b)} and h.name=${q(ch)})`;
const top=(c,b,ch,t)=>`(select t.id from public.qb_topics t where t.chapter_id=${chap(c,b,ch)} and t.name=${q(t)})`;
let counts={classes:0,books:0,chapters:0,topics:0,subtopics:0};
for(const c of CLASSES){
 out.push(`\n-- ${c.name}`);
 out.push(`insert into public.qb_classes(name,sort_order) values(${q(c.name)},${c.sort}) on conflict (name) do nothing;`);counts.classes++;
 for(const b of c.books){
  out.push(`insert into public.qb_subjects(class_id,name,sort_order) select ${cls(c.name)},${q(b.name)},${b.sort} on conflict (class_id,name) do nothing;`);counts.books++;
  out.push(`insert into public.qb_chapters(subject_id,name,chapter_no,sort_order) select ${sub(c.name,b.name)},v.name,v.no,v.no from (values\n${b.chapters.map(([n],i)=>` (${q(n)},${i+1})`).join(',\n')}) as v(name,no)\non conflict (subject_id,name) do nothing;`);
  b.chapters.forEach(([chName,topics])=>{counts.chapters++;
   if(!topics.length)return;
   out.push(`insert into public.qb_topics(chapter_id,name,sort_order) select ${chap(c.name,b.name,chName)},v.name,v.ord from (values\n${topics.map(([t],i)=>` (${q(t)},${i+1})`).join(',\n')}) as v(name,ord)\non conflict (chapter_id,name) do nothing;`);
   for(const [t,subs] of topics){counts.topics++;
    if(!subs.length)continue;counts.subtopics+=subs.length;
    out.push(`insert into public.qb_subtopics(topic_id,name,sort_order) select ${top(c.name,b.name,chName,t)},v.name,v.ord from (values ${subs.map((s,i)=>`(${q(s)},${i+1})`).join(',')}) as v(name,ord) on conflict (topic_id,name) do nothing;`);
   }
  });
 }
}
out.push('\ncommit;\n');
writeFileSync(new URL('../migrations/20261228090000_preset_syllabus_6_8.sql',import.meta.url),out.join('\n'));
console.log(counts);
