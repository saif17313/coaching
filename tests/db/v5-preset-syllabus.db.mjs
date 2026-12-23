import {freshDb} from './pglite-harness.mjs';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const {db}=await freshDb();
const q=async(sql,p=[])=>(await db.query(sql,p)).rows;
const count=async(t)=>Number((await q(`select count(*)::int as n from public.${t}`))[0].n);

// Class 6-8 books are in the shared syllabus list next to the SSC books, with chapters in book order.
const books=await q(`select c.name as class,s.name as book,count(h.id)::int as chapters from public.qb_classes c join public.qb_subjects s on s.class_id=c.id left join public.qb_chapters h on h.subject_id=s.id group by 1,2 order by 1,2`);
const of=(c,b)=>books.find(r=>r.class===c&&r.book===b)?.chapters;
assert.equal(of('ষষ্ঠ শ্রেণি','গণিত'),8);assert.equal(of('সপ্তম শ্রেণি','গণিত'),11);assert.equal(of('অষ্টম শ্রেণি','গণিত'),11);
assert.equal(of('ষষ্ঠ শ্রেণি','বিজ্ঞান'),14);assert.equal(of('সপ্তম শ্রেণি','বিজ্ঞান'),14);assert.equal(of('অষ্টম শ্রেণি','বিজ্ঞান'),12);
assert.equal(of('নবম-দশম (SSC)','সাধারণ গণিত'),17);assert.equal(of('নবম-দশম (SSC)','উচ্চতর গণিত'),14);
const first=await q(`select h.name,h.chapter_no from public.qb_chapters h join public.qb_subjects s on s.id=h.subject_id join public.qb_classes c on c.id=s.class_id where c.name='ষষ্ঠ শ্রেণি' and s.name='গণিত' order by h.sort_order limit 1`);
assert.deepEqual(first[0],{name:'স্বাভাবিক সংখ্যা ও ভগ্নাংশ',chapter_no:1});

// Topics hold the exercise sections and subtopics the items under them.
const subs=await q(`select st.name from public.qb_subtopics st join public.qb_topics t on t.id=st.topic_id where t.name='১.৩ গ.সা.গু. ও ল.সা.গু.' order by st.sort_order`);
assert.deepEqual(subs.map(r=>r.name),['গ.সা.গু.','ল.সা.গু.']);

// Running the migration again adds nothing.
const before=[await count('qb_classes'),await count('qb_chapters'),await count('qb_topics'),await count('qb_subtopics')];
await db.exec(readFileSync(new URL('../../supabase/migrations/20261228090000_preset_syllabus_6_8.sql',import.meta.url),'utf8'));
assert.deepEqual([await count('qb_classes'),await count('qb_chapters'),await count('qb_topics'),await count('qb_subtopics')],before);

// Browsers cannot read or write the list directly; only the server does.
const grants=await q(`select grantee,privilege_type from information_schema.role_table_grants where table_name='qb_subtopics' and grantee in ('anon','authenticated')`);
assert.deepEqual(grants,[]);
const rls=await q(`select relrowsecurity from pg_class where relname='qb_subtopics'`);
assert.equal(rls[0].relrowsecurity,true);

// 20261228090100: a question can sit under a subtopic; removing nothing else.
const col=await q(`select is_nullable from information_schema.columns where table_name='qb_questions' and column_name='subtopic_id'`);
assert.equal(col[0]?.is_nullable,'YES');
await db.exec(readFileSync(new URL('../../supabase/migrations/20261228090100_qb_question_subtopic.sql',import.meta.url),'utf8'));
